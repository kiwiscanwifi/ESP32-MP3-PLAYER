/**
 * @file web_helpers.h
 * Project: ESP32-MP3-PLAYER
 * @brief Shared HTTP JSON/text response helpers, Admin PIN enforcement, and chunked socket writers.
 *
 * Dependencies: Arduino.h, ArduinoJson.h, scoped_lock.h, watchdog.h, i18n.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added X-Admin-Pin enforcement (requireAdminPin), parseJsonBody(), and unified streamFdToClient().
 */
#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>
#include <unistd.h>
#include "scoped_lock.h"
#include "watchdog.h"
#include "i18n.h"

/** @brief Send a pre-serialized JSON string with TCP_NODELAY enabled. */
inline void sendJson(int code, const String& json) {
  httpTxBytes = httpTxBytes + static_cast<uint32_t>(json.length());
  server.client().setNoDelay(true);
  server.send(code, "application/json; charset=utf-8", json);
}

/**
 * @brief Send json doc.
 * @param code Parameter for sendJsonDoc.
 * @param doc Parameter for sendJsonDoc.
 */
inline void sendJsonDoc(int code, const JsonDocument& doc) {
  String json;
  serializeJson(doc, json);
  sendJson(code, json);
}

/**
 * @brief Send json ok.
 */
inline void sendJsonOk() {
  sendJson(200, "{\"ok\":true}");
}

/**
 * @brief Send json err.
 * @param code Parameter for sendJsonErr.
 * @param msg Parameter for sendJsonErr.
 */
inline void sendJsonErr(int code, const char* msg) {
  JsonDocument doc;
  doc["ok"]    = false;
  doc["error"] = msg ? msg : "Error";
  sendJsonDoc(code, doc);
}

/**
 * @brief Send text.
 * @param code Parameter for sendText.
 * @param text Parameter for sendText.
 */
inline void sendText(int code, const String& text) {
  httpTxBytes = httpTxBytes + static_cast<uint32_t>(text.length());
  server.client().setNoDelay(true);
  server.send(code, "text/plain; charset=utf-8", text);
}

/**
 * @brief Parse json body.
 * @param doc Parameter for parseJsonBody.
 * @return Result from parseJsonBody.
 */
inline bool parseJsonBody(JsonDocument& doc) {
  if (!server.hasArg("plain")) {
    sendJsonErr(400, "Missing JSON body");
    return false;
  }
  if (deserializeJson(doc, server.arg("plain"))) {
    sendJsonErr(400, tr(STR_ERR_INVALID_JSON));
    return false;
  }
  return true;
}

// Server-side Admin PIN check (used when config.admin_pin is configured).
// Accepts X-Admin-Pin header or ?pin= query param; sends 403 JSON on mismatch.
/**
 * @brief Check admin pin value.
 * @return Result from checkAdminPinValue.
 */
inline bool checkAdminPinValue() {
  ScopedLock lk(audioMutex);
  if (config.admin_pin.length() == 0) return true;
  String supplied = server.hasHeader("X-Admin-Pin") ? server.header("X-Admin-Pin")
                  : (server.hasArg("pin") ? server.arg("pin") : String(""));
  supplied.trim();
  return supplied == config.admin_pin;
}

/**
 * @brief Require admin pin.
 * @return Result from requireAdminPin.
 */
inline bool requireAdminPin() {
  if (checkAdminPinValue()) return true;
  sendJsonErr(403, tr(STR_ERR_INVALID_PIN));
  return false;
}

/** @brief Write a buffer chunk to a TCP client with timeout and watchdog feeding. */
inline bool writeClientChunk(NetworkClient& client, const uint8_t* buf, size_t len, uint32_t timeoutMs = 2000UL) {
  size_t sent = 0;
  uint32_t t0 = millis();
  while (sent < len && client.connected()) {
    size_t w = client.write(buf + sent, len - sent);
    if (w > 0) {
      sent += w;
      httpTxBytes = httpTxBytes + static_cast<uint32_t>(w);
      t0 = millis();
    } else {
      if (millis() - t0 > timeoutMs) return false;
      feedCore1Watchdog();
      delay(2);
    }
  }
  return sent == len;
}

inline void streamFdToClient(int fd, size_t totalBytes, size_t interChunkDelayMs = 0,
                               bool btThrottle = false, bool holdAudioMutex = false,
                               size_t preReadBytes = 0) {
  NetworkClient client = server.client();
  client.setNoDelay(true);

  bool ok = true;
  size_t remaining = totalBytes;
  if (preReadBytes > 0) {
    ok = writeClientChunk(client, httpSlowBuf.rootChunk, preReadBytes, 2500UL);
    remaining = (totalBytes > preReadBytes) ? (totalBytes - preReadBytes) : 0;
    if (ok && remaining > 0 && btThrottle && isBtConnected && isBtAudioStarted) {
      delay(25);
    }
  }

  while (ok && remaining > 0 && client.connected()) {
    size_t toRead = (remaining > sizeof(httpSlowBuf.rootChunk)) ? sizeof(httpSlowBuf.rootChunk) : remaining;
    ssize_t n = 0;
    if (holdAudioMutex) {
      ScopedLock lk(audioMutex);
      n = ::read(fd, httpSlowBuf.rootChunk, toRead);
    } else {
      n = ::read(fd, httpSlowBuf.rootChunk, toRead);
    }
    if (n <= 0) break;

    size_t bytesRead = static_cast<size_t>(n);
    ok = writeClientChunk(client, httpSlowBuf.rootChunk, bytesRead, btThrottle ? 2500UL : 2000UL);
    if (!ok) break;
    remaining -= bytesRead;
    feedCore1Watchdog();

    if (remaining > 0) {
      if (btThrottle && isBtConnected && isBtAudioStarted) {
        delay(25);
      } else if (interChunkDelayMs > 0) {
        delay(interChunkDelayMs);
      } else if (btThrottle) {
        yield();
      }
    }
  }

  if (holdAudioMutex) {
    ScopedLock lk(audioMutex);
    ::close(fd);
  } else {
    ::close(fd);
  }
  if (!ok || remaining > 0) {
    client.stop();
  }
}
