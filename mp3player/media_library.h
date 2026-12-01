/**
 * @file media_library.h
 * Project: MP3-M5Stack-Core2-AWS
 * @brief Recursive LittleFS media folder scanner, track indexer, and per-folder playlist cache.
 *
 * Dependencies: Arduino.h, LittleFS.h, ArduinoJson.h, app_paths.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/MP3-M5Stack-Core2-AWS
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>
#include <ArduinoJson.h>

/** @brief Scan LittleFS directories and sort folderList (caller must hold audioMutex). */
void scanFoldersLocked() {
  folderList.clear();
  folderList.push_back("/");
  scanFoldersRecursiveLocked("/", 1);
  std::sort(folderList.begin(), folderList.end());
}

String getPlaylistPath(const String& folder) {
  return (folder == "/" ? String(AppPaths::FOLDER_PLAYLIST_ROOT) : folder + AppPaths::FOLDER_PLAYLIST_ROOT);
}

// Caller must hold audioMutex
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
void scanTracksLocked() {
  std::vector<String> physicalTracks;
  File dir = LittleFS.open(currentFolder);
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

  if (LittleFS.exists(playPath)) {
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
    }
  } else {
    std::sort(physicalTracks.begin(), physicalTracks.end());
  }

  for (const auto& rem : physicalTracks) {
    trackList.push_back(rem);
  }
}

// Caller must hold audioMutex
void switchFolderLocked(String folder, bool autoPlay = true, bool resetIndex = true) {
  stopPlaybackLocked();
  if (!folder.startsWith("/")) folder = "/" + folder;
  ensureDirsExistLocked(folder);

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
