/**
 * @file watchdog.h
 * Project: ESP32-MP3-PLAYER
 * @brief Core 1 ESP-IDF task watchdog initialization, feeding, and reset reason helpers.
 *
 * Dependencies: Arduino.h, esp_task_wdt.h, esp_system.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added Core 1 ESP-IDF task watchdog setup, feed, and hardware reset reason string helper.
 */
#pragma once
#include <Arduino.h>
#include <esp_task_wdt.h>
#include <esp_system.h>

/**
 * @brief Arm the ESP-IDF task watchdog and subscribe the Core 1 Arduino loop task.
 * @param timeoutSec Watchdog timeout threshold in seconds (default 30).
 */
inline void initCore1Watchdog(uint32_t timeoutSec = 30) {
  esp_task_wdt_config_t cfg = {};
  cfg.timeout_ms     = timeoutSec * 1000UL;
  cfg.idle_core_mask = (1U << 0); // Keep Core 0 idle task watched
  cfg.trigger_panic  = true;

  if (esp_task_wdt_reconfigure(&cfg) != ESP_OK) {
    esp_task_wdt_init(&cfg);
  }
  esp_err_t err = esp_task_wdt_add(NULL); // Subscribe Core 1 loopTask
  Serial.printf("[WDT] Core 1 task watchdog armed (%lus, err=%d)\n",
                static_cast<unsigned long>(timeoutSec), static_cast<int>(err));
}

/**
 * @brief Reset the Core 1 task watchdog timer to prevent timeout panic during long ops.
 */
inline void feedCore1Watchdog() {
  esp_task_wdt_reset();
}

/**
 * @brief Convert the last ESP32 hardware reset reason enum to a short lowercase string.
 * @return Null-terminated reset reason string ("poweron", "sw", "panic", etc.).
 */
inline const char* getResetReasonStr() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON:  return "poweron";
    case ESP_RST_SW:       return "sw";
    case ESP_RST_PANIC:    return "panic";
    case ESP_RST_INT_WDT:  return "int_wdt";
    case ESP_RST_TASK_WDT: return "task_wdt";
    case ESP_RST_WDT:      return "wdt";
    case ESP_RST_BROWNOUT: return "brownout";
    default:               return "other";
  }
}
