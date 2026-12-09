/**
 * @file audio_pipeline.h
 * Project: ESP32-MP3-PLAYER
 * @brief Core 0 MP3 decoding pipeline, SPSC PCM ring buffer, linear resampler, and HTTP/HTTPS stream opener.
 *
 * Dependencies: Arduino.h, libhelix (MP3DecoderHelix), board_config.h, app_state.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added lock-free SPSC PCM ring, linear resampler, HTTP/HTTPS stream opener, and decodeOneMp3FrameLocked().
 */
#pragma once
#include <Arduino.h>

/** @brief Return unread PCM byte count available in the lock-free SPSC ring buffer. */
inline uint32_t pcmRingAvailable() {
  uint32_t head = pcmRingHead;
  uint32_t tail = pcmRingTail;
  return (head >= tail) ? (head - tail) : (static_cast<uint32_t>(PCM_RING_SIZE) - tail + head);
}

/**
 * @brief Pcm ring free.
 * @return Result from pcmRingFree.
 */
inline uint32_t pcmRingFree() {
  uint32_t avail = pcmRingAvailable();
  constexpr uint32_t maxUsed = static_cast<uint32_t>(PCM_RING_SIZE - 4);
  return (avail < maxUsed) ? (maxUsed - avail) : 0;
}

/**
 * @brief Pcm ring clear.
 */
inline void pcmRingClear() {
  pcmRingTail = pcmRingHead;
  pcmPrimed = false;
  pcmMidTrackRecovery = false;
}

/**
 * @brief Apply bt coex state.
 */
void applyBtCoexState() {
#if HAS_CLASSIC_BT_A2DP
  if (isPlaying && isBtConnected && isBtAudioStarted && btPreferCoex) {
    esp_coex_status_bit_clear(ESP_COEX_ST_TYPE_BT, ESP_COEX_BT_ST_A2DP_PAUSED);
    esp_coex_status_bit_set(ESP_COEX_ST_TYPE_BT, ESP_COEX_BT_ST_A2DP_STREAMING);
  } else {
    esp_coex_status_bit_clear(ESP_COEX_ST_TYPE_BT, ESP_COEX_BT_ST_A2DP_STREAMING);
    esp_coex_status_bit_clear(ESP_COEX_ST_TYPE_BT, ESP_COEX_BT_ST_A2DP_PAUSED);
  }
  esp_coex_preference_set(btConnectActive ? ESP_COEX_PREFER_BT : ESP_COEX_PREFER_BALANCE);
#endif
}

// --- Native Bluedroid A2DP Data Callback (Core 0 BT task â€â€ MUST NEVER BLOCK OR LOCK MUTEX) ---
/**
 * @brief A2dp data callback.
 * @param data Parameter for a2dpDataCallback.
 * @param len Parameter for a2dpDataCallback.
 * @return Result from a2dpDataCallback.
 */
int32_t a2dpDataCallback(uint8_t* data, int32_t len) {
  if (len < 0) {
    pcmRingClear();
    return 0;
  }
  if (!data || len == 0) {
    return 0;
  }
  if (!isPlaying || !isBtConnected) {
    pcmPrimed = false;
    pcmMidTrackRecovery = false;
    btCbLastMs = 0;
    memset(data, 0, static_cast<size_t>(len));
    return len;
  }

  uint32_t head = pcmRingHead;
  __sync_synchronize();
  uint32_t tail = pcmRingTail;
  uint32_t avail = (head >= tail) ? (head - tail) : (static_cast<uint32_t>(PCM_RING_SIZE) - tail + head);
  size_t want = static_cast<size_t>(len);

  if (!pcmPrimed) {
    uint32_t primeNeed = pcmMidTrackRecovery ? 2048U : static_cast<uint32_t>(PCM_RING_SIZE / 2);
    if (avail >= primeNeed) {
      pcmPrimed = true;
      pcmMidTrackRecovery = false;
    } else {
      memset(data, 0, want);
      return len;
    }
  }

  uint32_t nowMs = millis();
  uint32_t prevMs = btCbLastMs;
  btCbLastMs = nowMs;
  if (prevMs != 0 && nowMs >= prevMs) {
    uint32_t gap = nowMs - prevMs;
    if (gap > btCbMaxGapMs) btCbMaxGapMs = gap;
  }
  if (avail < pcmRingMinAvail) pcmRingMinAvail = avail;

  size_t toCopy = (avail < want) ? static_cast<size_t>(avail) : want;
  toCopy &= ~static_cast<size_t>(3); // 4-byte stereo int16 frame boundary

  if (toCopy > 0) {
    size_t idx = static_cast<size_t>(tail);
    size_t first = min(toCopy, PCM_RING_SIZE - idx);
    memcpy(data, pcmRingBuf + idx, first);
    if (toCopy > first) {
      memcpy(data + first, pcmRingBuf, toCopy - first);
    }
    uint32_t nextTail = tail + static_cast<uint32_t>(toCopy);
    if (nextTail >= PCM_RING_SIZE) nextTail -= static_cast<uint32_t>(PCM_RING_SIZE);
    __sync_synchronize();
    pcmRingTail = nextTail;
    pcmBytesSentToBt = pcmBytesSentToBt + static_cast<uint32_t>(toCopy);
  }

  if (toCopy < want) {
    pcmUnderrunCalls = pcmUnderrunCalls + 1;
    pcmUnderrunBytes = pcmUnderrunBytes + static_cast<uint32_t>(want - toCopy);
    memset(data + toCopy, 0, want - toCopy);
    if (avail <= toCopy) {
      pcmPrimed = false;
      pcmMidTrackRecovery = true;
    }
  }
  return len;
}

/** @brief Push decoded PCM granule into lock-free SPSC ring (runs on Core 0 without audioMutex). */
void pushPcmBytesToRing(const uint8_t* src, size_t byteLen) {
  size_t offset = 0;
  uint32_t waitStart = millis();
  while (offset < byteLen && isPlaying && isBtConnected && !isUploading) {
    uint32_t freeSpace = pcmRingFree();
    freeSpace &= ~static_cast<uint32_t>(3);
    if (freeSpace == 0) {
      if (millis() - waitStart >= 300) {
        break;
      }
      vTaskDelay(1);
      continue;
    }

    size_t chunk = min(byteLen - offset, static_cast<size_t>(freeSpace)) & ~static_cast<size_t>(3);
    if (chunk == 0) {
      vTaskDelay(1);
      continue;
    }
    uint32_t head = pcmRingHead;
    size_t idx = static_cast<size_t>(head);
    size_t first = min(chunk, PCM_RING_SIZE - idx);
    memcpy(pcmRingBuf + idx, src + offset, first);
    if (chunk > first) {
      memcpy(pcmRingBuf, src + offset + first, chunk - first);
    }
    uint32_t nextHead = head + static_cast<uint32_t>(chunk);
    if (nextHead >= PCM_RING_SIZE) nextHead -= static_cast<uint32_t>(PCM_RING_SIZE);
    __sync_synchronize();
    pcmRingHead = nextHead;
    pcmBytesWritten = pcmBytesWritten + static_cast<uint32_t>(chunk);
    offset += chunk;
    waitStart = millis();
  }
}

/**
 * @brief Is audio sink ready.
 * @return Result from isAudioSinkReady.
 */
inline bool isAudioSinkReady() {
#if HAS_CLASSIC_BT_A2DP
  if (config.audio_output == "i2s" || config.audio_output == "es8388") return i2sOutputReady;
  if (config.audio_output == "auto") return isBtConnected || i2sOutputReady;
  return isBtConnected;
#else
  return i2sOutputReady;
#endif
}

/**
 * @brief Push pcm to active sink.
 * @param data Parameter for pushPcmToActiveSink.
 * @param len Parameter for pushPcmToActiveSink.
 */
inline void pushPcmToActiveSink(const uint8_t* data, size_t len) {
#if HAS_CLASSIC_BT_A2DP
  if (config.audio_output == "i2s" || config.audio_output == "es8388" ||
      (config.audio_output == "auto" && !isBtConnected && i2sOutputReady)) {
    i2sWritePcm(data, len);
    return;
  }
  pushPcmBytesToRing(data, len);
#else
  i2sWritePcm(data, len);
#endif
}

/**
 * @brief Push mp3 pcm to a2 dp.
 * @param info Parameter for pushMp3PcmToA2DP.
 * @param pcm Parameter for pushMp3PcmToA2DP.
 * @param nSamps Parameter for pushMp3PcmToA2DP.
 * @param volPercent Parameter for pushMp3PcmToA2DP.
 */
void pushMp3PcmToA2DP(const MP3FrameInfo &info, short *pcm, int nSamps, int volPercent) {
  size_t len = static_cast<size_t>(nSamps);
  if (!isPlaying || !isAudioSinkReady() || isUploading || len == 0) {
    return;
  }
  uint16_t pkL = 0, pkR = 0;
  for (size_t i = 0; i < len; i += 4) {
    uint16_t a = static_cast<uint16_t>(abs(pcm[i]));
    if (a > pkL) pkL = a;
    if (info.nChans == 2 && i + 1 < len) {
      uint16_t b = static_cast<uint16_t>(abs(pcm[i + 1]));
      if (b > pkR) pkR = b;
    } else {
      pkR = pkL;
    }
  }
  audioPeakL = pkL;
  audioPeakR = pkR;
  if (!loggedTrackFormat) {
    loggedTrackFormat = true;
    Serial.printf("[AUDIO] Track format: %d Hz, %d ch, %d bps%s\n",
                  info.samprate,
                  info.nChans,
                  info.bitsPerSample,
                  (info.samprate != 44100 && info.samprate > 0) ? " (resampling -> 44100 Hz)" : "");
  }

  int32_t scale = (constrain(volPercent, 0, 100) * 256) / 100;
  if (info.samprate == 44100 || info.samprate <= 0) {
    if (info.nChans == 2) {
      for (size_t i = 0; i < len; i++) {
        pcm[i] = static_cast<short>((static_cast<int32_t>(pcm[i]) * scale) >> 8);
      }
      pushPcmToActiveSink(reinterpret_cast<const uint8_t*>(pcm), len * sizeof(short));
    } else if (info.nChans == 1) {
      int16_t stereoBuf[256];
      size_t idx = 0;
      while (idx < len && isPlaying && isAudioSinkReady() && !isUploading) {
        size_t batch = min(static_cast<size_t>(128), len - idx);
        for (size_t i = 0; i < batch; i++) {
          short s = static_cast<short>((static_cast<int32_t>(pcm[idx + i]) * scale) >> 8);
          stereoBuf[i * 2]     = s;
          stereoBuf[i * 2 + 1] = s;
        }
        pushPcmToActiveSink(reinterpret_cast<const uint8_t*>(stereoBuf), batch * 4);
        idx += batch;
      }
    }
    return;
  }

  uint32_t inFrames = (info.nChans == 2) ? static_cast<uint32_t>(len / 2) : static_cast<uint32_t>(len);
  if (inFrames == 0) return;

  uint32_t step = static_cast<uint32_t>((static_cast<uint64_t>(info.samprate) << 16) / 44100ULL);
  bool stereoIn = (info.nChans == 2);
  auto getL = [&](uint32_t idx) -> int32_t {
    return stereoIn ? static_cast<int32_t>(pcm[idx * 2]) : static_cast<int32_t>(pcm[idx]);
  };
  auto getR = [&](uint32_t idx) -> int32_t {
    return stereoIn ? static_cast<int32_t>(pcm[idx * 2 + 1]) : static_cast<int32_t>(pcm[idx]);
  };

  if (!resampleHasPrev) {
    resamplePrevL = static_cast<int16_t>(getL(0));
    resamplePrevR = static_cast<int16_t>(getR(0));
    resampleHasPrev = true;
    resamplePhase = 0;
  }

  int16_t outBuf[256]; // 128 stereo frames (512 B)
  size_t outFrames = 0;

  while ((resamplePhase >> 16) < inFrames && isPlaying && isAudioSinkReady() && !isUploading) {
    uint32_t i = resamplePhase >> 16;
    uint32_t f = resamplePhase & 0xFFFFU;
    int32_t l0 = (i == 0) ? static_cast<int32_t>(resamplePrevL) : getL(i - 1);
    int32_t l1 = getL(i);
    int32_t r0 = (i == 0) ? static_cast<int32_t>(resamplePrevR) : getR(i - 1);
    int32_t r1 = getR(i);

    int32_t outL = l0 + (((l1 - l0) * static_cast<int32_t>(f)) >> 16);
    int32_t outR = r0 + (((r1 - r0) * static_cast<int32_t>(f)) >> 16);

    outBuf[outFrames * 2]     = static_cast<int16_t>((outL * scale) >> 8);
    outBuf[outFrames * 2 + 1] = static_cast<int16_t>((outR * scale) >> 8);
    if (++outFrames == 128) {
      pushPcmToActiveSink(reinterpret_cast<const uint8_t*>(outBuf), outFrames * 4);
      outFrames = 0;
    }
    resamplePhase += step;
  }

  if (outFrames > 0) {
    pushPcmToActiveSink(reinterpret_cast<const uint8_t*>(outBuf), outFrames * 4);
  }

  resamplePrevL = static_cast<int16_t>(getL(inFrames - 1));
  resamplePrevR = static_cast<int16_t>(getR(inFrames - 1));
  if ((resamplePhase >> 16) >= inFrames) {
    resamplePhase -= (inFrames << 16);
  } else {
    resamplePhase = 0;
  }
}

/**
 * @brief On mp3 granule decoded.
 * @param fi Parameter for onMp3GranuleDecoded.
 * @param pcmBuf Parameter for onMp3GranuleDecoded.
 * @param nSamps Parameter for onMp3GranuleDecoded.
 * @param userCtx Parameter for onMp3GranuleDecoded.
 */
void onMp3GranuleDecoded(const MP3FrameInfo *fi, short *pcmBuf, int nSamps, void *userCtx) {
  (void)userCtx;
  if (fi && fi->bitrate > 0 && currentTrackBitrate == 0) {
    currentTrackBitrate = static_cast<uint32_t>(fi->bitrate);
    if (!isUrlStream && currentAudioSize > currentTrackId3End) {
      currentDurationSec = static_cast<uint32_t>((static_cast<uint64_t>(currentAudioSize - currentTrackId3End) * 8ULL) / currentTrackBitrate);
    }
  }
  if (!isUrlStream && currentTrackBitrate > 0) {
    size_t consumed = (currentAudioPos > static_cast<size_t>(mp3BytesLeft))
                        ? (currentAudioPos - static_cast<size_t>(mp3BytesLeft))
                        : currentAudioPos;
    size_t audioBytes = (consumed > currentTrackId3End) ? (consumed - currentTrackId3End) : 0;
    currentPosSec = static_cast<uint32_t>((static_cast<uint64_t>(audioBytes) * 8ULL) / currentTrackBitrate);
  } else if (isUrlStream && currentTrackBitrate > 0) {
    size_t consumed = (currentAudioPos > static_cast<size_t>(mp3BytesLeft))
                        ? (currentAudioPos - static_cast<size_t>(mp3BytesLeft))
                        : currentAudioPos;
    currentPosSec = static_cast<uint32_t>((static_cast<uint64_t>(consumed) * 8ULL) / currentTrackBitrate);
  }
  int volSnap = isMuted ? 0 : static_cast<int>(currentVolume);
  bool playSnap = isPlaying && !isUploading && isAudioSinkReady();
  xSemaphoreGive(audioMutex);
  if (playSnap && fi && pcmBuf && nSamps > 0) {
    pushMp3PcmToA2DP(*fi, pcmBuf, nSamps, volSnap);
  }
  xSemaphoreTake(audioMutex, portMAX_DELAY);
}

// Close POSIX fd / URL client & free Helix decoder + dynamic DRAM buffers on Core 0 (Caller holds audioMutex)
/**
 * @brief Close audio on core0 locked (caller must hold audioMutex).
 * @param saveResumePos Parameter for closeAudioOnCore0Locked.
 */
void closeAudioOnCore0Locked(bool saveResumePos = false) {
  if (saveResumePos && !isUrlStream && currentAudioFd >= 0 && currentPlayingPath.length() > 0) {
    size_t unreadPos = (currentAudioPos > static_cast<size_t>(mp3BytesLeft))
                         ? (currentAudioPos - static_cast<size_t>(mp3BytesLeft))
                         : currentAudioPos;
    pausedTrackPath = currentPlayingPath;
    pausedFileOffset = unreadPos;
  } else if (!saveResumePos) {
    pausedTrackPath = "";
    pausedFileOffset = 0;
  }
  if (currentAudioFd >= 0) {
    ::close(currentAudioFd);
    currentAudioFd = -1;
  }
  closeUrlStreamClient();
  psramStreamClear();
  isUrlStream = false;
  currentStreamUrl = "";
  currentStreamType = "";
  currentStreamId = "";
  currentStreamTitle = "";
  currentAudioSize = 0;
  currentAudioPos = 0;
  if (!saveResumePos) {
    currentTrackId3End = 0;
    currentTrackBitrate = 0;
    currentPosSec = 0;
    currentDurationSec = 0;
  }
  pcmRingClear();
  mp3BytesLeft = 0;
  mp3ReadPtr = nullptr;
  resamplePhase = 0;
  resamplePrevL = 0;
  resamplePrevR = 0;
  resampleHasPrev = false;
  audioDecoderActive = false;
  currentPlayingPath = "";
  loggedTrackFormat = false;
  applyBtCoexState();
}

// Open track via POSIX unbuffered fd & initialize Helix decoder on Core 0
/**
 * @brief Open track on core0 locked (caller must hold audioMutex).
 * @param idx Parameter for openTrackOnCore0Locked.
 */
void openTrackOnCore0Locked(int idx) {
  bool resumeSameTrack = false;
  size_t resumeOffset = 0;
  if (!trackList.empty() && idx >= 0 && idx < static_cast<int>(trackList.size())) {
    String candidatePath = getTrackFullPath(currentFolder, trackList[idx]);
    if (candidatePath == pausedTrackPath && pausedFileOffset > 0) {
      resumeSameTrack = true;
      resumeOffset = pausedFileOffset;
    }
  }

  if (!isAudioSinkReady()) {
    closeAudioOnCore0Locked(false);
    isPlaying = false;
    updateStatusLed();
    return;
  }

  if (trackList.empty()) {
    closeAudioOnCore0Locked(false);
    isPlaying = false;
    updateStatusLed();
    return;
  }
  if (idx < 0) idx = static_cast<int>(trackList.size()) - 1;
  if (idx >= static_cast<int>(trackList.size())) idx = 0;
  currentIndex = idx;

  String fullPath = getTrackFullPath(currentFolder, trackList[currentIndex]);

  // Gapless same-track loop fast path: rewind fd without freeing Helix or clearing PCM ring
  if (!resumeSameTrack && !isUrlStream && audioDecoderActive && mp3Dec && currentAudioFd >= 0 && fullPath == currentPlayingPath) {
    if (::lseek(currentAudioFd, 0, SEEK_SET) >= 0) {
      currentAudioPos = 0;
      currentTrackId3End = 0;
      currentPosSec = 0;
      uint8_t hdr[10];
      ssize_t r = ::read(currentAudioFd, hdr, sizeof(hdr));
      if (r == 10 && hdr[0] == 'I' && hdr[1] == 'D' && hdr[2] == '3') {
        size_t id3Len = ((static_cast<size_t>(hdr[6]) & 0x7F) << 21) |
                        ((static_cast<size_t>(hdr[7]) & 0x7F) << 14) |
                        ((static_cast<size_t>(hdr[8]) & 0x7F) << 7) |
                        (static_cast<size_t>(hdr[9]) & 0x7F);
        if (10 + id3Len < currentAudioSize) {
          ::lseek(currentAudioFd, static_cast<off_t>(10 + id3Len), SEEK_SET);
          currentAudioPos = 10 + id3Len;
          currentTrackId3End = 10 + id3Len;
        } else {
          ::lseek(currentAudioFd, 0, SEEK_SET);
        }
      } else {
        ::lseek(currentAudioFd, 0, SEEK_SET);
      }
      mp3BytesLeft = 0;
      mp3ReadPtr = mp3InBuf;
      isPlaying = true;
      applyBtCoexState();
      updateStatusLed();
      return;
    }
  }

  closeAudioOnCore0Locked(false);

  if (mp3Dec) {
    MP3FreeDecoder(mp3Dec);
    mp3Dec = nullptr;
  }
  {
    if (ESP.getFreeHeap() < 16500 || ESP.getMaxAllocHeap() < 8900) {
      Serial.printf("[AUDIO] Low heap for MP3 decoder: free=%u maxAlloc=%u\n",
                    ESP.getFreeHeap(), ESP.getMaxAllocHeap());
      lastWarningMsg = tr(STR_LOW_MEM_MP3);
      isPlaying = false;
      updateStatusLed();
      return;
    }

    mp3Dec = MP3InitDecoder();
    if (!mp3Dec) {
      Serial.println("[AUDIO] MP3InitDecoder() failed");
      lastWarningMsg = tr(STR_MP3_INIT_FAIL);
      isPlaying = false;
      updateStatusLed();
      return;
    }
  }

  String vfsPath = toVfsPath(fullPath);
  currentAudioFd = ::open(vfsPath.c_str(), O_RDONLY);
  if (currentAudioFd < 0) {
    closeAudioOnCore0Locked(false);
    Serial.printf("[AUDIO] Failed to open MP3 file: %s (errno=%d)\n", vfsPath.c_str(), errno);
    lastWarningMsg = tr(STR_OPEN_AUDIO_FAIL);
    isPlaying = false;
    updateStatusLed();
    return;
  }

  struct stat st = {};
  if (::fstat(currentAudioFd, &st) == 0 && st.st_size > 0) {
    currentAudioSize = static_cast<size_t>(st.st_size);
  } else {
    currentAudioSize = 0;
  }
  currentAudioPos = 0;
  currentTrackId3End = 0;
  currentTrackBitrate = 0;
  currentPosSec = 0;
  currentDurationSec = 0;

  uint8_t hdr[10];
  ssize_t r = ::read(currentAudioFd, hdr, sizeof(hdr));
  if (r == 10 && hdr[0] == 'I' && hdr[1] == 'D' && hdr[2] == '3') {
    size_t id3Len = ((static_cast<size_t>(hdr[6]) & 0x7F) << 21) |
                    ((static_cast<size_t>(hdr[7]) & 0x7F) << 14) |
                    ((static_cast<size_t>(hdr[8]) & 0x7F) << 7) |
                    (static_cast<size_t>(hdr[9]) & 0x7F);
    if (10 + id3Len < currentAudioSize) {
      currentTrackId3End = 10 + id3Len;
    }
  }

  if (resumeSameTrack && resumeOffset < currentAudioSize) {
    if (::lseek(currentAudioFd, static_cast<off_t>(resumeOffset), SEEK_SET) >= 0) {
      currentAudioPos = resumeOffset;
      Serial.printf("[AUDIO] Resuming %s at offset %u\n", fullPath.c_str(), static_cast<unsigned int>(resumeOffset));
    }
  } else if (currentTrackId3End > 0) {
    ::lseek(currentAudioFd, static_cast<off_t>(currentTrackId3End), SEEK_SET);
    currentAudioPos = currentTrackId3End;
  } else {
    ::lseek(currentAudioFd, 0, SEEK_SET);
    currentAudioPos = 0;
  }

  pcmRingClear();
  psramStreamClear();
  pcmUnderrunCalls = 0;
  pcmUnderrunBytes = 0;
  btCbMaxGapMs = 0;
  btCbLastMs = 0;
  pcmRingMinAvail = PCM_RING_SIZE;
  resamplePhase = 0;
  resamplePrevL = 0;
  resamplePrevR = 0;
  resampleHasPrev = false;
  mp3BytesLeft = 0;
  mp3ReadPtr = mp3InBuf;
  audioDecoderActive = true;
  currentPlayingPath = fullPath;
  isPlaying = true;
  applyBtCoexState();
  updateStatusLed();
}

/**
 * @brief Parse http url parts.
 * @param url Parameter for parseHttpUrlParts.
 * @param isHttps Parameter for parseHttpUrlParts.
 * @param host Parameter for parseHttpUrlParts.
 * @param port Parameter for parseHttpUrlParts.
 * @param path Parameter for parseHttpUrlParts.
 * @return Result from parseHttpUrlParts.
 */
static bool parseHttpUrlParts(const String& url, bool& isHttps, String& host, uint16_t& port, String& path) {
  int prefixLen = 0;
  if (url.startsWith("https://")) {
    isHttps = true;
    prefixLen = 8;
  } else if (url.startsWith("http://")) {
    isHttps = false;
    prefixLen = 7;
  } else {
    return false;
  }
  uint16_t defaultPort = isHttps ? 443 : 80;
  String rest = url.substring(prefixLen);
  int slash = rest.indexOf('/');
  String hostPort = (slash >= 0) ? rest.substring(0, slash) : rest;
  path = (slash >= 0) ? rest.substring(slash) : String("/");
  int colon = hostPort.indexOf(':');
  if (colon >= 0) {
    host = hostPort.substring(0, colon);
    int p = hostPort.substring(colon + 1).toInt();
    port = (p > 0 && p <= 65535) ? static_cast<uint16_t>(p) : defaultPort;
  } else {
    host = hostPort;
    port = defaultPort;
  }
  host.trim();
  return host.length() > 0;
}

// Shared HTTP/HTTPS Stream + Redirect Connector (used by Core 0 audio stream & /api/feed-proxy)
/**
 * @brief Cleanup stream clients.
 * @param httpCli Parameter for cleanupStreamClients.
 * @param httpsCli Parameter for cleanupStreamClients.
 * @param activeCli Parameter for cleanupStreamClients.
 */
inline void cleanupStreamClients(NetworkClient& httpCli, NetworkClientSecure*& httpsCli, Client*& activeCli) {
  if (activeCli) { activeCli->stop(); activeCli = nullptr; }
  httpCli.stop();
  if (httpsCli) { httpsCli->stop(); delete httpsCli; httpsCli = nullptr; }
}

bool openHttpOrHttpsStream(const String& startUrl,
                           int maxRedirects,
                           const char* extraHeaders,
                           NetworkClient& httpCli,
                           NetworkClientSecure*& httpsCli,
                           Client*& activeCli,
                           size_t& outContentLen,
                           int& outErrCode,
                           String& outErr) {
  String curUrl = startUrl;
  outContentLen = 0;
  outErrCode = 502;
  outErr = "Stream unreachable";

  for (int redir = 0; redir < maxRedirects; redir++) {
    bool isHttps = false;
    String host, path;
    uint16_t port = 80;
    if (!parseHttpUrlParts(curUrl, isHttps, host, port, path)) {
      outErrCode = 400;
      outErr = "Unsupported stream URL (HTTP/HTTPS only)";
      return false;
    }

    cleanupStreamClients(httpCli, httpsCli, activeCli);
    if (isHttps) {
      if (ESP.getMaxAllocHeap() < 28000) {
        outErrCode = 503;
        outErr = "Low memory for HTTPS stream (disable Wi-Fi or BT, or use relay)";
        return false;
      }
      httpsCli = new (std::nothrow) NetworkClientSecure();
      if (!httpsCli) {
        outErrCode = 503;
        outErr = "HTTPS alloc failed";
        return false;
      }
      httpsCli->setInsecure();
      httpsCli->setHandshakeTimeout(10);
      httpsCli->setTimeout(6000);
      if (!httpsCli->connect(host.c_str(), port)) {
        cleanupStreamClients(httpCli, httpsCli, activeCli);
        outErrCode = 502;
        outErr = "HTTPS TLS connect failed";
        return false;
      }
      activeCli = httpsCli;
    } else {
      httpCli.setTimeout(5000);
      if (!httpCli.connect(host.c_str(), port, 5000)) {
        cleanupStreamClients(httpCli, httpsCli, activeCli);
        outErrCode = 502;
        outErr = "Stream connection failed";
        return false;
      }
      activeCli = &httpCli;
    }

    uint16_t defaultPort = isHttps ? 443 : 80;
    activeCli->print("GET ");
    activeCli->print(path);
    activeCli->print(" HTTP/1.1\r\nHost: ");
    activeCli->print(host);
    if (port != defaultPort) {
      activeCli->print(":");
      activeCli->print(port);
    }
    activeCli->print("\r\nUser-Agent: " HW_BOARD_ID "/2.1\r\nAccept-Encoding: identity\r\n");
    if (extraHeaders && extraHeaders[0]) activeCli->print(extraHeaders);
    activeCli->print("Connection: close\r\n\r\n");

    char lineBuf[256];
    int statusCode = 0;
    String redirectLoc = "";
    uint32_t hdrStart = millis();
    uint32_t hdrTimeoutMs = isHttps ? 6000UL : 4500UL;
    bool gotStatus = false;
    bool gotHeadersEnd = false;

    while (millis() - hdrStart < hdrTimeoutMs && activeCli && activeCli->connected()) {
      if (!activeCli->available()) {
        vTaskDelay(pdMS_TO_TICKS(5));
        continue;
      }
      size_t n = activeCli->readBytesUntil('\n', lineBuf, sizeof(lineBuf) - 1);
      lineBuf[n] = '\0';
      while (n > 0 && (lineBuf[n - 1] == '\r' || lineBuf[n - 1] == ' ')) {
        lineBuf[--n] = '\0';
      }
      if (!gotStatus) {
        gotStatus = true;
        if (strncmp(lineBuf, "HTTP/", 5) == 0 || strncmp(lineBuf, "ICY ", 4) == 0) {
          const char* sp = strchr(lineBuf, ' ');
          if (sp) statusCode = atoi(sp + 1);
        }
        continue;
      }
      if (n == 0) {
        gotHeadersEnd = true;
        break;
      }
      if (strncasecmp(lineBuf, "Location:", 9) == 0) {
        redirectLoc = String(lineBuf + 9);
        redirectLoc.trim();
      } else if (strncasecmp(lineBuf, "Content-Length:", 15) == 0) {
        outContentLen = static_cast<size_t>(strtoul(lineBuf + 15, nullptr, 10));
      }
    }

    if (!gotHeadersEnd) {
      cleanupStreamClients(httpCli, httpsCli, activeCli);
      outErrCode = 504;
      outErr = "Stream header timeout";
      return false;
    }
    if ((statusCode == 301 || statusCode == 302 || statusCode == 307 || statusCode == 308) && redirectLoc.length() > 0) {
      cleanupStreamClients(httpCli, httpsCli, activeCli);
      if (redirectLoc.startsWith("/")) {
        curUrl = String(isHttps ? "https://" : "http://") + host +
                 ((port != defaultPort) ? (String(":") + String(port)) : String("")) + redirectLoc;
      } else {
        curUrl = redirectLoc;
      }
      outContentLen = 0;
      continue;
    }
    if (statusCode >= 200 && statusCode < 300) {
      return true;
    }
    cleanupStreamClients(httpCli, httpsCli, activeCli);
    outErrCode = 502;
    outErr = String("HTTP stream error ") + String(statusCode);
    return false;
  }
  cleanupStreamClients(httpCli, httpsCli, activeCli);
  outErrCode = 502;
  outErr = "Too many redirects";
  return false;
}

// Open HTTP/HTTPS MP3 stream on Core 0 (Caller holds audioMutex)
/**
 * @brief Open url on core0 locked (caller must hold audioMutex).
 */
void openUrlOnCore0Locked() {
  String targetUrl = pendingUrlStr;
  String uType     = pendingUrlType;
  String uId       = pendingUrlId;
  String uTitle    = pendingUrlTitle;

  if (!isAudioSinkReady() || targetUrl.length() == 0) {
    closeAudioOnCore0Locked(false);
    isPlaying = false;
    updateStatusLed();
    return;
  }

  closeAudioOnCore0Locked(false);

  if (!mp3Dec && (ESP.getFreeHeap() < 16500 || ESP.getMaxAllocHeap() < 8900)) {
    lastWarningMsg = tr(STR_LOW_MEM_STREAM);
    isPlaying = false;
    updateStatusLed();
    return;
  }

  xSemaphoreGive(audioMutex);

  size_t contentLen = 0;
  int errCode = 502;
  String errMsg = tr(STR_STREAM_UNREACHABLE);
  bool connectedOk = openHttpOrHttpsStream(targetUrl, 5, "Icy-MetaData: 0\r\n",
                                           urlStreamHttpClient, urlStreamHttpsClient, urlActiveClient,
                                           contentLen, errCode, errMsg);

  xSemaphoreTake(audioMutex, portMAX_DELAY);

  if (!connectedOk || pendingAudioCmd != AUDIO_CMD_NONE || !isAudioSinkReady()) {
    closeUrlStreamClient();
    if (pendingAudioCmd == AUDIO_CMD_NONE) {
      lastWarningMsg = errMsg;
      isPlaying = false;
      updateStatusLed();
    }
    return;
  }

  if (mp3Dec) {
    MP3FreeDecoder(mp3Dec);
    mp3Dec = nullptr;
  }
  mp3Dec = MP3InitDecoder();
  if (!mp3Dec) {
    closeUrlStreamClient();
    lastWarningMsg = tr(STR_MP3_INIT_FAIL);
    isPlaying = false;
    updateStatusLed();
    return;
  }

  pcmRingClear();
  psramStreamClear();
  pcmUnderrunCalls = 0;
  pcmUnderrunBytes = 0;
  btCbMaxGapMs = 0;
  btCbLastMs = 0;
  pcmRingMinAvail = PCM_RING_SIZE;
  resamplePhase = 0;
  resamplePrevL = 0;
  resamplePrevR = 0;
  resampleHasPrev = false;
  mp3BytesLeft = 0;
  mp3ReadPtr = mp3InBuf;
  currentAudioSize = contentLen;
  currentAudioPos = 0;
  currentTrackId3End = 0;
  currentTrackBitrate = 0;
  currentPosSec = 0;
  currentDurationSec = 0;
  isUrlStream = true;
  audioDecoderActive = true;
  currentStreamUrl = targetUrl;
  currentStreamType = uType;
  currentStreamId = uId;
  currentStreamTitle = (uTitle.length() > 0) ? uTitle : targetUrl;
  currentPlayingPath = "";
  lastUrlDataMs = millis();
  isPlaying = true;
  lastWarningMsg = "";
  applyBtCoexState();
  updateStatusLed();
}

/**
 * @brief Play track locked (caller must hold audioMutex).
 * @param idx Parameter for playTrackLocked.
 */
void playTrackLocked(int idx);

// Core 1-safe stop request: signals Core 0 audioTask to close file & free decoder (Caller holds audioMutex)
/**
 * @brief Stop playback locked (caller must hold audioMutex).
 */
void stopPlaybackLocked() {
  isPlaying = false;
  audioPeakL = 0;
  audioPeakR = 0;
  i2sClearDma();
  pendingAudioCmd = AUDIO_CMD_STOP;
  updateStatusLed();
  if (audioTaskHandle != NULL) {
    xTaskNotifyGive(audioTaskHandle);
  }
}

/** @brief Wait without audioMutex held until Core 0 finishes closing file and freeing MP3 decoder. */
void waitAudioStoppedUnlocked(uint32_t timeoutMs = 250) {
  uint32_t start = millis();
  while (millis() - start < timeoutMs) {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    bool busy = audioDecoderActive || (pendingAudioCmd == AUDIO_CMD_STOP);
    xSemaphoreGive(audioMutex);
    if (!busy) break;
    delay(5);
  }
}

/**
 * @brief Stop audio and wait unlocked.
 * @param clearAlarm Parameter for stopAudioAndWaitUnlocked.
 */
void stopAudioAndWaitUnlocked(bool clearAlarm = true) {
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  if (clearAlarm) cancelAlarmLocked();
  else stopPlaybackLocked();
  bool needWait = audioDecoderActive || (pendingAudioCmd == AUDIO_CMD_STOP);
  xSemaphoreGive(audioMutex);
  if (needWait) waitAudioStoppedUnlocked();
}

/**
 * @brief Step folder locked (caller must hold audioMutex).
 * @param delta Parameter for stepFolderLocked.
 */
void stepFolderLocked(int delta) {
  isAlarming = false;
  isFading   = false;
  btPendingPlay = false;
  activePlaylistMode = false;
  if (folderList.empty()) return;
  int fi = 0;
  for (size_t i = 0; i < folderList.size(); i++) {
    if (folderList[i] == currentFolder) { fi = static_cast<int>(i); break; }
  }
  int nextFi = (fi + delta + static_cast<int>(folderList.size())) % static_cast<int>(folderList.size());
  switchFolderLocked(folderList[nextFi], isAudioSinkReady(), true);
  config.default_folder = currentFolder;
  saveConfigLocked();
}

// Clamp currentIndex safely against trackList bounds (Caller must hold audioMutex)
/**
 * @brief Clamp current index locked (caller must hold audioMutex).
 */
void clampCurrentIndexLocked() {
  if (trackList.empty()) {
    currentIndex = 0;
    stopPlaybackLocked();
    return;
  }
  if (currentIndex < 0) {
    currentIndex = 0;
  } else if (currentIndex >= static_cast<int>(trackList.size())) {
    currentIndex = static_cast<int>(trackList.size()) - 1;
  }
  if (isPlaying) {
    String expected = getTrackFullPath(currentFolder, trackList[currentIndex]);
    if (currentPlayingPath != expected && pendingAudioCmd != AUDIO_CMD_PLAY) {
      playTrackLocked(currentIndex);
    }
  }
}

// Cancel alarm and reset state (Caller must hold audioMutex)
/**
 * @brief Cancel alarm locked (caller must hold audioMutex).
 */
void cancelAlarmLocked() {
  isAlarming = false;
  isFading   = false;
  stopPlaybackLocked();
}

// Persist config to LittleFS (Caller must hold audioMutex)
/**
 * @brief Save config locked (caller must hold audioMutex).
 */
void saveConfigLocked() { ConfigManager::save(config); }

// Load config from LittleFS (Caller must hold audioMutex)
/**
 * @brief Load config locked (caller must hold audioMutex).
 */
void loadConfigLocked() {
  ConfigManager::load(config);
  i18nLoadLanguage(config.language);
  btPreferCoex  = (config.bt_coex_mode == "prefer_bt");
  currentVolume = constrain(config.default_volume, 0, 100);
  currentFolder = config.default_folder;
  shuffleMode   = config.shuffle;
  loopSingle    = config.loop_single;
}
