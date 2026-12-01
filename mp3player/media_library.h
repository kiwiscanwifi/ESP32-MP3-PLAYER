/**
 * @file media_library.h
 * Project: ESP32-MP3-PLAYER
 * @brief Recursive LittleFS media folder scanner, track indexer, and per-folder playlist cache.
 *
 * Dependencies: Arduino.h, LittleFS.h, ArduinoJson.h, app_paths.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Mapped folder/track/playlist operations to /library via toLibraryFsPath(), removed redundant exists().
 *   - 2026-12-01 (v2.2): Moved scanFoldersRecursiveLocked() from wifi_network.h into media_library.h.
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>
#include <ArduinoJson.h>

/**
 * @brief Recursively scan LittleFS library subdirectories up to depth 3 (caller must hold audioMutex).
 * @param basePath Physical LittleFS path to scan (starting at AppPaths::DIR_LIBRARY).
 * @param depth Current recursion depth (1-based).
 */
void scanFoldersRecursiveLocked(const String& basePath, int depth) {
  if (depth > 3) return;
  File dir = LittleFS.open(basePath);
  if (!dir || !dir.isDirectory()) {
    if (dir) dir.close();
    return;
  }
  File entry = dir.openNextFile();
  while (entry) {
    if (entry.isDirectory()) {
      String dname = String(entry.name());
      int sl = dname.lastIndexOf('/');
      if (sl >= 0) dname = dname.substring(sl + 1);
      if (dname.length() > 0 && !dname.startsWith(".")) {
        String full = (basePath == "/") ? ("/" + dname) : (basePath + "/" + dname);
        String libPfx = String(AppPaths::DIR_LIBRARY);
        String logical = full.startsWith(libPfx) ? full.substring(libPfx.length()) : full;
        if (logical.length() == 0) logical = "/";
        folderList.push_back(logical);
        scanFoldersRecursiveLocked(full, depth + 1);
      }
    }
    entry.close();
    entry = dir.openNextFile();
  }
  dir.close();
}

/** @brief Scan LittleFS directories and sort folderList (caller must hold audioMutex). */
void scanFoldersLocked() {
  folderList.clear();
  folderList.push_back("/");
  scanFoldersRecursiveLocked(AppPaths::DIR_LIBRARY, 1);
  std::sort(folderList.begin(), folderList.end());
}

/**
 * @brief Get playlist path.
 * @param folder Parameter for getPlaylistPath.
 * @return Result from getPlaylistPath.
 */
String getPlaylistPath(const String& folder) {
  return toLibraryFsPath(folder) + AppPaths::FOLDER_PLAYLIST_ROOT;
}

// Caller must hold audioMutex
/**
 * @brief Save folder playlist locked (caller must hold audioMutex).
 * @param folder Parameter for saveFolderPlaylistLocked.
 * @param tracks Parameter for saveFolderPlaylistLocked.
 */
void saveFolderPlaylistLocked(const String& folder, const std::vector<String>& tracks) {
  String path = getPlaylistPath(folder);
  File f = LittleFS.open(path, "w");
  if (f) {
    JsonDocument doc;
    JsonArray arr = doc.to<JsonArray>();
    for (const auto& t : tracks) arr.add(t);
    serializeJson(doc, f);
    f.close();
  }
}

// Caller must hold audioMutex
/**
 * @brief Scan tracks locked (caller must hold audioMutex).
 */
void scanTracksLocked() {
  std::vector<String> physicalTracks;
  File dir = LittleFS.open(toLibraryFsPath(currentFolder));
  if (!dir || !dir.isDirectory()) return;

  File file = dir.openNextFile();
  while (file) {
    if (!file.isDirectory()) {
      String fname = String(file.name());
      int lastSlash = fname.lastIndexOf('/');
      if (lastSlash >= 0) fname = fname.substring(lastSlash + 1);
      if (fname.endsWith(".mp3") || fname.endsWith(".MP3")) {
        physicalTracks.push_back(fname);
      }
    }
    file.close();
    file = dir.openNextFile();
  }
  dir.close();

  trackList.clear();
  String playPath = getPlaylistPath(currentFolder);

  File pf = LittleFS.open(playPath, "r");
  if (pf) {
    JsonDocument doc;
    if (!deserializeJson(doc, pf) && doc.is<JsonArray>()) {
      for (const char* t : doc.as<JsonArray>()) {
        String s = String(t);
        auto it = std::find(physicalTracks.begin(), physicalTracks.end(), s);
        if (it != physicalTracks.end()) {
          trackList.push_back(s);
          physicalTracks.erase(it);
        }
      }
    }
    pf.close();
  } else {
    std::sort(physicalTracks.begin(), physicalTracks.end());
  }

  for (const auto& rem : physicalTracks) {
    trackList.push_back(rem);
  }
}

// Caller must hold audioMutex
/**
 * @brief Switch folder locked (caller must hold audioMutex).
 * @param folder Parameter for switchFolderLocked.
 * @param autoPlay Parameter for switchFolderLocked.
 * @param resetIndex Parameter for switchFolderLocked.
 */
void switchFolderLocked(String folder, bool autoPlay = true, bool resetIndex = true) {
  stopPlaybackLocked();
  if (!folder.startsWith("/")) folder = "/" + folder;
  ensureDirsExistLocked(toLibraryFsPath(folder));

  currentFolder = folder;
  if (resetIndex) {
    currentIndex = 0;
    pausedTrackPath = "";
    pausedFileOffset = 0;
  }
  scanFoldersLocked();
  scanTracksLocked();
  clampCurrentIndexLocked();

  if (autoPlay && !trackList.empty() && isAudioSinkReady()) {
    playTrackLocked(currentIndex);
  }
  updateStatusLed();
}

// Core 1-safe play request: signals Core 0 audioTask to open track (Caller must hold audioMutex)
/**
 * @brief Play track locked (caller must hold audioMutex).
 * @param idx Parameter for playTrackLocked.
 */
void playTrackLocked(int idx) {
  if (trackList.empty()) {
    stopPlaybackLocked();
    return;
  }
  if (idx < 0) idx = static_cast<int>(trackList.size()) - 1;
  if (idx >= static_cast<int>(trackList.size())) idx = 0;

  currentIndex = idx;
  if (!isAudioSinkReady()) {
    isPlaying = false;
    updateStatusLed();
    return;
  }
  isPlaying = true;
  pendingAudioIdx = currentIndex;
  pendingAudioCmd = AUDIO_CMD_PLAY;
  updateStatusLed();
  if (audioTaskHandle != NULL) {
    xTaskNotifyGive(audioTaskHandle);
  }
}

// Caller must hold audioMutex
/**
 * @brief Play next locked (caller must hold audioMutex).
 */
void playNextLocked() {
  if (trackList.empty()) return;
  if (loopSingle) {
    playTrackLocked(currentIndex);
  } else if (shuffleMode && trackList.size() > 1) {
    int nextIdx = currentIndex;
    while (nextIdx == currentIndex) nextIdx = random(0, trackList.size());
    playTrackLocked(nextIdx);
  } else {
    playTrackLocked(currentIndex + 1);
  }
}
