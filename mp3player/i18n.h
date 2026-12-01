/**
 * @file i18n.h
 * Project: MP3-M5Stack-Core2-AWS
 * @brief Firmware UI/error string IDs and dynamic LittleFS language pack loader.
 *
 * Dependencies: Arduino.h, <stdint.h>.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/MP3-M5Stack-Core2-AWS
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>

/** @brief Localized firmware string identifiers. */
enum StrId : uint8_t {
  STR_PLAY = 0,
  STR_PAUSE,
  STR_BROWSE,
  STR_ALARM,
  STR_FOLDER_EMPTY,
  STR_FOLDERS_TAP,
  STR_CLOCK_UNSYNCED,
  STR_CONNECTING_BT,
  STR_NO_BT_SPEAKER,
  STR_LOW_MEM_STREAM,
  STR_STREAM_UNREACHABLE,
  STR_LOW_MEM_MP3,
  STR_MP3_INIT_FAIL,
  STR_OPEN_AUDIO_FAIL,
  STR_PAUSED_BT_UNREACH,
  STR_PAUSED_AUDIO_DISC,
  STR_ERR_INVALID_FILENAME,
  STR_ERR_INSUFFICIENT_SPACE,
  STR_ERR_OPEN_UPLOAD,
  STR_ERR_STORAGE_FULL,
  STR_ERR_FINALIZE_UPLOAD,
  STR_ERR_UPLOAD_ABORTED,
  STR_ERR_INVALID_JSON,
  STR_ERR_INVALID_PIN,
  STR_ERR_INVALID_FOLDER,
  STR_ERR_FOLDER_NOT_FOUND,
  STR_ERR_FOLDER_EXISTS,
  STR_ERR_RENAME_FAILED,
  STR_ERR_DELETE_FAILED,
  STR_ERR_NOT_FOUND,
  STR_ERR_METHOD_NOT_ALLOWED,
  STR_ERR_FORBIDDEN,
  STR_ERR_MISSING_URL,
  STR_ERR_HTTP_ONLY,
  STR_ERR_MISSING_SEEK,
  STR_LABEL_INTERNAL_STORAGE,
  STR_LABEL_SD_CARD,
  STR_CONNECTED_SUFFIX,
  STR_COUNT
};

/**
 * @brief Look up a localized string by ID, falling back to built-in English.
 * @param id String identifier from StrId enum.
 * @return Null-terminated UTF-8 string.
 */
const char* tr(StrId id);

/**
 * @brief Load a language override pack from /lang/<langCode>.json on LittleFS.
 * @param langCode Two-letter ISO language code (e.g., "en", "es", "fr").
 */
void i18nLoadLanguage(const String& langCode);
