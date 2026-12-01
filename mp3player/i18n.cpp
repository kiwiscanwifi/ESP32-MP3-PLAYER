/**
 * @file i18n.cpp
 * Project: ESP32-MP3-PLAYER
 * @brief Implementation of lock-free firmware localization lookup and LittleFS language pack loading.
 *
 * Dependencies: <atomic>, i18n.h, app_paths.h, ArduinoJson.h, LittleFS.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Extracted PROGMEM/static English string table and LittleFS language pack loader.
 *   - 2026-12-01 (v2.2): Replaced parallel tables/String array with X-macro + double-buffered static pool, UTF-8 safe truncation, and atomic bank flip.
 */
#include <atomic>
#include "i18n.h"
#include "app_paths.h"
#include <ArduinoJson.h>

static constexpr size_t kI18nPoolBytes   = 2048;
static constexpr size_t kI18nMaxStrBytes = 64;

static const char* const kEnStrings[STR_COUNT] = {
#define I18N_EN_ENTRY(id, key, en) en,
  I18N_STRING_TABLE(I18N_EN_ENTRY)
#undef I18N_EN_ENTRY
};

static const char* const kStrKeys[STR_COUNT] = {
#define I18N_KEY_ENTRY(id, key, en) key,
  I18N_STRING_TABLE(I18N_KEY_ENTRY)
#undef I18N_KEY_ENTRY
};

static char i18nPool[2][kI18nPoolBytes];
static const char* i18nTable[2][STR_COUNT] = {
#define I18N_INIT_EN(id, key, en) en,
  { I18N_STRING_TABLE(I18N_INIT_EN) },
  { I18N_STRING_TABLE(I18N_INIT_EN) }
#undef I18N_INIT_EN
};
static char i18nActiveLangBuf[2][16] = { "en", "en" };
static std::atomic<uint8_t> i18nActiveBank{0};

/**
 * @brief Copy and trim a UTF-8 string into dst without splitting multi-byte UTF-8 code points.
 * @return Number of bytes written including the null terminator, or 0 if empty/out of space.
 */
static size_t copyUtf8Safe(char* dst, size_t maxBytes, const char* src) {
  if (!dst || maxBytes < 2 || !src) return 0;

  while (*src == ' ' || *src == '\t' || *src == '\r' || *src == '\n') src++;
  size_t len = strlen(src);
  while (len > 0) {
    char c = src[len - 1];
    if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
      len--;
    } else {
      break;
    }
  }
  if (len == 0) return 0;

  size_t copyLen = (len >= maxBytes) ? (maxBytes - 1) : len;
  if (copyLen < len) {
    // Back up past any trailing UTF-8 continuation bytes (10xxxxxx)
    while (copyLen > 0 && (static_cast<uint8_t>(src[copyLen]) & 0xC0) == 0x80) {
      copyLen--;
    }
  }
  if (copyLen == 0) return 0;

  memcpy(dst, src, copyLen);
  dst[copyLen] = '\0';
  return copyLen + 1;
}

const char* tr(StrId id) {
  if (id >= STR_COUNT) return "";
  uint8_t bank = i18nActiveBank.load(std::memory_order_acquire);
  return i18nTable[bank][id];
}

const char* i18nGetActiveLanguage() {
  uint8_t bank = i18nActiveBank.load(std::memory_order_acquire);
  return i18nActiveLangBuf[bank];
}

void i18nLoadLanguage(const String& langCode) {
  String clean = langCode;
  clean.trim();
  clean.toLowerCase();
  if (clean.length() == 0) clean = "en";
  if (clean.length() > 12) return;

  // Validate language code characters to prevent path traversal
  for (size_t i = 0; i < clean.length(); i++) {
    char c = clean[i];
    if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-')) {
      return;
    }
  }

  uint8_t next = 1u - i18nActiveBank.load(std::memory_order_relaxed);
  for (uint8_t i = 0; i < STR_COUNT; i++) {
    i18nTable[next][i] = kEnStrings[i];
  }
  strlcpy(i18nActiveLangBuf[next], clean.c_str(), sizeof(i18nActiveLangBuf[next]));

  if (clean != "en") {
    char pathBuf[32];
    snprintf(pathBuf, sizeof(pathBuf), AppPaths::LANG_PATH_FMT, clean.c_str());
    File f = LittleFS.open(pathBuf, "r");
    if (f) {
      JsonDocument doc;
      if (!deserializeJson(doc, f) && doc.is<JsonObject>()) {
        size_t offset = 0;
        for (uint8_t i = 0; i < STR_COUNT; i++) {
          if (doc[kStrKeys[i]].is<const char*>()) {
            const char* rawVal = doc[kStrKeys[i]].as<const char*>();
            size_t avail = (offset < kI18nPoolBytes) ? (kI18nPoolBytes - offset) : 0;
            size_t cap   = (avail > kI18nMaxStrBytes) ? kI18nMaxStrBytes : avail;
            size_t used  = copyUtf8Safe(i18nPool[next] + offset, cap, rawVal);
            if (used > 0) {
              i18nTable[next][i] = i18nPool[next] + offset;
              offset += used;
            }
          }
        }
      }
      f.close();
    }
  }

  i18nActiveBank.store(next, std::memory_order_release);
}
