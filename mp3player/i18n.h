/**
 * @file i18n.h
 * Project: ESP32-MP3-PLAYER
 * @brief Firmware UI/error string IDs and dynamic LittleFS language pack loader.
 *
 * Dependencies: Arduino.h, <stdint.h>.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Split declarations from i18n.cpp and documented dynamic /lang/<code>.json loader.
 *   - 2026-12-01 (v2.2): Unified enum/key/English tables via I18N_STRING_TABLE X-macro and added i18nGetActiveLanguage().
 */
#pragma once
#include <Arduino.h>

/**
 * @brief Single-source X-macro table of all localized firmware strings:
 *        (ENUM_ID, "json_key", "English default").
 */
#define I18N_STRING_TABLE(X) \
  X(STR_PLAY,                   "play",                   "PLAY") \
  X(STR_PAUSE,                  "pause",                  "PAUSE") \
  X(STR_BROWSE,                 "browse",                 "BROWSE") \
  X(STR_ALARM,                  "alarm",                  "ALARM!") \
  X(STR_FOLDER_EMPTY,           "folder_empty",           "Folder Empty") \
  X(STR_FOLDERS_TAP,            "folders_tap",            "Folders (Tap to Open):") \
  X(STR_CLOCK_UNSYNCED,         "clock_unsynced",         "Clock Unsynced") \
  X(STR_CONNECTING_BT,          "connecting_bt",          "Connecting to Bluetooth speaker...") \
  X(STR_NO_BT_SPEAKER,          "no_bt_speaker",          "No Bluetooth speaker configured") \
  X(STR_LOW_MEM_STREAM,         "low_mem_stream",         "Low memory: cannot start URL stream") \
  X(STR_STREAM_UNREACHABLE,     "stream_unreachable",     "Stream unreachable") \
  X(STR_LOW_MEM_MP3,            "low_mem_mp3",            "Low memory: cannot start MP3 decoder") \
  X(STR_MP3_INIT_FAIL,          "mp3_init_fail",          "MP3 decoder init failed") \
  X(STR_OPEN_AUDIO_FAIL,        "open_audio_fail",        "Failed to open audio file") \
  X(STR_PAUSED_BT_UNREACH,      "paused_bt_unreach",      "Paused: Bluetooth speaker unreachable") \
  X(STR_PAUSED_AUDIO_DISC,      "paused_audio_disc",      "Paused: Audio output disconnected") \
  X(STR_ERR_INVALID_FILENAME,   "err_invalid_filename",   "Invalid filename") \
  X(STR_ERR_INSUFFICIENT_SPACE, "err_insufficient_space", "Insufficient LittleFS storage space") \
  X(STR_ERR_OPEN_UPLOAD,        "err_open_upload",        "Failed to open upload destination") \
  X(STR_ERR_STORAGE_FULL,       "err_storage_full",       "Storage full during write") \
  X(STR_ERR_FINALIZE_UPLOAD,    "err_finalize_upload",    "Failed to finalize uploaded file") \
  X(STR_ERR_UPLOAD_ABORTED,     "err_upload_aborted",     "Upload aborted") \
  X(STR_ERR_INVALID_JSON,       "err_invalid_json",       "Invalid JSON") \
  X(STR_ERR_INVALID_PIN,        "err_invalid_pin",        "Invalid PIN") \
  X(STR_ERR_INVALID_FOLDER,     "err_invalid_folder",     "Invalid folder name") \
  X(STR_ERR_FOLDER_NOT_FOUND,   "err_folder_not_found",   "Folder not found") \
  X(STR_ERR_FOLDER_EXISTS,      "err_folder_exists",      "Target folder already exists") \
  X(STR_ERR_RENAME_FAILED,      "err_rename_failed",      "Rename failed") \
  X(STR_ERR_DELETE_FAILED,      "err_delete_failed",      "Delete failed") \
  X(STR_ERR_NOT_FOUND,          "err_not_found",          "Not Found") \
  X(STR_ERR_METHOD_NOT_ALLOWED, "err_method_not_allowed", "Method Not Allowed") \
  X(STR_ERR_FORBIDDEN,          "err_forbidden",          "Forbidden") \
  X(STR_ERR_MISSING_URL,        "err_missing_url",        "Missing url") \
  X(STR_ERR_HTTP_ONLY,          "err_http_only",          "Only http:// and https:// streams are supported") \
  X(STR_ERR_MISSING_SEEK,       "err_missing_seek",       "Missing sec or delta") \
  X(STR_LABEL_INTERNAL_STORAGE, "label_internal_storage", "Built-in Storage") \
  X(STR_LABEL_SD_CARD,          "label_sd_card",          "SD Card") \
  X(STR_CONNECTED_SUFFIX,       "connected_suffix",       " (Connected)")

/** @brief Localized firmware string identifiers. */
enum StrId : uint8_t {
#define I18N_ENUM_ENTRY(id, key, en) id,
  I18N_STRING_TABLE(I18N_ENUM_ENTRY)
#undef I18N_ENUM_ENTRY
  STR_COUNT
};

/**
 * @brief Look up a localized string by ID, falling back to built-in English.
 * @param id String identifier from StrId enum.
 * @return Null-terminated UTF-8 string (lock-free, valid across cores).
 */
const char* tr(StrId id);

/**
 * @brief Load a language override pack from /lang/<langCode>.json on LittleFS.
 * @param langCode ISO language code (e.g., "en", "es", "fr"; max 12 chars).
 */
void i18nLoadLanguage(const String& langCode);

/**
 * @brief Return the currently active ISO language code (e.g., "en").
 * @return Null-terminated active language code string.
 */
const char* i18nGetActiveLanguage();
