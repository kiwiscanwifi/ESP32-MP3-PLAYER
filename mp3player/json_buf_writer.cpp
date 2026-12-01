/**
 * @file json_buf_writer.cpp
 * Project: ESP32-MP3-PLAYER
 * @brief Implementation of zero-allocation fixed-buffer JSON serializer.
 *
 * Dependencies: json_buf_writer.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Implemented fixed-buffer JSON escaping and field serialization.
 */
#include "json_buf_writer.h"

JsonBufWriter::JsonBufWriter(char* buf, size_t size)
    : out(buf), cap(size), pos(0), first(true), ok(buf != nullptr && size >= 4) {
  if (ok) {
    out[pos++] = '{';
  } else if (buf && size > 0) {
    buf[0] = '\0';
  }
}

bool JsonBufWriter::appendChar(char c) {
  if (!ok || pos + 2 >= cap) {
    ok = false;
    return false;
  }
  out[pos++] = c;
  return true;
}

bool JsonBufWriter::appendRaw(const char* s) {
  while (ok && s && *s) {
    if (!appendChar(*s++)) return false;
  }
  return ok;
}

bool JsonBufWriter::appendEscapedStr(const char* s) {
  if (!appendChar('"')) return false;
  while (ok && s && *s) {
    unsigned char c = static_cast<unsigned char>(*s++);
    if (c == '"') {
      if (!appendRaw("\\\"")) return false;
    } else if (c == '\\') {
      if (!appendRaw("\\\\")) return false;
    } else if (c == '\n') {
      if (!appendRaw("\\n")) return false;
    } else if (c == '\r') {
      if (!appendRaw("\\r")) return false;
    } else if (c == '\t') {
      if (!appendRaw("\\t")) return false;
    } else if (c < 0x20) {
      char u[7];
      snprintf(u, sizeof(u), "\\u%04x", static_cast<unsigned>(c));
      if (!appendRaw(u)) return false;
    } else {
      if (!appendChar(static_cast<char>(c))) return false;
    }
  }
  return appendChar('"');
}

bool JsonBufWriter::beginField(const char* k) {
  if (!first && !appendChar(',')) return false;
  if (!appendEscapedStr(k)) return false;
  return appendChar(':');
}

void JsonBufWriter::addStr(const char* k, const char* v) {
  if (!ok) return;
  size_t mark = pos;
  bool prevFirst = first;
  if (beginField(k) && appendEscapedStr(v ? v : "")) {
    first = false;
  } else {
    pos = mark;
    first = prevFirst;
    ok = false;
  }
}

void JsonBufWriter::addBool(const char* k, bool v) {
  if (!ok) return;
  size_t mark = pos;
  bool prevFirst = first;
  if (beginField(k) && appendRaw(v ? "true" : "false")) {
    first = false;
  } else {
    pos = mark;
    first = prevFirst;
    ok = false;
  }
}

void JsonBufWriter::addInt(const char* k, long v) {
  if (!ok) return;
  char num[24];
  snprintf(num, sizeof(num), "%ld", v);
  size_t mark = pos;
  bool prevFirst = first;
  if (beginField(k) && appendRaw(num)) {
    first = false;
  } else {
    pos = mark;
    first = prevFirst;
    ok = false;
  }
}

void JsonBufWriter::addUInt(const char* k, uint32_t v) {
  if (!ok) return;
  char num[24];
  snprintf(num, sizeof(num), "%lu", static_cast<unsigned long>(v));
  size_t mark = pos;
  bool prevFirst = first;
  if (beginField(k) && appendRaw(num)) {
    first = false;
  } else {
    pos = mark;
    first = prevFirst;
    ok = false;
  }
}

void JsonBufWriter::addFloat(const char* k, float v, int decimals) {
  if (!ok) return;
  char num[24];
  snprintf(num, sizeof(num), "%.*f", decimals, static_cast<double>(v));
  size_t mark = pos;
  bool prevFirst = first;
  if (beginField(k) && appendRaw(num)) {
    first = false;
  } else {
    pos = mark;
    first = prevFirst;
    ok = false;
  }
}

void JsonBufWriter::addRawJson(const char* k, const char* rawJson) {
  if (!ok) return;
  size_t mark = pos;
  bool prevFirst = first;
  if (beginField(k) && appendRaw(rawJson ? rawJson : "null")) {
    first = false;
  } else {
    pos = mark;
    first = prevFirst;
    ok = false;
  }
}

size_t JsonBufWriter::finish() {
  if (!out || cap < 3) {
    if (out && cap > 0) out[0] = '\0';
    return 0;
  }
  if (pos >= cap - 1) pos = cap - 2;
  out[pos++] = '}';
  out[pos] = '\0';
  return pos;
}
