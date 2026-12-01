# Custom ESP32 Kid-Friendly MP3 Player

## Overview
I started building this custom ESP32-based MP3 player for my son because I couldn't find an off-the-shelf option that met all of our requirements. Most commercial players with screens include distracting games and lack parental controls, remote management, or modern streaming capabilities.

This project provides a distraction-free audio player designed specifically for kids, combining local and remote audio playback with parental scheduling and a modular, LEGO-compatible enclosure. Just for some extra fun and experimentation, we also built in support for Power over Ethernet (PoE) via RJ45, Automatic Speech Recognition (ASR) for trying out voice commands, and optional Bluetooth game controller support.

## Key Features
* **Distraction-Free Interface:** Features a clean screen for easy navigation without built-in games or unwanted apps.
* **Parental Controls & Scheduling:** Allows parents to set approved operating hours (curfews) alongside customizable wake-up alarms.
* **Remote Management:** Enables managing audio content, schedules, and device settings remotely over Wi-Fi.
* **Versatile Audio Playback:** Supports local audio files, remote streaming sources, and podcasts.
* **Bluetooth Audio:** Streams audio wirelessly to Bluetooth speakers or headphones.
* **Experimental Extras:** Includes optional support for PoE power (RJ45), voice commands (ASR), and Bluetooth game controllers just for fun.

## Hardware Evolution

### Proof of Concept: M5Stack ATOM Lite
I initially experimented with an **M5Stack ATOM Lite** to validate the core software concepts. While it successfully proved the concept, its single-core processor and lack of PSRAM meant it didn't have the hardware overhead required to handle simultaneous Wi-Fi connectivity and real-time Bluetooth audio streaming smoothly.

### Final Hardware: M5Stack Core2 for AWS
To solve the performance bottleneck, I upgraded to the **M5Stack Core2 for AWS**. It provides the dual-core processing power and PSRAM needed for seamless Wi-Fi and Bluetooth streaming, along with a built-in 2-inch touchscreen. The ultimate selling point was the LEGO-compatible mounting base on the back—allowing my son to physically build and customize his own MP3 player enclosure around the core unit.

---

- **GitHub Repository**: [kiwiscanwifi/ESP32-MP3-PLAYER](https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER)
- **Author**: Mark Dyer (`intelliservenz@gmail.com`), Blenheim, New Zealand
- **License**: MIT
- **Firmware / GUI Version**: `2.1.261127` (`FW 2.1`, dynamic Web GUI version via `/gui_version.json`)

---

## 1. Technical Capabilities

### Audio & Streaming Pipeline
- **MP3 Decoding**: `arduino-libhelix` fixed-point MP3 decoder (`MP3DecoderHelix`) pinned to **Core 0** (`audioTask`, 7,168 B stack) with `RTC_SLOW` read-ahead buffers.
- **Lock-Free SPSC PCM Ring & Resampler**: Live linear interpolation to **44.1 kHz stereo 16-bit PCM**, routed via a lock-free `12,288 B` (`69.7 ms`) SPSC ring buffer.
- **Multiple Audio Outputs**:
  - **Classic Bluetooth A2DP Source (SBC)** + AVRCP (on ESP32 boards: Core2 AWS, ATOM Lite) with speaker BDA caching and non-blocking reconnect.
  - **Onboard I2S Speaker Amp**: NS4168 on Core2 AWS (`AXP` PMIC `setExtOutput()`), AW88298 on CoreS3.
  - **M5Stack Module Audio (`ES8388` + `STM32G030F6P6`)**: Auto-detected on I2C `0x10` / `0x33` with hardware volume/mute sync and 2 s headphone jack-insertion polling.
- **HTTP / HTTPS Internet Radio & Podcasts**: TLS streaming with redirect handling and a **512 KB PSRAM stream pre-buffer** (when PSRAM is enabled in the PlatformIO build or on CoreS3).

### Display, Themes & Controls
- **320×240 LCD UI (`M5Unified` / `M5GFX`)**: Off-screen sprite rendering, 4 Now Playing visual styles (`album_art`, `cassette`, `vu_meter`, `large_clock`), standby clock (`digital`, `analog`, `retro`), folder browser, and touch-swipe/tap gestures + capacitive A/B/C bezel buttons.
- **Editable Shared Themes (`/themes.json`)**: `GET /themes` and `POST /themes` serve `#RRGGBB` palettes used by both the Web GUI and the physical LCD (`hexToRgb565()`), allowing live theme customization and additions without recompiling firmware.
- **10× Side SK6812 RGB LEDs (`GPIO 25`)**: Zero-IRAM cycle-counted bit-bang (`M5UNIFIED_RMT_VERSION=0`) supporting `status`, `vu` (20 Hz stereo peak bars), and `off` modes.
- **CI1302 Offline Voice Recognition**: Non-blocking Port C UART frame parser with configurable command-to-action mapping (`/asr_words.json`).
- **BLE Gamepad HID Host**: GATTC HID (`0x1812`) + Battery (`0x180F`) wireless media control.

### Networking, Automation & Web Studio
- **Dual Network**: Wi-Fi STA/AP + optional **W5500 LAN Base Ethernet** with configurable route priority (`ethernet_first`, `wifi_first`, `auto`) and automatic Wi-Fi failover.
- **Alarms, Schedules & Quiet Hours**: NTP + BM8563 RTC clock sync, recurring alarms (`/alarms.json`) with gradual volume fade-in, fade/stop automation rules (`/schedules.json`), and countdown sleep timer.
- **Editable LittleFS Web Studio & Rescue Portal**:
  - `data/public/index.html`, `data/public/setup.html` (with minimal `PROGMEM` rescue fallback in `setup_portal.h`), `data/public/themes.json`, and `data/public/gui_version.json`.
  - Server-side `X-Admin-Pin` / `?pin=` enforcement on mutating endpoints, Dual-OTA firmware updates (`POST /ota`), drag-and-drop LittleFS file uploads (`POST /upload`), and multi-device peer discovery (`/capabilities`, `/identity`, `/peers`).
- **Storage & Diagnostics**: Internal LittleFS (`~9.94 MB`) + MicroSD (`SD`, `CS=4`) with size-rotated diagnostic logs (`/logs/*.log`).

---

## 2. Supported Boards

| Board Profile | Header | MCU | Classic BT A2DP | Display / Touch | Side LEDs | PSRAM (8 MB) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **M5Stack Core2 AWS v1.3** *(Primary)* | `boards/board_core2_aws.h` | `ESP32-D0WDQ6-V3` | Yes | 320×240 + A/B/C | 10× SK6812 | PlatformIO (`pio run`) |
| **M5Stack CoreS3** | `boards/board_cores3.h` | `ESP32-S3` | No (BLE 5.0 only) | 320×240 | No | Yes (OPI PSRAM) |
| **M5Stack ATOM Lite** | `boards/board_atom_lite.h` | `ESP32-PICO-D4` | Yes | No | 1× NeoPixel | No |

### Hardware Modules Gallery

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://docs.m5stack.com/en/core/core2_for_aws_v1.3"><img src="docs/images/core2_for_aws.webp" alt="M5Stack Core2 for AWS v1.3" width="180"></a><br>
      <b>M5Stack Core2 for AWS v1.3</b><br>
      <sub>Primary Controller (LEGO-compatible base)</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://docs.m5stack.com/en/core/CoreS3"><img src="docs/images/cores3.webp" alt="M5Stack CoreS3" width="180"></a><br>
      <b>M5Stack CoreS3</b><br>
      <sub>ESP32-S3 Supported Board</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://docs.m5stack.com/en/core/ATOM%20Lite"><img src="docs/images/atom_lite.jpg" alt="M5Stack ATOM Lite" width="180"></a><br>
      <b>M5Stack ATOM Lite</b><br>
      <sub>Initial Proof of Concept</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <a href="https://docs.m5stack.com/en/module/LAN%20Module%2013.2"><img src="docs/images/lan_module_13_2_w5500.webp" alt="M5Stack LAN Module 13.2 (W5500)" width="180"></a><br>
      <b>M5Stack LAN Module 13.2 (W5500)</b><br>
      <sub>RJ45 10/100 Ethernet Module</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://docs.m5stack.com/en/module/Module_Audio"><img src="docs/images/module_audio_es8388.webp" alt="M5Stack Module Audio (ES8388)" width="180"></a><br>
      <b>M5Stack Module Audio (ES8388)</b><br>
      <sub>Dual 3.5 mm Codec & Jack Detect</sub>
    </td>
    <td align="center" width="33%">
      <a href="https://docs.m5stack.com/en/module/Module_ASR"><img src="docs/images/module_asr_ci1302.webp" alt="M5Stack Module ASR (CI1302)" width="180"></a><br>
      <b>M5Stack Module ASR (CI1302)</b><br>
      <sub>Offline Voice Recognition Module</sub>
    </td>
  </tr>
</table>

---

## 3. Core2 AWS Hardware Pinout

| Subsystem | Pins / Addresses | Notes |
| :--- | :--- | :--- |
| **SPI Bus (LCD / SD / W5500)** | `SCK=18`, `MOSI=23`, `MISO=38` | Shared SPI bus guarded by `spiMutex` |
| **Chip Selects & Control** | `LCD_CS=5`, `LCD_DC=15`, `SD_CS=4`, `ETH_CS=33`, `ETH_INT=35` | `ETH_RST=-1` (software reset frees GPIO 19) |
| **Onboard I2S (NS4168)** | `BCLK=12`, `LRCK=0`, `DOUT=2` | Enabled via PMIC `setExtOutput()` |
| **Module Audio (ES8388)** | `MCLK=0`, `BCLK=19`, `LRCK=27`, `DOUT=2`, `DIN=34` | I2C `0x10` (codec), `0x33` (jack-detect MCU) |
| **Side RGB LEDs & Button** | `LED_PIN=25` (10× SK6812), `BTN_PIN=39` | Zero-IRAM bit-bang (`M5UNIFIED_RMT_VERSION=0`) |
| **Unit/Module ASR (CI1302)** | `RX=13`, `TX=14` (`115200 8N1`) | Core2 Port C UART |

---

## 4. Toolchain & Build Options

> **Note:** `mp3player_pio` is **not** a duplicate codebase — it is a thin **PlatformIO + ESP-IDF hybrid wrapper** whose `src/main.cpp` directly compiles the exact same `mp3player/` source files.

### PlatformIO Hybrid vs Arduino IDE / CLI

| Feature | PlatformIO Hybrid (`mp3player_pio`) | Arduino IDE / `arduino-cli` (`mp3player`) |
| :--- | :--- | :--- |
| **Core2 AWS PSRAM** | **Full 8 MB Quad PSRAM Enabled** | `PSRAM=disabled` (stock precompiled core 128 KB IRAM limit) |
| **CoreS3 PSRAM** | Yes | **8 MB OPI PSRAM Enabled** |
| **HTTP/HTTPS Stream Buffer** | **512 KB PSRAM Ring Pre-Buffer** | Direct DRAM read-ahead (Core2) / 512 KB PSRAM (CoreS3) |
| **LCD Off-Screen Sprite** | **Full PSRAM Sprite** | Direct/reduced DRAM draw (Core2) / PSRAM Sprite (CoreS3) |
| **Recommended For** | **M5Stack Core2 AWS** production builds | Quick Arduino IDE builds & **M5Stack CoreS3** |

### Prerequisites
- **Arduino IDE 2.x / `arduino-cli`**:
  - Install **ESP32 by Espressif Systems** `3.3.2` via Boards Manager.
  - Install via Library Manager: `M5Unified` (`0.3.1`), `M5GFX` (`0.3.1`), `ArduinoJson` (`v7.x`), `arduino-libhelix`.
- **PlatformIO Hybrid (`mp3player_pio`)**:
  - Install **PlatformIO Core / VS Code Extension** and ensure `git` is in `PATH` (required by `pioarduino`).
  - Libraries (`M5Unified`, `ArduinoJson`, `arduino-libhelix`) are automatically fetched via `lib_deps` in `mp3player_pio/platformio.ini`.

### Option A: PlatformIO Hybrid Build (Recommended for Core2 AWS — Full 8 MB PSRAM)
Uses `mp3player_pio/platformio.ini` and `mp3player_pio/sdkconfig.defaults` (`CONFIG_ESP_WIFI_IRAM_OPT=n`, `CONFIG_LWIP_IRAM_OPTIMIZATION=n`) to move Wi-Fi/LWIP out of IRAM and unlock all **8 MB Quad PSRAM**:
```powershell
cd mp3player_pio
pio run
pio run -t upload
pio run -t uploadfs
```

### Option B: Arduino CLI / Arduino IDE 2.x

- **Arduino CLI — M5Stack Core2 AWS** (`PSRAM=disabled` to stay within the stock core's 128 KB IRAM limit):
  ```powershell
  arduino-cli compile --fqbn esp32:esp32:m5stack_core2:FlashSize=16M,PSRAM=disabled,PartitionScheme=custom ./mp3player
  arduino-cli upload -p COMx --fqbn esp32:esp32:m5stack_core2:FlashSize=16M,PSRAM=disabled,PartitionScheme=custom ./mp3player
  ```
- **Arduino CLI — M5Stack CoreS3**:
  ```powershell
  arduino-cli compile --fqbn esp32:esp32:m5stack_cores3 ./mp3player
  arduino-cli upload -p COMx --fqbn esp32:esp32:m5stack_cores3 ./mp3player
  ```
- **Arduino IDE 2.x Board Settings (Core2 AWS)**:
  - **Board**: `M5Core2` (`esp32` core `3.3.2`)
  - **Flash Size**: `16MB (128Mb)`
  - **PSRAM**: `Disabled`
  - **Partition Scheme**: `Custom` (uses `mp3player/partitions.csv`)

### Partition Table (`partitions.csv` — 16 MB Dual-OTA)
- `nvs` (`20 KB`), `otadata` (`8 KB`)
- `app0` (`3 MB`), `app1` (`3 MB`)
- `spiffs` / LittleFS (`~9.94 MB`)

---

## 5. Step-by-Step Guide: From Repository Files to a Working MP3 Player

1. **Clone the Repository & Install Libraries**
   ```powershell
   git clone https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER.git
   cd ESP32-MP3-PLAYER
   ```
   Install `M5Unified`, `M5GFX`, `ArduinoJson` (v7), and `arduino-libhelix` in your Arduino `libraries/` folder if using Arduino IDE / `arduino-cli` (PlatformIO downloads them automatically via `lib_deps`).

2. **Connect Hardware**
   - Connect your **M5Stack Core2 AWS** (or CoreS3 / ATOM Lite) via USB-C.
   - Optional: insert a FAT32 **MicroSD** card (for `/logs/*.log`), snap on the **W5500 LAN Base**, attach **Module Audio (`ES8388`)**, or plug **Unit/Module ASR (`CI1302`)** into Port C.

3. **Compile & Flash the Firmware**
   - **PlatformIO (8 MB PSRAM)**: run `pio run -t upload` inside `mp3player_pio/`.
   - **Arduino IDE / CLI**: open `mp3player/mp3player.ino`, apply the board settings in Section 4, and click **Upload** (or run `arduino-cli upload`).

4. **Upload the LittleFS Web Studio (`mp3player/data/`)**
   - **PlatformIO**: run `pio run -t uploadfs` inside `mp3player_pio/`.
   - **Arduino IDE 2.x**: run the **Arduino LittleFS Uploader** plugin (`Ctrl+Shift+P` -> `Upload LittleFS to Pico/ESP8266/ESP32`).
   - **Fallback**: if LittleFS is still empty on boot, the firmware serves a built-in **Rescue Setup Portal** at `http://192.168.4.1` so you can upload `index.html`, `setup.html`, `themes.json`, `gui_version.json`, and JS/CSS assets directly from your browser.

5. **First Boot & Network Setup**
   Choose any of three ways to connect the player to your network:
   - **AP Setup Mode**: on first boot without saved Wi-Fi, connect a phone/PC to the open **`ATOM-MP3-Setup`** Wi-Fi hotspot, browse to **`http://192.168.4.1`**, and save your Wi-Fi SSID/password.
   - **USB Serial CLI (`115200` baud)**: send `WIFI:YourSSID|YourPassword` over the Serial Monitor; the device saves `/config.json` and reboots.
   - **W5500 Ethernet**: plug in an Ethernet cable (DHCP is enabled by default, with fallback `192.168.0.69`).

6. **Configure Audio, Upload MP3s & Personalize**
   - Open the player's IP address (or `http://mp3.local` if mDNS is enabled) in your browser.
   - Select your audio output (**Classic BT A2DP** speaker scan/pair, onboard **I2S**, or **ES8388** headphone codec).
   - Create folders and drag-and-drop `.mp3` files into LittleFS via the **Library / Upload** tab.
   - Configure timezone/NTP, alarms, schedules, display style/theme (`/themes.json`), and an optional **Admin PIN** (`X-Admin-Pin`).

7. **Day-2 Maintenance (Zero-Recompile GUI & OTA Firmware Updates)**
   - **GUI / Theme Updates**: upload updated `index.html`, `setup.html`, `themes.json`, `gui_version.json`, or JS/CSS files via **Settings -> Upload** (no recompile needed).
   - **Firmware Updates**: compile a `.bin` image and flash wirelessly via **Settings -> OTA Firmware Update** (`POST /ota`).

---

## 6. Project Structure & Documentation

```text
MP3Player/
├── README.md                    # This file
├── .gitignore                   # Excludes config.json, runtime data, MP3s & build outputs
├── .gitattributes               # LF normalization, C++ diff headers, Linguist & binary rules
├── .editorconfig                # UTF-8, LF, and 2-space indentation for GitHub & editors
├── .git-blame-ignore-revs       # Formatting-only commit ignore list for GitHub Blame
├── .clang-format                # Google/C++17 formatting rules (2-space indent, 120 cols)
├── docs/
│   └── images/                  # M5Stack hardware module photos embedded in README.md
├── mp3player/
│   ├── mp3player.ino            # Arduino setup() / loop() entry point
│   ├── boards/                  # Board profiles (board_core2_aws.h, board_cores3.h, board_atom_lite.h)
│   ├── board_config.h           # Board auto-selection, thresholds, NetDefaults, MAC helpers, RGB presets
│   ├── board_caps.h             # /capabilities & /identity hardware manifest
│   ├── app_paths.h              # LittleFS paths & upload filename security
│   ├── app_models.h             # Alarms, schedules, playlists, BT, gamepad structs
│   ├── app_config.h             # AppConfig & atomic LittleFS ConfigManager
│   ├── app_state.h              # Global runtime state, mutexes, SPSC PCM ring
│   ├── web_server.h             # PlayerWebServer (WebServer + raw TCP MSG_PEEK)
│   ├── scoped_lock.h            # RAII FreeRTOS mutex guard
│   ├── watchdog.h               # Task WDT wrapper & safe reboot helpers
│   ├── i18n.h                   # Single-source X-macro localization string IDs & API
│   ├── i18n.cpp                 # Lock-free double-buffered LittleFS language pack loader
│   ├── json_buf_writer.h        # Zero-heap fixed-buffer JSON writer declarations
│   ├── json_buf_writer.cpp      # Zero-heap fixed-buffer JSON writer implementation
│   ├── display_ui.h             # M5GFX 320x240 sprite UI, themes, standby clock & touch controls
│   ├── status_leds.h            # Zero-IRAM SK6812/NeoPixel status & 20 Hz VU meter driver
│   ├── hw_button.h              # Physical button short/long press & Eco-Mode toggle
│   ├── i2s_audio.h              # Onboard I2S speaker amp (NS4168 / AW88298) output driver
│   ├── es8388_codec.h           # M5Stack Module Audio (ES8388 + STM32G030F6P6) I2C driver
│   ├── network_common.h         # Interface-agnostic route priority & mDNS lifecycle helpers
│   ├── eth_w5500.h              # Native ESP-IDF W5500 SPI Ethernet driver
│   ├── wifi_network.h           # Native ESP-IDF Wi-Fi STA/AP manager, NTP & auto-reconnect
│   ├── ci1302_asr.h             # CI1302 offline voice recognition UART frame parser
│   ├── ble_gamepad.h            # BLE HID gamepad wireless media control host
│   ├── audio_pipeline.h         # Core 0 Helix MP3 decoder, SPSC resampler & HTTP/HTTPS streaming
│   ├── audio_task.h             # Core 0 audio FreeRTOS task & playback state machine
│   ├── bt_a2dp_manager.h        # Classic Bluetooth A2DP source, AVRCP & speaker cache
│   ├── media_library.h          # Recursive /library folder scanner, indexer & playlist cache
│   ├── scheduler_alarms.h       # NTP/RTC clock sync, alarms, schedules & sleep timer
│   ├── diag_logger.h            # MicroSD & LittleFS size-rotated diagnostic logger
│   ├── serial_cli.h             # USB Serial CLI for Wi-Fi provisioning & diagnostics
│   ├── psram_stream_buf.h       # 512 KB PSRAM stream pre-buffer ring
│   ├── setup_portal.h           # PROGMEM rescue setup portal HTML fallback
│   ├── web_helpers.h            # Shared HTTP auth, JSON response & fd streaming helpers
│   ├── web_streaming.h          # Static LittleFS asset, MP3 range & cover art streaming
│   ├── web_upload_ota.h         # Multipart LittleFS file upload & Dual-OTA firmware updates
│   ├── web_modules_api.h        # REST endpoints for ASR words, gamepad, Ethernet & diagnostics
│   ├── web_api.h                # Main HTTP REST API router & /status telemetry builder
│   ├── partitions.csv           # 16 MB Dual-OTA + ~9.94 MB LittleFS partition table
│   ├── data/                    # LittleFS filesystem image (mounted at "/" on ESP32)
│   │   ├── public/              # Web Studio HTTP root (index.html, setup.html, themes.json, gui_version.json)
│   │   │   ├── resources/       # Modular Web GUI scripts, styles & assets (app.js, styles.css, music.js, etc.)
│   │   │   └── cdn/             # Local offline copies of frontend libraries (lucide.min.js, tailwind-fallback.css)
│   │   ├── config/              # Private API-only JSON DBs & *.example.json templates (config, alarms, schedules, playlists, BT, feeds, ASR)
│   │   ├── library/             # User MP3 folders, folder cover art (cover.jpg/png) & per-folder playlist.json caches
│   │   ├── lang/                # Runtime i18n JSON language packs (en.example.json template & <code>.json overrides)
│   │   └── logs/                # Size-rotated diagnostic logs (hardware.log, startup.log, playback.log, system.log)
│   ├── MP3_API.md               # Complete hardware, config, and HTTP REST API specification
│   └── GUI_DEV_CHANGES.md       # Web GUI integration guide (/themes, /capabilities, X-Admin-Pin)
└── mp3player_pio/               # PlatformIO hybrid build (Arduino + ESP-IDF, 8 MB PSRAM)
    ├── platformio.ini
    ├── sdkconfig.defaults
    └── src/
```

---

## 7. Dependencies

- **ESP32 Arduino Core**: `3.3.2` (ESP-IDF `5.5`)
- **[M5Unified](https://github.com/m5stack/M5Unified)** (`0.3.1`) & **[M5GFX](https://github.com/m5stack/M5GFX)** (`0.3.1`)
- **[ArduinoJson](https://arduinojson.org)** (`v7.x`)
- **[arduino-libhelix](https://github.com/pschatzmann/arduino-libhelix)** (`MP3DecoderHelix`)
