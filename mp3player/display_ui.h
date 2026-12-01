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
 */
#pragma once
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
  uint8_t rot = (config.display_rotation == 180) ? 3 : 1;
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
  cfg.internal_spk  = false; // i2s_audio.h owns I2S_NUM_0
  cfg.external_spk  = false;
  cfg.internal_rtc  = true;
  M5.begin(cfg);
  M5.Display.setRotation(1);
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

  int bat = displayGetBatteryPct();
  if (bat >= 0) {
    gfx.setTextColor(th.accent, th.topBar);
    gfx.setCursor(268, 9);
    gfx.printf("%d%%", bat);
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

  // Standby Clock Screen
  if ((displayStandbyOverride || (!playingSnap && !alarmSnap)) && standbySnap) {
    gfx.setTextColor(th.textMain, th.bg);
    gfx.setTextSize(4);
    gfx.setCursor(98, 76);
    gfx.print(clockBuf);
    gfx.setTextSize(1);
    gfx.setTextColor(th.textMuted, th.bg);
    gfx.setCursor(24, 134);
    String sub = String("Paused - ") + trackSnap;
    if (sub.length() > 44) sub = sub.substring(0, 41) + "...";
    gfx.print(sub);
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
    gfx.fillRoundRect(stageX + 20, stageY + 12, stageW - 40, 102, 8, th.card);
    gfx.drawRoundRect(stageX + 20, stageY + 12, stageW - 40, 102, 8, th.border);
    int rx1 = stageX + stageW / 2 - 52;
    int rx2 = stageX + stageW / 2 + 52;
    int ry  = stageY + 62;
    if (playingSnap) displayCassetteAngle = (displayCassetteAngle + 15) % 360;
    for (int rx : {rx1, rx2}) {
      gfx.drawCircle(rx, ry, 20, th.accent);
      gfx.fillCircle(rx, ry, 5, th.textMain);
      float rad = displayCassetteAngle * 0.0174533f;
      gfx.drawLine(rx, ry, rx + static_cast<int>(cosf(rad) * 16), ry + static_cast<int>(sinf(rad) * 16), th.accent);
    }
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
    static const char* labels[5] = {"|<", "Vol-", "Play", "Vol+", ">|"};
    for (int i = 0; i < 5; i++) {
      int bx = 6 + i * 62;
      uint16_t bg = (i == 2) ? th.accent : th.card;
      uint16_t fg = (i == 2) ? TFT_BLACK : th.textMain;
      gfx.fillRoundRect(bx, 206, 58, 28, 6, bg);
      gfx.setTextColor(fg, bg);
      gfx.setCursor(bx + 16, 216);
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
    displayTouchStartX = t.x;
    displayTouchStartY = t.y;
    displayTouchActive = true;
  } else if (t.wasReleased() && displayTouchActive) {
    displayTouchActive = false;
    int dx = t.x - displayTouchStartX;
    int dy = t.y - displayTouchStartY;

    if (displayBrowseMode) {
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
      if (displayTouchStartY < 50) executePlayerAction(config.display_touch_map["swipe_top"]);
      else if (displayTouchStartY > 180) executePlayerAction(config.display_touch_map["swipe_bottom"]);
    } else if (abs(dy) > 45 && abs(dy) > abs(dx)) {
      executePlayerAction(dy < 0 ? config.display_touch_map["swipe_up"] : config.display_touch_map["swipe_down"]);
    } else if (config.display_nav_layout == "bottom" && t.y >= 200) {
      int btnIdx = constrain((t.x - 6) / 62, 0, 4);
      static const char* navActs[5] = {"prev", "vol_down", "toggle", "vol_up", "next"};
      executePlayerAction(navActs[btnIdx]);
    } else if (t.y > 28 && t.y < 200) {
      if (t.x < 106) executePlayerAction(config.display_touch_map["tap_left"]);
      else if (t.x < 214) executePlayerAction(config.display_touch_map["tap_center"]);
      else executePlayerAction(config.display_touch_map["tap_right"]);
    }
  }

  // Screen Auto-Sleep
  if (config.display_timeout_sec > 0 && displayScreenAwake) {
    if (millis() - displayLastTouchMs >= static_cast<uint32_t>(config.display_timeout_sec) * 1000UL) {
      displayScreenAwake = false;
      M5.Display.setBrightness(0);
    }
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
