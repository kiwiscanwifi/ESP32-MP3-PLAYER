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
#include <NetworkClient.h>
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

inline RgbColor ledPresetColor() {
  if (config.led_color == "green")  return LED_GREEN;
  if (config.led_color == "purple") return LED_PURPLE;
  if (config.led_color == "orange") return LED_ORANGE;
  if (config.led_color == "red")    return LED_RED;
  if (config.led_color == "white")  return LED_WHITE;
  return LED_CYAN;
}

inline RgbColor ledHueWheel(uint8_t pos) {
  pos = 255 - pos;
  if (pos < 85) return {static_cast<uint8_t>(255 - pos * 3), 0, static_cast<uint8_t>(pos * 3)};
  if (pos < 170) { pos -= 85; return {0, static_cast<uint8_t>(pos * 3), static_cast<uint8_t>(255 - pos * 3)}; }
  pos -= 170;
  return {static_cast<uint8_t>(pos * 3), static_cast<uint8_t>(255 - pos * 3), 0};
}

/**
 * @brief Status leds process vu and kid-friendly animated effects.
 */
inline void statusLedsProcessVu() {
  if (!statusLedsInited || ledOverrideActive || config.led_mode == "off") return;

  unsigned long now = millis();
  if (config.led_mode == "status") {
    static bool internetOnline = true;
    static uint32_t lastInetCheckMs = 0;
    bool hasNet = (wifiHasIp || ethConnected);
    if (hasNet && (lastInetCheckMs == 0 || (now - lastInetCheckMs >= 30000UL))) {
      lastInetCheckMs = now;
      NetworkClient probe;
      probe.setTimeout(1);
      internetOnline = probe.connect(IPAddress(1, 1, 1, 1), 53, 800);
      probe.stop();
    }
    if (now - statusLedLastVuMs < 350UL) return;
    statusLedLastVuMs = now;
    RgbColor c = !hasNet ? LED_ORANGE
               : (!internetOnline ? ((((now / 350UL) % 2UL) == 0) ? LED_RED : LED_BLACK) : ledPresetColor());
    for (int i = 0; i < LED_COUNT; i++) statusLedFrame[i] = c;
  } else {
    if (now - statusLedLastVuMs < 50UL) return; // ~20 Hz refresh
    statusLedLastVuMs = now;
  }

  if (config.led_mode == "status") {
    // Frame already populated above
  } else if (config.led_mode == "vu") {
    if (!isPlaying || isMuted) return;
#if LED_COUNT >= 10
    int rightLvl = constrain(static_cast<int>((static_cast<uint32_t>(audioPeakR) * 5U) / 20000U), 0, 5);
    int leftLvl  = constrain(static_cast<int>((static_cast<uint32_t>(audioPeakL) * 5U) / 20000U), 0, 5);
    for (int i = 0; i < 5; i++) {
      statusLedFrame[i] = (i < rightLvl) ? vuBarColor(i) : LED_BLACK;
      statusLedFrame[9 - i] = (i < leftLvl) ? vuBarColor(i) : LED_BLACK;
    }
#else
    uint16_t peak = max(audioPeakL, audioPeakR);
    int lvl = constrain(static_cast<int>((static_cast<uint32_t>(peak) * 5U) / 20000U), 0, 5);
    statusLedFrame[0] = (lvl > 0) ? vuBarColor(lvl - 1) : LED_BLACK;
#endif
  } else if (config.led_mode == "strobe") {
    uint16_t peak = (isPlaying && !isMuted) ? max(audioPeakL, audioPeakR) : 0;
    RgbColor c = (peak > 9000) ? ledPresetColor() : LED_BLACK;
    for (int i = 0; i < LED_COUNT; i++) statusLedFrame[i] = c;
  } else if (config.led_mode == "party") {
    uint16_t peak = (isPlaying && !isMuted) ? max(audioPeakL, audioPeakR) : 0;
    uint8_t baseHue = static_cast<uint8_t>((now / 25UL) & 0xFF);
    for (int i = 0; i < LED_COUNT; i++) {
      statusLedFrame[i] = (peak > 4500 || !isPlaying) ? ledHueWheel(static_cast<uint8_t>(baseHue + i * 28)) : LED_BLACK;
    }
  } else if (config.led_mode == "rainbow") {
    uint8_t baseHue = static_cast<uint8_t>((now / 30UL) & 0xFF);
    for (int i = 0; i < LED_COUNT; i++) {
      statusLedFrame[i] = ledHueWheel(static_cast<uint8_t>(baseHue + i * 24));
    }
  } else if (config.led_mode == "sparkle") {
    for (int i = 0; i < LED_COUNT; i++) {
      statusLedFrame[i] = (random(0, 10) == 0) ? ledHueWheel(static_cast<uint8_t>(random(0, 256))) : LED_BLACK;
    }
  } else if (config.led_mode == "fire") {
    for (int i = 0; i < LED_COUNT; i++) {
      uint8_t r = static_cast<uint8_t>(random(150, 256));
      uint8_t g = static_cast<uint8_t>(random(20, 95));
      statusLedFrame[i] = {r, g, 0};
    }
  } else if (config.led_mode == "breathe") {
    uint32_t phase = (now / 20UL) % 200UL;
    uint8_t scale = static_cast<uint8_t>((phase < 100UL) ? (phase * 255UL / 100UL) : ((200UL - phase) * 255UL / 100UL));
    RgbColor base = ledPresetColor();
    RgbColor c = {
      static_cast<uint8_t>((static_cast<uint16_t>(base.r) * scale) / 255U),
      static_cast<uint8_t>((static_cast<uint16_t>(base.g) * scale) / 255U),
      static_cast<uint8_t>((static_cast<uint16_t>(base.b) * scale) / 255U)
    };
    for (int i = 0; i < LED_COUNT; i++) statusLedFrame[i] = c;
  } else if (config.led_mode == "siren") {
    bool phase = ((now / 220UL) % 2UL) == 0;
    for (int i = 0; i < LED_COUNT; i++) {
      bool leftSide = (i >= (LED_COUNT / 2));
      statusLedFrame[i] = (leftSide == phase) ? LED_RED : LED_BLUE;
    }
  }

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
