/**
 * @file i18n.cpp
 * Project: MP3-M5Stack-Core2-AWS
 * @brief Implementation of firmware localization lookup and LittleFS language pack loading.
 *
 * Dependencies: i18n.h, app_paths.h, ArduinoJson.h, LittleFS.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/MP3-M5Stack-Core2-AWS
 * Date: 2026-12-01 | License: MIT
 */
#include "i18n.h"
#include "app_paths.h"
#include <ArduinoJson.h>

static const char* const kEnStrings[STR_COUNT] = {
  "PLAY",
  "PAUSE",
  "BROWSE",
  "ALARM!",
  "Folder Empty",
  "Folders (Tap to Open):",
  "Clock Unsynced",
  "Connecting to Bluetooth speaker...",
  "No Bluetooth speaker configured",
  "Low memory: cannot start URL stream",
  "Stream unreachable",
  "Low memory: cannot start MP3 decoder",
  "MP3 decoder init failed",
  "Failed to open audio file",
  "Paused: Bluetooth speaker unreachable",
  "Paused: Audio output disconnected",
  "Invalid filename",
  "Insufficient LittleFS storage space",
  "Failed to open upload destination",
  "Storage full during write",
  "Failed to finalize uploaded file",
  "Upload aborted",
  "Invalid JSON",
  "Invalid PIN",
  "Invalid folder name",
  "Folder not found",
  "Target folder already exists",
  "Rename failed",
  "Delete failed",
  "Not Found",
  "Method Not Allowed",
  "Forbidden",
  "Missing url",
  "Only http:// and https:// streams are supported",
  "Missing sec or delta",
  "Built-in Storage",
  "SD Card",
  " (Connected)"
};

static const char* const kStrKeys[STR_COUNT] = {
  "play",
  "pause",
  "browse",
  "alarm",
  "folder_empty",
  "folders_tap",
  "clock_unsynced",
  "connecting_bt",
  "no_bt_speaker",
  "low_mem_stream",
  "stream_unreachable",
  "low_mem_mp3",
  "mp3_init_fail",
  "open_audio_fail",
  "paused_bt_unreach",
  "paused_audio_disc",
  "err_invalid_filename",
  "err_insufficient_space",
  "err_open_upload",
  "err_storage_full",
  "err_finalize_upload",
  "err_upload_aborted",
  "err_invalid_json",
  "err_invalid_pin",
  "err_invalid_folder",
  "err_folder_not_found",
  "err_folder_exists",
  "err_rename_failed",
  "err_delete_failed",
  "err_not_found",
  "err_method_not_allowed",
  "err_forbidden",
  "err_missing_url",
  "err_http_only",
  "err_missing_seek",
  "label_internal_storage",
  "label_sd_card",
  "connected_suffix"
};

static String i18nActiveLang = "en";
static String i18nOverrides[STR_COUNT];

const char* tr(StrId id) {
  if (id >= STR_COUNT) return "";
  if (i18nOverrides[id].length() > 0) return i18nOverrides[id].c_str();
  return kEnStrings[id];
}

void i18nLoadLanguage(const String& langCode) {
  String clean = langCode;
  clean.trim();
  clean.toLowerCase();
  if (clean.length() == 0) clean = "en";
  i18nActiveLang = clean;

  for (uint8_t i = 0; i < STR_COUNT; i++) {
    i18nOverrides[i] = "";
  }
  if (clean == "en") return;

  // Validate language code characters to prevent path traversal
  for (size_t i = 0; i < clean.length(); i++) {
    char c = clean[i];
    if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-')) {
      return;
    }
  }

  char pathBuf[32];
  snprintf(pathBuf, sizeof(pathBuf), AppPaths::LANG_PATH_FMT, clean.c_str());
  if (!LittleFS.exists(pathBuf)) return;

  File f = LittleFS.open(pathBuf, "r");
  if (!f) return;
  JsonDocument doc;
  if (!deserializeJson(doc, f) && doc.is<JsonObject>()) {
    for (uint8_t i = 0; i < STR_COUNT; i++) {
      if (doc[kStrKeys[i]].is<const char*>()) {
        String val = String(doc[kStrKeys[i]].as<const char*>());
        val.trim();
        if (val.length() > 0) i18nOverrides[i] = val.substring(0, 64);
      }
    }
  }
  f.close();
}
