/**
 * @file hw_button.h
 * Project: ESP32-MP3-PLAYER
 * @brief Non-blocking physical button debounce, short-press, and long-press state machine.
 *
 * Dependencies: Arduino.h, board_config.h (BTN_PIN).
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added BTN_PIN board guard and uint32_t 30 ms debounce state machine.
 */
#pragma once
#include <Arduino.h>

#if BTN_PIN >= 0
bool btnLastRaw                   = HIGH;
bool btnStableState               = HIGH;
uint32_t btnLastChangeMs          = 0;
uint32_t btnPressedAtMs           = 0;
bool btnLongPressFired            = false;
bool btnAlarmCancelledOnPress     = false;

/** @brief Configure physical button GPIO as digital input. */
inline void initHwButton() {
  pinMode(BTN_PIN, INPUT);
}

/** @brief Poll physical button with 30 ms debounce and dispatch short/long press actions. */
void processButton() {
  bool raw = digitalRead(BTN_PIN);
  uint32_t nowMs = millis();

  if (raw != btnLastRaw) {
    btnLastRaw = raw;
    btnLastChangeMs = nowMs;
  }

  if ((nowMs - btnLastChangeMs) < 30) {
    return;
  }

  if (raw != btnStableState) {
    btnStableState = raw;
    if (btnStableState == LOW) {
      btnPressedAtMs = nowMs;
      btnLongPressFired = false;
      btnAlarmCancelledOnPress = false;

      if (isAlarming) {
        ScopedLock lk(audioMutex);
        cancelAlarmLocked();
        btnAlarmCancelledOnPress = true;
      }
    } else {
      if (!btnLongPressFired && !btnAlarmCancelledOnPress) {
        requestPlayOrReconnect(0, true);
      }
      btnLongPressFired = false;
      btnAlarmCancelledOnPress = false;
    }
  } else if (btnStableState == LOW && !btnAlarmCancelledOnPress && !btnLongPressFired) {
    if (nowMs - btnPressedAtMs >= 2000) {
      btnLongPressFired = true;
      if (wifiEnabled) {
        server.stop();
        stopMdnsIfRunning();
        esp_wifi_disconnect();
        esp_wifi_stop();
        wifiEnabled = false;
        wifiHasIp = false;
        wifiStaConnected = false;
        strlcpy(currentIpStr, "0.0.0.0", sizeof(currentIpStr));
        flashLedNonBlocking(LED_WHITE, 350);
      } else {
        setupWiFi();
        server.begin();
        flashLedNonBlocking(LED_CYAN, 350);
      }
    }
  }
}
#else
/**
 * @brief Init hw button.
 */
inline void initHwButton() {}
/**
 * @brief Process button.
 */
inline void processButton() {}
#endif
