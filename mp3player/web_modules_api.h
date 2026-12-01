/**
 * @file web_modules_api.h
 * Project: ESP32-MP3-PLAYER
 * @brief REST API handlers for diagnostic logs, ASR voice words, BLE gamepad, capabilities, identity, and peers.
 *
 * Dependencies: Arduino.h, web_helpers.h, board_caps.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Split /logs, /reboot, /gamepad/*, /asr/*, /capabilities, /identity, and /peers endpoints.
 */
#pragma once
#include <Arduino.h>
#include "web_helpers.h"

/** @brief Serve rotated diagnostic log tail for hardware, startup, playback, system, or all categories. */
void handleLogs() {
  String cat = server.hasArg("cat") ? server.arg("cat") : String("all");
  cat.toLowerCase();
  int tail = server.hasArg("tail") ? constrain(server.arg("tail").toInt(), 10, 500) : 200;

  std::vector<String> lines;
  size_t totalSize = 0;
  char pathBuf[32];

  fs::FS& logFs = sdMounted ? static_cast<fs::FS&>(SD) : static_cast<fs::FS&>(LittleFS);
  SemaphoreHandle_t lock = sdMounted ? spiMutex : audioMutex;
  if (lock) xSemaphoreTake(lock, portMAX_DELAY);
  if (cat == "all") {
    int perCat = max(20, tail / 4);
    for (const char* c : AppPaths::kLogCategories) {
      snprintf(pathBuf, sizeof(pathBuf), AppPaths::LOG_PATH_FMT, c);
      std::vector<String> sub;
      readLogTailLines(logFs, pathBuf, perCat, sub, totalSize);
      lines.insert(lines.end(), sub.begin(), sub.end());
    }
    if (static_cast<int>(lines.size()) > tail) {
      lines.erase(lines.begin(), lines.begin() + (lines.size() - tail));
    }
  } else if (cat == "hardware" || cat == "startup" || cat == "playback" || cat == "system") {
    snprintf(pathBuf, sizeof(pathBuf), AppPaths::LOG_PATH_FMT, cat.c_str());
    readLogTailLines(logFs, pathBuf, tail, lines, totalSize);
  }
  if (lock) xSemaphoreGive(lock);

  JsonDocument doc;
  doc["category"]   = cat;
  doc["storage"]    = sdMounted ? "sd" : "internal";
  doc["sd_mounted"] = sdMounted;
  doc["size_bytes"] = static_cast<uint32_t>(totalSize);
  JsonArray arr = doc["lines"].to<JsonArray>();
  for (const auto& l : lines) arr.add(l);

  sendJsonDoc(200, doc);
}

/**
 * @brief Handle logs clear.
 */
void handleLogsClear() {
  if (!requireAdminPin()) return;
  String cat = server.hasArg("cat") ? server.arg("cat") : String("all");
  cat.toLowerCase();
  char pathBuf[32];

  fs::FS& logFs = sdMounted ? static_cast<fs::FS&>(SD) : static_cast<fs::FS&>(LittleFS);
  SemaphoreHandle_t lock = sdMounted ? spiMutex : audioMutex;
  if (lock) xSemaphoreTake(lock, portMAX_DELAY);
  if (cat == "all") {
    for (const char* c : AppPaths::kLogCategories) {
      snprintf(pathBuf, sizeof(pathBuf), AppPaths::LOG_PATH_FMT, c);
      logFs.remove(pathBuf);
    }
  } else if (cat == "hardware" || cat == "startup" || cat == "playback" || cat == "system") {
    snprintf(pathBuf, sizeof(pathBuf), AppPaths::LOG_PATH_FMT, cat.c_str());
    logFs.remove(pathBuf);
  }
  if (lock) xSemaphoreGive(lock);
  sendJson(200, String("{\"ok\":true,\"cleared\":\"") + cat + "\"}");
}

/**
 * @brief Handle reboot.
 */
void handleReboot() {
  if (!requireAdminPin()) return;
  server.client().setNoDelay(true);
  server.send(200, "application/json; charset=utf-8", "{\"ok\":true,\"restarting\":true}");
  delay(150);
  stopAudioAndWaitUnlocked(true);
  ESP.restart();
}

/**
 * @brief Handle gamepad status.
 */
void handleGamepadStatus() {
  JsonDocument doc;
  doc["connected"]   = gamepadState.connected;
  doc["scanning"]    = gamepadState.scanning;
  doc["name"]        = gamepadState.name;
  doc["mac"]         = gamepadState.mac;
  doc["battery_pct"] = gamepadState.batteryPct;
  doc["last_button"] = gamepadState.lastButton;
  sendJsonDoc(200, doc);
}

/**
 * @brief Handle gamepad scan.
 */
void handleGamepadScan() {
  if (!config.ble_gamepad_en) {
    sendJsonErr(400, "BLE gamepad disabled");
    return;
  }
  bleGamepadStartScan(5);
  sendJson(200, "{\"ok\":true,\"scanning\":true}");
}

/**
 * @brief Handle gamepad forget.
 */
void handleGamepadForget() {
  bleGamepadDisconnectAndForget();
  gamepadState.connected = false;
  gamepadState.scanning = false;
  gamepadState.name = "";
  gamepadState.mac = "";
  gamepadState.batteryPct = -1;
  {
    ScopedLock lk(audioMutex);
    config.ble_gamepad_mac = "";
    saveConfigLocked();
  }
  sendJsonOk();
}

/**
 * @brief Process gamepad.
 */
void processGamepad() {
  if (gamepadState.scanning && (millis() - gamepadState.scanStartMs >= 5000UL)) {
    gamepadState.scanning = false;
  }
  bleGamepadDispatchPending();
}

/**
 * @brief Handle asr status.
 */
void handleAsrStatus() {
  JsonDocument doc;
  {
    ScopedLock lk(audioMutex);
    doc["enabled"]     = config.asr_enabled;
    doc["ready"]       = asrReady;
    doc["uart_rx"]     = ASR_RX_PIN;
    doc["uart_tx"]     = ASR_TX_PIN;
    doc["baud"]        = ASR_BAUD;
    doc["word_count"]  = static_cast<uint32_t>(asrWords.size());
    doc["last_cmd_id"] = asrLastCmdId;
    if (asrLastCmdId >= 0) {
      char hexBuf[8];
      snprintf(hexBuf, sizeof(hexBuf), "0x%02X", static_cast<unsigned int>(asrLastCmdId));
      doc["last_cmd_hex"] = hexBuf;
    } else {
      doc["last_cmd_hex"] = "";
    }
    doc["last_phrase"] = asrLastPhrase;
    doc["last_action"] = asrLastAction;
    doc["last_ms"]     = static_cast<uint32_t>(asrLastMs);
  }
  sendJsonDoc(200, doc);
}

/**
 * @brief Handle asr words get.
 */
void handleAsrWordsGet() {
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();
  {
    ScopedLock lk(audioMutex);
    for (const auto& w : asrWords) {
      JsonObject obj = arr.add<JsonObject>();
      obj["id"] = w.id;
      char hexBuf[8];
      snprintf(hexBuf, sizeof(hexBuf), "0x%02X", w.id);
      obj["hex"]     = hexBuf;
      obj["phrase"]  = w.phrase;
      obj["action"]  = w.action;
      obj["enabled"] = w.enabled;
    }
  }
  sendJsonDoc(200, doc);
}

/**
 * @brief Handle asr words post.
 */
void handleAsrWordsPost() {
  JsonDocument doc;
  if (!parseJsonBody(doc)) return;

  size_t count = 0;
  bool ok = false;
  {
    ScopedLock lk(audioMutex);
    if (doc.is<JsonArray>()) {
      asrWords.clear();
      for (JsonObject obj : doc.as<JsonArray>()) {
        int idVal = obj["id"] | -1;
        if (idVal < 0 || idVal > 255) continue;
        String phr = String(obj["phrase"] | "");
        phr.trim();
        if (phr.length() == 0) continue;
        if (phr.length() > 48) phr = phr.substring(0, 48);
        AsrWordEntry e;
        e.id      = static_cast<uint8_t>(idVal);
        e.phrase  = phr;
        e.action  = String(obj["action"] | "none");
        e.enabled = obj["enabled"] | true;
        asrWords.push_back(e);
      }
    } else if (doc.is<JsonObject>()) {
      int idVal = doc["id"] | -1;
      if (idVal < 0 || idVal > 255) {
        sendJsonErr(400, "id must be 0..255");
        return;
      }
      String phr = String(doc["phrase"] | "");
      phr.trim();
      if (phr.length() == 0) {
        sendJsonErr(400, "phrase is required");
        return;
      }
      if (phr.length() > 48) phr = phr.substring(0, 48);
      String act = String(doc["action"] | "none");
      bool en = doc["enabled"] | true;

      bool updated = false;
      for (auto& w : asrWords) {
        if (w.id == static_cast<uint8_t>(idVal)) {
          w.phrase  = phr;
          w.action  = act;
          w.enabled = en;
          updated   = true;
          break;
        }
      }
      if (!updated) {
        AsrWordEntry e;
        e.id      = static_cast<uint8_t>(idVal);
        e.phrase  = phr;
        e.action  = act;
        e.enabled = en;
        asrWords.push_back(e);
      }
    } else {
      sendJsonErr(400, "Expected JSON object or array");
      return;
    }

    ok = saveAsrWordsLocked();
    saveConfigLocked();
    count = asrWords.size();
  }

  if (!ok) {
    sendJsonErr(500, "Write failed");
    return;
  }
  sendJson(200, String("{\"ok\":true,\"count\":") + String(count) + "}");
}

/**
 * @brief Handle asr words delete.
 */
void handleAsrWordsDelete() {
  if (!server.hasArg("id")) {
    sendJsonErr(400, "Missing id");
    return;
  }
  int idVal = server.arg("id").toInt();
  if (idVal < 0 || idVal > 255) {
    sendJsonErr(400, "id must be 0..255");
    return;
  }

  {
    ScopedLock lk(audioMutex);
    bool found = false;
    for (auto it = asrWords.begin(); it != asrWords.end(); ++it) {
      if (it->id == static_cast<uint8_t>(idVal)) {
        asrWords.erase(it);
        found = true;
        break;
      }
    }
    if (!found) {
      sendJsonErr(404, "Word ID not found");
      return;
    }
    saveAsrWordsLocked();
    saveConfigLocked();
  }
  sendJson(200, String("{\"ok\":true,\"deleted\":") + String(idVal) + "}");
}

/**
 * @brief Handle asr test.
 */
void handleAsrTest() {
  JsonDocument doc;
  if (!parseJsonBody(doc)) return;
  if (!doc.is<JsonObject>()) {
    sendJsonErr(400, tr(STR_ERR_INVALID_JSON));
    return;
  }
  int idVal = doc["id"] | -1;
  if (idVal < 0 || idVal > 255) {
    sendJsonErr(400, "id must be 0..255");
    return;
  }
  bool sendUart = doc["send_uart"] | false;
  uint8_t cmdId = static_cast<uint8_t>(idVal);
  if (sendUart) {
    asrSendRawFrame(cmdId);
  }
  handleCi1302Command(cmdId, true);

  JsonDocument resp;
  resp["ok"]     = true;
  resp["id"]     = idVal;
  resp["phrase"] = asrLastPhrase;
  resp["action"] = asrLastAction;
  sendJsonDoc(200, resp);
}
