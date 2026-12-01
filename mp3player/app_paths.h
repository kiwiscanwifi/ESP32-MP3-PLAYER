/**
 * @file app_paths.h
 * Project: ESP32-MP3-PLAYER
 * @brief Centralized LittleFS file paths, Web GUI route tables, and filename sanitization helpers.
 *
 * Dependencies: Arduino.h, LittleFS.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Implemented 5-folder LittleFS layout (public/, config/, library/, lang/, logs/), /public/resources, boot migration, and matchesFileList().
 *   - 2026-12-01 (v2.2): Removed .gz asset constants and probing helpers.
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>

#define APP_FS_MOUNT_STR    "/littlefs"
#define APP_DIR_PUBLIC_STR  "/public"
#define APP_DIR_CONFIG_STR  "/config"
#define APP_DIR_LIBRARY_STR "/library"
#define APP_DIR_LANG_STR    "/lang"
#define APP_DIR_LOGS_STR    "/logs"

namespace AppPaths {
  // Filesystem Mount & Base Directory Roots (composed from APP_DIR_*_STR)
  static constexpr const char* FS_MOUNT             = APP_FS_MOUNT_STR;
  static constexpr const char* DIR_PUBLIC           = APP_DIR_PUBLIC_STR;
  static constexpr const char* DIR_CONFIG           = APP_DIR_CONFIG_STR;
  static constexpr const char* DIR_LIBRARY          = APP_DIR_LIBRARY_STR;
  static constexpr const char* DIR_LOGS             = APP_DIR_LOGS_STR;
  static constexpr const char* DIR_LANG             = APP_DIR_LANG_STR;
  static constexpr const char* DIR_CDN              = APP_DIR_PUBLIC_STR "/cdn";
  static constexpr const char* DIR_RESOURCES        = APP_DIR_PUBLIC_STR "/resources";

  // Private JSON Databases & Atomic Temp Files (API-only, never served as static assets)
  static constexpr const char* CONFIG_JSON          = APP_DIR_CONFIG_STR "/config.json";
  static constexpr const char* ALARMS_JSON          = APP_DIR_CONFIG_STR "/alarms.json";
  static constexpr const char* ALARMS_TMP           = APP_DIR_CONFIG_STR "/.alarms.tmp";
  static constexpr const char* SCHEDULES_JSON       = APP_DIR_CONFIG_STR "/schedules.json";
  static constexpr const char* SCHEDULES_TMP        = APP_DIR_CONFIG_STR "/.schedules.tmp";
  static constexpr const char* PLAYLISTS_JSON       = APP_DIR_CONFIG_STR "/playlists.json";
  static constexpr const char* PLAYLISTS_TMP        = APP_DIR_CONFIG_STR "/.playlists.tmp";
  static constexpr const char* DEVICES_JSON         = APP_DIR_CONFIG_STR "/devices.json";
  static constexpr const char* DEVICES_TMP          = APP_DIR_CONFIG_STR "/.devices.tmp";
  static constexpr const char* AUDIOBOOKS_JSON      = APP_DIR_CONFIG_STR "/audiobooks.json";
  static constexpr const char* AUDIOBOOKS_TMP       = APP_DIR_CONFIG_STR "/.audiobooks.tmp";
  static constexpr const char* FEEDS_JSON           = APP_DIR_CONFIG_STR "/feeds.json";
  static constexpr const char* FEEDS_TMP            = APP_DIR_CONFIG_STR "/.feeds.tmp";
  static constexpr const char* ASR_WORDS_JSON       = APP_DIR_CONFIG_STR "/asr_words.json";
  static constexpr const char* ASR_WORDS_TMP        = APP_DIR_CONFIG_STR "/.asr_words.tmp";
  static constexpr const char* FOLDER_PLAYLIST_ROOT = "/playlist.json";
  static constexpr const char* UPLOAD_TMP           = "/.upload.tmp";

  // Public Web UI Assets & Format Templates
  static constexpr const char* INDEX_HTML           = APP_DIR_PUBLIC_STR "/index.html";
  static constexpr const char* SETUP_HTML           = APP_DIR_PUBLIC_STR "/setup.html";
  static constexpr const char* THEMES_JSON          = APP_DIR_PUBLIC_STR "/themes.json";
  static constexpr const char* THEMES_TMP           = APP_DIR_PUBLIC_STR "/.themes.tmp";
  static constexpr const char* GUI_VERSION_JSON     = APP_DIR_PUBLIC_STR "/gui_version.json";
  static constexpr const char* LOG_PATH_FMT         = APP_DIR_LOGS_STR "/%s.log";
  static constexpr const char* LANG_PATH_FMT        = APP_DIR_LANG_STR "/%s.json";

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

  template <size_t N>
  inline bool matchesFileList(const String& name, const char* const (&list)[N]) {
    for (size_t i = 0; i < N; i++) {
      if (name.equalsIgnoreCase(list[i])) return true;
    }
    return false;
  }

  inline bool isWebGuiRootFile(const String& name) {
    return matchesFileList(name, kWebGuiRootFiles);
  }

  inline bool isWebGuiResourceFile(const String& name) {
    return matchesFileList(name, kWebGuiResourceFiles);
  }

  inline bool isWebGuiCdnFile(const String& name) {
    return matchesFileList(name, kWebGuiCdnFiles);
  }
}

// --- Path & Filename Sanitization Helpers ---
/**
 * @brief Sanitize filename.
 * @param raw Parameter for sanitizeFilename.
 * @return Result from sanitizeFilename.
 */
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

/**
 * @brief Is reserved system file.
 * @param fname Parameter for isReservedSystemFile.
 * @return Result from isReservedSystemFile.
 */
inline bool isReservedSystemFile(const String& fname) {
  return AppPaths::isReservedSystemFile(fname);
}

/**
 * @brief Sanitize folder name.
 * @param raw Parameter for sanitizeFolderName.
 * @return Result from sanitizeFolderName.
 */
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

/**
 * @brief Ensure dirs exist locked (caller must hold audioMutex).
 * @param folder Parameter for ensureDirsExistLocked.
 */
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
 * @brief Prepend the LittleFS VFS mount prefix (AppPaths::FS_MOUNT) to a logical LittleFS path.
 * @param logicalPath Logical LittleFS path starting with '/'.
 * @return Full POSIX VFS path suitable for ::open() and ::stat().
 */
inline String toVfsPath(const String& logicalPath) {
  if (logicalPath.startsWith(AppPaths::FS_MOUNT)) {
    return logicalPath;
  }
  return logicalPath.startsWith("/")
    ? (String(AppPaths::FS_MOUNT) + logicalPath)
    : (String(AppPaths::FS_MOUNT) + "/" + logicalPath);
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

/**
 * @brief Get track full path.
 * @param folder Parameter for getTrackFullPath.
 * @param filename Parameter for getTrackFullPath.
 * @return Result from getTrackFullPath.
 */
inline String getTrackFullPath(const String& folder, const String& filename) {
  return toLibraryFsPath(folder) + "/" + filename;
}

/**
 * @brief One-time boot migration moving legacy root-level JSON configs to /config/,
 *        GUI assets to /public/, and root MP3/cover/playlist files to /library/.
 */
inline void migrateLegacyFilesLocked() {
  if (!LittleFS.exists(AppPaths::DIR_CONFIG))    LittleFS.mkdir(AppPaths::DIR_CONFIG);
  if (!LittleFS.exists(AppPaths::DIR_PUBLIC))    LittleFS.mkdir(AppPaths::DIR_PUBLIC);
  if (!LittleFS.exists(AppPaths::DIR_CDN))       LittleFS.mkdir(AppPaths::DIR_CDN);
  if (!LittleFS.exists(AppPaths::DIR_RESOURCES)) LittleFS.mkdir(AppPaths::DIR_RESOURCES);
  if (!LittleFS.exists(AppPaths::DIR_LIBRARY))   LittleFS.mkdir(AppPaths::DIR_LIBRARY);
  if (!LittleFS.exists(AppPaths::DIR_LANG))      LittleFS.mkdir(AppPaths::DIR_LANG);
  if (!LittleFS.exists(AppPaths::DIR_LOGS))      LittleFS.mkdir(AppPaths::DIR_LOGS);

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
    "/index.html", "/setup.html",
    "/themes.json", "/gui_version.json"
  };
  for (const char* oldPath : kLegacyPublicFiles) {
    String newPath = String(AppPaths::DIR_PUBLIC) + oldPath;
    if (LittleFS.exists(oldPath) && !LittleFS.exists(newPath)) {
      LittleFS.rename(oldPath, newPath);
    }
  }

  // Move any legacy root-level Web GUI JS/CSS assets into /public/resources/
  for (const char* resName : AppPaths::kWebGuiResourceFiles) {
    String oldPath = String("/") + resName;
    String newPath = String(AppPaths::DIR_RESOURCES) + oldPath;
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
