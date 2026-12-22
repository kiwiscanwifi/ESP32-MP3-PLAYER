/**
 * @file serial_cli.h
 * Project: ESP32-MP3-PLAYER
 * @brief Non-blocking USB Serial diagnostic and provisioning CLI (WIFI, STATUS, LS, BT_UNBOND, FORMAT).
 *
 * Dependencies: Arduino.h, LittleFS.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Non-blocking USB Serial provisioning CLI (WIFI, STATUS, LS, BT_UNBOND, FORMAT).
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>

/** @brief Poll Serial RX for newline-terminated administrative commands without blocking. */
void processSerialConfig() {
  static String serialCmdBuf = "";
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\r' || c == '\n') {
      serialCmdBuf.trim();
      if (serialCmdBuf.length() > 0) {
        if (serialCmdBuf.startsWith("WIFI:")) {
          String rest = serialCmdBuf.substring(5);
          int sep = rest.indexOf('|');
          String newSsid = (sep >= 0) ? rest.substring(0, sep) : rest;
          String newPass = (sep >= 0) ? rest.substring(sep + 1) : "";
          newSsid.trim();
          if (newSsid.length() > 0) {
            {
              ScopedLock lk(audioMutex);
              config.wifi_ssid = newSsid;
              config.wifi_password = newPass;
              saveConfigLocked();
            }
            Serial.printf("[SERIAL] Saved Wi-Fi SSID '%s' to %s. Rebooting...\n", newSsid.c_str(), AppPaths::CONFIG_JSON);
            Serial.flush();
            delay(200);
            ESP.restart();
          } else {
            Serial.println("[SERIAL] Error: empty SSID");
          }
        } else if (serialCmdBuf == "STATUS") {
          Serial.printf("[SERIAL] IP=%s apMode=%d ssid='%s' freeHeap=%u maxAlloc=%u loopStackMin=%u btConn=%d audioStart=%d\n",
                        currentIpStr,
                        apModeActive ? 1 : 0,
                        config.wifi_ssid.c_str(),
                        ESP.getFreeHeap(),
                        ESP.getMaxAllocHeap(),
                        static_cast<unsigned int>(uxTaskGetStackHighWaterMark(NULL)),
                        isBtConnected ? 1 : 0,
                        isBtAudioStarted ? 1 : 0);
        } else if (serialCmdBuf == "LS") {
          ScopedLock lk(audioMutex);
          size_t usedB = LittleFS.usedBytes();
          size_t totalB = LittleFS.totalBytes();
          Serial.printf("[SERIAL] LittleFS used=%u / total=%u bytes\n",
                        static_cast<unsigned int>(usedB),
                        static_cast<unsigned int>(totalB));
          File root = LittleFS.open("/");
          if (root && root.isDirectory()) {
            File entry = root.openNextFile();
            while (entry) {
              Serial.printf("[SERIAL]   %s (%u bytes%s)\n",
                            entry.name(),
                            static_cast<unsigned int>(entry.size()),
                            entry.isDirectory() ? ", DIR" : "");
              entry.close();
              entry = root.openNextFile();
            }
            root.close();
          }
        } else if (serialCmdBuf == "BT_UNBOND") {
#if HAS_CLASSIC_BT_A2DP
          int bondNum = esp_bt_gap_get_bond_device_num();
          int removed = 0;
          if (bondNum > 0) {
            int count = min(bondNum, 16);
            esp_bd_addr_t bonds[16];
            if (esp_bt_gap_get_bond_device_list(&count, bonds) == ESP_OK) {
              for (int i = 0; i < count; i++) {
                if (esp_bt_gap_remove_bond_device(bonds[i]) == ESP_OK) removed++;
              }
            }
          }
          Serial.printf("[SERIAL] Cleared %d BT bonds (was %d)\n", removed, bondNum);
#else
          Serial.println("[SERIAL] Classic BT not supported on this board");
#endif
        } else if (serialCmdBuf == "hwdiag" || serialCmdBuf == "HWDIAG") {
          Serial.printf("[HWDIAG] ETH=%d ES8388=%d(MCU=%d,HP=%d) ASR=%d WiFi=%d(%s) BT=%d\n",
                        ethHardwarePresent ? 1 : 0,
                        es8388Detected ? 1 : 0,
                        es8388McuDetected ? 1 : 0,
                        es8388HpInserted ? 1 : 0,
                        asrHardwarePresent ? 1 : 0,
                        wifiHasIp ? 1 : 0,
                        wifiIpStr,
                        isBtConnected ? 1 : 0);
#if HAS_ES8388_CODEC
          Serial.print("[HWDIAG] In_I2C:");
          for (uint8_t addr = 0x08; addr < 0x78; addr++) {
            if (M5.In_I2C.scanID(addr, 100000)) Serial.printf(" 0x%02X", addr);
          }
          Serial.println();
#endif
        } else if (serialCmdBuf == "FORMAT") {
          stopAudioAndWaitUnlocked(false);
          xSemaphoreTake(audioMutex, portMAX_DELAY);
          bool ok = LittleFS.format();
          xSemaphoreGive(audioMutex);
          Serial.printf("[SERIAL] LittleFS.format()=%d. Rebooting...\n", ok ? 1 : 0);
          Serial.flush();
          delay(200);
          ESP.restart();
        }
        serialCmdBuf = "";
      }
    } else if (serialCmdBuf.length() < 160) {
      serialCmdBuf += c;
    }
  }
}
