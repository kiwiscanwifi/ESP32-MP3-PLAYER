/**
 * @file diag_logger.h
 * Project: ESP32-MP3-PLAYER
 * @brief MicroSD and LittleFS diagnostic log writer with automatic size rotation and SD card stats.
 *
 * Dependencies: Arduino.h, SD.h, LittleFS.h, SPI.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added SD-first /logs/<cat>.log rotation with 16 KB LittleFS fallback.
 */
#pragma once
#include <Arduino.h>
#include <SD.h>
#include <LittleFS.h>
#include <SPI.h>

/** @brief Refresh SD card capacity, used bytes, and card type string under spiMutex. */
void refreshSdStatsLocked() {
#if HAS_SD_CARD
  if (!sdMounted) {
    sdTotalBytes = 0;
    sdUsedBytes = 0;
    sdCardTypeStr = "";
    return;
  }
  ScopedLock lk(spiMutex);
  uint8_t cardType = SD.cardType();
  if (cardType == CARD_NONE) {
    sdMounted = false;
    sdTotalBytes = 0;
    sdUsedBytes = 0;
    sdCardTypeStr = "";
  } else {
    sdTotalBytes = SD.totalBytes();
    sdUsedBytes = SD.usedBytes();
    if (cardType == CARD_MMC) sdCardTypeStr = "MMC";
    else if (cardType == CARD_SD) sdCardTypeStr = "SDSC";
    else if (cardType == CARD_SDHC) sdCardTypeStr = "SDHC";
    else sdCardTypeStr = "SD";
  }
#else
  sdMounted = false;
  sdTotalBytes = 0;
  sdUsedBytes = 0;
  sdCardTypeStr = "";
#endif
}

/**
 * @brief Init sd storage.
 */
void initSdStorage() {
#if HAS_SD_CARD
  {
    ScopedLock lk(spiMutex);
    SPI.begin(SPI_SCK_PIN, SPI_MISO_PIN, SPI_MOSI_PIN);
    sdMounted = SD.begin(SD_CS_PIN, SPI);
    if (sdMounted) {
      if (!SD.exists(AppPaths::DIR_LOGS)) SD.mkdir(AppPaths::DIR_LOGS);
    }
  }
  refreshSdStatsLocked();
  Serial.printf("[SD] mounted=%d type=%s total=%llu MB\n",
                sdMounted ? 1 : 0, sdCardTypeStr.c_str(),
                static_cast<unsigned long long>(sdTotalBytes / (1024ULL * 1024ULL)));
#else
  sdMounted = false;
#endif
}

/**
 * @brief Log level rank.
 * @param lvl Parameter for logLevelRank.
 * @return Result from logLevelRank.
 */
int logLevelRank(const String& lvl) {
  if (lvl == "debug") return 3;
  if (lvl == "info")  return 2;
  if (lvl == "warn")  return 1;
  return 0; // "none"
}

/**
 * @brief Should log event locked (caller must hold audioMutex).
 * @param category Parameter for shouldLogEventLocked.
 * @param level Parameter for shouldLogEventLocked.
 * @return Result from shouldLogEventLocked.
 */
bool shouldLogEventLocked(const char* category, const char* level) {
  if (!config.logging_enabled) return false;
  int msgRank = logLevelRank(String(level));
  if (msgRank == 0) return true; // errors/critical always pass if logging_enabled
  String cfgLvl = config.log_lvl_system;
  if (strcmp(category, "hardware") == 0) cfgLvl = config.log_lvl_hardware;
  else if (strcmp(category, "startup") == 0) cfgLvl = config.log_lvl_startup;
  else if (strcmp(category, "playback") == 0) cfgLvl = config.log_lvl_playback;
  return msgRank <= logLevelRank(cfgLvl);
}

/**
 * @brief Rotate log file if needed.
 * @param fsObj Parameter for rotateLogFileIfNeeded.
 * @param path Parameter for rotateLogFileIfNeeded.
 * @param maxBytes Parameter for rotateLogFileIfNeeded.
 */
void rotateLogFileIfNeeded(fs::FS& fsObj, const char* path, size_t maxBytes) {
  File f = fsObj.open(path, "r");
  if (!f) return;
  size_t sz = f.size();
  if (sz < maxBytes) {
    f.close();
    return;
  }
  size_t keepBytes = maxBytes / 2;
  if (sz > keepBytes) f.seek(sz - keepBytes);
  String tailBuf;
  tailBuf.reserve(keepBytes + 16);
  while (f.available()) {
    char c = static_cast<char>(f.read());
    tailBuf += c;
  }
  f.close();
  int firstNl = tailBuf.indexOf('\n');
  if (firstNl >= 0 && firstNl + 1 < (int)tailBuf.length()) {
    tailBuf = tailBuf.substring(firstNl + 1);
  }
  File wf = fsObj.open(path, "w");
  if (wf) {
    wf.print(tailBuf);
    wf.close();
  }
}

/**
 * @brief Diag log.
 * @param category Parameter for diagLog.
 * @param level Parameter for diagLog.
 * @param msg Parameter for diagLog.
 */
void diagLog(const char* category, const char* level, const char* msg) {
  if (!category || !level || !msg) return;
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  bool allow = shouldLogEventLocked(category, level);
  xSemaphoreGive(audioMutex);
  if (!allow) return;

  char tsBuf[28] = "0000-00-00 00:00:00";
  struct tm tmNow;
  if (getLocalTime(&tmNow, 2)) {
    strftime(tsBuf, sizeof(tsBuf), "%Y-%m-%d %H:%M:%S", &tmNow);
  } else {
    snprintf(tsBuf, sizeof(tsBuf), "up+%lus", static_cast<unsigned long>(millis() / 1000UL));
  }

  String line = String("[") + tsBuf + "] [" + level + "] [" + category + "] " + msg + "\n";

  char logPathBuf[32];
  snprintf(logPathBuf, sizeof(logPathBuf), AppPaths::LOG_PATH_FMT, category);
  if (sdMounted) {
    if (spiMutex) xSemaphoreTake(spiMutex, portMAX_DELAY);
    rotateLogFileIfNeeded(SD, logPathBuf, 131072); // 128 KB per SD log file
    File f = SD.open(logPathBuf, FILE_APPEND);
    if (f) {
      f.print(line);
      f.close();
    }
    if (spiMutex) xSemaphoreGive(spiMutex);
  } else {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (!LittleFS.exists(AppPaths::DIR_LOGS)) LittleFS.mkdir(AppPaths::DIR_LOGS);
    rotateLogFileIfNeeded(LittleFS, logPathBuf, 16384); // Strict 16 KB cap per internal log
    File f = LittleFS.open(logPathBuf, "a");
    if (f) {
      f.print(line);
      f.close();
    }
    xSemaphoreGive(audioMutex);
  }
}

/**
 * @brief Read log tail lines.
 * @param fsObj Parameter for readLogTailLines.
 * @param path Parameter for readLogTailLines.
 * @param maxLines Parameter for readLogTailLines.
 * @param outLines Parameter for readLogTailLines.
 * @param outSizeBytes Parameter for readLogTailLines.
 */
void readLogTailLines(fs::FS& fsObj, const char* path, int maxLines, std::vector<String>& outLines, size_t& outSizeBytes) {
  File f = fsObj.open(path, "r");
  if (!f) return;
  size_t sz = f.size();
  outSizeBytes += sz;
  const size_t maxReadBytes = 24576;
  if (sz > maxReadBytes) {
    f.seek(sz - maxReadBytes);
    while (f.available() && f.read() != '\n') {}
  }
  while (f.available()) {
    String line = f.readStringUntil('\n');
    line.trim();
    if (line.length() > 0) {
      outLines.push_back(line);
      if (static_cast<int>(outLines.size()) > maxLines * 2) {
        outLines.erase(outLines.begin(), outLines.begin() + (outLines.size() - maxLines));
      }
    }
  }
  f.close();
  if (static_cast<int>(outLines.size()) > maxLines) {
    outLines.erase(outLines.begin(), outLines.begin() + (outLines.size() - maxLines));
  }
}
