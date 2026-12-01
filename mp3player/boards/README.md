# `mp3player/boards/` — Hardware Board Profiles

Contains compile-time pin definitions, MCU identifiers, and `HAS_*` feature capability flags for each supported M5Stack / ESP32 target. `../board_config.h` automatically selects the matching header based on the active Arduino/PlatformIO board macro (or explicit `TARGET_BOARD_*` define).

## Expected & Supported Files

| File | Target Hardware | Key Capabilities |
| :--- | :--- | :--- |
| `board_core2_aws.h` | **M5Stack Core2 AWS v1.3** (`ESP32-D0WDQ6-V3`) | 320×240 LCD/Touch, A/B/C bezel buttons, Classic BT A2DP + BLE, NS4168 I2S, ES8388 Module Audio, W5500 LAN Base, 10× SK6812 LEDs, CI1302 ASR, MicroSD, 8 MB PSRAM. |
| `board_cores3.h` | **M5Stack CoreS3** (`ESP32-S3`) | 320×240 LCD/Touch, BLE 5.0 (no Classic BT), AW88298 I2S amp, W5500 LAN Module 13.2, CI1302 ASR, MicroSD, 8 MB OPI PSRAM. |
| `board_atom_lite.h` | **M5Stack ATOM Lite** (`ESP32-PICO-D4`) | Headless Classic BT A2DP + BLE, physical button (`GPIO 39`), single NeoPixel (`GPIO 27`). |

> To add a new board, create `board_<name>.h` defining the same `HAS_*` flags and `static constexpr` pin constants, then add its selection branch in `../board_config.h`.
