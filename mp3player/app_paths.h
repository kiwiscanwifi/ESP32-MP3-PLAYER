/**
 * @file app_paths.h
 * Project: MP3-M5Stack-Core2-AWS
 * @brief Centralized LittleFS file paths, Web GUI route tables, and filename sanitization helpers.
 *
 * Dependencies: Arduino.h, LittleFS.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/MP3-M5Stack-Core2-AWS
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>

namespace AppPaths {
  // Core JSON Data & Atomic Temp Files
  static constexpr const char* CONFIG_JSON          = "/config.json";
  static constexpr const char* ALARMS_JSON          = "/alarms.json";
  static constexpr const char* ALARMS_TMP           = "/.alarms.tmp";
  static constexpr const char* SCHEDULES_JSON       = "/schedules.json";
  static constexpr const char* SCHEDULES_TMP        = "/.schedules.tmp";
  static constexpr const char* PLAYLISTS_JSON       = "/playlists.json";
  static constexpr const char* PLAYLISTS_TMP        = "/.playlists.tmp";
  static constexpr const char* DEVICES_JSON         = "/devices.json";
  static constexpr const char* DEVICES_TMP          = "/.devices.tmp";
  static constexpr const char* AUDIOBOOKS_JSON      = "/audiobooks.json";
  static constexpr const char* AUDIOBOOKS_TMP       = "/.audiobooks.tmp";
  static constexpr const char* FEEDS_JSON           = "/feeds.json";
  static constexpr const char* FEEDS_TMP            = "/.feeds.tmp";
  static constexpr const char* THEMES_JSON          = "/themes.json";
  static constexpr const char* THEMES_TMP           = "/.themes.tmp";
  static constexpr const char* ASR_WORDS_JSON       = "/asr_words.json";
  static constexpr const char* ASR_WORDS_TMP        = "/.asr_words.tmp";
  static constexpr const char* FOLDER_PLAYLIST_ROOT = "/playlist.json";
  static constexpr const char* UPLOAD_TMP           = "/.upload.tmp";

  // Web UI, Language Packs & Log Directories
  static constexpr const char* INDEX_HTML           = "/index.html";
  static constexpr const char* INDEX_HTML_GZ        = "/index.html.gz";
  static constexpr const char* SETUP_HTML           = "/setup.html";
  static constexpr const char* SETUP_HTML_GZ        = "/setup.html.gz";
  static constexpr const char* GUI_VERSION_JSON     = "/gui_version.json";
  static constexpr const char* DIR_LOGS             = "/logs";
  static constexpr const char* DIR_LANG             = "/lang";
  static constexpr const char* DIR_CDN              = "/public/cdn";
  static constexpr const char* LOG_PATH_FMT         = "/logs/%s.log";
  static constexpr const char* LANG_PATH_FMT        = "/lang/%s.json";

  // Web GUI Upload Auto-Route Tables & Log Categories
  static constexpr const char* kWebGuiRootFiles[] = {
    "index.html", "styles.css", "app.js", "music.js", "audiobooks.js",
    "radio.js", "cover-editor.js", "display-preview.js", "gamepad.js",
    "system-health.js", "system-logs.js", "system-tools.js", "core2-modules.js",
    "gui_version.json", "themes.json", "setup.html"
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

inline String getTrackFullPath(const String& folder, const String& filename) {
  return (folder == "/" ? String("/") : folder + "/") + filename;
}
