# `mp3player_pio/` — PlatformIO + ESP-IDF Hybrid Build Wrapper

Thin **PlatformIO (`pioarduino`)** project wrapper that compiles the **exact same** firmware source files in `../mp3player/` with a custom ESP-IDF `sdkconfig` to unlock **all 8 MB Quad PSRAM** on **M5Stack Core2 AWS** (keeping IRAM under the 128 KB limit).

## Expected & Supported Files

| File / Folder | Purpose |
| :--- | :--- |
| `platformio.ini` | PlatformIO environment (`m5stack-core2`, `framework = arduino, espidf`, `-DBOARD_HAS_PSRAM`, `-DM5UNIFIED_RMT_VERSION=0`, `-I../mp3player`). |
| `sdkconfig.defaults` | ESP-IDF Kconfig overrides: 16 MB flash, custom `../mp3player/partitions.csv`, 8 MB Quad PSRAM, ESP32 Rev 3 (`CONFIG_SPIRAM_CACHE_WORKAROUND=n`), `-Os`, Wi-Fi/LWIP/FreeRTOS/Ringbuf flash placement, Dual-Mode Bluedroid BT+BLE, W5500 Ethernet, mbedTLS PSK. |
| `CMakeLists.txt` | Top-level ESP-IDF CMake project file pointing to `../mp3player/partitions.csv`. |
| `src/` | ESP-IDF application component entry (`main.cpp` and `CMakeLists.txt`). |

> Generated artifacts (`.pio/`, `managed_components/`, `sdkconfig.m5stack-core2`, `dependencies.lock`) are excluded by `../.gitignore`.
