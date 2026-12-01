/**
 * @file json_buf_writer.h
 * Project: ESP32-MP3-PLAYER
 * @brief Zero-allocation fixed-buffer JSON serializer for low-DRAM telemetry responses.
 *
 * Dependencies: Arduino.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Split zero-allocation JSON writer interface from json_buf_writer.cpp.
 */
#pragma once
#include <Arduino.h>

/**
 * @brief Lightweight streaming JSON object writer targeting a caller-provided char buffer.
 */
struct JsonBufWriter {
  char* out;
  size_t cap;
  size_t pos;
  bool first;
  bool ok;

  /**
   * @brief Initialize writer and emit opening '{'.
   * @param buf Destination character buffer.
   * @param size Total capacity of buf in bytes.
   */
  JsonBufWriter(char* buf, size_t size);

  /** @brief Append a single character if capacity remains. */
  bool appendChar(char c);
  /** @brief Append a null-terminated raw string if capacity remains. */
  bool appendRaw(const char* s);
  /** @brief Append a JSON-escaped string (without outer quotes). */
  bool appendEscapedStr(const char* s);
  /** @brief Emit comma separator if needed and write `"key":`. */
  bool beginField(const char* k);
  /** @brief Add a string key-value pair. */
  void addStr(const char* k, const char* v);
  /** @brief Add a boolean key-value pair. */
  void addBool(const char* k, bool v);
  /** @brief Add a signed integer key-value pair. */
  void addInt(const char* k, long v);
  /** @brief Add an unsigned 32-bit integer key-value pair. */
  void addUInt(const char* k, uint32_t v);
  /** @brief Add a floating-point key-value pair. */
  void addFloat(const char* k, float v, int decimals = 1);
  /** @brief Add a pre-serialized raw JSON value under key k. */
  void addRawJson(const char* k, const char* rawJson);
  /** @brief Close the JSON object with '}' and return total written byte count (0 on overflow). */
  size_t finish();
};
