/**
 * @file mp3player.ino
 * Project: ESP32-MP3-PLAYER
 * @brief Main Arduino entry point (setup/loop) for the multi-board ESP32 MP3 & Streaming Player.
 *
 * Dependencies: M5Stack Core2 AWS / CoreS3 / Atom Lite board profiles (boards/*.h),
 * LittleFS, SD, WiFi/W5500 Ethernet, Classic BT A2DP / BLE Gamepad, I2S / ES8388, CI1302 ASR.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Renamed sketch to mp3player.ino, added boot LittleFS migration, generalized display/LED calls.
 */
#include <WebServer.h>
#include <DNSServer.h>
#include <NetworkClientSecure.h>
#include <Update.h>
#include <LittleFS.h>
#include <SPI.h>
#include <SD.h>
#include <ArduinoJson.h>
#include <time.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/stat.h>
#include <sys/socket.h>
#include <vector>
#include <map>
#include <algorithm>
#include <nvs_flash.h>
#include "esp_event.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "board_config.h"
#include "scoped_lock.h"
#include "watchdog.h"
#include "app_paths.h"
#if HAS_CLASSIC_BT_A2DP || HAS_BLE_GAMEPAD
#include "esp_bt.h"
#include "esp32-hal-bt.h"
#include "esp_bt_main.h"
#endif
#if HAS_CLASSIC_BT_A2DP
#include "esp_gap_bt_api.h"
#include "esp_a2dp_api.h"
#include "esp_avrc_api.h"
#include "esp_coexist.h"
#endif
#include "esp_attr.h"
#include "esp_ota_ops.h"
#include "esp_timer.h"
#include "mdns.h"
#include "MP3DecoderHelix.h"

#include "setup_portal.h"
#include "i18n.h"
#include "app_config.h"

#include "app_state.h"
#include "network_common.h"
#include "eth_w5500.h"
#include "es8388_codec.h"
#include "i2s_audio.h"
#include "ble_gamepad.h"
#include "display_ui.h"
#include "status_leds.h"
#include "ci1302_asr.h"
#include "psram_stream_buf.h"

#include "audio_pipeline.h"

#include "wifi_network.h"
#include "media_library.h"
#include "bt_a2dp_manager.h"
#include "audio_task.h"
#include "scheduler_alarms.h"

#include "hw_button.h"
#include "diag_logger.h"
#include "web_api.h"

/**
 * @brief Initialize hardware peripherals, storage, config, Bluetooth, network, web server, and Core 0 audio task.
 */
void setup() {
  Serial.begin(115200);
  initBoardHardware();
  displayShowBootSplash("Starting hardware...");
  initPsramStreamBuffer();
  initHwButton();
  setLedColor(LED_BLUE);

  esp_err_t nvsErr = nvs_flash_init();
  if (nvsErr == ESP_ERR_NVS_NO_FREE_PAGES || nvsErr == ESP_ERR_NVS_NEW_VERSION_FOUND) {
    nvs_flash_erase();
    nvs_flash_init();
  }

  audioMutex = xSemaphoreCreateMutex();
  btMutex    = xSemaphoreCreateMutex();
  spiMutex   = xSemaphoreCreateMutex();
  Serial.printf("[BOOT] Free heap start: %d, max: %d\n", ESP.getFreeHeap(), ESP.getMaxAllocHeap());

  if (!LittleFS.begin(true, AppPaths::FS_MOUNT, 6)) {
    setLedColor(LED_RED);
    while (1) delay(100);
  }

  initSdStorage();

  {
    ScopedLock lk(audioMutex);
    migrateLegacyFilesLocked();
    initDefaultConfigMaps();
    loadConfigLocked();
    loadGuiVersionLocked();
    loadAlarmsLocked();
    loadSchedulesLocked();
    loadPlaylistsLocked();
    loadAsrWordsLocked();
    if (!LittleFS.exists(toLibraryFsPath(currentFolder))) currentFolder = "/";
  }

  applyDisplayConfig();
  statusLedsInit();
  statusLedsSetSolid(LED_BLUE);
  diagLog("startup", "INFO", HW_BOARD_NAME " hardware, LittleFS & config loaded");

  // Initialize BT controller (A2DP / BLE / Dual / Off) before Wi-Fi allocates buffers
  initCoreBuffers();
  initBluetoothStack();
  statusLedsSetSolid(LED_BLACK);
  bleGamepadInit();
  applyAudioOutputConfig();
  initCi1302Asr();
  statusLedsSetSolid(LED_BLUE);
  Serial.printf("[BOOT] Free heap after BT: %d, max: %d\n", ESP.getFreeHeap(), ESP.getMaxAllocHeap());

  es8388ProbeAndInit();
  statusLedsSetSolid(LED_BLACK);
  initEthernetW5500();
  statusLedsSetSolid(LED_BLUE);
  displayShowBootSplash("Connecting network...");
  Serial.printf("[BOOT] Free heap before WiFi: %d, max: %d\n", ESP.getFreeHeap(), ESP.getMaxAllocHeap());
  setupWiFi();
  Serial.printf("[BOOT] Free heap after WiFi: %d, max: %d\n", ESP.getFreeHeap(), ESP.getMaxAllocHeap());

  initWebServer();

  {
    ScopedLock lk(audioMutex);
    scanFoldersLocked();
    scanTracksLocked();
    clampCurrentIndexLocked();
  }

  if (!apModeActive) {
    randomSeed(esp_random());

    // Pin Bluetooth + MP3 Decoding + mbedTLS strictly to Core 0 (7168 B stack, prio 5)
    BaseType_t taskOk = xTaskCreatePinnedToCore(audioTask, "AudioBTTask", AUDIO_TASK_STACK_SIZE, NULL, 5, &audioTaskHandle, 0);
    Serial.printf("[BOOT] audioTask created=%d, freeHeap=%u, maxAlloc=%u\n",
                  taskOk == pdPASS ? 1 : 0, ESP.getFreeHeap(), ESP.getMaxAllocHeap());
  } else {
    Serial.printf("[BOOT] Audio pipeline skipped in AP Setup Mode (freeHeap=%u, maxAlloc=%u)\n",
                  ESP.getFreeHeap(), ESP.getMaxAllocHeap());
  }

  initCore1Watchdog(30);
}

#include "serial_cli.h"

/**
 * @brief Core 1 non-blocking service loop handling HTTP, CLI, connectivity, UI, alarms, and hardware polling.
 */
void loop() {
  feedCore1Watchdog();
  if (wifiEnabled) {
    processApDns();
    server.handleClient();
  }

  processSerialConfig();
  processWiFiRecovery();
  processBluetoothScan();
  processBluetoothConnection();
  processGamepad();
  processCi1302Asr();
  es8388PollJackDetect();
  if (es8388Detected) {
    es8388SetVolume(currentVolume);
    es8388SetMute(isMuted);
  }
  processDisplayAndTouch();
  displaySyncRtcFromSystem();
  checkTimersAndAlarms();
  processVolumeFade();
  processButton();
  updateStatusLed();
  statusLedsProcessVu();

  delay(2);
}
