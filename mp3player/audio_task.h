/**
 * @file audio_task.h
 * Project: ESP32-MP3-PLAYER
 * @brief Core 0 FreeRTOS audio playback task, command processor, and local/URL MP3 decode loops.
 *
 * Dependencies: Arduino.h, libhelix (MP3DecoderHelix), app_state.h, audio_pipeline.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Pinned Core 0 decode task, added stack watermark telemetry and PSRAM stream priming.
 */
#pragma once
#include <Arduino.h>

/** @brief Periodically log remaining Core 0 audio task stack high-water mark and free heap. */
void logAudioStackWatermark() {
  static uint32_t lastLogMs = 0;
  uint32_t nowMs = millis();
  if (nowMs - lastLogMs >= 15000) {
    lastLogMs = nowMs;
    UBaseType_t highWaterBytes = uxTaskGetStackHighWaterMark(NULL);
    Serial.printf("[AUDIO-TASK] Stack high-water remaining: %u bytes | Free heap: %u\n",
                  static_cast<unsigned int>(highWaterBytes),
                  ESP.getFreeHeap());
  }
}

/**
 * @brief Compute next track idx locked (caller must hold audioMutex).
 * @return Result from computeNextTrackIdxLocked.
 */
int computeNextTrackIdxLocked() {
  if (trackList.empty()) return 0;
  if (loopSingle) return currentIndex;
  if (shuffleMode && trackList.size() > 1) {
    int nextIdx = currentIndex;
    while (nextIdx == currentIndex) nextIdx = random(0, trackList.size());
    return nextIdx;
  }
  return currentIndex + 1;
}

/**
 * @brief Parse hhmm.
 * @param hhmm Parameter for parseHHMM.
 * @return Result from parseHHMM.
 */
int parseHHMM(const String& hhmm) {
  if (hhmm.length() < 5 || hhmm.charAt(2) != ':') return -1;
  int h = hhmm.substring(0, 2).toInt();
  int m = hhmm.substring(3, 5).toInt();
  if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

/**
 * @brief Is within quiet hours.
 * @param tmNow Parameter for isWithinQuietHours.
 * @param qh Parameter for isWithinQuietHours.
 * @return Result from isWithinQuietHours.
 */
bool isWithinQuietHours(const struct tm& tmNow, const QuietHoursConfig& qh) {
  if (!qh.enabled) return false;
  int sMin = parseHHMM(qh.start);
  int eMin = parseHHMM(qh.end);
  if (sMin < 0 || eMin < 0 || sMin == eMin) return false;

  int nowMin = tmNow.tm_hour * 60 + tmNow.tm_min;
  if (sMin < eMin) {
    if (nowMin < sMin || nowMin >= eMin) return false;
    return qh.days.empty() || (std::find(qh.days.begin(), qh.days.end(), tmNow.tm_wday) != qh.days.end());
  }
  if (nowMin >= sMin) {
    return qh.days.empty() || (std::find(qh.days.begin(), qh.days.end(), tmNow.tm_wday) != qh.days.end());
  }
  if (nowMin < eMin) {
    int prevDay = (tmNow.tm_wday + 6) % 7;
    return qh.days.empty() || (std::find(qh.days.begin(), qh.days.end(), prevDay) != qh.days.end());
  }
  return false;
}

/**
 * @brief Select playlist entry locked (caller must hold audioMutex).
 * @param plId Parameter for selectPlaylistEntryLocked.
 * @param itemIdx Parameter for selectPlaylistEntryLocked.
 * @param outTrackIdx Parameter for selectPlaylistEntryLocked.
 * @return Result from selectPlaylistEntryLocked.
 */
bool selectPlaylistEntryLocked(const String& plId, int itemIdx, int& outTrackIdx) {
  const CustomPlaylist* foundPl = nullptr;
  for (const auto& pl : customPlaylists) {
    if (pl.id == plId) {
      foundPl = &pl;
      break;
    }
  }
  if (!foundPl || foundPl->items.empty()) {
    activePlaylistMode = false;
    return false;
  }

  int count = static_cast<int>(foundPl->items.size());
  int idx = ((itemIdx % count) + count) % count;

  for (int attempt = 0; attempt < count; attempt++) {
    int candidate = (idx + attempt) % count;
    const PlaylistEntry& entry = foundPl->items[candidate];
    String targetFolder = entry.folder.length() > 0 ? entry.folder : "/";
    if (currentFolder != targetFolder) {
      currentFolder = targetFolder;
      scanFoldersLocked();
      scanTracksLocked();
    }
    for (size_t ti = 0; ti < trackList.size(); ti++) {
      if (trackList[ti] == entry.track) {
        activePlaylistMode = true;
        activePlaylistId   = plId;
        activePlaylistIdx  = candidate;
        outTrackIdx        = static_cast<int>(ti);
        return true;
      }
    }
  }
  activePlaylistMode = false;
  return false;
}

/**
 * @brief Advance track for eof locked (caller must hold audioMutex).
 * @return Result from advanceTrackForEofLocked.
 */
int advanceTrackForEofLocked() {
  if (activePlaylistMode) {
    for (const auto& pl : customPlaylists) {
      if (pl.id == activePlaylistId && !pl.items.empty()) {
        int nextPlIdx = activePlaylistIdx;
        if (!loopSingle) {
          if (shuffleMode && pl.items.size() > 1) {
            while (nextPlIdx == activePlaylistIdx) {
              nextPlIdx = random(0, static_cast<long>(pl.items.size()));
            }
          } else {
            nextPlIdx = (activePlaylistIdx + 1) % static_cast<int>(pl.items.size());
          }
        }
        int outTrackIdx = 0;
        if (selectPlaylistEntryLocked(activePlaylistId, nextPlIdx, outTrackIdx)) {
          return outTrackIdx;
        }
        break;
      }
    }
    activePlaylistMode = false;
  }
  return computeNextTrackIdxLocked();
}

// --- CORE 0 TASK: Dedicated Bluetooth & MP3 Decoding (Owns RTC_FAST_ATTR Helix decoder) ---
// Returns false if audioMutex was released/reacquired and the loop should skip decoding this tick
/**
 * @brief Process pending audio cmd locked (caller must hold audioMutex).
 * @param mp3ForceRefill Parameter for processPendingAudioCmdLocked.
 * @return Result from processPendingAudioCmdLocked.
 */
static bool processPendingAudioCmdLocked(bool& mp3ForceRefill) {
  AudioCommand cmd = pendingAudioCmd;
  if (cmd == AUDIO_CMD_STOP) {
    pendingAudioCmd = AUDIO_CMD_NONE;
    closeAudioOnCore0Locked(true);
    isPlaying = false;
    mp3ForceRefill = false;
    updateStatusLed();
  } else if (cmd == AUDIO_CMD_PLAY) {
    int target = pendingAudioIdx;
    pendingAudioCmd = AUDIO_CMD_NONE;
    mp3ForceRefill = false;
    if (!isAudioSinkReady()) {
      closeAudioOnCore0Locked(true);
      isPlaying = false;
      updateStatusLed();
    } else {
      if (currentPlayingPath.length() > 0 || isUrlStream) {
        closeAudioOnCore0Locked(false);
      }
      if (!mp3Dec && ESP.getMaxAllocHeap() < 13800) {
        xSemaphoreGive(audioMutex);
        vTaskDelay(pdMS_TO_TICKS(45));
        if (xSemaphoreTake(audioMutex, portMAX_DELAY) != pdTRUE) return false;
        if (pendingAudioCmd == AUDIO_CMD_STOP) {
          pendingAudioCmd = AUDIO_CMD_NONE;
          closeAudioOnCore0Locked(true);
          isPlaying = false;
          updateStatusLed();
          return false;
        } else if (pendingAudioCmd == AUDIO_CMD_PLAY) {
          target = pendingAudioIdx;
          pendingAudioCmd = AUDIO_CMD_NONE;
        }
      }
      openTrackOnCore0Locked(target);
    }
  } else if (cmd == AUDIO_CMD_PLAY_URL) {
    pendingAudioCmd = AUDIO_CMD_NONE;
    mp3ForceRefill = false;
    openUrlOnCore0Locked();
  } else if (cmd == AUDIO_CMD_SEEK) {
    int targetSec = pendingSeekSec;
    pendingAudioCmd = AUDIO_CMD_NONE;
    if (!isUrlStream && audioDecoderActive && mp3Dec && currentAudioFd >= 0 && currentAudioSize > currentTrackId3End) {
      uint32_t br = (currentTrackBitrate > 0) ? currentTrackBitrate : 128000U;
      size_t byteDelta = static_cast<size_t>((static_cast<uint64_t>(max(0, targetSec)) * br) / 8ULL);
      size_t maxOff = (currentAudioSize > 16) ? (currentAudioSize - 16) : currentTrackId3End;
      size_t targetOff = currentTrackId3End + byteDelta;
      if (targetOff < currentTrackId3End) targetOff = currentTrackId3End;
      if (targetOff > maxOff) targetOff = maxOff;
      if (::lseek(currentAudioFd, static_cast<off_t>(targetOff), SEEK_SET) >= 0) {
        if (mp3Dec) {
          MP3FreeDecoder(mp3Dec);
          mp3Dec = MP3InitDecoder();
        }
        currentAudioPos = targetOff;
        currentPosSec = static_cast<uint32_t>(max(0, targetSec));
        mp3BytesLeft = 0;
        mp3ReadPtr = mp3InBuf;
        mp3ForceRefill = true;
        pcmRingClear();
        resampleHasPrev = false;
        resamplePhase = 0;
      }
    }
  }
  return true;
}

enum Mp3DecodeOutcome {
  MP3_STEP_OK = 0,
  MP3_STEP_EOF
};

// Shared Helix MP3 sync + frame decode step for both URL streams and local files
static Mp3DecodeOutcome decodeOneMp3FrameLocked(bool eofReached, bool& mp3ForceRefill) {
  int offset = MP3FindSyncWord(mp3ReadPtr, mp3BytesLeft);
  if (offset < 0) {
    mp3BytesLeft = 0;
    mp3ReadPtr = mp3InBuf;
    return eofReached ? MP3_STEP_EOF : MP3_STEP_OK;
  }
  mp3ReadPtr += offset;
  mp3BytesLeft -= offset;
  int err = MP3Decode(mp3Dec, &mp3ReadPtr, &mp3BytesLeft, mp3PcmBuf, 0);
  if (err == ERR_MP3_NONE) {
    MP3FrameInfo fi = {};
    MP3GetLastFrameInfo(mp3Dec, &fi);
    if (fi.outputSamps > 0) {
      onMp3GranuleDecoded(&fi, mp3PcmBuf, fi.outputSamps, nullptr);
    }
  }
  if (err == ERR_MP3_INDATA_UNDERFLOW || err == ERR_MP3_MAINDATA_UNDERFLOW) {
    if (eofReached) return MP3_STEP_EOF;
    if (mp3BytesLeft >= static_cast<int>(MP3_IN_BUF_SIZE) - 16) {
      mp3ReadPtr += 2;
      mp3BytesLeft -= 2;
    } else {
      mp3ForceRefill = true;
    }
  } else if (err != ERR_MP3_NONE) {
    if (mp3BytesLeft > 0) {
      mp3ReadPtr++;
      mp3BytesLeft--;
    }
  }
  return MP3_STEP_OK;
}

// Returns false if waiting on stream priming or empty buffer (caller should yield 10ms)
/**
 * @brief Decode url stream step locked (caller must hold audioMutex).
 * @param mp3ForceRefill Parameter for decodeUrlStreamStepLocked.
 * @return Result from decodeUrlStreamStepLocked.
 */
static bool decodeUrlStreamStepLocked(bool& mp3ForceRefill) {
  bool clientConn = urlActiveClient && urlActiveClient->connected();
  int clientAvail = urlActiveClient ? urlActiveClient->available() : 0;

  if (psramStreamCap > 0 && urlActiveClient) {
    size_t pumped = psramStreamPumpFromClient(urlActiveClient, 4096);
    if (pumped > 0) {
      currentAudioPos += pumped;
      lastUrlDataMs = millis();
    }
    if (!psramStreamPrimed) {
      if (psramStreamAvailable() >= PSRAM_STREAM_PRIME_BYTES || !clientConn || (millis() - psramStreamOpenMs > 2500UL)) {
        psramStreamPrimed = true;
      } else {
        return false;
      }
    }
    if (mp3BytesLeft < 1536 || mp3ForceRefill) {
      if (mp3BytesLeft > 0 && mp3ReadPtr != mp3InBuf) {
        memmove(mp3InBuf, mp3ReadPtr, mp3BytesLeft);
      }
      mp3ReadPtr = mp3InBuf;
      if (MP3_IN_BUF_SIZE > static_cast<size_t>(mp3BytesLeft)) {
        size_t space = MP3_IN_BUF_SIZE - static_cast<size_t>(mp3BytesLeft);
        size_t got = psramStreamRead(mp3InBuf + mp3BytesLeft, space);
        mp3BytesLeft += static_cast<int>(got);
      }
      mp3ForceRefill = false;
    }
  } else {
    if (mp3BytesLeft < 1536 || mp3ForceRefill) {
      if (mp3BytesLeft > 0 && mp3ReadPtr != mp3InBuf) {
        memmove(mp3InBuf, mp3ReadPtr, mp3BytesLeft);
      }
      mp3ReadPtr = mp3InBuf;
      if (clientAvail > 0 && MP3_IN_BUF_SIZE > static_cast<size_t>(mp3BytesLeft)) {
        size_t space = MP3_IN_BUF_SIZE - static_cast<size_t>(mp3BytesLeft);
        size_t toRead = min(space, static_cast<size_t>(clientAvail));
        int n = urlActiveClient->read(mp3InBuf + mp3BytesLeft, toRead);
        if (n > 0) {
          mp3BytesLeft += n;
          currentAudioPos += static_cast<size_t>(n);
          lastUrlDataMs = millis();
        }
      }
      mp3ForceRefill = false;
    }
  }

  clientConn = urlActiveClient && urlActiveClient->connected();
  clientAvail = urlActiveClient ? urlActiveClient->available() : 0;
  bool streamDead = (psramStreamAvailable() == 0) &&
                    ((!clientConn && clientAvail == 0) || (millis() - lastUrlDataMs > 10000UL));
  if (mp3BytesLeft == 0) {
    if (streamDead) {
      closeAudioOnCore0Locked(false);
      isPlaying = false;
      updateStatusLed();
    } else {
      return false;
    }
  } else if (decodeOneMp3FrameLocked(streamDead, mp3ForceRefill) == MP3_STEP_EOF) {
    closeAudioOnCore0Locked(false);
    isPlaying = false;
    updateStatusLed();
  }
  return true;
}

/**
 * @brief Decode local file step locked (caller must hold audioMutex).
 * @param mp3ForceRefill Parameter for decodeLocalFileStepLocked.
 */
static void decodeLocalFileStepLocked(bool& mp3ForceRefill) {
  if ((mp3BytesLeft < 1536 || mp3ForceRefill) && currentAudioPos < currentAudioSize) {
    if (mp3BytesLeft > 0 && mp3ReadPtr != mp3InBuf) {
      memmove(mp3InBuf, mp3ReadPtr, mp3BytesLeft);
    }
    mp3ReadPtr = mp3InBuf;
    if (MP3_IN_BUF_SIZE > static_cast<size_t>(mp3BytesLeft)) {
      size_t toRead = MP3_IN_BUF_SIZE - static_cast<size_t>(mp3BytesLeft);
      ssize_t n = ::read(currentAudioFd, mp3InBuf + mp3BytesLeft, toRead);
      if (n > 0) {
        mp3BytesLeft += static_cast<int>(n);
        currentAudioPos += static_cast<size_t>(n);
      }
    }
    mp3ForceRefill = false;
  }

  if (mp3BytesLeft == 0 || decodeOneMp3FrameLocked(currentAudioPos >= currentAudioSize, mp3ForceRefill) == MP3_STEP_EOF) {
    pausedTrackPath = "";
    pausedFileOffset = 0;
    openTrackOnCore0Locked(advanceTrackForEofLocked());
  }
}

/**
 * @brief Audio task.
 * @param pvParameters Parameter for audioTask.
 */
void audioTask(void* pvParameters) {
  (void)pvParameters;
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  if (!mp3Dec) {
    mp3Dec = MP3InitDecoder();
    Serial.printf("[AUDIO] Pre-allocated Helix decoder=%d freeHeap=%u maxAlloc=%u\n",
                  mp3Dec ? 1 : 0, ESP.getFreeHeap(), ESP.getMaxAllocHeap());
  }
  if (config.play_on_boot && !trackList.empty()) {
    bool blockedByQuiet = false;
    time_t bootEpoch = time(nullptr);
    if (bootEpoch >= 1700000000) {
      struct tm bootTm;
      localtime_r(&bootEpoch, &bootTm);
      blockedByQuiet = isWithinQuietHours(bootTm, quietHours);
    }
    if (!blockedByQuiet) {
      initBluetoothStack();
      if (isAudioSinkReady()) {
        openTrackOnCore0Locked(currentIndex);
      } else {
        btPendingPlay = true;
        btPendingPlayIdx = currentIndex;
        lastWarningMsg = tr(STR_CONNECTING_BT);
        xSemaphoreGive(audioMutex);
        startPriorityConnectAsync();
        xSemaphoreTake(audioMutex, portMAX_DELAY);
      }
    }
  }
  updateStatusLed();
  xSemaphoreGive(audioMutex);

  bool mp3ForceRefill = false;
  uint32_t lastStreamLogMs = 0;

  for (;;) {
    logAudioStackWatermark();

    if (xSemaphoreTake(audioMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
      if (isPlaying && !isAudioSinkReady()) {
        Serial.println("[AUDIO] Audio sink unavailable â€â€ playback paused");
        closeAudioOnCore0Locked(true);
        isPlaying = false;
        isAlarming = false;
        isFading = false;
        lastWarningMsg = tr(STR_PAUSED_AUDIO_DISC);
        mp3ForceRefill = false;
        pendingAudioCmd = AUDIO_CMD_NONE;
        updateStatusLed();
      }

      if (!processPendingAudioCmdLocked(mp3ForceRefill)) {
        xSemaphoreGive(audioMutex);
        continue;
      }

      bool needLog = false;
      uint32_t snapWritten = 0, snapSent = 0, snapUnderruns = 0, snapUnderrunB = 0, snapGap = 0, snapMinAvail = 0;

      if (isPlaying && isAudioSinkReady() && !isUploading && audioDecoderActive && mp3Dec && (currentAudioFd >= 0 || isUrlStream)) {
        if (isUrlStream) {
          if (!decodeUrlStreamStepLocked(mp3ForceRefill)) {
            xSemaphoreGive(audioMutex);
            vTaskDelay(pdMS_TO_TICKS(10));
            continue;
          }
        } else {
          decodeLocalFileStepLocked(mp3ForceRefill);
        }

        uint32_t nowMs = millis();
        if (nowMs - lastStreamLogMs >= 10000) {
          lastStreamLogMs = nowMs;
          needLog = true;
          snapWritten = pcmBytesWritten;
          snapSent = pcmBytesSentToBt;
          snapUnderruns = pcmUnderrunCalls;
          snapUnderrunB = pcmUnderrunBytes;
          snapGap = btCbMaxGapMs;
          snapMinAvail = pcmRingMinAvail;
        }
      }
      xSemaphoreGive(audioMutex);

      if (needLog) {
        Serial.printf("[AUDIO-STREAM] written=%lu sent=%lu underruns=%lu underrunB=%lu cbMaxGap=%lu ringMin=%lu audioStarted=%d free=%u maxAlloc=%u stackMin=%u\n",
                      static_cast<unsigned long>(snapWritten),
                      static_cast<unsigned long>(snapSent),
                      static_cast<unsigned long>(snapUnderruns),
                      static_cast<unsigned long>(snapUnderrunB),
                      static_cast<unsigned long>(snapGap),
                      static_cast<unsigned long>(snapMinAvail),
                      isBtAudioStarted ? 1 : 0,
                      ESP.getFreeHeap(),
                      ESP.getMaxAllocHeap(),
                      static_cast<unsigned int>(uxTaskGetStackHighWaterMark(NULL)));
      }
    }

    static uint32_t decodeYieldCounter = 0;
    if (isPlaying && !isUploading && isAudioSinkReady()) {
      if (pcmRingFree() < 2304 || ((++decodeYieldCounter & 7U) == 0)) {
        ulTaskNotifyTake(pdTRUE, 1);
      }
    } else {
      decodeYieldCounter = 0;
      ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(20));
    }
  }
}

// --- Play Request Gated by Bluetooth Connection (Triggers Reconnect if Disconnected) ---
/**
 * @brief Request play or reconnect.
 * @param idx Parameter for requestPlayOrReconnect.
 * @param useNext Parameter for requestPlayOrReconnect.
 */
void requestPlayOrReconnect(int idx, bool useNext = false) {
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  isAlarming = false;
  isFading   = false;
  if (trackList.empty()) {
    btPendingPlay = false;
    stopPlaybackLocked();
    xSemaphoreGive(audioMutex);
    return;
  }

  int targetIdx = idx;
  if (useNext) {
    if (loopSingle) {
      targetIdx = currentIndex;
    } else if (shuffleMode && trackList.size() > 1) {
      targetIdx = currentIndex;
      while (targetIdx == currentIndex) targetIdx = random(0, trackList.size());
    } else {
      targetIdx = currentIndex + 1;
    }
  }
  if (targetIdx < 0) targetIdx = static_cast<int>(trackList.size()) - 1;
  if (targetIdx >= static_cast<int>(trackList.size())) targetIdx = 0;

  String expectedPath = getTrackFullPath(currentFolder, trackList[targetIdx]);
  if (expectedPath != pausedTrackPath) {
    pausedTrackPath = "";
    pausedFileOffset = 0;
  }
  currentIndex = targetIdx;

  if (isAudioSinkReady()) {
    btPendingPlay = false;
    lastWarningMsg = "";
    playTrackLocked(targetIdx);
    xSemaphoreGive(audioMutex);
    return;
  }

  isPlaying = false;
  btPendingPlay = true;
  btPendingPlayIdx = targetIdx;
  lastWarningMsg = tr(STR_CONNECTING_BT);
  updateStatusLed();
  xSemaphoreGive(audioMutex);

  if (!startPriorityConnectAsync()) {
    ScopedLock lk(audioMutex);
    btPendingPlay = false;
    lastWarningMsg = tr(STR_NO_BT_SPEAKER);
    updateStatusLed();
    flashLedNonBlocking(LED_RED, 600);
  }
}
