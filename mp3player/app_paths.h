/**
 * @file app_paths.h
 * Project: ESP32-MP3-PLAYER
 * @brief Centralized LittleFS file paths, Web GUI route tables, and filename sanitization helpers.
 *
 * Dependencies: Arduino.h, LittleFS.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>

namespace AppPaths {
  // Directory Roots
  static constexpr const char* DIR_PUBLIC           = "/public";
  static constexpr const char* DIR_CONFIG           = "/config";
  static constexpr const char* DIR_LIBRARY          = "/library";

  // Private JSON Databases & Atomic Temp Files (API-only, never served as static assets)
  static constexpr const char* CONFIG_JSON          = "/config/config.json";
  static constexpr const char* ALARMS_JSON          = "/config/alarms.json";
  static constexpr const char* ALARMS_TMP           = "/config/.alarms.tmp";
  static constexpr const char* SCHEDULES_JSON       = "/config/schedules.json";
  static constexpr const char* SCHEDULES_TMP        = "/config/.schedules.tmp";
  static constexpr const char* PLAYLISTS_JSON       = "/config/playlists.json";
  static constexpr const char* PLAYLISTS_TMP        = "/config/.playlists.tmp";
  static constexpr const char* DEVICES_JSON         = "/config/devices.json";
  static constexpr const char* DEVICES_TMP          = "/config/.devices.tmp";
  static constexpr const char* AUDIOBOOKS_JSON      = "/config/audiobooks.json";
  static constexpr const char* AUDIOBOOKS_TMP       = "/config/.audiobooks.tmp";
  static constexpr const char* FEEDS_JSON           = "/config/feeds.json";
  static constexpr const char* FEEDS_TMP            = "/config/.feeds.tmp";
  static constexpr const char* ASR_WORDS_JSON       = "/config/asr_words.json";
  static constexpr const char* ASR_WORDS_TMP        = "/config/.asr_words.tmp";
  static constexpr const char* FOLDER_PLAYLIST_ROOT = "/playlist.json";
  static constexpr const char* UPLOAD_TMP           = "/.upload.tmp";

  // Public Web UI Assets, Language Packs & Log Directories
  static constexpr const char* INDEX_HTML           = "/public/index.html";
  static constexpr const char* INDEX_HTML_GZ        = "/public/index.html.gz";
  static constexpr const char* SETUP_HTML           = "/public/setup.html";
  static constexpr const char* SETUP_HTML_GZ        = "/public/setup.html.gz";
  static constexpr const char* THEMES_JSON          = "/public/themes.json";
  static constexpr const char* THEMES_TMP           = "/public/.themes.tmp";
  static constexpr const char* GUI_VERSION_JSON     = "/public/gui_version.json";
  static constexpr const char* DIR_LOGS             = "/logs";
  static constexpr const char* DIR_LANG             = "/lang";
  static constexpr const char* DIR_CDN              = "/public/cdn";
  static constexpr const char* DIR_RESOURCES        = "/public/resources";
  static constexpr const char* LOG_PATH_FMT         = "/logs/%s.log";
  static constexpr const char* LANG_PATH_FMT        = "/lang/%s.json";

  // Web GUI Upload Auto-Route Tables & Log Categories
  static constexpr const char* kWebGuiRootFiles[] = {
    "index.html", "setup.html", "gui_version.json", "themes.json"
  };

  static constexpr const char* kWebGuiResourceFiles[] = {
    "styles.css", "app.js", "music.js", "audiobooks.js",
    "radio.js", "cover-editor.js", "display-preview.js", "gamepad.js",
    "system-health.js", "system-logs.js", "system-tools.js", "core2-modules.js"
  };

  static constexpr const char* kWebGuiCdnFiles[] = {
    "lucide.min.js", "tailwind-fallback.css"
  };

  static constexpr const char* kLogCategories[] = {
    "hardware", "startup", "playback", "system"
  };

  inline bool isReservedSystemFile(const String& fname) {
    String low = fname;
    low.toLowerCase();
    // Block dotfiles (e.g. ".upload.tmp", ".alarms.tmp", ".DS_Store") and any ".tmp" file
    if (low.startsWith(".") || low.indexOf(".tmp") >= 0) return true;
    // Block system JSON files by reserved prefix (config, alarm, schedule, playlist, device, audiobook, feed, asr_word)
    if (low.endsWith(".json")) {
      static constexpr const char* kReservedJsonPrefixes[] = {
        "config", "alarm", "schedule", "playlist", "device", "audiobook", "feed", "asr_word"
      };
      for (const char* pfx : kReservedJsonPrefixes) {
        if (low.startsWith(pfx)) return true;
      }
    }
    return false;
  }

  inline bool isWebGuiRootFile(const String& name) {
    String base = name;
    if (base.endsWith(".gz")) base = base.substring(0, base.length() - 3);
    for (const char* f : kWebGuiRootFiles) {
      if (base.equalsIgnoreCase(f)) return true;
    }
    return false;
  }

  inline bool isWebGuiResourceFile(const String& name) {
    String base = name;
    if (base.endsWith(".gz")) base = base.substring(0, base.length() - 3);
    for (const char* f : kWebGuiResourceFiles) {
      if (base.equalsIgnoreCase(f)) return true;
    }
    return false;
  }

  inline bool isWebGuiCdnFile(const String& name) {
    String base = name;
    if (base.endsWith(".gz")) base = base.substring(0, base.length() - 3);
    for (const char* f : kWebGuiCdnFiles) {
      if (base.equalsIgnoreCase(f)) return true;
    }
    return false;
  }
}

// --- Path & Filename Sanitization Helpers ---
inline String sanitizeFilename(const String& raw) {
  String s = raw;
  int slash = s.lastIndexOf('/');
  int bslash = s.lastIndexOf('\\');
  int sep = max(slash, bslash);
  if (sep >= 0) {
    s = s.substring(sep + 1);
  }
  s.trim();
  if (s.length() == 0 || s == "." || s == ".." || s.indexOf("..") >= 0) {
    return "";
  }
  if (s.indexOf('/') >= 0 || s.indexOf('\\') >= 0) {
    return "";
  }
  for (size_t i = 0; i < s.length(); i++) {
    uint8_t c = (uint8_t)s[i];
    if (c < 0x20 || c == 0x7F) {
      return "";
    }
  }
  return s;
}

inline bool isReservedSystemFile(const String& fname) {
  return AppPaths::isReservedSystemFile(fname);
}

inline String sanitizeFolderName(const String& raw) {
  String s = raw;
  s.trim();
  if (s == "/") return "/";
  while (s.startsWith("/")) s = s.substring(1);
  while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
  if (s.length() == 0 || s.length() > 64 || s.indexOf("..") >= 0 || s.indexOf('\\') >= 0) return "";
  String clean = "/";
  bool lastWasSlash = true;
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '/') {
      if (lastWasSlash) return "";
      clean += '/';
      lastWasSlash = true;
    } else if (isalnum((unsigned char)c) || c == '_' || c == '-') {
      clean += c;
      lastWasSlash = false;
    } else {
      return "";
    }
  }
  if (lastWasSlash) return "";
  return clean;
}

inline void ensureDirsExistLocked(const String& folder) {
  if (folder == "/" || folder.length() == 0) return;
  int start = 1;
  while (start <= static_cast<int>(folder.length())) {
    int slash = folder.indexOf('/', start);
    String sub = (slash < 0) ? folder : folder.substring(0, slash);
    if (sub.length() > 1 && !LittleFS.exists(sub)) {
      LittleFS.mkdir(sub);
    }
    if (slash < 0) break;
    start = slash + 1;
  }
}

/**
 * @brief Map a logical media folder ("/", "/chill") to its physical LittleFS path ("/library", "/library/chill").
 * @param logicalFolder Logical folder path exposed by the REST API and Web GUI.
 * @return Physical LittleFS directory path under /library.
 */
inline String toLibraryFsPath(const String& logicalFolder) {
  if (logicalFolder.length() == 0 || logicalFolder == "/") {
    return String(AppPaths::DIR_LIBRARY);
  }
  if (logicalFolder == AppPaths::DIR_LIBRARY || logicalFolder.startsWith(String(AppPaths::DIR_LIBRARY) + "/")) {
    return logicalFolder;
  }
  return logicalFolder.startsWith("/")
    ? (String(AppPaths::DIR_LIBRARY) + logicalFolder)
    : (String(AppPaths::DIR_LIBRARY) + "/" + logicalFolder);
}

inline String getTrackFullPath(const String& folder, const String& filename) {
  return toLibraryFsPath(folder) + "/" + filename;
}

/**
 * @brief One-time boot migration moving legacy root-level JSON configs to /config/,
 *        GUI assets to /public/, and root MP3/cover/playlist files to /library/.
 */
inline void migrateLegacyFilesLocked() {
  if (!LittleFS.exists(AppPaths::DIR_CONFIG))  LittleFS.mkdir(AppPaths::DIR_CONFIG);
  if (!LittleFS.exists(AppPaths::DIR_PUBLIC))  LittleFS.mkdir(AppPaths::DIR_PUBLIC);
  if (!LittleFS.exists(AppPaths::DIR_CDN))     LittleFS.mkdir(AppPaths::DIR_CDN);
  if (!LittleFS.exists(AppPaths::DIR_LIBRARY)) LittleFS.mkdir(AppPaths::DIR_LIBRARY);
  if (!LittleFS.exists(AppPaths::DIR_LANG))    LittleFS.mkdir(AppPaths::DIR_LANG);
  if (!LittleFS.exists(AppPaths::DIR_LOGS))    LittleFS.mkdir(AppPaths::DIR_LOGS);

  static constexpr const char* kLegacyConfigFiles[] = {
    "/config.json", "/alarms.json", "/schedules.json", "/playlists.json",
    "/devices.json", "/audiobooks.json", "/feeds.json", "/asr_words.json"
  };
  for (const char* oldPath : kLegacyConfigFiles) {
    String newPath = String(AppPaths::DIR_CONFIG) + oldPath;
    if (LittleFS.exists(oldPath) && !LittleFS.exists(newPath)) {
      LittleFS.rename(oldPath, newPath);
    }
  }

  static constexpr const char* kLegacyPublicFiles[] = {
    "/index.html", "/index.html.gz", "/setup.html", "/setup.html.gz",
    "/themes.json", "/gui_version.json"
  };
  for (const char* oldPath : kLegacyPublicFiles) {
    String newPath = String(AppPaths::DIR_PUBLIC) + oldPath;
    if (LittleFS.exists(oldPath) && !LittleFS.exists(newPath)) {
      LittleFS.rename(oldPath, newPath);
    }
  }

  // Move any legacy root-level MP3s, cover art, or root playlist.json into /library/
  File root = LittleFS.open("/");
  if (root && root.isDirectory()) {
    std::vector<String> toMove;
    File entry = root.openNextFile();
    while (entry) {
      if (!entry.isDirectory()) {
        String name = String(entry.name());
        int sl = name.lastIndexOf('/');
        if (sl >= 0) name = name.substring(sl + 1);
        if (name.endsWith(".mp3") || name.endsWith(".MP3") ||
            name == "cover.jpg" || name == "cover.png" || name == "playlist.json") {
          toMove.push_back(name);
        }
      }
      entry.close();
      entry = root.openNextFile();
    }
    root.close();
    for (const auto& name : toMove) {
      String oldPath = String("/") + name;
      String newPath = String(AppPaths::DIR_LIBRARY) + "/" + name;
      if (!LittleFS.exists(newPath)) {
        LittleFS.rename(oldPath, newPath);
      }
    }
  }
}
