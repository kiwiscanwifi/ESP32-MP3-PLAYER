# `mp3player/` — Arduino Sketch & Modular Firmware Source

This directory is the **Arduino IDE / `arduino-cli` sketch root** for **ESP32-MP3-PLAYER**. All board targets (M5Stack Core2 AWS, CoreS3, and ATOM Lite) compile from this single codebase, and `../mp3player_pio/` also compiles these exact files for the 8 MB PSRAM PlatformIO build.

## Expected & Supported Files

| File / Folder | Role |
| :--- | :--- |
| `mp3player.ino` | Arduino `setup()` / `loop()` entry point (must match parent folder name `mp3player/`). |
| `board_config.h`, `board_caps.h`, `boards/` | Compile-time board auto-selection, pinouts, capability flags, and `/capabilities` JSON manifest. |
| `app_paths.h`, `app_models.h`, `app_config.h`, `app_state.h` | Centralized LittleFS paths, data models, `AppConfig` persistence, and global state/mutexes. |
| `display_ui.h`, `status_leds.h`, `hw_button.h` | LCD/touch/RTC UI, zero-IRAM SK6812 RGB LEDs, and physical button state machine. |
| `i2s_audio.h`, `es8388_codec.h`, `eth_w5500.h`, `ci1302_asr.h`, `ble_gamepad.h`, `wifi_network.h` | Hardware peripheral and network/radio drivers. |
| `audio_pipeline.h`, `audio_task.h`, `bt_a2dp_manager.h`, `media_library.h`, `scheduler_alarms.h` | Core 0 MP3 decoding (`libhelix`), SPSC PCM ring, BT A2DP, LittleFS media indexing, and alarms/schedules. |
| `web_server.h`, `web_helpers.h`, `web_streaming.h`, `web_upload_ota.h`, `web_modules_api.h`, `web_api.h` | HTTP server (`PlayerWebServer`), static `/public/` asset streaming, uploads/OTA, and REST API router. |
| `scoped_lock.h`, `watchdog.h`, `i18n.{h,cpp}`, `json_buf_writer.{h,cpp}`, `diag_logger.h`, `serial_cli.h`, `psram_stream_buf.h`, `setup_portal.h` | FreeRTOS RAII lock, Core 1 watchdog, localization, fixed-buffer JSON writer, logging, serial CLI, PSRAM stream buffer, and rescue HTML stub. |
| `partitions.csv` | 16 MB Dual-OTA + `~9.94 MB` LittleFS partition table. |
| `data/` | LittleFS filesystem root (`public/`, `config/`, `library/`, `lang/`, `logs/`). |
| `MP3_API.md`, `GUI_DEV_CHANGES.md` | Complete REST API specification and Web GUI developer integration guide. |
