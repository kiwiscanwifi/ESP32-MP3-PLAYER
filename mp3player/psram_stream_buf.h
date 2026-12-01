/**
 * @file psram_stream_buf.h
 * Project: ESP32-MP3-PLAYER
 * @brief Lock-free 512 KB PSRAM ring buffer for HTTP/HTTPS audio stream pre-buffering.
 *
 * Dependencies: Arduino.h, Client.h, ESP32 PSRAM allocator (ps_malloc).
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added 512 KB PSRAM stream ring buffer with zero-copy psramStreamPumpFromClient().
 */
#pragma once
#include <Arduino.h>
#include <Client.h>

static constexpr size_t PSRAM_STREAM_BUF_SIZE    = 524288; // 512 KB (~32s @ 128 kbps MP3)
static constexpr size_t PSRAM_STREAM_PRIME_BYTES = 32768;  // 32 KB initial prime

static uint8_t* psramStreamBuf         = nullptr;
static size_t psramStreamCap           = 0;
static volatile uint32_t psramStreamHead = 0;
static volatile uint32_t psramStreamTail = 0;
static volatile bool psramStreamPrimed   = false;
static uint32_t psramStreamOpenMs        = 0;

/** @brief Allocate the 512 KB stream pre-buffer in PSRAM if available. */
inline void initPsramStreamBuffer() {
  if (psramStreamBuf) return;
  if (!psramFound()) {
    Serial.println("[PSRAM] No PSRAM active; URL streams will use direct DRAM read-ahead");
    return;
  }
  psramStreamBuf = static_cast<uint8_t*>(ps_malloc(PSRAM_STREAM_BUF_SIZE));
  if (psramStreamBuf) {
    psramStreamCap = PSRAM_STREAM_BUF_SIZE;
    Serial.printf("[PSRAM] Allocated %u KB stream pre-buffer (free PSRAM: %u B)\n",
                  static_cast<unsigned int>(psramStreamCap / 1024U),
                  static_cast<unsigned int>(ESP.getFreePsram()));
  } else {
    psramStreamCap = 0;
    Serial.println("[PSRAM] ps_malloc failed for 512 KB stream pre-buffer");
  }
}

/**
 * @brief Psram stream clear.
 */
inline void psramStreamClear() {
  psramStreamHead   = 0;
  psramStreamTail   = 0;
  psramStreamPrimed = false;
  psramStreamOpenMs = millis();
}

/**
 * @brief Psram stream available.
 * @return Result from psramStreamAvailable.
 */
inline size_t psramStreamAvailable() {
  if (psramStreamCap == 0) return 0;
  uint32_t h = psramStreamHead;
  uint32_t t = psramStreamTail;
  return (h >= t) ? (h - t) : (psramStreamCap - t + h);
}

/**
 * @brief Psram stream free.
 * @return Result from psramStreamFree.
 */
inline size_t psramStreamFree() {
  if (psramStreamCap == 0) return 0;
  size_t avail = psramStreamAvailable();
  size_t maxUsed = psramStreamCap - 4U;
  return (avail < maxUsed) ? (maxUsed - avail) : 0;
}

/**
 * @brief Psram stream write.
 * @param data Parameter for psramStreamWrite.
 * @param len Parameter for psramStreamWrite.
 * @return Result from psramStreamWrite.
 */
inline size_t psramStreamWrite(const uint8_t* data, size_t len) {
  if (!psramStreamBuf || psramStreamCap == 0 || !data || len == 0) return 0;
  size_t freeB = psramStreamFree();
  size_t toWrite = min(len, freeB);
  if (toWrite == 0) return 0;

  uint32_t h = psramStreamHead;
  size_t first = min(toWrite, psramStreamCap - static_cast<size_t>(h));
  memcpy(psramStreamBuf + h, data, first);
  if (toWrite > first) {
    memcpy(psramStreamBuf, data + first, toWrite - first);
  }
  psramStreamHead = (h + toWrite) % psramStreamCap;
  return toWrite;
}

/**
 * @brief Psram stream read.
 * @param dst Parameter for psramStreamRead.
 * @param maxLen Parameter for psramStreamRead.
 * @return Result from psramStreamRead.
 */
inline size_t psramStreamRead(uint8_t* dst, size_t maxLen) {
  if (!psramStreamBuf || psramStreamCap == 0 || !dst || maxLen == 0) return 0;
  size_t avail = psramStreamAvailable();
  size_t toRead = min(maxLen, avail);
  if (toRead == 0) return 0;

  uint32_t t = psramStreamTail;
  size_t first = min(toRead, psramStreamCap - static_cast<size_t>(t));
  memcpy(dst, psramStreamBuf + t, first);
  if (toRead > first) {
    memcpy(dst + first, psramStreamBuf, toRead - first);
  }
  psramStreamTail = (t + toRead) % psramStreamCap;
  return toRead;
}

/**
 * @brief Psram stream pump from client.
 * @param cli Parameter for psramStreamPumpFromClient.
 * @param maxBytesPerCall Parameter for psramStreamPumpFromClient.
 * @return Result from psramStreamPumpFromClient.
 */
inline size_t psramStreamPumpFromClient(Client* cli, size_t maxBytesPerCall = 4096) {
  if (!cli || !psramStreamBuf || psramStreamCap == 0) return 0;
  size_t totalPumped = 0;

  while (totalPumped < maxBytesPerCall) {
    size_t freeB = psramStreamFree();
    if (freeB < 256) break;
    int avail = cli->available();
    if (avail <= 0) break;
    uint32_t h = psramStreamHead;
    size_t contiguous = min(freeB, psramStreamCap - static_cast<size_t>(h));
    size_t toRead = min(contiguous, min(static_cast<size_t>(avail), maxBytesPerCall - totalPumped));
    if (toRead == 0) break;
    int n = cli->read(psramStreamBuf + h, toRead);
    if (n <= 0) break;
    psramStreamHead = (h + static_cast<uint32_t>(n)) % psramStreamCap;
    totalPumped += static_cast<size_t>(n);
  }
  return totalPumped;
}
