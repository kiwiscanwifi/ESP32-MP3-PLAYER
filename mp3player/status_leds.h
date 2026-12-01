/**
 * @file status_leds.h
 * Project: ESP32-MP3-PLAYER
 * @brief Zero-IRAM SK6812 RGB LED bit-bang driver, stereo VU bar visualizer, and status LED manager.
 *
 * Dependencies: Arduino.h, soc/gpio_struct.h, xtensa/core-macros.h, FreeRTOS.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Renamed from core2_leds.h, added zero-IRAM SK6812 bit-bang and <10 LED safe VU bar.
 */
#pragma once
#include <Arduino.h>
#if HAS_SIDE_LEDS && (LED_COUNT > 0)
#include <soc/gpio_struct.h>
#include <xtensa/core-macros.h>
#include <freertos/FreeRTOS.h>
#include <freertos/portmacro.h>

extern volatile uint16_t audioPeakL;
extern volatile uint16_t audioPeakR;
extern bool ledOverrideActive;

static portMUX_TYPE statusLedMux = portMUX_INITIALIZER_UNLOCKED;
static RgbColor statusLedFrame[LED_COUNT] = {};
static RgbColor statusLedLastShownFrame[LED_COUNT] = {};
static bool statusLedsInited = false;
static uint32_t statusLedLastVuMs = 0;

/** @brief Bit-bang GRB pixel frame to SK6812 strip without RMT or IRAM usage. */
inline void sk6812Show10(const RgbColor leds[LED_COUNT]) {
  if (!statusLedsInited) return;

  uint32_t mhz = getCpuFrequencyMhz();
  if (mhz == 0) mhz = 240;
  // SK6812 timings: T0H=0.30us, T0L=0.90us, T1H=0.60us, T1L=0.60us (1.20us bit period)
  const uint32_t t0h = (mhz * 300U) / 1000U;
  const uint32_t t0l = (mhz * 900U) / 1000U;
  const uint32_t t1h = (mhz * 600U) / 1000U;
  const uint32_t t1l = (mhz * 600U) / 1000U;
  const uint32_t pinMask = (1UL << LED_PIN);
  const int bright = constrain(config.led_brightness, 0, 100);

  uint8_t grb[LED_COUNT * 3];
  for (int i = 0; i < LED_COUNT; i++) {
    grb[i * 3 + 0] = static_cast<uint8_t>((static_cast<uint16_t>(leds[i].g) * bright) / 100U);
    grb[i * 3 + 1] = static_cast<uint8_t>((static_cast<uint16_t>(leds[i].r) * bright) / 100U);
    grb[i * 3 + 2] = static_cast<uint8_t>((static_cast<uint16_t>(leds[i].b) * bright) / 100U);
  }

  portENTER_CRITICAL(&statusLedMux);
  for (int bIdx = 0; bIdx < LED_COUNT * 3; bIdx++) {
    uint8_t byteVal = grb[bIdx];
    for (int bit = 7; bit >= 0; bit--) {
      bool one = (byteVal & (1U << bit)) != 0;
      uint32_t hiCycles = one ? t1h : t0h;
      uint32_t loCycles = one ? t1l : t0l;
      uint32_t tStart = xthal_get_ccount();
      GPIO.out_w1ts = pinMask;
      while ((xthal_get_ccount() - tStart) < hiCycles) {}
      tStart = xthal_get_ccount();
      GPIO.out_w1tc = pinMask;
      while ((xthal_get_ccount() - tStart) < loCycles) {}
    }
  }
  portEXIT_CRITICAL(&statusLedMux);
  delayMicroseconds(85); // >80 us SK6812 latch reset
}

/**
 * @brief Status leds init.
 */
inline void statusLedsInit() {
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
  statusLedsInited = true;
  for (int i = 0; i < LED_COUNT; i++) {
    statusLedFrame[i] = LED_BLACK;
    statusLedLastShownFrame[i] = LED_BLACK;
  }
  sk6812Show10(statusLedFrame);
}

/**
 * @brief Status leds set solid.
 * @param color Parameter for statusLedsSetSolid.
 */
inline void statusLedsSetSolid(RgbColor color) {
  if (!statusLedsInited) return;
  RgbColor target = (config.led_mode == "off") ? LED_BLACK : color;
  bool changed = false;
  for (int i = 0; i < LED_COUNT; i++) {
    statusLedFrame[i] = target;
    if (statusLedLastShownFrame[i] != target) {
      statusLedLastShownFrame[i] = target;
      changed = true;
    }
  }
  if (changed) {
    sk6812Show10(statusLedFrame);
  }
}

/**
 * @brief Vu bar color.
 * @param levelIdx Parameter for vuBarColor.
 * @return Result from vuBarColor.
 */
inline RgbColor vuBarColor(int levelIdx) {
  if (levelIdx <= 2) return LED_GREEN;
  if (levelIdx == 3) return LED_YELLOW;
  return LED_RED;
}

/**
 * @brief Status leds process vu.
 */
inline void statusLedsProcessVu() {
  if (!statusLedsInited) return;
  if (config.led_mode != "vu" || !isPlaying || isMuted || ledOverrideActive) return;

  unsigned long now = millis();
  if (now - statusLedLastVuMs < 50UL) return; // ~20 Hz refresh
  statusLedLastVuMs = now;

  // Map 0..32767 peak to 0..5 LEDs per side (safe for LED_COUNT < 10)
#if LED_COUNT >= 10
  int rightLvl = constrain(static_cast<int>((static_cast<uint32_t>(audioPeakR) * 5U) / 20000U), 0, 5);
  int leftLvl  = constrain(static_cast<int>((static_cast<uint32_t>(audioPeakL) * 5U) / 20000U), 0, 5);

  // Right side: LEDs 0..4 (bottom-to-top); Left side: LEDs 9..5 (bottom-to-top)
  for (int i = 0; i < 5; i++) {
    statusLedFrame[i] = (i < rightLvl) ? vuBarColor(i) : LED_BLACK;
    statusLedFrame[9 - i] = (i < leftLvl) ? vuBarColor(i) : LED_BLACK;
  }
#else
  uint16_t peak = max(audioPeakL, audioPeakR);
  int lvl = constrain(static_cast<int>((static_cast<uint32_t>(peak) * 5U) / 20000U), 0, 5);
  statusLedFrame[0] = (lvl > 0) ? vuBarColor(lvl - 1) : LED_BLACK;
#endif

  bool changed = false;
  for (int i = 0; i < LED_COUNT; i++) {
    if (statusLedLastShownFrame[i] != statusLedFrame[i]) {
      statusLedLastShownFrame[i] = statusLedFrame[i];
      changed = true;
    }
  }
  if (changed) {
    sk6812Show10(statusLedFrame);
  }
}
#else
/**
 * @brief Status leds init.
 */
inline void statusLedsInit() {}
/**
 * @brief Status leds set solid.
 * @param color Parameter for statusLedsSetSolid.
 */
inline void statusLedsSetSolid(RgbColor color) { (void)color; }
/**
 * @brief Status leds process vu.
 */
inline void statusLedsProcessVu() {}
#endif

RgbColor currentLedColor          = LED_BLACK;
bool ledColorSet                  = false;
RgbColor ledOverrideColor         = LED_BLACK;
uint32_t ledOverrideUntilMs       = 0;
bool ledOverrideActive            = false;

/** @brief Idempotently set solid status color across side LEDs. */
void setLedColor(RgbColor color) {
  if (!ledColorSet || color != currentLedColor) {
    currentLedColor = color;
    ledColorSet = true;
    statusLedsSetSolid(color);
  }
}

/** @brief Temporarily flash status LEDs for durationMs without blocking Core 1. */
void flashLedNonBlocking(RgbColor color, uint32_t durationMs) {
  ledOverrideColor = color;
  ledOverrideUntilMs = millis() + durationMs;
  ledOverrideActive = true;
  setLedColor(color);
}

/** @brief Refresh status LED color based on active playback, upload, alarm, and Wi-Fi state. */
void updateStatusLed() {
  if (ledOverrideActive) {
    if (static_cast<int32_t>(ledOverrideUntilMs - millis()) > 0) {
      setLedColor(ledOverrideColor);
      return;
    }
    ledOverrideActive = false;
  }

  if (config.led_mode == "vu" && isPlaying && !isMuted) {
    return;
  }

  if (isUploading) {
    setLedColor(LED_PURPLE);
  } else if (isAlarming) {
    setLedColor(LED_MAGENTA);
  } else if (!wifiEnabled) {
    setLedColor(isPlaying ? LED_CYAN : LED_BLUE);
  } else if (isPlaying) {
    setLedColor(LED_GREEN);
  } else {
    setLedColor(apModeActive ? LED_ORANGE : LED_YELLOW);
  }
}
