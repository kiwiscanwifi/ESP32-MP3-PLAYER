/**
 * @file ci1302_asr.h
 * Project: ESP32-MP3-PLAYER
 * @brief M5Stack Unit/Module ASR (CI1302) UART protocol parser and voice command mapper.
 *
 * Dependencies: Arduino.h, LittleFS.h, ArduinoJson.h, board_config.h (ASR_RX_PIN, ASR_TX_PIN).
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added CI1302 UART 5-byte frame parser, /config/asr_words.json persistence, and 350 ms debounce.
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>
#include <ArduinoJson.h>

/**
 * @brief Diag log.
 * @param category Parameter for diagLog.
 * @param level Parameter for diagLog.
 * @param msg Parameter for diagLog.
 */
void diagLog(const char* category, const char* level, const char* msg);
/**
 * @brief Flash led non blocking.
 * @param color Parameter for flashLedNonBlocking.
 * @param durationMs Parameter for flashLedNonBlocking.
 */
void flashLedNonBlocking(RgbColor color, uint32_t durationMs);
/**
 * @brief Write json atomic locked (caller must hold audioMutex).
 * @param tmpPath Parameter for writeJsonAtomicLocked.
 * @param finalPath Parameter for writeJsonAtomicLocked.
 * @param doc Parameter for writeJsonAtomicLocked.
 * @return Result from writeJsonAtomicLocked.
 */
bool writeJsonAtomicLocked(const char* tmpPath, const char* finalPath, JsonDocument& doc);

/** @brief Voice command ID to player action mapping entry stored in /asr_words.json. */
struct AsrWordEntry {
  uint8_t id = 0;
  String phrase = "";
  String action = "none";
  bool enabled = true;
};

static std::vector<AsrWordEntry> asrWords;
String asrLastPhrase = "";
static uint8_t asrParseState = 0;
static uint8_t asrPendingCmd = 0;
static int asrLastDebouncedId = -1;
static uint32_t asrLastDebouncedMs = 0;

/**
 * @brief Sync asr map from words locked (caller must hold audioMutex).
 */
inline void syncAsrMapFromWordsLocked() {
  config.asr_map.clear();
  for (const auto& w : asrWords) {
    if (w.enabled && w.action.length() > 0 && w.action != "none") {
      config.asr_map[String(w.id)] = w.action;
    }
  }
}

/**
 * @brief Save asr words locked (caller must hold audioMutex).
 * @return Result from saveAsrWordsLocked.
 */
inline bool saveAsrWordsLocked() {
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();
  for (const auto& w : asrWords) {
    JsonObject obj = arr.add<JsonObject>();
    obj["id"]      = w.id;
    obj["phrase"]  = w.phrase;
    obj["action"]  = w.action;
    obj["enabled"] = w.enabled;
  }
  syncAsrMapFromWordsLocked();
  return writeJsonAtomicLocked(AppPaths::ASR_WORDS_TMP, AppPaths::ASR_WORDS_JSON, doc);
}

/**
 * @brief Seed default asr words locked (caller must hold audioMutex).
 */
inline void seedDefaultAsrWordsLocked() {
  asrWords.clear();
  auto addDef = [](uint8_t id, const char* phrase, const char* action) {
    AsrWordEntry e;
    e.id = id;
    e.phrase = phrase;
    e.action = action;
    e.enabled = true;
    asrWords.push_back(e);
  };
  addDef(1, "play pause",     "toggle");
  addDef(2, "stop",           "stop");
  addDef(3, "next track",     "next");
  addDef(4, "previous track", "prev");
  addDef(5, "volume up",      "vol_up");
  addDef(6, "volume down",    "vol_down");
  addDef(7, "mute",           "mute");
  addDef(8, "shuffle",        "shuffle");
  addDef(9, "next folder",    "folder_next");
  syncAsrMapFromWordsLocked();
}

/**
 * @brief Load asr words locked (caller must hold audioMutex).
 */
inline void loadAsrWordsLocked() {
  if (!LittleFS.exists(AppPaths::ASR_WORDS_JSON)) {
    seedDefaultAsrWordsLocked();
    saveAsrWordsLocked();
    return;
  }
  File f = LittleFS.open(AppPaths::ASR_WORDS_JSON, "r");
  if (!f) {
    seedDefaultAsrWordsLocked();
    return;
  }
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, f);
  f.close();
  if (err || !doc.is<JsonArray>()) {
    seedDefaultAsrWordsLocked();
    return;
  }
  asrWords.clear();
  for (JsonObject obj : doc.as<JsonArray>()) {
    int idVal = obj["id"] | -1;
    if (idVal < 0 || idVal > 255) continue;
    AsrWordEntry e;
    e.id      = static_cast<uint8_t>(idVal);
    e.phrase  = String(obj["phrase"] | "");
    e.phrase.trim();
    if (e.phrase.length() == 0) e.phrase = String("cmd_") + String(idVal);
    if (e.phrase.length() > 48) e.phrase = e.phrase.substring(0, 48);
    e.action  = String(obj["action"] | "none");
    e.enabled = obj["enabled"] | true;
    asrWords.push_back(e);
  }
  syncAsrMapFromWordsLocked();
}

static bool asrProbed = false;

/**
 * @brief Init ci1302 asr.
 */
inline void initCi1302Asr() {
#if HAS_ASR_VOICE
  if (!asrProbed) {
    pinMode(ASR_RX_PIN, INPUT_PULLDOWN);
    delay(2);
    asrHardwarePresent = (digitalRead(ASR_RX_PIN) == HIGH);
    asrProbed = true;
    if (!asrHardwarePresent) {
      asrReady = false;
      Serial.println("[ASR] CI1302 not detected on Port C; ASR disabled until next power cycle");
      return;
    }
  }
  if (!asrHardwarePresent || !config.asr_enabled) {
    asrReady = false;
    return;
  }
  Serial2.begin(ASR_BAUD, SERIAL_8N1, ASR_RX_PIN, ASR_TX_PIN);
  asrParseState = 0;
  asrReady = true;
  Serial.printf("[ASR] CI1302 UART ready (RX=%d, TX=%d, %d 8N1, %u words)\n",
                ASR_RX_PIN, ASR_TX_PIN, ASR_BAUD, static_cast<unsigned int>(asrWords.size()));
  diagLog("hardware", "INFO", "CI1302 ASR UART initialized on Port C");
#else
  asrReady = false;
#endif
}

/**
 * @brief Asr send raw frame.
 * @param cmdId Parameter for asrSendRawFrame.
 */
inline void asrSendRawFrame(uint8_t cmdId) {
#if HAS_ASR_VOICE
  if (!asrHardwarePresent || !asrReady) return;
  uint8_t frame[5] = { 0xAA, 0x55, cmdId, 0x55, 0xAA };
  Serial2.write(frame, sizeof(frame));
#else
  (void)cmdId;
#endif
}

/** @brief Process a recognized CI1302 voice command ID with 350 ms debounce. */
inline void handleCi1302Command(uint8_t cmdId, bool bypassDebounce = false) {
  uint32_t now = millis();
  if (!bypassDebounce && static_cast<int>(cmdId) == asrLastDebouncedId && (now - asrLastDebouncedMs) < 350UL) {
    return;
  }
  asrLastDebouncedId = static_cast<int>(cmdId);
  asrLastDebouncedMs = now;
  asrLastCmdId = static_cast<int>(cmdId);
  asrLastMs = now;

  String act = "";
  String phrase = "";
  bool matchedRegistry = false;
  for (const auto& w : asrWords) {
    if (w.id == cmdId) {
      matchedRegistry = true;
      phrase = w.phrase;
      if (w.enabled) act = w.action;
      break;
    }
  }
  if (!matchedRegistry) {
    String decKey = String(cmdId);
    auto it = config.asr_map.find(decKey);
    if (it != config.asr_map.end()) {
      act = it->second;
    } else {
      char hexBuf[8];
      snprintf(hexBuf, sizeof(hexBuf), "0x%02X", cmdId);
      auto itHex = config.asr_map.find(String(hexBuf));
      if (itHex != config.asr_map.end()) act = itHex->second;
    }
  }
  asrLastPhrase = phrase;

  char hexBuf[8];
  snprintf(hexBuf, sizeof(hexBuf), "0x%02X", cmdId);
  Serial.printf("[ASR] CI1302 cmd=%u (%s) phrase='%s' -> action='%s'\n",
                cmdId, hexBuf, phrase.c_str(), act.c_str());
  if (act.length() > 0 && act != "none") {
    asrLastAction = act;
    flashLedNonBlocking(LED_CYAN, 250);
    diagLog("hardware", "INFO", (String("CI1302 voice cmd ") + String(cmdId) + " -> " + act).c_str());
    executePlayerAction(act);
  }
}

/**
 * @brief Process ci1302 asr.
 */
inline void processCi1302Asr() {
#if HAS_ASR_VOICE
  if (!asrHardwarePresent || !config.asr_enabled || !asrReady) return;
  int count = 0;
  while (Serial2.available() > 0 && count < 32) {
    uint8_t b = static_cast<uint8_t>(Serial2.read());
    size_t len = strlen(asrLastRawHex);
    if (strcmp(asrLastRawHex, "--") == 0) { asrLastRawHex[0] = '\0'; len = 0; }
    if (len + 4 < sizeof(asrLastRawHex)) {
      snprintf(asrLastRawHex + len, sizeof(asrLastRawHex) - len, "%02X ", b);
    } else {
      snprintf(asrLastRawHex, sizeof(asrLastRawHex), "%02X ", b);
    }
    count++;
    switch (asrParseState) {
      case 0:
        if (b == 0xAA) asrParseState = 1;
        break;
      case 1:
        if (b == 0x55) {
          asrParseState = 2;
        } else if (b != 0xAA) {
          asrParseState = 0;
        }
        break;
      case 2:
        asrPendingCmd = b;
        asrParseState = 3;
        break;
      case 3:
        if (b == 0x55) {
          asrParseState = 4;
        } else {
          asrParseState = (b == 0xAA) ? 1 : 0;
        }
        break;
      case 4:
        if (b == 0xAA) {
          handleCi1302Command(asrPendingCmd);
          asrParseState = 0;
        } else {
          asrParseState = (b == 0xAA) ? 1 : 0;
        }
        break;
      default:
        asrParseState = 0;
        break;
    }
  }
#endif
}
