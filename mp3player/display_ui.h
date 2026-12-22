/**
 * @file display_ui.h
 * Project: ESP32-MP3-PLAYER
 * @brief M5Stack Core2/CoreS3 320x240 LCD renderer, PSRAM sprite manager, themes, and touch gestures.
 *
 * Dependencies: Arduino.h, M5Unified.h, LittleFS.h, ArduinoJson.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Renamed from core2_display.h, added /public/themes.json hexToRgb565() loader, immediate redraw, and dynamic cycle_theme.
 *   - 2026-12-09 (v2.2): Fixed upright 0/180 rotation, added Boot Splash, AP Setup card, Quick Menu/Info overlay, battery/mains health, and mains always-on policy.
 */
#pragma once
#include <esp_mac.h>
#include <Arduino.h>
#include <M5Unified.h>
#include <sys/time.h>

// Forward declarations from mp3player.ino
/**
 * @brief Request play or reconnect.
 * @param idx Parameter for requestPlayOrReconnect.
 * @param advanceTrack Parameter for requestPlayOrReconnect.
 */
void requestPlayOrReconnect(int idx, bool advanceTrack);
/**
 * @brief Stop playback locked (caller must hold audioMutex).
 */
void stopPlaybackLocked();
/**
 * @brief Cancel alarm locked (caller must hold audioMutex).
 */
void cancelAlarmLocked();
/**
 * @brief Switch folder locked (caller must hold audioMutex).
 * @param folder Parameter for switchFolderLocked.
 * @param autoPlay Parameter for switchFolderLocked.
 * @param resetIndex Parameter for switchFolderLocked.
 */
void switchFolderLocked(String folder, bool autoPlay, bool resetIndex);
/**
 * @brief Step folder locked (caller must hold audioMutex).
 * @param delta Parameter for stepFolderLocked.
 */
void stepFolderLocked(int delta);
/**
 * @brief Is audio sink ready.
 * @return Result from isAudioSinkReady.
 */
bool isAudioSinkReady();
/**
 * @brief Save config locked (caller must hold audioMutex).
 */
void saveConfigLocked();
/**
 * @brief Update status led.
 */
void updateStatusLed();
void wifiRetrySaved();
void wifiStartApMode();
extern String asrLastPhrase;
extern String asrLastAction;
extern unsigned long asrLastMs;

enum UiSoundType { UI_SND_TAP = 0, UI_SND_SUCCESS, UI_SND_WARNING, UI_SND_ERROR };

inline void playPcmTone(uint16_t freqStart, uint16_t freqEnd, uint16_t ms, uint16_t amp = 15000) {
  static int16_t* pcmBuf = nullptr;
  if (!pcmBuf) {
    pcmBuf = static_cast<int16_t*>(allocPsramOrHeap(2048 * sizeof(int16_t)));
    if (!pcmBuf) return;
  }
  const uint32_t sampleRate = 16000;
  uint32_t samples = min<uint32_t>(2048, (sampleRate * ms) / 1000UL);
  if (samples == 0) return;
  float phase = 0.0f;
  for (uint32_t i = 0; i < samples; i++) {
    float t = static_cast<float>(i) / static_cast<float>(samples);
    float f = freqStart + (static_cast<float>(freqEnd) - static_cast<float>(freqStart)) * t;
    float env = (1.0f - t * 0.85f) * (i < 48 ? (static_cast<float>(i) / 48.0f) : 1.0f);
    phase += 2.0f * 3.14159265f * f / static_cast<float>(sampleRate);
    pcmBuf[i] = static_cast<int16_t>(sinf(phase) * static_cast<float>(amp) * env);
  }
  if (!M5.Speaker.isEnabled()) M5.Speaker.begin();
  M5.Speaker.playRaw(pcmBuf, samples, sampleRate, false, 1, 0, true);
}

inline void playUiSound(UiSoundType type, bool force = false) {
  if (!force && (!config.internal_speaker_enabled || isPlaying)) return;
  if (type == UI_SND_SUCCESS) {
    playPcmTone(880, 880, 80, 17000);
    playPcmTone(1320, 1320, 110, 18000);
  } else if (type == UI_SND_WARNING) {
    playPcmTone(660, 587, 90, 16000);
  } else if (type == UI_SND_ERROR) {
    playPcmTone(440, 330, 95, 17000);
    playPcmTone(330, 260, 95, 17000);
  } else {
    if (config.ui_tap_sound == "off") return;
    if (config.ui_tap_sound == "crystal")         playPcmTone(1760, 1760, 55, 14000);
    else if (config.ui_tap_sound == "woodblock")  playPcmTone(820, 740, 40, 16000);
    else if (config.ui_tap_sound == "retro_blip") playPcmTone(660, 990, 48, 15000);
    else                                          playPcmTone(420, 620, 38, 15000);
  }
}

/** @brief Play a smooth 3-note C5-E5-G5 arpeggio chime through the active BT A2DP or I2S/ES8388 output. */
inline void playSelectedOutputTestTone() {
  bool useI2s = (config.audio_output == "i2s" || config.audio_output == "es8388") ||
                (config.audio_output == "auto" && !isBtConnected && i2sOutputReady);
  bool useBt = !useI2s && isBtConnected;
  if (!useBt && !(useI2s && i2sOutputReady)) {
    playUiSound(UI_SND_WARNING, true);
    return;
  }
  bool wasPlaying = isPlaying;
  if (useBt) {
    if (wasPlaying) return;
    pcmPrimed = false;
    pcmMidTrackRecovery = false;
    pcmRingHead = 0;
    pcmRingTail = 0;
    __sync_synchronize();
  }

  auto pushChunk = [&](const int16_t* chunk, size_t bytes) {
    if (useBt) {
      uint32_t waitStart = millis();
      while (millis() - waitStart < 150) {
        uint32_t h = pcmRingHead;
        uint32_t t = pcmRingTail;
        uint32_t avail = (h >= t) ? (h - t) : (static_cast<uint32_t>(PCM_RING_SIZE) - t + h);
        uint32_t freeSp = static_cast<uint32_t>(PCM_RING_SIZE) - 4U - avail;
        if (freeSp >= bytes) break;
        delay(2);
      }
      uint32_t h = pcmRingHead;
      uint32_t first = min<uint32_t>(bytes, static_cast<uint32_t>(PCM_RING_SIZE) - h);
      memcpy(pcmRingBuf + h, chunk, first);
      if (bytes > first) memcpy(pcmRingBuf, reinterpret_cast<const uint8_t*>(chunk) + first, bytes - first);
      uint32_t nextH = h + static_cast<uint32_t>(bytes);
      if (nextH >= PCM_RING_SIZE) nextH -= static_cast<uint32_t>(PCM_RING_SIZE);
      __sync_synchronize();
      pcmRingHead = nextH;
    } else {
      size_t written = 0;
      i2s_channel_write(i2sTxChan, chunk, bytes, &written, pdMS_TO_TICKS(50));
    }
  };

  if (useBt) {
    isPlaying = true;
    pcmPrimed = false; // let btAudioDataCallback prime cleanly once half full
  }

  const uint32_t sr = 44100;
  static const float kNotes[3] = { 523.25f, 659.25f, 783.99f }; // C5, E5, G5
  const uint32_t noteSamples = (sr * 180UL) / 1000UL;
  int16_t chunk[256]; // 128 stereo frames
  for (int note = 0; note < 3; note++) {
    float freq = kNotes[note];
    float phase = 0.0f;
    for (uint32_t done = 0; done < noteSamples; done += 128) {
      for (int i = 0; i < 128; i++) {
        uint32_t idx = done + i;
        float t = static_cast<float>(idx) / static_cast<float>(noteSamples);
        float fadeIn = (idx < 600) ? (static_cast<float>(idx) / 600.0f) : 1.0f;
        float env = fadeIn * (1.0f - t) * (1.0f - t);
        phase += 2.0f * 3.14159265f * freq / static_cast<float>(sr);
        int16_t s = static_cast<int16_t>(sinf(phase) * 11000.0f * env);
        chunk[i * 2] = s;
        chunk[i * 2 + 1] = s;
      }
      pushChunk(chunk, sizeof(chunk));
    }
  }
  // 200 ms trailing silence so BT A2DP drains cleanly without ticking
  memset(chunk, 0, sizeof(chunk));
  uint32_t silenceChunks = ((sr * 200UL) / 1000UL) / 128UL;
  for (uint32_t k = 0; k < silenceChunks; k++) pushChunk(chunk, sizeof(chunk));

  if (useBt) {
    pcmPrimed = true;
    uint32_t drainStart = millis();
    while (pcmRingTail != pcmRingHead && millis() - drainStart < 900) delay(5);
    isPlaying = false;
    pcmPrimed = false;
    pcmMidTrackRecovery = false;
    pcmRingHead = 0;
    pcmRingTail = 0;
  }
}

inline void playUiChime(uint16_t freq = 1000, uint16_t ms = 35) {
  (void)freq; (void)ms;
  playUiSound(UI_SND_TAP);
}
/**
 * @brief Get track full path.
 * @param folder Parameter for getTrackFullPath.
 * @param file Parameter for getTrackFullPath.
 * @return Result from getTrackFullPath.
 */
String getTrackFullPath(const String& folder, const String& file);

#if HAS_DISPLAY
static M5Canvas displaySprite(&M5.Display);
static bool displaySpriteOk = false;
static bool boardHwReady = false;
static bool displayBrowseMode = false;
static bool displayStandbyOverride = false;
static bool displayScreenAwake = true;
static uint32_t displayLastTouchMs = 0;
static uint32_t displayLastRenderMs = 0;
static uint32_t displayLastBatMs = 0;
static int displayCachedBatPct = -1;
static bool displayRtcSyncedToNtp = false;
static uint16_t displayCassetteAngle = 0;
static int displayTouchStartX = -1, displayTouchStartY = -1;
static bool displayTouchActive = false;
enum DisplaySubMenu { MENU_HOME = 0, MENU_NETWORK, MENU_NET_WIFI, MENU_NET_ETH, MENU_HARDWARE, MENU_TOOLS, MENU_AUDIO, MENU_BT_STATUS, MENU_DISPLAY, MENU_LEDS, MENU_HELP };
static DisplaySubMenu displaySubMenu = MENU_HOME;
static uint8_t displayHelpPage = 0;
static uint32_t displayMenuLastTouchMs = 0;

struct DisplayThemePalette {
  uint16_t bg;
  uint16_t card;
  uint16_t border;
  uint16_t topBar;
  uint16_t accent;
  uint16_t textMain;
  uint16_t textMuted;
};

static DisplayThemePalette activeDisplayTheme = { 0x0041, 0x08A3, 0x1947, 0x0883, 0x15D0, 0xFFFF, 0x9537 };
static std::vector<String> availableDisplayThemes;

/**
 * @brief Hex to rgb565.
 * @param hex Parameter for hexToRgb565.
 * @param fallback Parameter for hexToRgb565.
 * @return Result from hexToRgb565.
 */
inline uint16_t hexToRgb565(const char* hex, uint16_t fallback) {
  if (!hex) return fallback;
  if (hex[0] == '#') hex++;
  if (strlen(hex) != 6) return fallback;
  char* endp = nullptr;
  unsigned long rgb = strtoul(hex, &endp, 16);
  if (endp == hex || *endp != '\0') return fallback;
  uint8_t r = static_cast<uint8_t>((rgb >> 16) & 0xFF);
  uint8_t g = static_cast<uint8_t>((rgb >> 8) & 0xFF);
  uint8_t b = static_cast<uint8_t>(rgb & 0xFF);
  return static_cast<uint16_t>(((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3));
}

/**
 * @brief Get builtin display theme.
 * @param name Parameter for getBuiltinDisplayTheme.
 * @return Result from getBuiltinDisplayTheme.
 */
inline DisplayThemePalette getBuiltinDisplayTheme(const String& name) {
  if (name == "cyan")      return { 0x0062, 0x08C4, 0x1188, 0x08A4, 0x05BB, 0xFFFF, 0x7E9F };
  if (name == "amber")     return { 0x1060, 0x1881, 0x3922, 0x1861, 0xFD20, 0xFFFF, 0xD4C0 };
  if (name == "mono")      return { 0x0000, 0x1082, 0x2945, 0x0841, 0xFFFF, 0xFFFF, 0xA514 };
  if (name == "cyberpunk") return { 0x0822, 0x1065, 0x30CA, 0x1044, 0xDA3D, 0xFFFF, 0xC43F };
  return { 0x0041, 0x08A3, 0x1947, 0x0883, 0x15D0, 0xFFFF, 0x9537 };
}

/**
 * @brief Load display theme locked (caller must hold audioMutex).
 */
inline void loadDisplayThemeLocked() {
  DisplayThemePalette pal = getBuiltinDisplayTheme(config.display_theme);
  availableDisplayThemes.clear();
  File f = LittleFS.open(AppPaths::THEMES_JSON, "r");
  if (f) {
    JsonDocument doc;
    if (!deserializeJson(doc, f) && doc.is<JsonObject>()) {
      for (JsonPairConst kv : doc.as<JsonObjectConst>()) {
        if (kv.value().is<JsonObject>()) {
          availableDisplayThemes.push_back(String(kv.key().c_str()));
        }
      }
      if (doc[config.display_theme].is<JsonObject>()) {
        JsonObjectConst t = doc[config.display_theme].as<JsonObjectConst>();
        pal.bg        = hexToRgb565(t["bg"]        | "", pal.bg);
        pal.card      = hexToRgb565(t["card"]      | "", pal.card);
        pal.border    = hexToRgb565(t["border"]    | "", pal.border);
        pal.topBar    = hexToRgb565(t["topBar"]    | "", pal.topBar);
        pal.accent    = hexToRgb565(t["accent"]    | "", pal.accent);
        pal.textMain  = hexToRgb565(t["textMain"]  | "", pal.textMain);
        pal.textMuted = hexToRgb565(t["textMuted"] | "", pal.textMuted);
      }
    }
    f.close();
  }
  if (availableDisplayThemes.empty()) {
    availableDisplayThemes = {"emerald", "cyan", "amber", "mono", "cyberpunk"};
  }
  activeDisplayTheme = pal;
  displayLastRenderMs = 0;
}

/**
 * @brief Get display theme.
 * @return Result from getDisplayTheme.
 */
inline DisplayThemePalette getDisplayTheme() {
  return activeDisplayTheme;
}

/**
 * @brief Display get battery pct.
 * @return Result from displayGetBatteryPct.
 */
inline int displayGetBatteryPct() {
#if HAS_BATTERY_PMIC
  if (!boardHwReady) return -1;
  unsigned long now = millis();
  if (displayCachedBatPct < 0 || (now - displayLastBatMs >= 5000UL)) {
    displayLastBatMs = now;
    int32_t lvl = M5.Power.getBatteryLevel();
    displayCachedBatPct = (lvl >= 0 && lvl <= 100) ? static_cast<int>(lvl) : -1;
  }
  return displayCachedBatPct;
#else
  return -1;
#endif
}

/**
 * @brief Display sync rtc from system.
 */
inline void displaySyncRtcFromSystem() {
  if (!boardHwReady || displayRtcSyncedToNtp) return;
  time_t now = time(nullptr);
  if (now < 1700000000) return;
  struct tm tmNow;
  gmtime_r(&now, &tmNow);
  m5::rtc_datetime_t dt;
  dt.date.year    = tmNow.tm_year + 1900;
  dt.date.month   = tmNow.tm_mon + 1;
  dt.date.date    = tmNow.tm_mday;
  dt.date.weekDay = tmNow.tm_wday;
  dt.time.hours   = tmNow.tm_hour;
  dt.time.minutes = tmNow.tm_min;
  dt.time.seconds = tmNow.tm_sec;
  M5.Rtc.setDateTime(dt);
  displayRtcSyncedToNtp = true;
  Serial.println("[RTC] BM8563 synced from NTP");
}

/**
 * @brief Apply display config.
 */
inline void applyDisplayConfig() {
  loadDisplayThemeLocked();
  if (!boardHwReady) return;
  uint8_t rot = (config.display_rotation == 180) ? 2 : 0;
  if (M5.Display.getRotation() != rot) {
    M5.Display.setRotation(rot);
  }
  uint8_t br = static_cast<uint8_t>(map(constrain(config.display_brightness, 10, 100), 0, 100, 16, 255));
  M5.Display.setBrightness(displayScreenAwake ? br : 0);
}

/**
 * @brief Core2 wake screen.
 */
inline void core2WakeScreen() {
  displayLastTouchMs = millis();
  if (!displayScreenAwake) {
    displayScreenAwake = true;
    applyDisplayConfig();
  }
}

/**
 * @brief Init board hardware.
 */
inline void initBoardHardware() {
  auto cfg = M5.config();
  cfg.clear_display = true;
  cfg.internal_imu  = false;
  cfg.internal_mic  = false;
  cfg.internal_spk  = true;
  cfg.external_spk  = false;
  cfg.internal_rtc  = true;
  M5.begin(cfg);
  M5.Speaker.setVolume(200);
  M5.Display.setRotation(0);
  M5.Display.fillScreen(TFT_BLACK);

  // Seed ESP32 system clock from BM8563 RTC if NTP hasn't synced yet
  auto dt = M5.Rtc.getDateTime();
  if (dt.date.year >= 2024 && dt.date.year <= 2099) {
    struct tm t = {};
    t.tm_year = dt.date.year - 1900;
    t.tm_mon  = dt.date.month - 1;
    t.tm_mday = dt.date.date;
    t.tm_hour = dt.time.hours;
    t.tm_min  = dt.time.minutes;
    t.tm_sec  = dt.time.seconds;
    time_t epoch = mktime(&t);
    if (epoch > 1700000000) {
      struct timeval tv = { .tv_sec = epoch, .tv_usec = 0 };
      settimeofday(&tv, nullptr);
      Serial.printf("[RTC] Seeded system clock from BM8563: %04d-%02d-%02d %02d:%02d\n",
                    dt.date.year, dt.date.month, dt.date.date, dt.time.hours, dt.time.minutes);
    }
  }

  if (psramFound()) {
    displaySprite.setPsram(true);
    displaySprite.setColorDepth(16);
    displaySpriteOk = displaySprite.createSprite(320, 240) != nullptr;
  } else {
    displaySpriteOk = false;
  }
  displayLastTouchMs = millis();
  boardHwReady = true;
}

/**
 * @brief Execute player action.
 * @param act Parameter for executePlayerAction.
 */
inline void executePlayerAction(const String& act) {
  core2WakeScreen();
  if (act == "none" || act.length() == 0) return;

  if (act == "toggle") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (isAlarming) {
      btPendingPlay = false;
      cancelAlarmLocked();
      xSemaphoreGive(audioMutex);
    } else if (isPlaying) {
      btPendingPlay = false;
      stopPlaybackLocked();
      xSemaphoreGive(audioMutex);
    } else {
      int idx = currentIndex;
      xSemaphoreGive(audioMutex);
      requestPlayOrReconnect(idx, false);
    }
  } else if (act == "stop") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    btPendingPlay = false;
    cancelAlarmLocked();
    pausedTrackPath = "";
    pausedFileOffset = 0;
    xSemaphoreGive(audioMutex);
  } else if (act == "next" || act == "next_or_fwd") {
    requestPlayOrReconnect(0, true);
  } else if (act == "prev" || act == "prev_or_back") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    int idx = currentIndex - 1;
    xSemaphoreGive(audioMutex);
    requestPlayOrReconnect(idx, false);
  } else if (act == "seek_back_15" || act == "seek_fwd_30") {
    int delta = (act == "seek_back_15") ? -15 : 30;
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    int target = max(0, static_cast<int>(currentPosSec) + delta);
    if (currentDurationSec > 0 && target > static_cast<int>(currentDurationSec)) target = static_cast<int>(currentDurationSec);
    if (isPlaying && !isUrlStream && audioDecoderActive && currentAudioFd >= 0) {
      pendingSeekSec = target;
      pendingAudioCmd = AUDIO_CMD_SEEK;
      currentPosSec = static_cast<uint32_t>(target);
      if (audioTaskHandle != NULL) xTaskNotifyGive(audioTaskHandle);
    }
    xSemaphoreGive(audioMutex);
  } else if (act == "vol_up") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    currentVolume = constrain(currentVolume + 10, 0, 100);
    xSemaphoreGive(audioMutex);
  } else if (act == "vol_down") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    currentVolume = constrain(currentVolume - 10, 0, 100);
    xSemaphoreGive(audioMutex);
  } else if (act == "mute") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    isMuted = !isMuted;
    xSemaphoreGive(audioMutex);
  } else if (act == "shuffle") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    shuffleMode = !shuffleMode;
    config.shuffle = shuffleMode;
    saveConfigLocked();
    xSemaphoreGive(audioMutex);
  } else if (act == "loop") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    loopSingle = !loopSingle;
    config.loop_single = loopSingle;
    saveConfigLocked();
    xSemaphoreGive(audioMutex);
  } else if (act == "folder_next" || act == "folder_prev") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    stepFolderLocked(act == "folder_next" ? 1 : -1);
    xSemaphoreGive(audioMutex);
  } else if (act == "sleep_timer") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (sleepTimerActive) {
      sleepTimerActive = false;
      sleepEndMillis = 0;
    } else {
      sleepTimerActive = true;
      sleepEndMillis = millis() + 15UL * 60000UL;
    }
    xSemaphoreGive(audioMutex);
  } else if (act == "cycle_visual") {
    static const char* styles[] = {"album_art", "cassette", "vu_meter", "large_clock"};
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    int cur = 0;
    for (int i = 0; i < 4; i++) if (config.display_visual_style == styles[i]) cur = i;
    config.display_visual_style = styles[(cur + 1) % 4];
    saveConfigLocked();
    xSemaphoreGive(audioMutex);
  } else if (act == "cycle_theme") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (availableDisplayThemes.empty()) {
      loadDisplayThemeLocked();
    }
    int cur = 0;
    for (int i = 0; i < static_cast<int>(availableDisplayThemes.size()); i++) {
      if (config.display_theme == availableDisplayThemes[i]) { cur = i; break; }
    }
    config.display_theme = availableDisplayThemes[(cur + 1) % availableDisplayThemes.size()];
    loadDisplayThemeLocked();
    saveConfigLocked();
    xSemaphoreGive(audioMutex);
  } else if (act == "toggle_browse") {
    displayBrowseMode = !displayBrowseMode;
  } else if (act == "toggle_standby") {
    displayStandbyOverride = !displayStandbyOverride;
  }
}

static bool displayMenuMode = false;
static bool displayApDismissed = false;

/** @brief Return true when USB/mains power (VBUS >= 4.2V or charging) is connected. */
inline bool isMainsPowered() {
  if (!boardHwReady) return false;
  return (M5.Power.getVBUSVoltage() >= 4200 || M5.Power.isCharging());
}

/** @brief Format human-readable power source and battery health string. */
inline void displayFormatPowerStatus(char* buf, size_t len) {
  bool mains = isMainsPowered();
  int vbus = M5.Power.getVBUSVoltage();
  int batPct = displayGetBatteryPct();
  int batMv = M5.Power.getBatteryVoltage();
  bool chg = M5.Power.isCharging();
  const char* health = (batPct < 0) ? "No Bat"
                     : (batPct >= 50) ? "Good"
                     : (batPct >= 20) ? "Fair" : "Low";
  if (mains) {
    if (vbus >= 4200) {
      if (batPct >= 0) {
        snprintf(buf, len, "Mains %.1fV | Bat %d%% %.2fV %s (%s)",
                 vbus / 1000.0f, batPct, batMv / 1000.0f, chg ? "Chg" : "Full", health);
      } else {
        snprintf(buf, len, "Mains %.1fV | No Battery", vbus / 1000.0f);
      }
    } else if (batPct >= 0) {
      snprintf(buf, len, "USB/Mains | Bat %d%% %.2fV %s (%s)",
               batPct, batMv / 1000.0f, chg ? "Chg" : "Full", health);
    } else {
      snprintf(buf, len, "USB/Mains | No Battery");
    }
  } else {
    snprintf(buf, len, "Battery %d%% %.2fV (%s)", batPct, batMv / 1000.0f, health);
  }
}

/** @brief Render upright 320x240 boot splash with firmware version, power/battery health, and module status. */
inline void displayShowBootSplash(const char* statusLine) {
  if (!boardHwReady) return;
  DisplayThemePalette th = getDisplayTheme();
  M5.Display.fillScreen(th.bg);
  M5.Display.fillRect(0, 0, 320, 32, th.topBar);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(th.accent, th.topBar);
  M5.Display.setCursor(12, 11);
  M5.Display.printf("ESP32 MP3 PLAYER  v%s", FW_VERSION);

  char pwrBuf[64];
  displayFormatPowerStatus(pwrBuf, sizeof(pwrBuf));
  M5.Display.fillRoundRect(12, 46, 296, 52, 8, th.card);
  M5.Display.drawRoundRect(12, 46, 296, 52, 8, th.border);
  M5.Display.setTextColor(th.textMuted, th.card);
  M5.Display.setCursor(22, 56);
  M5.Display.print(isMainsPowered() ? "Power: Mains/USB (Always-On)" : "Power: Battery (Auto-Sleep)");
  M5.Display.setTextColor(th.textMain, th.card);
  M5.Display.setCursor(22, 74);
  M5.Display.print(pwrBuf);

  M5.Display.fillRoundRect(12, 110, 296, 44, 8, th.card);
  M5.Display.drawRoundRect(12, 110, 296, 44, 8, th.border);
  M5.Display.setTextColor(th.textMuted, th.card);
  M5.Display.setCursor(22, 120);
  M5.Display.printf("Modules: ETH=%s  AUDIO=%s  ASR=%s",
                    ethHardwarePresent ? "OK" : "--",
                    es8388Detected ? "OK" : "--",
                    asrHardwarePresent ? "OK" : "--");
  M5.Display.setTextColor(th.accent, th.card);
  M5.Display.setCursor(22, 136);
  M5.Display.print(statusLine ? statusLine : "Booting...");
}

/**
 * @brief Render display frame.
 */
inline void renderDisplayFrame() {
  if (!boardHwReady || !displayScreenAwake) return;
  LovyanGFX& gfx = displaySpriteOk ? static_cast<LovyanGFX&>(displaySprite) : static_cast<LovyanGFX&>(M5.Display);
  DisplayThemePalette th = getDisplayTheme();

  struct tm tmNow;
  char clockBuf[16] = "--:--";
  if (getLocalTime(&tmNow, 1)) {
    snprintf(clockBuf, sizeof(clockBuf), "%02d:%02d", tmNow.tm_hour, tmNow.tm_min);
  }

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  bool playingSnap = isPlaying;
  bool alarmSnap   = isAlarming;
  bool mutedSnap   = isMuted;
  int volSnap      = currentVolume;
  String folderSnap = currentFolder;
  String trackSnap  = isUrlStream
                        ? currentStreamTitle
                        : ((!trackList.empty() && currentIndex >= 0 && currentIndex < (int)trackList.size())
                             ? trackList[currentIndex]
                             : String(tr(STR_FOLDER_EMPTY)));
  uint32_t posSnap  = currentPosSec;
  uint32_t durSnap  = currentDurationSec;
  String styleSnap  = config.display_visual_style;
  String navSnap    = config.display_nav_layout;
  bool showCovSnap  = config.display_show_cover;
  bool standbySnap  = config.display_clock_standby;
  std::vector<String> foldersSnap;
  if (displayBrowseMode) foldersSnap = folderList;
  xSemaphoreGive(audioMutex);

  if (!displaySpriteOk) gfx.startWrite();
  gfx.fillScreen(th.bg);

  // Top Status Bar (26 px)
  gfx.fillRect(0, 0, 320, 26, th.topBar);
  gfx.drawFastHLine(0, 26, 320, th.border);
  gfx.setTextSize(1);
  gfx.setTextColor(th.accent, th.topBar);
  gfx.setCursor(8, 9);
  gfx.print(displayBrowseMode ? tr(STR_BROWSE) : (alarmSnap ? tr(STR_ALARM) : (playingSnap ? tr(STR_PLAY) : tr(STR_PAUSE))));

  gfx.setTextColor(th.textMain, th.topBar);
  gfx.setCursor(76, 9);
  gfx.print(clockBuf);

  gfx.setTextColor(th.textMuted, th.topBar);
  gfx.setCursor(130, 9);
  gfx.printf("Vol %d%%%s", mutedSnap ? 0 : volSnap, mutedSnap ? "M" : "");

  bool sinkReady = isAudioSinkReady();
  gfx.setTextColor(sinkReady ? th.accent : 0xFD20, th.topBar);
  gfx.setCursor(204, 9);
  const char* outBadge = (config.audio_output == "es8388") ? "ES8388"
                       : (config.audio_output == "i2s") ? "I2S"
                       : (isBtConnected ? "BT" : (i2sOutputReady ? "I2S" : "NoBT"));
  gfx.print(outBadge);

  if (!isMainsPowered()) {
    int bat = displayGetBatteryPct();
    if (bat >= 0) {
      gfx.setTextColor((bat < 20) ? 0xF800 : th.textMuted, th.topBar);
      gfx.setCursor(252, 9);
      gfx.printf("%d%%", bat);
    }
  }
  // Tappable Menu pill on top-right (enlarged for easy tapping)
  gfx.fillRoundRect(266, 2, 50, 22, 5, displayMenuMode ? th.accent : th.card);
  gfx.setTextColor(displayMenuMode ? TFT_BLACK : th.textMain, displayMenuMode ? th.accent : th.card);
  gfx.setCursor(276, 8);
  gfx.print("Menu");
  gfx.setTextFont(config.display_font_size == 1 ? 1 : 2);

  // Quick Menu & Device Info Overlay
  if (displayMenuMode) {
    char pwrBuf[64];
    displayFormatPowerStatus(pwrBuf, sizeof(pwrBuf));

    auto drawCard = [&](int col, int row, const char* title, const char* l1, const char* l2, uint16_t titleCol) {
      int x = 10 + col * 155;
      int y = 34 + row * 66;
      gfx.fillRoundRect(x, y, 145, 60, 6, th.card);
      gfx.drawRoundRect(x, y, 145, 60, 6, th.border);
      gfx.setTextColor(titleCol, th.card);
      gfx.setCursor(x + 8, y + 8);
      gfx.print(title);
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(x + 8, y + 25);
      gfx.print(l1);
      gfx.setTextColor(th.textMuted, th.card);
      gfx.setCursor(x + 8, y + 41);
      gfx.print(l2);
    };

    if (displaySubMenu == MENU_HOME) {
      char netL1[24], netL2[24];
      if (apModeActive) snprintf(netL1, sizeof(netL1), "AP: %s", NetDefaults::AP_SETUP_SSID);
      else if (wifiHasIp) snprintf(netL1, sizeof(netL1), "WiFi: %s", wifiIpStr);
      else snprintf(netL1, sizeof(netL1), "WiFi: %s", wifiLastErrorStr);
      snprintf(netL2, sizeof(netL2), "ETH: %s", ethConnected ? ethIpStr : (ethHardwarePresent ? "Link Down" : "ERR: SPI"));
      drawCard(0, 0, "Network", netL1, netL2, (wifiHasIp || ethConnected) ? th.accent : TFT_ORANGE);

      char hwL1[24], hwL2[24];
      snprintf(hwL1, sizeof(hwL1), "ETH:%s AUD:%s", ethHardwarePresent ? "OK" : "ERR", es8388Detected ? "OK" : "ERR");
      snprintf(hwL2, sizeof(hwL2), "ASR:%s SD:%s", asrHardwarePresent ? "OK" : "ERR", sdMounted ? "OK" : "--");
      bool hwErr = (!ethHardwarePresent || !es8388Detected || !asrHardwarePresent);
      drawCard(1, 0, "Hardware", hwL1, hwL2, hwErr ? TFT_ORANGE : th.accent);

      char audL2[24];
      snprintf(audL2, sizeof(audL2), "Vol:%d%% %s", currentVolume, isMuted ? "(Muted)" : "");
      drawCard(0, 1, "Audio", config.audio_output.c_str(), audL2, th.accent);

      char dispL1[24], dispL2[24];
      snprintf(dispL1, sizeof(dispL1), "View: %s", styleSnap.c_str());
      snprintf(dispL2, sizeof(dispL2), "Br:%d%% Rot:%d", config.display_brightness, config.display_rotation);
      drawCard(1, 1, "Display", dispL1, dispL2, th.accent);

      char ledL2[24];
      snprintf(ledL2, sizeof(ledL2), "Col:%s %d%%", config.led_color.c_str(), config.led_brightness);
      drawCard(0, 2, "LEDs", config.led_mode.c_str(), ledL2, th.accent);

      drawCard(1, 2, "Help", "ASR Voice Words", "Controls & Setup", th.accent);
    } else if (displaySubMenu == MENU_NETWORK) {
      gfx.fillRoundRect(10, 34, 300, 84, 6, th.card);
      gfx.drawRoundRect(10, 34, 300, 84, 6, th.border);
      gfx.setTextColor(th.accent, th.card);
      gfx.setCursor(18, 44);
      gfx.print("Wi-Fi  (tap for details & retry)");
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 66);
      gfx.printf("SSID: %s  |  %s", config.wifi_ssid.length() ? config.wifi_ssid.c_str() : "<none>",
                 apModeActive ? "AP Mode" : (wifiHasIp ? wifiIpStr : "Disconnected"));
      gfx.setTextColor(wifiLastDisconnectReason ? TFT_ORANGE : th.textMuted, th.card);
      gfx.setCursor(18, 88);
      gfx.printf("Status: %s", wifiLastErrorStr);

      gfx.fillRoundRect(10, 128, 300, 84, 6, th.card);
      gfx.drawRoundRect(10, 128, 300, 84, 6, th.border);
      gfx.setTextColor(ethHardwarePresent ? th.accent : TFT_ORANGE, th.card);
      gfx.setCursor(18, 138);
      gfx.print("Ethernet (W5500)  (tap for details)");
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 160);
      gfx.printf("Link: %s", ethConnected ? ethIpStr : (ethHardwarePresent ? "Link Down" : "ERR: SPI probe failed"));
      gfx.setTextColor(th.textMuted, th.card);
      gfx.setCursor(18, 182);
      gfx.printf("Mode: %s  |  mDNS: %s.local", config.eth_dhcp_enabled ? "DHCP" : "Static", config.mdns_name.c_str());
    } else if (displaySubMenu == MENU_NET_WIFI) {
      gfx.fillRoundRect(10, 34, 300, 136, 6, th.card);
      gfx.setTextColor(th.accent, th.card);
      gfx.setCursor(18, 42);
      gfx.print("Wi-Fi Details  (< Top bar: Back)");
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 62);
      gfx.printf("SSID : %s (%s)", config.wifi_ssid.length() ? config.wifi_ssid.c_str() : "<none>",
                 config.dhcp_enabled ? "DHCP" : "Static");
      gfx.setCursor(18, 80);
      gfx.printf("IP   : %s", apModeActive ? NetDefaults::AP_SETUP_IP : (wifiHasIp ? wifiIpStr : "0.0.0.0"));
      gfx.setCursor(18, 98);
      uint8_t mac[6] = {};
      esp_read_mac(mac, ESP_MAC_WIFI_STA);
      gfx.printf("MAC  : %02X:%02X:%02X:%02X:%02X:%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
      gfx.setTextColor(wifiLastDisconnectReason ? TFT_ORANGE : th.textMuted, th.card);
      gfx.setCursor(18, 116);
      gfx.printf("State: %s", apModeActive ? "AP Setup (MP3-Setup)" : (wifiHasIp ? "Connected" : wifiLastErrorStr));
      gfx.setTextColor(th.textMuted, th.card);
      gfx.setCursor(18, 134);
      gfx.printf("Up: %lus | Dn: %lus",
                 wifiLastConnectedMs ? static_cast<unsigned long>((millis() - wifiLastConnectedMs) / 1000UL) : 0UL,
                 wifiLastDisconnectedMs ? static_cast<unsigned long>((millis() - wifiLastDisconnectedMs) / 1000UL) : 0UL);

      gfx.fillRoundRect(10, 178, 145, 48, 6, th.accent);
      gfx.setTextColor(TFT_BLACK, th.accent);
      gfx.setCursor(32, 198);
      gfx.print("Retry Wi-Fi");

      gfx.fillRoundRect(165, 178, 145, 48, 6, th.card);
      gfx.drawRoundRect(165, 178, 145, 48, 6, th.accent);
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(184, 198);
      gfx.print(apModeActive ? "Client Mode" : "AP Mode");
    } else if (displaySubMenu == MENU_NET_ETH) {
      gfx.fillRoundRect(10, 34, 300, 178, 6, th.card);
      gfx.setTextColor(ethHardwarePresent ? th.accent : TFT_ORANGE, th.card);
      gfx.setCursor(18, 42);
      gfx.print("Ethernet Details  (< Top bar: Back)");
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 64);
      gfx.printf("Chip : W5500 (%s)", ethHardwarePresent ? "Detected" : "ERR: SPI");
      gfx.setCursor(18, 84);
      gfx.printf("Link : %s (%s)", ethConnected ? "UP" : "DOWN", config.eth_dhcp_enabled ? "DHCP" : "Static");
      gfx.setCursor(18, 104);
      gfx.printf("IP   : %s", ethConnected ? ethIpStr : "0.0.0.0");
      gfx.setCursor(18, 124);
      uint8_t emac[6] = {};
      esp_read_mac(emac, ESP_MAC_ETH);
      gfx.printf("MAC  : %02X:%02X:%02X:%02X:%02X:%02X", emac[0], emac[1], emac[2], emac[3], emac[4], emac[5]);
      gfx.setTextColor(th.textMuted, th.card);
      gfx.setCursor(18, 144);
      gfx.printf("GW   : %s", config.eth_gateway.c_str());
      gfx.setCursor(18, 164);
      gfx.printf("Up: %lus | Dn: %lus",
                 ethLastConnectedMs ? static_cast<unsigned long>((millis() - ethLastConnectedMs) / 1000UL) : 0UL,
                 ethLastDisconnectedMs ? static_cast<unsigned long>((millis() - ethLastDisconnectedMs) / 1000UL) : 0UL);
    } else if (displaySubMenu == MENU_HARDWARE) {
      gfx.fillRoundRect(10, 34, 300, 192, 6, th.card);
      gfx.setTextColor(th.accent, th.card);
      gfx.setCursor(18, 42);
      gfx.print("Hardware & Modules  (< Tap top bar: Back)");
      gfx.setTextColor(ethHardwarePresent ? th.textMain : TFT_RED, th.card);
      gfx.setCursor(18, 64);
      gfx.printf("W5500 ETH : %s", ethHardwarePresent ? (ethConnected ? ethIpStr : "OK (Link Down)") : "ERR (SPI probe failed)");
      gfx.setTextColor(es8388Detected ? th.textMain : TFT_RED, th.card);
      gfx.setCursor(18, 84);
      gfx.printf("ES8388 AUD: %s", es8388Detected ? (es8388HpInserted ? "OK (HP Inserted)" : "OK (Speaker)") : "ERR (I2C not found)");
      gfx.setTextColor(asrHardwarePresent ? th.textMain : TFT_RED, th.card);
      gfx.setCursor(18, 104);
      gfx.printf("CI1302 ASR: %s", asrHardwarePresent ? "OK (UART G13/G14)" : "ERR (UART not detected)");
      gfx.setTextColor(sdMounted ? th.textMain : th.textMuted, th.card);
      gfx.setCursor(18, 124);
      gfx.printf("MicroSD   : %s", sdMounted ? sdCardTypeStr.c_str() : "Not Mounted");
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 144);
      gfx.printf("Power     : %s", pwrBuf);
      gfx.setTextColor(th.textMuted, th.card);
      gfx.setCursor(18, 164);
      gfx.printf("Free PSRAM: %u KB  |  Heap: %u KB",
                 static_cast<unsigned>(ESP.getFreePsram() / 1024U),
                 static_cast<unsigned>(ESP.getFreeHeap() / 1024U));
      gfx.fillRoundRect(10, 192, 300, 34, 6, th.accent);
      gfx.setTextColor(TFT_BLACK, th.accent);
      gfx.setCursor(76, 204);
      gfx.print("Tools (Reboot / Shutdown) >");
    } else if (displaySubMenu == MENU_TOOLS) {
      uint32_t upSec = millis() / 1000UL;
      gfx.fillRoundRect(10, 34, 300, 86, 6, th.card);
      gfx.setTextColor(th.accent, th.card);
      gfx.setCursor(18, 44);
      gfx.print("System Tools  (< Top bar: Back)");
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 72);
      gfx.printf("Uptime: %luh %lum %lus",
                 static_cast<unsigned long>(upSec / 3600UL),
                 static_cast<unsigned long>((upSec % 3600UL) / 60UL),
                 static_cast<unsigned long>(upSec % 60UL));

      gfx.fillRoundRect(10, 134, 145, 72, 6, th.accent);
      gfx.setTextColor(TFT_BLACK, th.accent);
      gfx.setCursor(52, 164);
      gfx.print("Reboot");

      gfx.fillRoundRect(165, 134, 145, 72, 6, TFT_RED);
      gfx.setTextColor(TFT_WHITE, TFT_RED);
      gfx.setCursor(198, 164);
      gfx.print("Shutdown");
    } else if (displaySubMenu == MENU_AUDIO) {
      gfx.fillRoundRect(10, 32, 300, 34, 6, th.card);
      gfx.setTextColor(th.accent, th.card);
      gfx.setCursor(18, 42);
      gfx.printf("Output: %s  (Vol:%d%%)", config.audio_output.c_str(), currentVolume);

      gfx.fillRoundRect(10, 72, 300, 34, 6, th.card);
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 82);
      gfx.printf("Built-in Speaker: %s  (tap)", config.internal_speaker_enabled ? "ON" : "OFF");

      gfx.fillRoundRect(10, 112, 300, 34, 6, th.card);
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 122);
      gfx.printf("Tap Sound: %s  (tap)", config.ui_tap_sound.c_str());

      gfx.fillRoundRect(10, 152, 300, 30, 6, th.card);
      gfx.drawRoundRect(10, 152, 300, 30, 6, th.border);
      gfx.setTextColor(th.accent, th.card);
      gfx.setCursor(18, 160);
      gfx.printf("BT Info: %s >", isBtConnected ? (btTargetSpeaker.length() ? btTargetSpeaker.c_str() : config.bt_speaker.c_str()) : "Not Connected");

      gfx.fillRoundRect(10, 188, 145, 42, 6, th.card);
      gfx.drawRoundRect(10, 188, 145, 42, 6, th.accent);
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(26, 202);
      gfx.print("Test Selected");

      gfx.fillRoundRect(165, 188, 145, 42, 6, th.accent);
      gfx.setTextColor(TFT_BLACK, th.accent);
      gfx.setCursor(184, 202);
      gfx.print("Test Built-in");
    } else if (displaySubMenu == MENU_BT_STATUS) {
      String target = btTargetSpeaker.length() ? btTargetSpeaker : config.bt_speaker;
      String mac = "--";
      auto it = config.bt_bdas.find(target);
      if (it != config.bt_bdas.end()) mac = it->second;
      const char* phaseStr = (btConnPhase == BT_PHASE_IDLE) ? "Idle"
                           : (btConnPhase == BT_PHASE_WAIT_DISCONN) ? "Disconnecting"
                           : (btConnPhase == BT_PHASE_DIRECT_PAGE) ? "Paging"
                           : (btConnPhase == BT_PHASE_INQUIRY) ? "Scanning"
                           : "Connecting";
      gfx.fillRoundRect(10, 34, 300, 186, 6, th.card);
      gfx.setTextColor(isBtConnected ? TFT_GREEN : TFT_ORANGE, th.card);
      gfx.setCursor(18, 44);
      gfx.printf("Bluetooth: %s (%s)", isBtConnected ? "Connected" : "Disconnected", phaseStr);
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 72);
      gfx.printf("Device: %s", target.length() ? target.c_str() : "<none>");
      gfx.setCursor(18, 98);
      gfx.printf("MAC   : %s", mac.c_str());
      gfx.setTextColor(th.textMuted, th.card);
      gfx.setCursor(18, 124);
      gfx.printf("A2DP: %s  |  BLE: %s", btA2dpActive ? "ON" : "OFF", bleActive ? "ON" : "OFF");
      gfx.setCursor(18, 150);
      gfx.printf("Coex: %s", config.bt_coex_mode.c_str());
    } else if (displaySubMenu == MENU_DISPLAY) {
      gfx.fillRoundRect(10, 32, 300, 42, 6, th.card);
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 46);
      gfx.printf("Screen View: %s", styleSnap.c_str());

      gfx.fillRoundRect(10, 80, 300, 42, 6, th.card);
      gfx.setCursor(18, 94);
      gfx.printf("Brightness: %d%%", config.display_brightness);

      gfx.fillRoundRect(10, 128, 300, 42, 6, th.card);
      gfx.setCursor(18, 142);
      gfx.printf("Orientation: %d deg", config.display_rotation);

      gfx.fillRoundRect(10, 176, 300, 42, 6, th.card);
      gfx.setCursor(18, 190);
      gfx.printf("Font Size: %s", config.display_font_size == 1 ? "Normal" : "Large");
    } else if (displaySubMenu == MENU_LEDS) {
      gfx.fillRoundRect(10, 34, 300, 52, 6, th.card);
      gfx.setTextColor(th.textMain, th.card);
      gfx.setCursor(18, 55);
      gfx.printf("LED Effect: %s  (tap to cycle)", config.led_mode.c_str());

      gfx.fillRoundRect(10, 96, 300, 52, 6, th.card);
      gfx.setCursor(18, 117);
      gfx.printf("LED Color: %s  (tap to cycle)", config.led_color.c_str());

      gfx.fillRoundRect(10, 158, 300, 52, 6, th.card);
      gfx.setCursor(18, 179);
      gfx.printf("LED Brightness: %d%%  (tap to step)", config.led_brightness);
    } else if (displaySubMenu == MENU_HELP) {
      gfx.fillRoundRect(10, 34, 300, 148, 6, th.card);
      gfx.setTextColor(th.accent, th.card);
      gfx.setCursor(18, 42);
      if (displayHelpPage == 0) {
        gfx.printf("ASR Voice Commands (%s)", asrHardwarePresent ? "OK" : "ERR: UART");
        gfx.setTextColor(TFT_GREEN, th.card);
        gfx.setCursor(18, 60);  gfx.print("Wake: \"Hi M Five\" or \"Hi ASR\"");
        gfx.setTextColor(th.textMain, th.card);
        gfx.setCursor(18, 82);  gfx.print("1. \"play pause\"   5. \"volume up\"");
        gfx.setCursor(18, 100); gfx.print("2. \"stop\"         6. \"volume down\"");
        gfx.setCursor(18, 118); gfx.print("3. \"next track\"   7. \"mute\"");
        gfx.setCursor(18, 136); gfx.print("4. \"prev track\"   8. \"next folder\"");
      } else if (displayHelpPage == 1) {
        gfx.printf("ASR Live Test (%s)", asrHardwarePresent ? "Listening" : "ERR: UART");
        gfx.setTextColor(TFT_GREEN, th.card);
        gfx.setCursor(18, 64);
        gfx.print("Wake: \"Hi M Five\" or \"Hi ASR\"");
        gfx.setTextColor(th.accent, th.card);
        gfx.setCursor(18, 90);
        gfx.printf("Heard : %s", asrLastPhrase.length() ? asrLastPhrase.c_str() : "<waiting...>");
        gfx.setTextColor(th.textMain, th.card);
        gfx.setCursor(18, 110);
        gfx.printf("Action: %s", asrLastAction.length() ? asrLastAction.c_str() : "--");
        gfx.setTextColor(th.textMuted, th.card);
        gfx.setCursor(18, 134);
        if (asrLastMs > 0) {
          gfx.printf("Last: %lus ago | Raw: %s", static_cast<unsigned long>((millis() - asrLastMs) / 1000UL), asrLastRawHex);
        } else {
          gfx.printf("Waiting... | Raw: %s", asrLastRawHex);
        }
      } else {
        gfx.print("Controls & Wi-Fi Setup");
        gfx.setTextColor(th.textMain, th.card);
        gfx.setCursor(18, 62);  gfx.print("Touch Bar: |<  Dirs  Play  >|");
        gfx.setCursor(18, 80);  gfx.print("Setup AP : MP3-Setup (192.168.4.1)");
        gfx.setCursor(18, 98);  gfx.printf("Web UI   : http://%s.local", config.mdns_name.c_str());
        gfx.setTextColor(th.textMuted, th.card);
        gfx.setCursor(18, 124); gfx.print("Menu auto-closes after 30s idle.");
      }
      gfx.fillRoundRect(10, 190, 300, 36, 6, th.accent);
      gfx.setTextColor(TFT_BLACK, th.accent);
      gfx.setCursor(98, 204);
      gfx.print(displayHelpPage == 0 ? "Next: ASR Test >" : (displayHelpPage == 1 ? "Next: Controls >" : "< Back: ASR Words"));
    }

    if (displaySpriteOk) displaySprite.pushSprite(0, 0);
    else gfx.endWrite();
    return;
  }

  // AP Setup Mode Card
  if (apModeActive && !displayApDismissed && !displayBrowseMode) {
    gfx.fillRoundRect(14, 34, 292, 152, 8, th.card);
    gfx.drawRoundRect(14, 34, 292, 152, 8, th.accent);
    gfx.setTextColor(th.accent, th.card);
    gfx.setTextSize(2);
    gfx.setCursor(26, 42);
    gfx.print("Wi-Fi Setup Mode");
    gfx.setTextSize(1);
    gfx.setTextColor(th.textMain, th.card);
    gfx.setCursor(26, 68);
    gfx.printf("1. Join Wi-Fi: %s", NetDefaults::AP_SETUP_SSID);
    gfx.setCursor(26, 86);
    gfx.printf("2. Open: http://%s", NetDefaults::AP_SETUP_IP);
    if (config.wifi_ssid.length() > 0) {
      gfx.setTextColor(TFT_ORANGE, th.card);
      gfx.setCursor(26, 104);
      gfx.printf("Saved: %s (%s)", config.wifi_ssid.c_str(), wifiLastErrorStr);
    }
    char pwrBuf[64];
    displayFormatPowerStatus(pwrBuf, sizeof(pwrBuf));
    gfx.setTextColor(th.textMuted, th.card);
    gfx.setCursor(26, 124);
    gfx.print(pwrBuf);
    gfx.setCursor(26, 142);
    gfx.printf("Local tracks: %s", folderSnap.c_str());

    gfx.fillRoundRect(14, 196, 140, 36, 6, th.accent);
    gfx.setTextColor(TFT_BLACK, th.accent);
    gfx.setCursor(44, 210);
    gfx.print("Local Player");

    gfx.fillRoundRect(166, 196, 140, 36, 6, th.card);
    gfx.setTextColor(th.textMain, th.card);
    gfx.setCursor(206, 210);
    gfx.print("Menu / Info");

    if (displaySpriteOk) displaySprite.pushSprite(0, 0);
    else gfx.endWrite();
    return;
  }

  // Browse Overlay Mode
  if (displayBrowseMode) {
    gfx.setTextColor(th.textMain, th.bg);
    gfx.setCursor(12, 34);
    gfx.print(tr(STR_FOLDERS_TAP));
    int y = 54;
    for (size_t i = 0; i < foldersSnap.size() && i < 6; i++) {
      bool actF = (foldersSnap[i] == folderSnap);
      gfx.fillRoundRect(10, y, 300, 26, 5, actF ? th.accent : th.card);
      gfx.setTextColor(actF ? TFT_BLACK : th.textMain, actF ? th.accent : th.card);
      gfx.setCursor(18, y + 9);
      gfx.print(foldersSnap[i]);
      y += 30;
    }
    if (displaySpriteOk) displaySprite.pushSprite(0, 0);
    else gfx.endWrite();
    return;
  }

  // Standby Clock Screen (keeps bottom touch bar + live network info visible)
  if ((displayStandbyOverride || (!playingSnap && !alarmSnap)) && standbySnap) {
    gfx.setTextColor(th.textMain, th.bg);
    gfx.setTextSize(4);
    gfx.setCursor(98, 56);
    gfx.print(clockBuf);
    gfx.setTextSize(1);
    gfx.setTextColor(th.textMuted, th.bg);
    gfx.setCursor(20, 110);
    String sub = String("Paused - ") + trackSnap;
    if (sub.length() > 46) sub = sub.substring(0, 43) + "...";
    gfx.print(sub);

    gfx.setTextColor(th.accent, th.bg);
    gfx.setCursor(20, 132);
    if (apModeActive) {
      gfx.printf("AP: %s (http://%s)", NetDefaults::AP_SETUP_SSID, NetDefaults::AP_SETUP_IP);
    } else if (ethConnected || wifiHasIp) {
      gfx.printf("Web: http://%s  |  http://%s.local", currentIpStr, config.mdns_name.c_str());
    } else {
      gfx.print("Network: Offline");
    }

    char pwrBuf[64];
    displayFormatPowerStatus(pwrBuf, sizeof(pwrBuf));
    gfx.setTextColor(th.textMuted, th.bg);
    gfx.setCursor(20, 152);
    gfx.print(pwrBuf);

    // Always draw Bottom Navigation Touch Bar
    gfx.fillRect(0, 200, 320, 40, th.topBar);
    gfx.drawFastHLine(0, 200, 320, th.border);
    static const char* standbyLabels[4] = {"|<", "Dirs", "Play", ">|"};
    for (int i = 0; i < 4; i++) {
      int bx = 8 + i * 78;
      uint16_t bg = (i == 2) ? th.accent : th.card;
      uint16_t fg = (i == 2) ? TFT_BLACK : th.textMain;
      gfx.fillRoundRect(bx, 206, 72, 28, 6, bg);
      gfx.setTextColor(fg, bg);
      gfx.setCursor(bx + 20, 216);
      gfx.print(standbyLabels[i]);
    }
    if (displaySpriteOk) displaySprite.pushSprite(0, 0);
    else gfx.endWrite();
    return;
  }

  // Main Visual Stage
  int stageY = 30;
  int stageH = (navSnap == "bottom") ? 166 : 206;
  int stageW = (navSnap == "side_left" || navSnap == "side_right") ? 268 : 320;
  int stageX = (navSnap == "side_left") ? 52 : 0;

  if (styleSnap == "cassette") {
    int cx = stageX + 16, cy = stageY + 8, cw = stageW - 32, ch = 110;
    gfx.fillRoundRect(cx, cy, cw, ch, 8, th.card);
    gfx.drawRoundRect(cx, cy, cw, ch, 8, th.border);
    // Corner screws
    for (int sx : {cx + 7, cx + cw - 7}) {
      for (int sy : {cy + 7, cy + ch - 7}) gfx.fillCircle(sx, sy, 2, th.textMuted);
    }
    // Top label strip
    gfx.fillRoundRect(cx + 18, cy + 8, cw - 36, 20, 3, th.bg);
    gfx.setTextColor(th.accent, th.bg);
    gfx.setCursor(cx + 24, cy + 12);
    gfx.print("SIDE A");
    // Recessed tape window
    gfx.fillRoundRect(cx + 32, cy + 34, cw - 64, 52, 6, th.bg);
    gfx.drawRoundRect(cx + 32, cy + 34, cw - 64, 52, 6, th.border);
    int rx1 = stageX + stageW / 2 - 48;
    int rx2 = stageX + stageW / 2 + 48;
    int ry  = cy + 60;
    if (playingSnap) displayCassetteAngle = (displayCassetteAngle + 15) % 360;
    for (int rx : {rx1, rx2}) {
      gfx.drawCircle(rx, ry, 20, th.textMuted);
      gfx.drawCircle(rx, ry, 14, th.accent);
      gfx.fillCircle(rx, ry, 5, th.textMain);
      for (int sp = 0; sp < 6; sp++) {
        float rad = (displayCassetteAngle + sp * 60) * 0.0174533f;
        gfx.drawLine(rx, ry, rx + static_cast<int>(cosf(rad) * 13), ry + static_cast<int>(sinf(rad) * 13), th.accent);
      }
    }
    // Bottom capstan housing
    gfx.fillRoundRect(cx + 56, cy + ch - 18, cw - 112, 14, 3, th.bg);
    gfx.fillCircle(cx + 76, cy + ch - 11, 3, th.textMuted);
    gfx.fillCircle(cx + cw - 76, cy + ch - 11, 3, th.textMuted);
  } else if (styleSnap == "vu_meter") {
    int lPct = min(100, static_cast<int>((audioPeakL * 100UL) / 32767UL));
    int rPct = min(100, static_cast<int>((audioPeakR * 100UL) / 32767UL));
    gfx.fillRoundRect(stageX + 16, stageY + 16, stageW - 32, 92, 8, th.card);
    gfx.setTextColor(th.textMuted, th.card);
    gfx.setCursor(stageX + 26, stageY + 30); gfx.print("L");
    gfx.setCursor(stageX + 26, stageY + 66); gfx.print("R");
    int barMax = stageW - 84;
    gfx.fillRect(stageX + 44, stageY + 28, barMax, 16, th.bg);
    gfx.fillRect(stageX + 44, stageY + 28, (barMax * lPct) / 100, 16, th.accent);
    gfx.fillRect(stageX + 44, stageY + 64, barMax, 16, th.bg);
    gfx.fillRect(stageX + 44, stageY + 64, (barMax * rPct) / 100, 16, th.accent);
  } else if (styleSnap == "large_clock") {
    gfx.setTextSize(4);
    gfx.setTextColor(th.accent, th.bg);
    gfx.setCursor(stageX + (stageW - 120) / 2, stageY + 34);
    gfx.print(clockBuf);
    gfx.setTextSize(1);
  } else {
    // Classic Album Art & Progress
    int boxSz = 96;
    int bx = stageX + 14;
    int by = stageY + 12;
    bool drewCover = false;
    if (showCovSnap) {
      String covPath = toLibraryFsPath(folderSnap) + "/cover.jpg";
      if (LittleFS.exists(covPath)) {
        File cf = LittleFS.open(covPath, "r");
        if (cf) {
          size_t csz = cf.size();
          if (csz > 0 && csz <= 32768) {
            uint8_t* jpgBuf = static_cast<uint8_t*>(psramFound() ? ps_malloc(csz) : malloc(csz));
            if (jpgBuf) {
              if (cf.read(jpgBuf, csz) == csz) {
                gfx.drawJpg(jpgBuf, csz, bx, by, boxSz, boxSz);
                drewCover = true;
              }
              free(jpgBuf);
            }
          }
          cf.close();
        }
      }
    }
    if (!drewCover) {
      gfx.fillRoundRect(bx, by, boxSz, boxSz, 8, th.card);
      gfx.drawRoundRect(bx, by, boxSz, boxSz, 8, th.border);
      gfx.setTextColor(th.accent, th.card);
      gfx.setTextSize(2);
      gfx.setCursor(bx + 26, by + 40);
      gfx.print("MP3");
      gfx.setTextSize(1);
    }
    gfx.setTextColor(th.textMain, th.bg);
    gfx.setCursor(bx + boxSz + 12, by + 18);
    String tShow = trackSnap;
    if (tShow.length() > 26) tShow = tShow.substring(0, 23) + "...";
    gfx.print(tShow);
    gfx.setTextColor(th.textMuted, th.bg);
    gfx.setCursor(bx + boxSz + 12, by + 42);
    gfx.print(folderSnap);
  }

  // Track Title & Progress Bar (Shared across styles)
  if (styleSnap != "album_art") {
    gfx.setTextColor(th.textMain, th.bg);
    gfx.setCursor(stageX + 16, stageY + 124);
    String tShow = trackSnap;
    if (tShow.length() > 42) tShow = tShow.substring(0, 39) + "...";
    gfx.print(tShow);
  }
  int barW = stageW - 32;
  int barY = stageY + stageH - 22;
  gfx.fillRect(stageX + 16, barY, barW, 5, th.card);
  if (durSnap > 0) {
    int fillW = min(barW, static_cast<int>((static_cast<uint64_t>(barW) * posSnap) / durSnap));
    gfx.fillRect(stageX + 16, barY, fillW, 5, th.accent);
  }

  // Bottom Navigation Touch Bar
  if (navSnap == "bottom") {
    gfx.fillRect(0, 200, 320, 40, th.topBar);
    gfx.drawFastHLine(0, 200, 320, th.border);
    const char* labels[4] = {"|<", "Dirs", playingSnap ? "Pause" : "Play", ">|"};
    for (int i = 0; i < 4; i++) {
      int bx = 8 + i * 78;
      uint16_t bg = (i == 2) ? th.accent : th.card;
      uint16_t fg = (i == 2) ? TFT_BLACK : th.textMain;
      gfx.fillRoundRect(bx, 206, 72, 28, 6, bg);
      gfx.setTextColor(fg, bg);
      gfx.setCursor(bx + 20, 216);
      gfx.print(labels[i]);
    }
  }

  if (displaySpriteOk) displaySprite.pushSprite(0, 0);
  else gfx.endWrite();
}

/**
 * @brief Process display and touch.
 */
inline void processDisplayAndTouch() {
  if (!boardHwReady) return;
  M5.update();

  // Capacitive A / B / C Bezel Buttons
#if HAS_BEZEL_BUTTONS > 0
  if (M5.BtnA.wasPressed()) executePlayerAction(config.display_touch_map["btn_a"]);
  if (M5.BtnB.wasPressed()) executePlayerAction(config.display_touch_map["btn_b"]);
  if (M5.BtnC.wasPressed()) executePlayerAction(config.display_touch_map["btn_c"]);
#endif

  // FT6336U Touch Gestures & Nav Bar
  auto t = M5.Touch.getDetail();
  if (t.wasPressed()) {
    core2WakeScreen();
    playUiSound(UI_SND_TAP);
    displayTouchStartX = t.x;
    displayTouchStartY = t.y;
    displayTouchActive = true;
  } else if (t.wasReleased() && displayTouchActive) {
    displayTouchActive = false;
    int dx = t.x - displayTouchStartX;
    int dy = t.y - displayTouchStartY;

    if (displayMenuMode) {
      displayMenuLastTouchMs = millis();
      if (t.y < 30) {
        if (displaySubMenu == MENU_NET_WIFI || displaySubMenu == MENU_NET_ETH) {
          displaySubMenu = MENU_NETWORK;
        } else if (displaySubMenu == MENU_TOOLS) {
          displaySubMenu = MENU_HARDWARE;
        } else if (displaySubMenu == MENU_BT_STATUS) {
          displaySubMenu = MENU_AUDIO;
        } else if (displaySubMenu != MENU_HOME) {
          displaySubMenu = MENU_HOME;
        } else {
          displayMenuMode = false;
        }
      } else if (displaySubMenu == MENU_HOME) {
        int col = (t.x < 160) ? 0 : 1;
        int row = (t.y < 96) ? 0 : (t.y < 162) ? 1 : 2;
        if (row == 0 && col == 0)      displaySubMenu = MENU_NETWORK;
        else if (row == 0 && col == 1) displaySubMenu = MENU_HARDWARE;
        else if (row == 1 && col == 0) displaySubMenu = MENU_AUDIO;
        else if (row == 1 && col == 1) displaySubMenu = MENU_DISPLAY;
        else if (row == 2 && col == 0) displaySubMenu = MENU_LEDS;
        else                           displaySubMenu = MENU_HELP;
      } else if (displaySubMenu == MENU_NETWORK) {
        if (t.y >= 34 && t.y < 120) displaySubMenu = MENU_NET_WIFI;
        else if (t.y >= 126 && t.y < 216) displaySubMenu = MENU_NET_ETH;
      } else if (displaySubMenu == MENU_NET_WIFI) {
        if (t.y >= 178) {
          if (t.x < 160) {
            M5.Display.fillScreen(TFT_BLACK);
            M5.Display.setTextColor(TFT_CYAN, TFT_BLACK);
            M5.Display.setTextSize(2);
            M5.Display.setCursor(20, 80);
            M5.Display.println("Connecting Wi-Fi...");
            M5.Display.setTextSize(1);
            M5.Display.setCursor(20, 115);
            M5.Display.printf("SSID: %s", config.wifi_ssid.c_str());
            wifiRetrySaved();
            M5.Display.fillScreen(TFT_BLACK);
            M5.Display.setTextSize(2);
            M5.Display.setCursor(20, 80);
            if (wifiHasIp) {
              M5.Display.setTextColor(TFT_GREEN, TFT_BLACK);
              M5.Display.println("Wi-Fi Connected!");
              M5.Display.setTextSize(1);
              M5.Display.setCursor(20, 115);
              M5.Display.printf("IP: %s", wifiIpStr);
              playUiSound(UI_SND_SUCCESS);
            } else {
              M5.Display.setTextColor(TFT_RED, TFT_BLACK);
              M5.Display.println("Wi-Fi Failed");
              M5.Display.setTextSize(1);
              M5.Display.setCursor(20, 115);
              M5.Display.print(wifiLastErrorStr);
              playUiSound(UI_SND_ERROR);
            }
            delay(1800);
          } else {
            if (apModeActive) wifiRetrySaved();
            else wifiStartApMode();
          }
        }
      } else if (displaySubMenu == MENU_HARDWARE) {
        if (t.y >= 190) displaySubMenu = MENU_TOOLS;
      } else if (displaySubMenu == MENU_TOOLS) {
        if (t.y >= 134 && t.y < 210) {
          if (t.x < 160) {
            playUiSound(UI_SND_WARNING, true);
            delay(150);
            ESP.restart();
          } else {
            playUiSound(UI_SND_WARNING, true);
            delay(150);
            M5.Power.powerOff();
          }
        }
      } else if (displaySubMenu == MENU_AUDIO) {
        if (t.y >= 32 && t.y < 68) {
          const char* nextOut = "i2s";
          if (config.audio_output == "i2s") nextOut = "bt_a2dp";
          else if (config.audio_output == "bt_a2dp") nextOut = es8388Detected ? "es8388" : "auto";
          else if (config.audio_output == "es8388") nextOut = "auto";
          else nextOut = "i2s";
          {
            ScopedLock lk(audioMutex);
            config.audio_output = nextOut;
            saveConfigLocked();
          }
        } else if (t.y >= 72 && t.y < 108) {
          {
            ScopedLock lk(audioMutex);
            config.internal_speaker_enabled = !config.internal_speaker_enabled;
            saveConfigLocked();
          }
          playUiSound(UI_SND_SUCCESS);
        } else if (t.y >= 112 && t.y < 148) {
          static const char* kTaps[5] = {"soft_pop", "crystal", "woodblock", "retro_blip", "off"};
          int cur = 0;
          for (int i = 0; i < 5; i++) {
            if (config.ui_tap_sound == kTaps[i]) { cur = i; break; }
          }
          {
            ScopedLock lk(audioMutex);
            config.ui_tap_sound = kTaps[(cur + 1) % 5];
            saveConfigLocked();
          }
          playUiSound(UI_SND_TAP, true);
        } else if (t.y >= 152 && t.y < 184) {
          displaySubMenu = MENU_BT_STATUS;
        } else if (t.y >= 188) {
          if (t.x < 160) {
            playSelectedOutputTestTone();
          } else {
            playUiSound(UI_SND_SUCCESS, true);
          }
        }
      } else if (displaySubMenu == MENU_DISPLAY) {
        if (t.y >= 32 && t.y < 76) {
          static const char* kStyles[4] = {"album_art", "cassette", "vu_meter", "large_clock"};
          int cur = 0;
          for (int i = 0; i < 4; i++) {
            if (config.display_visual_style == kStyles[i]) { cur = i; break; }
          }
          {
            ScopedLock lk(audioMutex);
            config.display_visual_style = kStyles[(cur + 1) % 4];
            saveConfigLocked();
          }
        } else if (t.y >= 80 && t.y < 124) {
          int b = config.display_brightness;
          int nb = (b < 40) ? 50 : (b < 65) ? 75 : (b < 90) ? 100 : 25;
          {
            ScopedLock lk(audioMutex);
            config.display_brightness = nb;
            saveConfigLocked();
          }
          applyDisplayConfig();
        } else if (t.y >= 128 && t.y < 172) {
          {
            ScopedLock lk(audioMutex);
            config.display_rotation = (config.display_rotation == 180) ? 0 : 180;
            saveConfigLocked();
          }
          applyDisplayConfig();
        } else if (t.y >= 176) {
          {
            ScopedLock lk(audioMutex);
            config.display_font_size = (config.display_font_size == 1) ? 2 : 1;
            saveConfigLocked();
          }
        }
      } else if (displaySubMenu == MENU_LEDS) {
        if (t.y >= 34 && t.y < 88) {
          static const char* kModes[10] = {"status", "vu", "strobe", "party", "rainbow", "sparkle", "fire", "breathe", "siren", "off"};
          int cur = 0;
          for (int i = 0; i < 10; i++) {
            if (config.led_mode == kModes[i]) { cur = i; break; }
          }
          {
            ScopedLock lk(audioMutex);
            config.led_mode = kModes[(cur + 1) % 10];
            saveConfigLocked();
          }
          updateStatusLed();
        } else if (t.y >= 94 && t.y < 150) {
          static const char* kCols[6] = {"cyan", "green", "purple", "orange", "red", "white"};
          int cur = 0;
          for (int i = 0; i < 6; i++) {
            if (config.led_color == kCols[i]) { cur = i; break; }
          }
          {
            ScopedLock lk(audioMutex);
            config.led_color = kCols[(cur + 1) % 6];
            saveConfigLocked();
          }
        } else if (t.y >= 156 && t.y < 214) {
          int b = config.led_brightness;
          int nb = (b < 40) ? 50 : (b < 65) ? 75 : (b < 90) ? 100 : 25;
          {
            ScopedLock lk(audioMutex);
            config.led_brightness = nb;
            saveConfigLocked();
          }
        }
      } else if (displaySubMenu == MENU_HELP) {
        if (t.y >= 188) {
          displayHelpPage = (displayHelpPage + 1) % 3;
        }
      }
      renderDisplayFrame();
    } else if (apModeActive && !displayApDismissed && !displayBrowseMode) {
      if (t.y < 28 && t.x >= 276) {
        displayMenuMode = true;
        displaySubMenu = MENU_HOME;
        displayMenuLastTouchMs = millis();
      } else if (t.y >= 194) {
        if (t.x < 160) displayApDismissed = true;
        else {
          displayMenuMode = true;
          displaySubMenu = MENU_HOME;
          displayMenuLastTouchMs = millis();
        }
      }
      renderDisplayFrame();
    } else if (displayBrowseMode) {
      if (t.y >= 54 && t.y < 234) {
        int idx = (t.y - 54) / 30;
        xSemaphoreTake(audioMutex, portMAX_DELAY);
        if (idx >= 0 && idx < static_cast<int>(folderList.size())) {
          switchFolderLocked(folderList[idx], isAudioSinkReady(), true);
          displayBrowseMode = false;
        }
        xSemaphoreGive(audioMutex);
      } else {
        displayBrowseMode = false;
      }
    } else if (abs(dx) > 45 && abs(dx) > abs(dy)) {
      static const char* kStyles[4] = {"album_art", "cassette", "vu_meter", "large_clock"};
      int cur = 0;
      for (int i = 0; i < 4; i++) {
        if (config.display_visual_style == kStyles[i]) { cur = i; break; }
      }
      int nextIdx = (dx < 0) ? ((cur + 1) % 4) : ((cur + 3) % 4);
      {
        ScopedLock lk(audioMutex);
        config.display_visual_style = kStyles[nextIdx];
        saveConfigLocked();
      }
      playUiChime(1000, 25);
      renderDisplayFrame();
    } else if (abs(dy) > 45 && abs(dy) > abs(dx)) {
      executePlayerAction(dy < 0 ? config.display_touch_map["swipe_up"] : config.display_touch_map["swipe_down"]);
    } else if (t.y < 30 && t.x >= 195 && t.x < 258) {
      displayMenuMode = true;
      displaySubMenu = MENU_BT_STATUS;
      displayMenuLastTouchMs = millis();
      renderDisplayFrame();
    } else if (t.y < 30 && t.x >= 260) {
      playUiSound(UI_SND_TAP);
      displayMenuMode = !displayMenuMode;
      if (displayMenuMode) {
        displaySubMenu = MENU_HOME;
        displayMenuLastTouchMs = millis();
      }
      renderDisplayFrame();
    } else if (config.display_nav_layout == "bottom" && t.y >= 200) {
      int btnIdx = constrain((t.x - 8) / 78, 0, 3);
      if (btnIdx == 0) executePlayerAction("prev");
      else if (btnIdx == 1) { displayBrowseMode = !displayBrowseMode; renderDisplayFrame(); }
      else if (btnIdx == 2) executePlayerAction("toggle");
      else executePlayerAction("next");
    } else if (t.y > 28 && t.y < 200) {
      if (t.x < 106) executePlayerAction(config.display_touch_map["tap_left"]);
      else if (t.x < 214) executePlayerAction(config.display_touch_map["tap_center"]);
      else executePlayerAction(config.display_touch_map["tap_right"]);
    }
  }

  // Screen Auto-Sleep (disabled when powered by USB/mains)
  if (isMainsPowered()) {
    if (!displayScreenAwake) {
      core2WakeScreen();
    }
  } else if (config.display_timeout_sec > 0 && displayScreenAwake) {
    if (millis() - displayLastTouchMs >= static_cast<uint32_t>(config.display_timeout_sec) * 1000UL) {
      displayScreenAwake = false;
      M5.Display.setBrightness(0);
    }
  }

  // Auto-close Quick Menu after 30s of inactivity
  if (displayMenuMode && displayMenuLastTouchMs != 0 && (millis() - displayMenuLastTouchMs >= 30000UL)) {
    displayMenuMode = false;
    displaySubMenu = MENU_HOME;
    renderDisplayFrame();
  }

  // Throttled PSRAM Sprite Redraw
  uint32_t interval = (isPlaying || displayBrowseMode) ? 150UL : 1000UL;
  if (displayScreenAwake && (millis() - displayLastRenderMs >= interval)) {
    displayLastRenderMs = millis();
    renderDisplayFrame();
  }
}
#else
/**
 * @brief Display get battery pct.
 * @return Result from displayGetBatteryPct.
 */
inline int displayGetBatteryPct() { return -1; }
inline bool isMainsPowered() { return true; }
inline void displayShowBootSplash(const char* statusLine) { (void)statusLine; }
/**
 * @brief Display sync rtc from system.
 */
inline void displaySyncRtcFromSystem() {}
/**
 * @brief Load display theme locked (caller must hold audioMutex).
 */
inline void loadDisplayThemeLocked() {}
/**
 * @brief Apply display config.
 */
inline void applyDisplayConfig() {}
/**
 * @brief Init board hardware.
 */
inline void initBoardHardware() {
  auto cfg = M5.config();
  cfg.internal_spk = false;
  M5.begin(cfg);
}
/**
 * @brief Execute player action.
 * @param act Parameter for executePlayerAction.
 */
inline void executePlayerAction(const String& act) { (void)act; }
/**
 * @brief Process display and touch.
 */
inline void processDisplayAndTouch() { M5.update(); }
#endif
