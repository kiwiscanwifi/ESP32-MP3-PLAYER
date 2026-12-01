# Core2 MP3 Player â€” Complete Build, Hardware & REST API Specification (`v2.1.261127`)

This reference documents the complete hardware architecture, build configuration, supported expansion modules, state machine, runtime configuration, data structures, validation rules, and HTTP REST API for **Core2 MP3 Player** (`mp3player`, Firmware `2.1`, Web GUI `261127`, Unified Version `2.1.261127`) running on **M5Stack Core2 AWS v1.3**.

---

## 1. Hardware & Build Specifications

### 1.1 Platform & Build Footprint

| Component | Specification |
| --- | --- |
| **Board / SoC** | M5Stack Core2 AWS v1.3 (`ESP32-D0WDQ6-V3`, Dual-Core Xtensa LX6 @ 240 MHz) |
| **Arduino FQBN** | `esp32:esp32:m5stack_core2:FlashSize=16M,PSRAM=disabled,PartitionScheme=custom` |
| **ESP32 Core / SDK** | Arduino-ESP32 `3.3.2` (ESP-IDF `5.5`) |
| **Flash / Partitions** | 16 MB QIO/DIO (`partitions.csv` Dual-OTA: `app0` 3 MB + `app1` 3 MB + `spiffs`/LittleFS ~9.94 MB) |
| **Compiled Footprint** | **Sketch**: `2,342,531 B` (`13%` of 16 MB) Â· **Global DRAM**: `87,716 B` (`1%`) |
| **IRAM Budget Rule** | `PSRAM=disabled` + zero-IRAM SK6812 bit-bang (`M5UNIFIED_RMT_VERSION 0`) keep Wi-Fi + W5500 + Classic BT + BLE + I2S + M5Unified inside 128 KB IRAM |
| **Audio Storage** | Internal LittleFS (`/littlefs`, `maxOpenFiles = 6`) + optional MicroSD (`SD`, SPI `CS=4`) |
| **Audio Decoder** | `arduino-libhelix` fixed-point MP3 decoder (`RTC_FAST` state + `3,584 B` `RTC_SLOW` read-ahead) |
| **Resampler & Output** | Live linear interpolation to **44.1 kHz stereo 16-bit PCM**, routed via lock-free **`12,288 B` (`69.7 ms`) SPSC ring** to Classic BT **A2DP Source (SBC)**, **ES8388 Codec**, or onboard **NS4168 I2S** |
| **Libraries** | `M5Unified` (`0.3.1`), `M5GFX` (`0.3.1`), `ArduinoJson` (`v7`), `arduino-libhelix` |

### 1.2 Partition Table (`partitions.csv` â€” 16 MB Dual-OTA)

| Name | Type | SubType | Offset | Size | Purpose |
| --- | --- | --- | --- | --- | --- |
| `nvs` | `data` | `nvs` | `0x9000` | `0x5000` (20 KB) | Wi-Fi/BT NVS bonds & system data |
| `otadata` | `data` | `ota` | `0xe000` | `0x2000` (8 KB) | Active OTA slot selector |
| `app0` | `app` | `ota_0` | `0x10000` | `0x300000` (3 MB) | Primary firmware image |
| `app1` | `app` | `ota_1` | `0x310000` | `0x300000` (3 MB) | Secondary OTA firmware slot (`POST /ota`) |
| `spiffs` | `data` | `spiffs` | `0x610000` | `0x9F0000` (~9.94 MB) | LittleFS root (Web GUI assets, MP3s, JSON configs, fallback logs) |

### 1.3 Build Commands

#### Option A: PlatformIO Hybrid Build (Recommended â€” Full **8 MB PSRAM** Enabled)
Uses [platformio.ini](../mp3player_pio/platformio.ini) + [sdkconfig.defaults](../mp3player_pio/sdkconfig.defaults) (`CONFIG_ESP_WIFI_IRAM_OPT=n`, `CONFIG_LWIP_IRAM_OPTIMIZATION=n`) to unlock all **8 MB Quad PSRAM** for the **512 KB HTTP/HTTPS stream pre-buffer**, **153 KB off-screen LCD sprite**, and external TLS/BT allocations (requires `git` in `PATH` for `pioarduino`):
```powershell
cd ../mp3player_pio
pio run
```

#### Option B: Arduino CLI Build (`PSRAM=disabled`, Stock Precompiled Core)
```powershell
arduino-cli compile `
  --fqbn esp32:esp32:m5stack_core2:FlashSize=16M,PSRAM=disabled,PartitionScheme=custom `
  ./mp3player
```

---

## 2. Supported Hardware Modules & Architecture

| Module | Interface / Pins | Driver File | Capabilities & Behavior |
| --- | --- | --- | --- |
| **Core2 AWS Base (LCD, Touch, RTC, PMIC, NS4168)** | SPI (`SCK=18, MOSI=23, MISO=38, CS=5, DC=15`), Internal I2C (`SDA=21, SCL=22`), I2S (`BCLK=12, LRCK=0, DOUT=2`) | [display_ui.h](display_ui.h), [i2s_audio.h](i2s_audio.h) | 320Ã—240 LCD (5 themes: `emerald`, `cyan`, `amber`, `mono`, `cyberpunk`; 4 visual styles: `album_art`, `cassette`, `vu_meter`, `large_clock`; standby clock `digital`/`analog`/`retro`; folder browser), FT6336U touch gestures + A/B/C bezel buttons, BM8563 RTC boot clock seed + NTP sync, AXP PMIC battery %, onboard NS4168 speaker amp via PMIC `setExtOutput()`. |
| **Core2 AWS 10Ã— Side SK6812 RGB LEDs** | `GPIO 25` (1-wire GRB, 10 LEDs: right `0..4`, left `9..5`) | [status_leds.h](status_leds.h) | Zero-IRAM cycle-counted bit-bang (`xthal_get_ccount()`). Modes: `status` (system state colors), `vu` (20 Hz stereo peak bars), `off`. Configurable brightness `0..100`. |
| **W5500 LAN Base Ethernet** | SPI (`SCK=18, MISO=38, MOSI=23, CS=33, INT=35, RST=-1`) | [eth_w5500.h](eth_w5500.h) | Native ESP-IDF `<ETH.h>` W5500 driver (`ETH_RST_PIN=-1` software reset frees GPIO 19). DHCP or Static IPv4, `network_priority` (`ethernet_first` \| `wifi_first` \| `auto`), `eth_disable_wifi` with automatic Wi-Fi failover on link down. |
| **M5Stack Module Audio (`ES8388` + `STM32G030F6P6`)** | Internal I2C (`0x10` codec, `0x33` jack MCU), I2S Config A (`MCLK=0, BCLK=19, LRCK=27, DOUT=2, DIN=34`) | [es8388_codec.h](es8388_codec.h), [i2s_audio.h](i2s_audio.h) | Auto-detected at boot on I2C `0x10`. Drives 44.1 kHz 16-bit I2S slave DAC to `LOUT1/ROUT1` (3.5 mm headphone) and `LOUT2/ROUT2` with idempotent hardware volume/mute sync and 2 s headphone insertion polling (`0x33`). Falls back to onboard NS4168 when absent. |
| **M5Stack Unit / Module ASR (`CI1302`)** | Port C UART (`RX=13, TX=14, 115200 8N1`) | [ci1302_asr.h](ci1302_asr.h) | Non-blocking 5-byte frame parser (`0xAA 0x55 <cmd_id> 0x55 0xAA`) with 350 ms debounce. Maps decimal/hex command IDs via `config.asr_map` to `executePlayerAction()` and flashes side LEDs cyan. |
| **Classic BT A2DP + BLE Gamepad HID Host** | 2.4 GHz Bluedroid Stack (`ESP_BT_MODE_BTDM` / `CLASSIC_BT` / `BLE`) | [ble_gamepad.h](ble_gamepad.h), [mp3player.ino](mp3player.ino) | Independent `bt_a2dp_en` & `ble_gamepad_en` toggles release unused BT/BLE controller RAM. BLE GATTC HID (`0x1812`/`0x2A4D`) + Battery (`0x180F`/`0x2A19`) with configurable `ble_gamepad_map`. |
| **MicroSD Storage & Rotated Diagnostic Logs** | SPI (`CS=4`) | [mp3player.ino](mp3player.ino) | Prefers external MicroSD (`/logs/<cat>.log`, 128 KB rotation) with automatic strict-rotation LittleFS fallback (16 KB per-file cap) across `hardware`, `startup`, `playback`, and `system`. |

---

## 3. Network, Connectivity & Modular Web GUI Hosting

### 3.1 Network Services

| Service / Channel | Port | Protocol | Default Value / Behavior | Notes |
| --- | --- | --- | --- | --- |
| **Web UI & REST API** | `80` | HTTP/1.1 | Wired W5500 (`eth_dhcp_enabled=true`, fallback `192.168.0.69`) or Wi-Fi STA (`192.168.0.68`) | `PlayerWebServer(80)` serves over whichever netif is active (`network_priority`) |
| **AP Setup Fallback Portal** | `80` | HTTP/1.1 | `http://192.168.4.1/` | SSID `ATOM-MP3-Setup` (open AP) when neither Ethernet nor Wi-Fi STA connects |
| **CORS Support** | `80` | HTTP Headers | `Access-Control-Allow-Origin: *`, `Methods: *`, `Headers: *` | Enabled on all handlers for remote/cross-origin control |
| **mDNS (Optional)** | `5353` | UDP | `mp3.local` (`_mp3._tcp`), disabled by default | `mdns_enabled=false` saves ~6 KB DRAM |
| **NTP + BM8563 RTC** | `123` | UDP | `192.168.0.1` (`NZST-12NZDT,M9.5.0,M4.1.0/3`) | RTC seeds system clock at boot; NTP sync updates BM8563 RTC once synced |
| **USB Serial Console** | `USB` | UART (`115200 8N1`) | `DTR=False, RTS=False` | Commands: `STATUS`, `LS`, `WIFI:<ssid>\|<pass>`, `BT_UNBOND`, `FORMAT` |

### 3.2 Modular Web GUI Asset Hosting (LittleFS `/data`)

Core2 MP3 Player serves modular Web GUI assets from LittleFS root (uploaded via `POST /upload?root=1`, supporting optional `.gz` pre-compressed files, `ETag`/`304`, and `Cache-Control: public, max-age=86400`):

- `/index.html`, `/styles.css`
- `/app.js`, `/music.js`, `/audiobooks.js`, `/radio.js`, `/cover-editor.js`, `/display-preview.js`, `/gamepad.js`, `/system-health.js`, `/system-logs.js`, `/system-tools.js`, `/core2-modules.js`
- `/cdn/lucide.min.js`, `/cdn/tailwind-fallback.css`

### 3.3 ESP32 Client Design Rules

1. **Sequential / Non-Overlapping HTTP Requests**: `PlayerWebServer` handles 1 TCP client at a time on Core 1. Gate `/status` polling behind a `statusInFlight` lock using `setTimeout` in `.finally()`.
2. **Volume Slider Debounce**: Never fire `/vol?v=...` on raw `oninput`; bind to `onchange` or `>= 250 ms` trailing debounce.
3. **Sparse `/status` Merging**: When `http_sparse_status=true`, `GET /status` omits fields equal to system defaults. Always merge onto `STATUS_DEFAULTS` client-side (`Object.assign({}, STATUS_DEFAULTS, json)`).
4. **Inline Status Replies**: When `http_inline_cmd_status=true`, playback commands return the status JSON directly (`application/json`).

---

## 4. Web HTTP API â€” Complete Endpoint Reference

### 4.1 CORS Preflight & Browser Probe Suppression

| Route | Method | Query / Headers | Status Code | Response / Headers | Behavior |
| --- | --- | --- | --- | --- | --- |
| `*` (any URI) | `OPTIONS` | â€” | `204 No Content` | `Access-Control-Max-Age: 86400` (if `http_suppress_probes=true`), CORS `*` headers, empty body | Prevents repeated browser CORS preflights for 24 hours |
| `/favicon.ico`, `/robots.txt`, `/apple-touch-icon*` | `GET` | â€” | `204` or `404` | When `http_suppress_probes=true`: `204` + `Cache-Control: public, max-age=86400`; when `false`: `404` | Eliminates spurious browser 404/flash probes during playback |

---

### 4.2 Web UI, Setup & Static Assets

#### `GET /`
Serves `/index.html` from LittleFS, or falls back to built-in `PROGMEM` `SETUP_HTML` if in AP Setup Mode or if `/index.html` is absent.
- **Request Headers**: `If-None-Match: "<size>-<mtime>-<rev>"` (optional)
- **Responses**:
  - **`304 Not Modified`**: Returned immediately when `http_etag_cache=true` and `If-None-Match` matches `"%u-%ld-%u"`. Headers: `ETag`, `Cache-Control: no-cache`. **Does NOT interrupt active BT playback.**
  - **`200 OK` (`text/html; charset=utf-8`)**:
    - If `http_etag_cache=true`: `ETag: "<size>-<mtime>-<rev>"`, `Cache-Control: no-cache`.
    - If `http_etag_cache=false`: `Cache-Control: no-store`.
    - Streamed via `1,436 B` TCP-MSS chunks from RTC-slow `httpSlowBuf.rootChunk`.
    - **Cold-Transfer A2DP Safeguard**: If BT music is actively playing (`isPlaying && !isAlarming && isBtConnected`), firmware saves `pausedFileOffset`, suspends A2DP (`ESP_A2D_MEDIA_CTRL_SUSPEND`), streams `/index.html`, restarts A2DP, and resumes playback at `pausedFileOffset`.

#### `GET /setup`
Streams `/public/setup.html.gz` or `/public/setup.html` from LittleFS when present (allowing full UI edits without recompiling firmware), or falls back to the minimal built-in `PROGMEM` rescue portal (`SETUP_HTML`) when LittleFS is empty.

#### `GET /themes` & `POST /themes`
Reads or updates `/themes.json` on LittleFS (used by both the Web GUI CSS and the physical LCD via `#RRGGBB` -> RGB565 conversion).
- **Schema (`GET` / `POST` body)**: JSON object keyed by theme ID (`[a-z0-9_-]`, `1â€“24` chars), each containing `bg`, `card`, `border`, `topBar`, `accent`, `textMain`, and `textMuted` as `#RRGGBB` hex strings.
- **Validation & Security (`POST`)**: Requires `X-Admin-Pin` header (or `?pin=`) when `admin_pin` is set (`403 {"ok":false,"error":"Invalid PIN"}`), and requires a valid JSON object (`400 {"ok":false,"error":"Invalid JSON"}`).
- **Live Apply**: Immediately runs `loadDisplayThemeLocked()`, refreshes `availableDisplayThemes` for `"cycle_theme"` gestures, and resets `displayLastRenderMs = 0` for an immediate LCD redraw (`200 {"ok":true}`).

#### `GET /*.js` | `/*.css` | `/resources/*` | `/public/cdn/*` | `/cdn/*` | `/lang/*.json`
Streams modular Web GUI assets strictly from `/public/*` and `/public/resources/*` (with root-relative `/*.js` / `/*.css` falling back to `/public/resources/*`, and `/cdn/*` routed to `/public/cdn/*`) plus LittleFS language packs (`/lang/<code>.json`, `<path>.gz` preferred with `Content-Encoding: gzip` if present) with `ETag` and `Cache-Control: public, max-age=86400`, or `404 Not Found` if missing. Private JSON databases under `/config/*` (`config.json`, `alarms.json`, etc.) are never served as static files.

#### `GET /languages`
Returns the active firmware language and available language packs discovered under `/lang/*.json` on LittleFS (always including built-in `"en"`):
- **Response (`200 OK`, `application/json; charset=utf-8`)**:
  `{"current":"en","languages":["en","es","fr"]}`

---

### 4.3 Status & Live Telemetry

#### `GET /status` | `GET /status?all` | `GET /status/all`

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `all` | flag or `"1"` | absent | Forces full JSON including diagnostics, hardware telemetry, storage array & defaults. Handled via raw TCP `MSG_PEEK` in `PlayerWebServer`. |

##### Example Sparse `GET /status` (Idle at Defaults, `20 B`)
```json
{
  "time": "Sun 20:18"
}
```

##### Example Sparse `GET /status` (Playing Track 0 at Volume `65%`, BT Connected)
```json
{
  "time": "Sun 20:22",
  "pos_sec": 14,
  "dur_sec": 182,
  "playing": true,
  "vol": 65,
  "bt_connected": true,
  "bt_audio_started": true
}
```

##### Example Full `GET /status?all`
```json
{
  "time": "Sun 20:18",
  "track": "vilkasss-short-form-breaking-news-607850.mp3",
  "media_type": "music",
  "pos_sec": 0,
  "dur_sec": 15,
  "fw": "2.1",
  "gui": "261127",
  "version": "2.1.261127",
  "has_display": true,
  "display_w": 320,
  "display_h": 240,
  "battery_pct": 94,
  "folder": "/",
  "index": 0,
  "playing": false,
  "muted": false,
  "alarming": false,
  "shuffle": false,
  "loop": false,
  "vol": 80,
  "sleepSec": 0,
  "bt_connected": true,
  "bt_connecting": false,
  "bt_scanning": false,
  "bt_audio_started": true,
  "bt_pending_play": false,
  "bt_a2dp_en": true,
  "audio_output": "auto",
  "ble_gamepad_en": true,
  "es8388_detected": true,
  "hp_inserted": false,
  "led_mode": "status",
  "led_brightness": 40,
  "asr_enabled": true,
  "asr_ready": true,
  "gamepad_connected": false,
  "application_name": "ATOM MP3",
  "bt_speaker": "Ryobi P760",
  "mdns_enabled": false,
  "dhcp_enabled": false,
  "uploading": false,
  "last_warning": "",
  "eth_connected": true,
  "eth_ip": "192.168.0.69",
  "wifi_connected": true,
  "wifi_ip": "192.168.0.68",
  "status_poll_sec": 5,
  "http_sparse_status": true,
  "http_inline_cmd_status": true,
  "http_etag_cache": true,
  "http_pause_hidden_tab": true,
  "http_suppress_probes": true,
  "bt_scan_poll_ms": 2000,
  "bt_coex_mode": "balanced",
  "pcm_sent": 25124352,
  "pcm_underruns": 0,
  "bt_cb_max_gap_ms": 115,
  "ring_min_avail": 6308,
  "pcm_ring_size": 12288,
  "http_reqs": 42,
  "http_tx_bytes": 164241,
  "wifi_mode": "sta",
  "wifi_ssid": "HomeWiFi",
  "ip": "192.168.0.69",
  "wifi_rssi": -52,
  "storage": [
    { "id": "littlefs", "label": "Built-in Storage", "type": "internal", "fs": "LittleFS", "mounted": true, "used_bytes": 1245184, "total_bytes": 10420224, "free_bytes": 9175040 },
    { "id": "sd", "label": "SD Card", "type": "sd", "card_type": "SDHC", "fs": "FAT32", "mounted": true, "used_bytes": 65536, "total_bytes": 31914983424, "free_bytes": 31914917888 }
  ],
  "cpu_temp_c": 46.5,
  "uptime_sec": 1284,
  "freeHeap": 84120,
  "maxAlloc": 57344,
  "audioStackMin": 5112
}
```

##### Complete `/status` Field Schema

| Field | Type | Sparse Default (Omitted if Equal) | Emitted When | Description |
| --- | --- | --- | --- | --- |
| `time` | string | `"--:--"` (`"Clock Unsynced"` if unsynced) | Always | Local formatted clock `"%a %H:%M"` |
| `track` | string | Resolved from `/library` `tracks[index]` | `?all` or URL stream | Active MP3 filename, stream title, or `"Folder Empty"` |
| `stream_url`, `stream_type`, `stream_id`, `stream_title` | string | â€” | When URL streaming | Active external HTTP/HTTPS stream metadata |
| `media_type`, `media_id` | string | `"music"` | `?all` or URL stream | `"music"`, `"radio"`, `"podcast"`, or `"audiobook"` |
| `pos_sec`, `dur_sec` | uint32 | `0` | `?all`, `playing`, or `> 0` | Current playback position and duration (s) |
| `fw`, `gui`, `version` | string | `"2.1"`, `"261127"`, `"2.1.261127"` | `?all` only | Firmware, GUI, and unified version strings |
| `has_display`, `display_w`, `display_h`, `battery_pct` | bool/int | `true`, `320`, `240`, `-1..100` | `?all` only | Core2 LCD geometry and PMIC battery percentage |
| `folder`, `index` | string/int | `"/"`, `0` | If non-default | Active LittleFS folder and zero-based track index |
| `playing`, `muted`, `alarming`, `shuffle`, `loop` | bool | `false` | If `true` or `?all` | Playback, mute, alarm, shuffle, and single-loop flags |
| `vol`, `sleepSec` | int | `80`, `0` | If non-default | Playback volume (`0â€“100`) and sleep timer remaining (s) |
| `bt_connected`, `bt_connecting`, `bt_scanning`, `bt_audio_started`, `bt_pending_play` | bool | `false` | If `true` or `?all` | Classic BT A2DP connection & stream state |
| `bt_a2dp_en`, `audio_output`, `ble_gamepad_en` | bool/str | `true`, `"bt_a2dp"`, `false` | If non-default | Active BT A2DP toggle, audio output mode, BLE gamepad toggle |
| `es8388_detected`, `hp_inserted` | bool | `false` | If `true` or `?all` | ES8388 codec detected (`0x10`) and 3.5 mm headphone jack state (`0x33`) |
| `led_mode`, `led_brightness` | string/int | `"status"`, `40` | If non-default | Side SK6812 LED mode and brightness (`0â€“100`) |
| `asr_enabled`, `asr_ready` | bool | `true`, `false` | If non-default / `?all` | CI1302 ASR enable and UART ready state |
| `asr_last_cmd`, `asr_last_action` | int/string | `-1`, `""` | Whenever `>= 0` / non-empty | Most recent CI1302 voice command ID and dispatched action |
| `gamepad_connected`, `gamepad_name`, `gamepad_mac`, `gamepad_battery` | bool/str/int | `false` | When connected or `?all` | Connected BLE HID gamepad telemetry |
| `application_name`, `language`, `bt_speaker`, `mdns_enabled`, `dhcp_enabled`, `uploading`, `last_warning` | mixed | `"ATOM MP3"`, `"en"`, `"Ryobi P760"`, `false`, `""` | If non-default | Identity, active i18n language, upload state, and warning banner |
| `eth_connected`, `eth_ip`, `wifi_connected`, `wifi_ip` | bool/str | `false`, `"0.0.0.0"` | When connected or `?all` | W5500 Ethernet and Wi-Fi STA link/IP status |
| `status_poll_sec`, `http_*`, `bt_scan_poll_ms`, `bt_coex_mode` | mixed | `5`, `true`, `2000`, `"balanced"` | If non-default | HTTP tuning & BT/Wi-Fi coexistence settings |
| `wifi_mode`, `wifi_ssid`, `wifi_rssi`, `ip` | str/int | â€” | `?all` only | Active interface IP, Wi-Fi mode (`"sta"`/`"ap"`), SSID, RSSI |
| `storage` | array | â€” | `?all` only | Storage entries for `littlefs` and `sd` (`mounted`, `used_bytes`, `total_bytes`, `free_bytes`, `card_type`) |
| `pcm_sent`, `pcm_underruns`, `bt_cb_max_gap_ms`, `ring_min_avail`, `pcm_ring_size` | uint32 | â€” | `?all` only | Audio pipeline & SPSC ring buffer telemetry |
| `psram_total`, `psram_free`, `stream_buf_size`, `stream_buf_avail` | uint32 | â€” | `?all` only | Total/free 8 MB PSRAM and 512 KB PSRAM stream pre-buffer capacity/fill bytes |
| `http_reqs`, `http_tx_bytes`, `cpu_temp_c`, `uptime_sec`, `freeHeap`, `maxAlloc`, `audioStackMin` | uint32/float | â€” | `?all` only | HTTP counters, SoC temp (Â°C), uptime, heap, Core 0 stack watermark |

---

### 4.4 Playback & Audio Controls (`sendCmdReply()`)

All endpoints below obey `http_inline_cmd_status`:
- **When `true` (default)**: Returns `200 OK` `application/json; charset=utf-8` with the current `/status` JSON.
- **When `false`**: Returns `200 OK` `text/plain; charset=utf-8` with literal body `"OK"`.

| Method & URL | Query Params & Validation | Error Responses | Behavior |
| --- | --- | --- | --- |
| `GET /toggle` | â€” | â€” | If `alarming`: cancels alarm. Else if `playing`: pauses cleanly (saves `pausedFileOffset`). Else if `bt_pending_play`: cancels pending BT dial. Else: plays/resumes `currentIndex` (or dials priority BT speaker). |
| `GET /stop` | â€” | â€” | Stops playback, cancels alarm, clears `btPendingPlay` / `btPendingAlarm`, clears resume offset (`pausedTrackPath = ""`, `pausedFileOffset = 0`). |
| `GET /mute` | â€” | â€” | Toggles `isMuted` (syncs ES8388 hardware mute & zeroes PCM output). |
| `GET /play` | `i` (int, optional, default `currentIndex`) | â€” | Sets `currentIndex = i` (wraps out-of-range), clears saved offset if track changed, starts playback immediately if `isAudioSinkReady()` or sets `bt_pending_play=true`. |
| `GET /next` | â€” | â€” | Advances to next track (`index` respects `loop` and `shuffle`) or starts BT reconnect + pending play. |
| `GET /prev` | â€” | â€” | Steps to `currentIndex - 1` (wraps to last track) or starts BT reconnect + pending play. |
| `GET /folder_next` | â€” | â€” | Steps to the next folder in `folderList` (wraps around), saves `default_folder`, and auto-plays track `0` if `isAudioSinkReady()`. |
| `GET /folder_prev` | â€” | â€” | Steps to the previous folder in `folderList` (wraps around), saves `default_folder`, and auto-plays track `0` if `isAudioSinkReady()`. |
| `GET /vol` | `v` (int, clamped `[0, 100]`) | â€” | Cancels active alarm fade, updates `currentVolume` in RAM (syncs ES8388 hardware volume). Does not overwrite `config.default_volume`. |
| `GET /shuffle` | â€” | â€” | Toggles `shuffleMode` and persists `config.shuffle` to `/config.json`. |
| `GET /loop` | â€” | â€” | Toggles `loopSingle` and persists `config.loop_single` to `/config.json`. |
| `GET /sleep` | `m` (int minutes) | â€” | If `m > 0`: activates sleep timer (`m * 60000 ms`, stops playback + cancels alarm on expiry). If `m <= 0`: disables sleep timer. |
| `GET /cancel_alarm` | â€” | â€” | Stops ringing alarm (`alarming=false`, `isFading=false`), clears `bt_pending_play` / `btPendingAlarm`, and pauses audio. |
| `GET /seek` | `sec` (int >= 0) **or** `delta` (int +/-); clamped `[0, dur_sec]` | `400 {"ok":false,"error":"Missing sec or delta"}` | Seeks active LittleFS MP3 (or paused resume offset) to absolute `sec` or relative `delta` seconds, resets Helix sync, and flushes PCM ring. |
| `GET /play_url` | `u` (required `http://` or `https://` URL), `type` (`"radio"` default), `id` (`""`), `title` (`rawUrl`), `sec` (int >= 0, default `0`) | `400 {"ok":false,"error":"Missing url"}`<br>`400 {"ok":false,"error":"Only http:// and https:// streams are supported"}` | Streams external `http://` or native `https://` (`NetworkClientSecure::setInsecure()`, up to 5 redirects) MP3 stream to any active sink (`BT`, `ES8388`, or `I2S`). Uses `stream_relay_url` prefix if configured for `https://`. |

---

### 4.5 Library & LittleFS File Management

#### `GET /library`
Lists directories and `.mp3` tracks in `currentFolder` plus LittleFS storage usage.
- **Response (`200 OK`, `application/json`)**:
  ```json
  {
    "folder": "/",
    "usedKB": 416,
    "totalKB": 10176,
    "folders": ["/"],
    "tracks": ["vilkasss-short-form-breaking-news-607850.mp3"]
  }
  ```

#### `GET /folder?f=<path>`
Switches active folder (creates directory if missing), loads its tracks & `playlist.json`, persists `config.default_folder` to `/config.json`, and auto-plays track `0` if `isBtConnected`.
- **Validation**: `f` required; sanitized via `sanitizeFolderName()` (rejects `..`, invalid chars).
- **Responses**: `200 "OK"`, `400 "Missing folder"`, `400 "Invalid folder name"`.

#### `GET /folder_rename?from=<old_folder>&to=<new_name>`
Renames an existing LittleFS folder, updates `currentFolder`/`default_folder`, `/alarms.json`, `/playlists.json`, and `config.folder_covers`, and rescans tracks.
- **Validation**: Both `from` and `to` must sanitize cleanly and cannot be `"/"`.
- **Responses**:
  - `200 {"ok":true,"folder":"/new_name"}`
  - `400 {"ok":false,"error":"Invalid folder name"}`
  - `404 {"ok":false,"error":"Folder not found"}`
  - `409 {"ok":false,"error":"Target folder already exists"}`
  - `500 {"ok":false,"error":"Rename failed"}`

#### `GET /folder_delete?f=<folder_path>`
Stops active playback if inside `f`, deletes all files inside `f`, removes the directory, clears `folder_covers[f]`, and resets `currentFolder` to `/` if active.
- **Validation**: `f` must sanitize cleanly and cannot be `"/"`.
- **Responses**: `200 {"ok":true}`, `400 {"ok":false,"error":"Invalid folder path"}`, `404 {"ok":false,"error":"Folder not found"}`, `500 {"ok":false,"error":"Delete failed"}`.

#### `GET /delete?f=<filename>`
Safely stops active playback/decoder, deletes the named file in `currentFolder`, updates `playlist.json`, and returns `200 "OK"`.
- **Protected Files (`400 "Invalid or protected filename"`)**: `config.json`, `alarms.json`, `schedules.json`, `playlists.json`, `devices.json`, `audiobooks.json`, `feeds.json`, `asr_words.json`, `playlist.json`, `.upload.tmp`, `.audiobooks.tmp`, `.feeds.tmp`, `.asr_words.tmp`, empty names, `..`, paths containing `/` or `\`, or control chars. Missing `f` returns `400 "Missing filename"`.

#### `GET /stream?f=<folder>&t=<track>` & `HEAD /stream?f=<folder>&t=<track>`
Streams any LittleFS `.mp3` independently via HTML5 `<audio>` without holding `audioMutex`.
- **Validation**: Rejects `..` or non-`.mp3` extensions (`400`/`403`); returns `404` if file missing.
- **Headers**: `Content-Type: audio/mpeg`, `Accept-Ranges: bytes`, `Cache-Control: no-store`, `Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length`.
- **HTTP Range (`206 Partial Content`)**: Parses `Range: bytes=<start>-<end>` (capping open-ended/large ranges to 64 KB windows per request); returns `416 Range Not Satisfiable` if out of bounds.

#### `GET /cover?f=<folder_path>`
Streams `cover.jpg` or `cover.png` from the LittleFS folder (`200`, `Content-Type: image/jpeg` or `image/png`, `Cache-Control: public, max-age=86400`), or `404 Not Found`.

#### `POST /reorder`
Saves custom track order for `currentFolder` while keeping `currentIndex` pointing at the currently playing track.
- **Request Body (`application/json`)**: `["trackB.mp3", "trackA.mp3"]` (`JsonArray` validated; filenames sanitized).
- **Responses**: `200 "Reordered"` or `400 "Invalid Data"`.

#### `GET /sort_tracks?mode=<az|za>`
Sorts `tracks` ascending (`az`) or descending (`za`), preserves active track index, saves `playlist.json`.
- **Responses**: `200 "Sorted"` or `400 "Missing mode"`.

#### `POST /upload` (`multipart/form-data`, optional `?root=1`)
Uploads one or more files (`.mp3`, `cover.jpg`, or modular Web GUI assets).
- **Routing**:
  - Web GUI assets (`index.html`, `styles.css`, `app.js`, `music.js`, `audiobooks.js`, `radio.js`, `cover-editor.js`, `display-preview.js`, `gamepad.js`, `system-health.js`, `system-logs.js`, `system-tools.js`, `core2-modules.js`, `lucide.min.js`, `tailwind-fallback.css`, plus `.gz` variants) or `?root=1` write to LittleFS root `/`. (`lucide.min.js` & `tailwind-fallback.css` route to `/cdn/...`).
  - All other sanitized filenames write into `currentFolder`.
- **Safe Replacement**: Temporarily stops playback (`uploading=true`), streams to `/.upload.tmp` and atomically renames over destination (requires `8,192 B` free margin).
- **Responses**:
  - `200 "OK"`
  - `400 "Invalid filename"`
  - `499 "Upload aborted"`
  - `500 "Failed to open upload destination"` / `"Failed to finalize uploaded file"`
  - `507 "Insufficient LittleFS storage space"` / `"Storage full during write"`

---

### 4.6 Bluetooth Speaker Management & Discovery

| Method & URL | Params / Body | Response (`200 OK`) | Error Codes | Description |
| --- | --- | --- | --- | --- |
| `GET /bt_reconnect` | â€” | `"Connected"` or `"Connecting"` | `400 "No speaker configured"` | Priority fallback sequence through `config.bt_speakers` (direct BDA page 4.5 s -> inquiry 8 s -> remove stale NVS bond & retry once). |
| `GET /bt_connect` | `name` (required non-empty string) | `"Connecting"` | `400 "Missing name"` | Connects to specific speaker; disconnects prior peer first if needed (~2 s); caches MAC BDA in `bt_bdas`. |
| `POST /bt_speakers` | `{"bt_speakers": [...]}` (`JsonArray`) | `"Saved"` | `400 "Invalid Data"` | Replaces ordered priority speaker list and saves `/config.json`. |
| `GET /bt_scan_start` | â€” | `{"scanning":true}` | â€” | Starts non-blocking 6.5 s Classic BT GAP inquiry (`btDiscovered`). |
| `GET /bt_scan_results` | â€” | `{"scanning":bool,"devices":[{"name":"...","rssi":-42}]}` | â€” | Poll at `config.bt_scan_poll_ms` (default `2000 ms`) until `scanning === false`. |
| `GET /bt_scan` | â€” | `[{"name":"...","rssi":-42}]` | â€” | Legacy blocking 6.5 s inquiry; prefer `/bt_scan_start` + `/bt_scan_results`. |

---

### 4.7 BLE Gamepad HID Host (`/gamepad/*`)

| Method & URL | Params / Body | Response (`200 OK`) | Error Codes | Description |
| --- | --- | --- | --- | --- |
| `GET /gamepad/status` | â€” | `{"connected":bool,"scanning":bool,"name":"...","mac":"...","battery_pct":-1..100,"last_button":"..."}` | â€” | Returns live BLE HID gamepad connection and battery telemetry. |
| `POST /gamepad/scan` | â€” | `{"ok":true,"scanning":true}` | `400 {"ok":false,"error":"BLE gamepad disabled"}` | Initiates a 5-second BLE scan for advertising HID (`0x1812`) peripherals. |
| `POST /gamepad/forget` | â€” | `{"ok":true}` | â€” | Disconnects active gamepad, clears `ble_gamepad_mac` in `/config.json`, and resets state. |

- **Supported `ble_gamepad_map` Keys**: `btn_a`, `btn_b`, `btn_x`, `btn_y`, `dpad_up`, `dpad_down`, `dpad_left`, `dpad_right`, `btn_l1`, `btn_r1`, `btn_start`, `btn_select`.
- **Supported Action Values**: See [Section 5.1 Unified Action Values](#514-unified-action-values-core2executeaction) (`"toggle"`, `"stop"`, `"next"`, `"prev"`, `"next_or_fwd"`, `"prev_or_back"`, `"seek_back_15"`, `"seek_fwd_30"`, `"vol_up"`, `"vol_down"`, `"mute"`, `"shuffle"`, `"loop"`, `"folder_next"`, `"folder_prev"`, `"sleep_timer"`, `"cycle_visual"`, `"cycle_theme"`, `"toggle_browse"`, `"toggle_standby"`, `"none"`).

---

### 4.8 Diagnostic Logs (`/logs`, `/logs/clear`)

| Method & URL | Query Params & Validation | Response (`200 OK`, `application/json`) | Description |
| --- | --- | --- | --- |
| `GET /logs` | `cat` (`"all"` default, or `"hardware"`, `"startup"`, `"playback"`, `"system"`); `tail` (int clamped `[10, 500]`, default `200`) | `{"category":"all","storage":"sd"\|"internal","sd_mounted":bool,"size_bytes":uint32,"lines":["..."]}` | Reads tail lines from MicroSD (`/logs/<cat>.log`, 128 KB rotation) or LittleFS fallback (16 KB strict cap). |
| `POST /logs/clear` | `cat` (`"all"` default, or valid category) | `{"ok":true,"cleared":"<cat>"}` | Deletes specified log file(s) from active log storage (`SD` or `LittleFS`). |

---

### 4.8b CI1302 Voice Recognition (ASR) Management (`/asr/*`)

Manages offline voice command IDs, spoken phrase labels, enabled flags, and action bindings stored in `/asr_words.json` (synced automatically to `config.asr_map`).

> **Hardware Note (CI1302 Acoustic Model)**: The CI1302 module runs its own offline acoustic model on-chip and emits a 5-byte UART frame (`0xAA 0x55 <cmd_id> 0x55 0xAA`, `0x00`â€“`0xFF`) when a trained wake/command word is recognized. These `/asr/*` endpoints manage the ESP32-side phrase registry, enable/disable state, and action dispatch for each CI1302 command ID (`0â€“255`), and allow testing/simulating commands without speaking.

| Method & URL | Params / Body | Response (`200 OK`) | Error Codes | Description |
| --- | --- | --- | --- | --- |
| `GET /asr/status` | â€” | `{"enabled":bool,"ready":bool,"uart_rx":13,"uart_tx":14,"baud":115200,"word_count":int,"last_cmd_id":int,"last_cmd_hex":"0x01","last_phrase":"...","last_action":"...","last_ms":uint32}` | â€” | Returns CI1302 UART state, registered word count, and last recognized command. |
| `GET /asr/words` | â€” | `[{"id":1,"hex":"0x01","phrase":"play pause","action":"toggle","enabled":true}, ...]` | â€” | Lists all registered voice command entries from `/asr_words.json`. |
| `POST /asr/words` | Single object `{"id":0..255,"phrase":"...","action":"...","enabled":true}` (upsert by `id`) **or** `JsonArray` (full replace) | `{"ok":true,"count":int}` | `400 {"ok":false,"error":"..."}`<br>`500 {"ok":false,"error":"Write failed"}` | Adds or updates a voice command word (`phrase` trimmed, `1â€“48` chars; `action` from Section 5.1.4), persists `/asr_words.json`, and syncs `config.asr_map`. |
| `DELETE /asr/words` / `POST /asr/words/delete` | Query `?id=<0..255>` | `{"ok":true,"deleted":id}` | `400 {"ok":false,"error":"..."}`<br>`404 {"ok":false,"error":"Word ID not found"}` | Deletes a voice command ID from `/asr_words.json` and `config.asr_map`. |
| `POST /asr/test` | `{"id":0..255,"send_uart":false}` | `{"ok":true,"id":id,"phrase":"...","action":"..."}` | `400 {"ok":false,"error":"..."}` | Simulates a CI1302 command ID trigger immediately (bypassing 350 ms debounce); if `send_uart:true`, also transmits the 5-byte frame on `Serial2`. |

---

### 4.9 Alarms, Schedules, Playlists, Audiobooks, Feeds, Devices & Peer Discovery

#### `GET /alarms` & `POST /alarms`
- **Storage**: `/alarms.json` (defaults to `[]`).
- **Validation (`POST`)**: Must be valid `JsonArray` of `{ "time": "HH:MM", "folder": "/...", "vol": 0..100, "days": [0..6], "enabled": bool }`.
- **Responses**: `200 "Saved"` or `400 "Invalid Data"`. Pre-alarm BT probe runs at **T-60 s**.

#### `GET /schedules` & `POST /schedules`
- **Storage**: `/schedules.json` (defaults to `{"quiet_hours":{"enabled":false,"start":"21:00","end":"06:30","days":[]},"rules":[]}`).
- **Validation (`POST`)**: Must be valid `JsonObject`. Supports `quiet_hours` + `rules[]` (`type`: `"fade"` | `"stop"` | `"quiet"` | `"play"`, `time`: `"HH:MM"`, `vol`: `0..100`, `fadeMin`: int, `days`: `0..6`, `enabled`: bool).
- **Responses**: `200 {"ok":true}` or `400 {"ok":false,"error":"Invalid JSON"}`.

#### `GET /playlists` & `POST /playlists`
- **Storage**: `/playlists.json` (defaults to `[]`).
- **Validation (`POST`)**: Must be valid `JsonArray` of `{"id":"pl_1","name":"Bedtime Mix","items":[{"folder":"/lullabies","track":"rain.mp3"}]}`.
- **Responses**: `200 {"ok":true}` or `400 {"ok":false,"error":"Invalid JSON"}`.

#### `GET /play_playlist?id=<playlist_id>&i=<start_index>`
- Enters cross-folder playlist mode at `items[i]` (auto-advancing across folders on EOF, respecting `shuffle` & `loop`).
- **Responses**: Inline `/status` JSON (`200`) or `404 {"ok":false,"error":"Playlist not found"}`.

#### `GET /audiobooks` & `POST /audiobooks`
- **Storage**: `/audiobooks.json` (defaults to `[]`).
- **Validation (`POST`)**: Must be valid `JsonArray`; written atomically via `/.audiobooks.tmp`.
- **Responses**: `200 {"ok":true}`, `400 {"ok":false,"error":"Invalid JSON"}`, or `500 {"ok":false,"error":"Write failed"}`.

#### `GET /feeds` & `POST /feeds`
- **Storage**: `/feeds.json` (defaults to `{"stations":[],"podcasts":[]}`).
- **Validation (`POST`)**: Must be valid `JsonObject`; written atomically via `/.feeds.tmp`.
- **Responses**: `200 {"ok":true}`, `400 {"ok":false,"error":"Invalid JSON"}`, or `500 {"ok":false,"error":"Write failed"}`.

#### `GET /api/feed-proxy?url=<encoded_url>`
Server-side RSS/Atom XML proxy used by the Podcasts tab (`radio.js`) to fetch `http://` and `https://` podcast feeds without browser CORS restrictions.
- **Query Params & Validation**: `url` (required `http://` or `https://` URL); follows up to 3 redirects (`301`/`302`/`307`/`308`).
- **Responses**:
  - `200 OK` (`application/xml; charset=utf-8`): Chunked-streamed XML body (capped at `192 KB` per request).
  - `400 {"ok":false,"error":"Missing url"}` / `"Invalid url (http/https only)"`
  - `502 {"ok":false,"error":"Upstream HTTP ..."}` / `"HTTPS connect failed"`
  - `503 {"ok":false,"error":"Low memory for HTTPS feed fetch"}` (`maxAlloc < 28,000 B`)
  - `504 {"ok":false,"error":"Upstream header timeout"}`

#### `GET /devices` & `POST /devices`
- **Storage**: `/devices.json` (defaults to `[]`).
- **Validation (`POST`)**: Must be valid `JsonArray` of `{"name":"...","url":"http://...","version":"..."}`.
- **Responses**: `200 {"ok":true}` or `400 {"ok":false,"error":"Invalid JSON"}`.

#### `GET /capabilities`
Returns the hardware capability manifest combining compile-time board profile flags (`boards/*.h`) with live runtime hardware detection (`sdMounted`, `es8388Detected`, `ethConnected`, `asrReady`):
```json
{
  "board_id": "m5stack_core2_aws",
  "board_name": "M5Stack Core2 AWS",
  "mcu": "esp32",
  "fw": "2.1",
  "gui": "261127",
  "version": "2.1.261127",
  "flash_mb": 16,
  "psram_bytes": 0,
  "audio_outputs": ["bt_a2dp", "i2s", "es8388", "auto"],
  "features": {
    "display": { "supported": true, "w": 320, "h": 240, "touch": true, "bezel_buttons": 3 },
    "classic_bt_a2dp": true,
    "ble_gamepad": true,
    "i2s_audio": true,
    "es8388_codec": { "supported": true, "detected": false },
    "sd_card": { "supported": true, "mounted": true },
    "ethernet": { "supported": true, "connected": false },
    "leds": { "supported": true, "count": 10, "vu_meter": true },
    "asr_voice": { "supported": true, "ready": false },
    "battery": true,
    "rtc": true
  }
}
```
- **GUI Feature-Gating Rules**:
  - `features.classic_bt_a2dp == false` (e.g. CoreS3 / ESP32-S3): Hide Bluetooth speaker pairing/scanning and filter `audio_output` options to `audio_outputs`.
  - `features.display.supported == false`: Hide Display/Theme/Clock settings.
  - `features.display.bezel_buttons == 0`: Hide `btn_a`/`btn_b`/`btn_c` touch-map bindings.
  - `features.leds.supported == false`: Hide Side LED / VU Meter controls.
  - `features.ethernet.supported == false`: Hide W5500 Ethernet settings.
  - `features.asr_voice.supported == false`: Hide CI1302 Voice Recognition tab.

#### `GET /identity`
Lightweight discovery fingerprint (`200 OK`, `application/json`):
```json
{
  "name": "ATOM MP3",
  "application_name": "ATOM MP3",
  "service": "_mp3._tcp",
  "product": "m5stack_core2_aws",
  "board_id": "m5stack_core2_aws",
  "board_name": "M5Stack Core2 AWS",
  "mcu": "esp32",
  "fw": "2.1",
  "gui": "261127",
  "version": "2.1.261127",
  "playing": false,
  "bt_connected": true,
  "bt_speaker": "Ryobi P760",
  "caps": ["display", "touch", "bezel_buttons", "bt_a2dp", "ble_gamepad", "i2s", "es8388", "sd", "eth", "leds", "asr", "battery", "rtc", "psram"]
}
```

#### `GET /peers`
Returns JSON array of `_mp3._tcp` peers discovered on LAN (including `product` / `board_id` from mDNS TXT `board` record when present) plus `self: true` entry with `board_id`, `board_name`, `mcu`, and `caps` (`200 OK`).

---

### 4.10 Configuration, Wi-Fi Scan, PIN Verification, Dual-OTA & Reboot

#### `GET /wifi_scan`
Synchronously scans up to 20 nearby 2.4 GHz networks (`show_hidden=false`): `[{"ssid":"HomeWiFi","rssi":-54}]`.

#### `GET /config`
Returns all persistent fields from `AppConfig`. **Security**: `wifi_password` and `admin_pin` are never returned; `has_wifi_password` and `has_admin_pin` indicate whether set.

#### `POST /config` & `POST /config?noreboot=1`
Merges supplied JSON keys into `AppConfig` (preserving blank `wifi_password`, clamping/validating enums and ranges) and saves `/config.json`.
- **`?noreboot=1`** (any value `!= "0"`): Returns `200 "Saved"` immediately and applies display config, audio output (`applyAudioOutputConfig()`), CI1302 ASR (`initCi1302Asr()`), BT coex, and side LEDs without rebooting.
- **Without `noreboot`**: Replies `200 "Saved"`, delays `500 ms`, and calls `ESP.restart()`.
- **Error**: `400 "Invalid JSON"`.

#### `POST /verify_pin`
- **Request Body**: `{"pin":"1234"}` (`JsonObject` with string `pin`).
- **Responses**: `200 {"ok":true}` (also `200` if `admin_pin` is empty), `403 {"ok":false,"error":"Invalid PIN"}`, or `400 {"ok":false,"error":"Invalid JSON"}`.

#### `POST /ota` (`multipart/form-data`)
Accepts `.bin` firmware uploads into the inactive 3 MB Dual-OTA slot (`app0`/`app1`). Safely stops audio before `Update.begin()`.
- **Responses**: `200 "OK"` (reboots after `500 ms`) or `500 "FAIL"`.

#### `POST /reboot` & `GET /reboot`
Cleanly stops audio/alarms and restarts ESP32: `200 {"ok":true,"restarting":true}`.

---

## 5. Runtime Configuration (`AppConfig` / `/config.json` Validation Table)

| Key | Type | Validation / Allowed Range | Default | Live (`?noreboot=1`)? | Description |
| --- | --- | --- | --- | --- | --- |
| `application_name` | string | Trimmed `1â€“32` chars | `"ATOM MP3"` | **Live** | Display title shown in UI header & LCD |
| `language` | string | Trimmed lowercase `1â€“12` chars (e.g. `"en"`, `"es"`) | `"en"` | **Live** | Active UI/LCD language; loads `/lang/<language>.json` overrides via `i18nLoadLanguage()` |
| `admin_pin` | string | Write-only `0â€“16` chars (`""` disables) | `""` | **Live** | Shared PIN (`has_admin_pin` on `GET /config`) |
| `wifi_ssid` / `wifi_password` | string | `1â€“32` chars / write-only | `""` | Reboot | Wi-Fi STA credentials (`has_wifi_password` on `GET`) |
| `mdns_enabled` / `mdns_name` | bool/str | `true`/`false`, hostname | `false`, `"mp3"` | Reboot | Optional `_mp3._tcp` mDNS responder |
| `dhcp_enabled`, `static_ip`, `gateway`, `subnet`, `dns_server`, `ntp_server` | bool/str | IPv4 / host | `false`, `192.168.0.68`, `192.168.0.1`, `255.255.255.0` | Reboot | Wi-Fi STA IPv4 & NTP settings |
| `network_priority` | string | `"ethernet_first"` \| `"wifi_first"` \| `"auto"` | `"ethernet_first"` | Reboot | Default route priority when Ethernet & Wi-Fi are up |
| `eth_disable_wifi` | bool | `true`/`false` | `false` | Reboot | Stop Wi-Fi radio when W5500 acquires IP |
| `eth_dhcp_enabled`, `eth_static_ip`, `eth_subnet`, `eth_gateway`, `eth_dns_server` | bool/str | IPv4 | `true`, `192.168.0.69`, `255.255.255.0`, `192.168.0.1` | Reboot | W5500 Ethernet IPv4 configuration |
| `bt_speaker`, `bt_speakers`, `bt_bdas` | str/arr/obj | Non-empty strings & 17-char MACs | `"Ryobi P760"`, `[...]`, `{}` | Immediate | Priority Classic BT speaker list & cached BDAs |
| `bt_a2dp_en` | bool | `true`/`false` | `true` | Reboot | Enable Classic BT A2DP/AVRCP controller |
| `audio_output` | string | `"bt_a2dp"` \| `"i2s"` \| `"es8388"` \| `"auto"` | `"bt_a2dp"` | **Live** | Active audio sink (`i2s`/`es8388`/`auto` initializes I2S + ES8388) |
| `ble_gamepad_en`, `ble_gamepad_mac`, `ble_gamepad_map` | bool/str/obj | MAC (`<= 24` chars) & action map | `false`, `""`, `{...}` | Reboot / **Live** map | BLE HID gamepad toggle, bound MAC, and button map |
| `default_volume` | int | Clamped `[0, 100]` | `80` | On boot | Boot volume percentage |
| `default_folder` | string | Sanitized folder path | `"/"` | Immediate (`/folder`) | Default media directory |
| `timezone` | string | POSIX TZ string | `"NZST-12NZDT,M9.5.0,M4.1.0/3"` | Reboot | TZ ruleset for NTP/RTC & alarms |
| `alarm_fade_sec` | int | Clamped `[0, 300]` s | `30` | Immediate | Alarm ramp duration from `5%` |
| `play_on_boot`, `shuffle`, `loop_single` | bool | `true`/`false` | `false` | Next boot / Stored | Auto-play, shuffle, and repeat toggles |
| `status_poll_sec` | int | Clamped `[0, 60]` s | `5` | **Live** | UI `/status` poll interval (`0` = manual only) |
| `http_sparse_status`, `http_inline_cmd_status`, `http_etag_cache`, `http_pause_hidden_tab`, `http_suppress_probes` | bool | `true`/`false` | `true` | **Live** | HTTP optimization & caching flags |
| `bt_scan_poll_ms` | int | Clamped `[500, 10000]` ms | `2000` | **Live** | Poll period for `/bt_scan_results` |
| `bt_coex_mode` | string | `"balanced"` \| `"prefer_bt"` | `"balanced"` | **Live** | BT/Wi-Fi coexistence preference |
| `folder_covers` | object | `{"/folder": "url"}` (`<= 192` chars) | `{}` | **Live** | Remote cover art URLs |
| `stream_relay_url` | string | URL prefix (`<= 160` chars) | `""` | **Live** | Optional HTTP proxy/relay (only needed for AAC/HLS transcoding or ultra-low-heap Wi-Fi+BT+BLE) |
| `logging_enabled`, `logging_storage`, `log_levels` | bool/str/obj | `"sd"` \| `"internal"`, `"error"`\|`"warn"`\|`"info"`\|`"debug"` | `true`, `"sd"`, `{hardware:info, startup:info, playback:warn, system:warn}` | **Live** | Diagnostic log enable, preferred storage, per-category verbosity |
| `display_brightness` | int | Clamped `[10, 100]` | `80` | **Live** | Core2 LCD backlight percentage |
| `display_timeout_sec` | int | Clamped `[0, 3600]` s | `60` | **Live** | LCD standby timeout (`0` = always on) |
| `display_rotation` | int | `0` or `180` | `0` | **Live** | LCD rotation in degrees |
| `display_show_cover`, `display_clock_standby` | bool | `true`/`false` | `true` | **Live** | Show cover art / standby clock on LCD |
| `display_touch_mode` | string | `"both"` \| `"buttons"` | `"both"` | **Live** | Touch + bezel buttons or bezel buttons only |
| `display_visual_style` | string | `"album_art"` \| `"cassette"` \| `"vu_meter"` \| `"large_clock"` | `"album_art"` | **Live** | Core2 LCD Now Playing visual style |
| `display_theme` | string | `1â€“24` chars `[a-z0-9_-]` matching a key in `/themes.json` | `"emerald"` | **Live** | Core2 LCD & Web GUI color theme |
| `display_clock_face` | string | `"digital"` \| `"analog"` \| `"retro"` | `"digital"` | **Live** | Standby clock face style |
| `display_screensaver_min` | int | Clamped `[0, 1440]` min | `5` | **Live** | Screensaver activation delay |
| `display_nav_layout` | string | `"bottom"` \| `"side_right"` \| `"side_left"` \| `"buttons_only"` | `"bottom"` | **Live** | On-screen navigation button placement |
| `display_touch_profile` | string | `"studio"` \| `"spoken"` \| `"bedside"` \| `"locked"` | `"studio"` | **Live** | Preset gesture profile |
| `display_touch_map` | object | `{gesture_key: action}` | `{...}` | **Live** | Custom touch & bezel A/B/C button mapping |
| `led_mode` | string | `"status"` \| `"vu"` \| `"off"` | `"status"` | **Live** | Core2 AWS 10Ã— Side SK6812 LED mode |
| `led_brightness` | int | Clamped `[0, 100]` | `40` | **Live** | Core2 AWS 10Ã— Side SK6812 brightness % |
| `asr_enabled`, `asr_map` | bool/obj | `true`/`false`, `{cmd_id: action}` | `true`, `{"1":"toggle", ...}` | **Live** | CI1302 offline voice recognition enable & ID-to-action map |

### 5.1 Core2 Display Themes, UI Layouts & Touch/Swipe/Button Management

All display, theme, layout, and touch/swipe/button settings apply **live without rebooting** via `POST /config?noreboot=1`.

#### 5.1.1 LCD Theme Palettes (`display_theme`, `/themes.json` + Built-In RGB565 Fallbacks)

Palettes are loaded dynamically from `/themes.json` (`#RRGGBB` converted to RGB565 via `hexToRgb565()`). When `/themes.json` is absent or missing a key, the firmware falls back to the 5 built-in RGB565 palettes:

| Theme | `bg` | `card` | `border` | `topBar` | `accent` | `textMain` | `textMuted` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `emerald` (default) | `0x0041` | `0x08A3` | `0x1947` | `0x0883` | `0x15D0` | `0xFFFF` | `0x9537` |
| `cyan` | `0x0062` | `0x08C4` | `0x1188` | `0x08A4` | `0x05BB` | `0xFFFF` | `0x7E9F` |
| `amber` | `0x1060` | `0x1881` | `0x3922` | `0x1861` | `0xFD20` | `0xFFFF` | `0xD4C0` |
| `mono` | `0x0000` | `0x1082` | `0x2945` | `0x0841` | `0xFFFF` | `0xFFFF` | `0xA514` |
| `cyberpunk` | `0x0822` | `0x1065` | `0x30CA` | `0x1044` | `0xDA3D` | `0xFFFF` | `0xC43F` |

#### 5.1.2 UI Selection: Visual Styles, Clock Faces, Layouts & Touch Profiles

| Setting | Valid Values | Behavior |
| --- | --- | --- |
| `display_visual_style` | `"album_art"` (default), `"cassette"`, `"vu_meter"`, `"large_clock"` | Controls Now Playing stage: folder `cover.jpg` + metadata, animated dual-reel cassette, stereo L/R VU bars, or large digital clock. |
| `display_clock_face` | `"digital"` (default), `"analog"`, `"retro"` | Controls standby clock screen when `display_clock_standby=true`. |
| `display_nav_layout` | `"bottom"` (default), `"side_right"`, `"side_left"`, `"buttons_only"` | Controls placement of on-screen touch transport buttons (`Prev`, `Play/Pause`, `Next`), or hides them in `buttons_only` mode. |
| `display_touch_mode` | `"both"` (default), `"buttons"` | `"both"` enables touchscreen gestures + A/B/C capacitive bezel buttons; `"buttons"` restricts input to physical bezel buttons only. |
| `display_touch_profile` | `"studio"` (default), `"spoken"`, `"bedside"`, `"locked"` | Preset profile identifier stored for UI/client synchronization alongside `display_touch_map`. |

#### 5.1.3 Touch, Swipe & Bezel Button Mapping (`display_touch_map`)

| Key | Input Type | Default Action | Description |
| --- | --- | --- | --- |
| `swipe_top` | Horizontal swipe in top zone | `"cycle_visual"` | Cycles `display_visual_style` |
| `swipe_bottom` | Horizontal swipe in bottom zone | `"seek_scrub"` | Scrubs/seeks along track timeline |
| `swipe_up` | Vertical swipe up | `"vol_up"` | Increases volume by `10%` |
| `swipe_down` | Vertical swipe down | `"vol_down"` | Decreases volume by `10%` |
| `tap_left` | Left screen tap / transport zone | `"prev_or_back"` | Previous track or skip back |
| `tap_center` | Center screen tap / transport zone | `"toggle"` | Play/Pause or cancel alarm |
| `tap_right` | Right screen tap / transport zone | `"next_or_fwd"` | Next track or skip forward |
| `btn_a` | Left capacitive bezel button (`BtnA`) | `"prev_or_back"` | Hardware bezel button A |
| `btn_b` | Center capacitive bezel button (`BtnB`) | `"toggle"` | Hardware bezel button B |
| `btn_c` | Right capacitive bezel button (`BtnC`) | `"next_or_fwd"` | Hardware bezel button C |

#### 5.1.4 Unified Action Values (`executePlayerAction()`)

Shared by `display_touch_map`, `ble_gamepad_map`, and `asr_map`:

| Action String | Behavior |
| --- | --- |
| `"toggle"` | Cancel alarm if ringing; pause if playing; else play/resume `currentIndex` |
| `"stop"` | Cancel alarm and clear resume position |
| `"next"` / `"next_or_fwd"` | Advance to next track |
| `"prev"` / `"prev_or_back"` | Step to previous track (`currentIndex - 1`) |
| `"seek_back_15"` / `"seek_fwd_30"` | Seek `-15 s` or `+30 s` in current LittleFS MP3 |
| `"vol_up"` / `"vol_down"` | Adjust volume by `+10%` / `-10%` |
| `"mute"` | Toggle `isMuted` |
| `"shuffle"` / `"loop"` | Toggle and save `shuffle` or `loop_single` |
| `"folder_next"` / `"folder_prev"` | Switch to next/previous folder and play track `0` |
| `"sleep_timer"` | Toggle 15-minute sleep timer |
| `"cycle_visual"` | Cycle `display_visual_style` (`album_art` -> `cassette` -> `vu_meter` -> `large_clock`) and save |
| `"cycle_theme"` | Cycle `display_theme` across all keys loaded from `/themes.json` (falling back to the 5 built-ins), reload `activeDisplayTheme`, trigger an immediate LCD redraw, and save |
| `"toggle_browse"` | Toggle on-screen LittleFS folder browser |
| `"toggle_standby"` | Toggle LCD standby clock override |
| `"none"` | Disable binding (no-op) |

##### Example Live UI/Theme/Swipe Update (`POST /config?noreboot=1`)
```json
{
  "display_theme": "cyberpunk",
  "display_visual_style": "vu_meter",
  "display_nav_layout": "side_right",
  "display_touch_mode": "both",
  "display_touch_profile": "spoken",
  "display_touch_map": {
    "swipe_up": "vol_up",
    "swipe_down": "vol_down",
    "tap_left": "seek_back_15",
    "tap_right": "seek_fwd_30",
    "btn_a": "prev",
    "btn_b": "toggle",
    "btn_c": "next"
  },
  "led_mode": "vu",
  "led_brightness": 60
}
```

---

## 6. Data Structures & Internal Types (`mp3player.ino`)

```cpp
struct RgbColor {
  uint8_t r, g, b;
};

struct AppConfig {
  String application_name       = "ATOM MP3";
  String language               = "en";
  String admin_pin              = "";
  String wifi_ssid              = "";
  String wifi_password          = "";
  bool mdns_enabled             = false;
  String mdns_name              = "mp3";
  bool dhcp_enabled             = false;
  String static_ip              = "192.168.0.68";
  String gateway                = "192.168.0.1";
  String subnet                 = "255.255.255.0";
  String dns_server             = "192.168.0.1";
  String ntp_server             = "192.168.0.1";
  String bt_speaker             = "Ryobi P760";
  std::vector<String> bt_speakers = {"Ryobi P760", "Mark's JBL LIVE770NC"};
  std::map<String, String> bt_bdas;
  int default_volume            = 80;
  String default_folder         = "/";
  String timezone               = "NZST-12NZDT,M9.5.0,M4.1.0/3";
  int alarm_fade_sec            = 30;
  bool play_on_boot             = false;
  bool shuffle                  = false;
  bool loop_single              = false;
  int status_poll_sec           = 5;
  bool http_sparse_status       = true;
  bool http_inline_cmd_status   = true;
  bool http_etag_cache          = true;
  bool http_pause_hidden_tab    = true;
  bool http_suppress_probes     = true;
  int bt_scan_poll_ms           = 2000;
  String bt_coex_mode           = "balanced";
  std::map<String, String> folder_covers;
  String stream_relay_url       = "";
  bool bt_a2dp_en               = true;
  String audio_output           = "bt_a2dp"; // "bt_a2dp" | "i2s" | "es8388" | "auto"
  bool ble_gamepad_en           = false;
  String ble_gamepad_mac        = "";
  std::map<String, String> ble_gamepad_map;
  String network_priority       = "ethernet_first"; // "ethernet_first" | "wifi_first" | "auto"
  bool eth_disable_wifi         = false;
  bool eth_dhcp_enabled         = true;
  String eth_static_ip          = "192.168.0.69";
  String eth_subnet             = "255.255.255.0";
  String eth_gateway            = "192.168.0.1";
  String eth_dns_server         = "192.168.0.1";
  bool logging_enabled          = true;
  String logging_storage        = "sd";
  String log_lvl_hardware       = "info";
  String log_lvl_startup        = "info";
  String log_lvl_playback       = "warn";
  String log_lvl_system         = "warn";
  int display_brightness        = 80;
  int display_timeout_sec       = 60;
  int display_rotation          = 0;
  bool display_show_cover       = true;
  bool display_clock_standby    = true;
  String display_touch_mode     = "both";
  String display_visual_style   = "album_art";
  String display_theme          = "emerald";
  String display_clock_face     = "digital";
  int display_screensaver_min   = 5;
  String display_nav_layout     = "bottom";
  String display_touch_profile  = "studio";
  std::map<String, String> display_touch_map;
  String led_mode               = "status"; // "status" | "vu" | "off"
  int led_brightness            = 40;
  bool asr_enabled              = true;
  std::map<String, String> asr_map;
};

struct AlarmItem {
  String time;
  String folder;
  int vol;
  std::vector<int> days;
  bool enabled;
};

struct QuietHoursConfig {
  bool enabled = false;
  String start = "21:00";
  String end   = "06:30";
  std::vector<int> days;
};

struct ScheduleRule {
  String id;
  String type; // "fade" | "stop" | "quiet" | "play"
  String time; // "HH:MM"
  int vol = 40;
  int fadeMin = 10;
  std::vector<int> days;
  bool enabled = true;
};

struct PlaylistEntry {
  String folder;
  String track;
};

struct CustomPlaylist {
  String id;
  String name;
  std::vector<PlaylistEntry> items;
};

struct GamepadState {
  bool connected            = false;
  bool scanning             = false;
  unsigned long scanStartMs = 0;
  String name               = "";
  String mac                = "";
  int batteryPct            = -1;
  String lastButton         = "";
};

struct AsrWordEntry {
  uint8_t id = 0;
  String phrase = "";
  String action = "none";
  bool enabled = true;
};

struct BtDiscoveredDevice {
  String name;
  int rssi;
  uint8_t bda[6];
  bool hasBda;
};

enum AudioCommand {
  AUDIO_CMD_NONE     = 0,
  AUDIO_CMD_PLAY     = 1,
  AUDIO_CMD_STOP     = 2,
  AUDIO_CMD_PLAY_URL = 3,
  AUDIO_CMD_SEEK     = 4
};

enum BtConnPhase {
  BT_PHASE_IDLE = 0,
  BT_PHASE_WAIT_DISCONN,
  BT_PHASE_DIRECT_PAGE,
  BT_PHASE_INQUIRY,
  BT_PHASE_INQUIRY_CONNECTING
};
```

---

## 7. Audio / HTTPS Pipeline & Boot Sequence

### 7.1 Audio & Streaming Architecture
- **4-Way BT Controller Matrix**: `initBluetoothStack()` selects `BT_MODE_BTDM` (A2DP + BLE), `BT_MODE_CLASSIC_BT` (A2DP only), `BT_MODE_BLE` (BLE Gamepad only), or releases all BT controller DRAM (`ESP_BT_MODE_BTDM`) when both are disabled.
- **PCM SPSC Ring**: `12,288` bytes (`69.7 ms` @ 44.1 kHz 16-bit stereo) in DRAM; primes at `6,144 B`, recovers mid-track underruns at `2,048 B`. Feeds both A2DP SBC callback and I2S TX (`i2sWritePcm`) while tracking `audioPeakL`/`audioPeakR` for the Core2 display & side LED VU meter.
- **Native HTTPS Streaming**: `openUrlOnCore0Locked()` checks `ESP.getMaxAllocHeap() >= 28000`, lazily allocates `NetworkClientSecure` (`setInsecure()`), follows up to 5 redirects (including relative paths), and frees the TLS client on stop/close.

### 7.2 Boot Sequence
1. Initialize `M5.begin()` (`Core2` PMIC, LCD, Touch, BM8563 RTC), `Serial` (`115200`), and `audioMutex`/`btMutex`/`spiMutex`.
2. Mount LittleFS (`/littlefs`, `maxOpenFiles = 6`) and probe SPI MicroSD (`CS=4`).
3. Load `/config.json`, `/alarms.json`, `/schedules.json`, `/playlists.json`, apply display/RTC config, and initialize 10Ã— side SK6812 LEDs (`core2LedsInit()`).
4. Initialize BT controller (`initBluetoothStack()`), BLE Gamepad (`bleGamepadInit()`), I2S + ES8388 auto-detect (`applyAudioOutputConfig()`), and CI1302 ASR UART (`initCi1302Asr()`).
5. Start W5500 Ethernet (`initEthernetW5500()`) and Wi-Fi STA/AP (`setupWiFi()`), start `PlayerWebServer(80)`, launch Core 0 `audioTask` (`7,168 B` stack for MP3 + mbedTLS, priority `5`), and enter Core 1 `loop()`.

---

## 8. Serial Console Commands (`115200` baud)

Open USB Serial with **`DTR = False, RTS = False`**:

| Command | Action / Output |
| --- | --- |
| `STATUS` | Prints `[SERIAL] IP=... apMode=... ssid='...' freeHeap=... maxAlloc=... loopStackMin=... btConn=... audioStart=...` |
| `LS` | Lists `/littlefs` used/total bytes and root directory entries with file sizes |
| `WIFI:<ssid>\|<pass>` | Saves Wi-Fi credentials to `/config.json` and reboots |
| `BT_UNBOND` | Removes all bonded Classic BT devices stored in NVS |
| `FORMAT` | Safely stops audio, formats LittleFS (`LittleFS.format()`), and reboots into clean defaults |

---

## 9. Complete Conflict-Free Pin Mapping & Side LED States

### 9.1 Core2 AWS + Expansion Modules GPIO Map

| GPIO | Subsystem | Function | Notes |
| --- | --- | --- | --- |
| `GPIO 0` | I2S / ES8388 | `LRCK` (NS4168) / `MCLK` (ES8388) | Auto-switched based on I2C `0x10` detection |
| `GPIO 2` | I2S / ES8388 | `DOUT` | Shared I2S serial audio data out |
| `GPIO 4` | MicroSD | `SD_CS` | Shares SPI bus (`SCK=18, MOSI=23, MISO=38`) |
| `GPIO 5` / `15` | Core2 LCD | `LCD_CS` / `LCD_DC` | ILI9342C SPI display |
| `GPIO 12` | Onboard NS4168 | `I2S_BCLK` | Used when ES8388 (`0x10`) is not attached |
| `GPIO 13` / `14` | CI1302 ASR (Port C) | `UART2 RX` (`13`) / `TX` (`14`) | `115200 8N1`, frames `AA 55 <ID> 55 AA` |
| `GPIO 18` / `23` / `38` | Shared SPI Bus | `SCK` / `MOSI` / `MISO` | Shared by LCD, MicroSD, and W5500 (mutex-guarded) |
| `GPIO 19` | ES8388 Module Audio | `I2S_BCLK` | Freed by setting `ETH_RST_PIN = -1` |
| `GPIO 21` / `22` | Internal I2C | `SDA` / `SCL` | Touch, RTC, PMIC, ES8388 (`0x10`), Jack MCU (`0x33`) |
| `GPIO 25` | Core2 AWS Side LEDs | `10Ã— SK6812` (`LED_PIN`) | Zero-IRAM bit-bang (`0..4` right, `9..5` left) |
| `GPIO 27` | ES8388 Module Audio | `I2S_LRCK` | Config A on Core2 M5-Bus |
| `GPIO 33` / `35` | W5500 LAN Base | `ETH_CS` (`33`) / `ETH_INT` (`35`) | `ETH_RST_PIN = -1` (software reset) |
| `GPIO 34` | ES8388 Module Audio | `I2S_DIN` | Reserved Config A mic/line-in pin |
| `GPIO 39` | Tactile Button | `BTN_PIN` (active `LOW`) | Short press `< 2 s`: play/next/dismiss; Long press `>= 2 s`: toggle Wi-Fi |

### 9.2 Side SK6812 LED Color & VU Meter Table (`GPIO 25`)

| Color / Mode | Condition |
| --- | --- |
| **Green** | Playing (`status` mode, Wi-Fi active) |
| **Yellow** | Paused / Idle (`status` mode, Wi-Fi STA/ETH active) |
| **Orange** | AP Setup Mode (`192.168.4.1`) |
| **Blue / Cyan** | Wi-Fi disabled (paused = Blue, playing = Cyan); also 250 ms Cyan flash on CI1302 voice command |
| **Purple** | File upload in progress (`/upload`) |
| **Magenta** | Scheduled alarm actively ringing |
| **Red** | LittleFS mount failure (steady) or 600 ms flash on BT/alarm error |
| **VU Bars (`led_mode="vu"`)** | Playing & unmuted: 20 Hz stereo peak bars (Right `0..4`, Left `9..5`: Green -> Yellow -> Red) |

---

## 10. Source Files

- [mp3player.ino](mp3player.ino) â€” Main firmware, Core 0 MP3/A2DP/I2S/HTTPS pipeline, Core 1 `PlayerWebServer`, BT/Wi-Fi/SD/log engines
- [board_config.h](board_config.h) â€” Board profile auto-selector (`boards/board_core2_aws.h`, `boards/board_cores3.h`, `boards/board_atom_lite.h`), version constants, buffer/heap/timing constants, and `RgbColor` / `LED_*` presets
- [board_caps.h](board_caps.h) â€” Compile-time + runtime hardware capability manifest builder (`GET /capabilities`, `/identity`, `/peers`)
- [boards/](boards) â€” Per-board pinouts, MCU identity, and `HAS_*` capability flags (`board_core2_aws.h`, `board_cores3.h`, `board_atom_lite.h`)
- [setup_portal.h](setup_portal.h) â€” Minimal `PROGMEM` emergency rescue HTML portal (`SETUP_HTML`) when LittleFS `/setup.html` is absent
- [app_config.h](app_config.h) â€” Centralized `AppConfig` struct and `ConfigManager` (`constexpr` field descriptor tables for `toJson`, `fromJson`, `save`, `load`, `initDefaults`)
- [app_paths.h](app_paths.h) â€” Centralized `AppPaths` filesystem path constants, Web GUI auto-route tables, and `isReservedSystemFile()` upload/delete safety guard
- [app_models.h](app_models.h) â€” Shared data structures (`AlarmItem`, `QuietHoursConfig`, `ScheduleRule`, `PlaylistEntry`, `CustomPlaylist`, `BtDiscoveredDevice`, `AudioCommand`, `GamepadState`)
- [diag_logger.h](diag_logger.h) â€” MicroSD mount/stats, log rotation, `diagLog()`, and `readLogTailLines()`
- [app_state.h](app_state.h) â€” Shared runtime state globals, RTC_SLOW buffers, and FreeRTOS synchronization mutexes
- [hw_button.h](hw_button.h) â€” Board-guarded physical button state machine (`initHwButton`, `processButton`)
- [serial_cli.h](serial_cli.h) â€” Serial console diagnostic and configuration CLI (`processSerialConfig`)
- [web_server.h](web_server.h) â€” `PlayerWebServer` (`WebServer` subclass with raw query-string `?all` fast-path peek)
- [scoped_lock.h](scoped_lock.h) â€” RAII FreeRTOS mutex guard (`ScopedLock`) preventing leaked locks on early returns
- [watchdog.h](watchdog.h) â€” Core 1 hardware task watchdog (`initCore1Watchdog`, `feedCore1Watchdog`, `getResetReasonStr`)
- [json_buf_writer.h](json_buf_writer.h) & [json_buf_writer.cpp](json_buf_writer.cpp) â€” Zero-allocation fixed-buffer JSON serializer (`JsonBufWriter`)
- [i18n.h](i18n.h) & [i18n.cpp](i18n.cpp) â€” Firmware internationalization (`enum StrId`, `PROGMEM`/static English defaults, LittleFS `/lang/<language>.json` runtime overrides, `tr()`, `i18nLoadLanguage()`)
- [web_helpers.h](web_helpers.h) â€” Shared HTTP JSON/text responders, `requireAdminPin()` (`X-Admin-Pin` / `?pin=` enforcement), and unified `streamFdToClient()` TCP chunk streamer
- [web_streaming.h](web_streaming.h) â€” Web UI root (`/`), HTTP byte-range audio streaming (`/stream`), cover art (`/cover`), and static asset server
- [web_upload_ota.h](web_upload_ota.h) â€” File upload (`POST /upload`) with `/gui_version.json` live reload and Dual-OTA firmware update (`POST /ota`)
- [web_modules_api.h](web_modules_api.h) â€” Diagnostic logs (`/logs*`), `/reboot`, BLE gamepad (`/gamepad/*`), and CI1302 ASR (`/asr/*`) endpoints
- [web_api.h](web_api.h) â€” Core REST API endpoints (`/status`, `/capabilities`, `/identity`, `/peers`, `/config`, playback, library) and `handleWebRequest()` router
- [audio_pipeline.h](audio_pipeline.h) â€” Lock-free SPSC PCM ring buffer, Helix MP3 decoder, HTTP/HTTPS stream client, and playback control helpers
- [wifi_network.h](wifi_network.h) â€” Native ESP-IDF Wi-Fi STA/AP, static IPv4, mDNS, NTP, and reconnect recovery
- [media_library.h](media_library.h) â€” LittleFS folder/track scanner, folder playlist persistence, and folder switching
- [bt_a2dp_manager.h](bt_a2dp_manager.h) â€” Classic Bluetooth A2DP/AVRC/GAP discovery, BDA persistence, priority reconnect, and BLE-only `#else` stubs
- [audio_task.h](audio_task.h) â€” Core 0 `audioTask()`, stack watermark telemetry, EOF track advance, and `requestPlayOrReconnect()`
- [scheduler_alarms.h](scheduler_alarms.h) â€” Alarms/schedules/playlists JSON persistence, quiet hours, volume fade-in, and timer evaluation
- [display_ui.h](display_ui.h) â€” 320Ã—240 LCD UI, FT6336U touch gestures, A/B/C buttons, BM8563 RTC & PMIC battery
- [status_leds.h](status_leds.h) â€” Zero-IRAM 10Ã— SK6812 side LED bit-bang & stereo VU meter
- [eth_w5500.h](eth_w5500.h) â€” W5500 SPI Ethernet driver & dual-interface priority routing
- [es8388_codec.h](es8388_codec.h) â€” ES8388 I2C codec (`0x10`) & STM32 jack-detect (`0x33`) driver
- [i2s_audio.h](i2s_audio.h) â€” ESP-IDF `i2s_std` TX driver (ES8388 Config A / NS4168 auto-switch)
- [ci1302_asr.h](ci1302_asr.h) â€” CI1302 Port C UART offline voice recognition driver & `/asr_words.json` registry
- [psram_stream_buf.h](psram_stream_buf.h) â€” 512 KB PSRAM SPSC stream pre-buffer (`32 KB` initial prime, automatic DRAM fallback when PSRAM disabled)
- [ble_gamepad.h](ble_gamepad.h) â€” Bluedroid BLE HID gamepad client
- [partitions.csv](partitions.csv) â€” 16 MB Dual-OTA partition table
- [platformio.ini](../mp3player_pio/platformio.ini) & [sdkconfig.defaults](../mp3player_pio/sdkconfig.defaults) â€” PlatformIO 8 MB PSRAM build configuration
- [data/](data) — LittleFS 5-folder root: `public/` (Web Root), `config/` (API-only private JSON DBs + `*.example.json`), `library/` (user MP3s, album folders & cover art, mapped transparently to logical `/`..`/folder` API paths via `toLibraryFsPath()`), `lang/`, and `logs/`
- [README.md](../README.md) & [GUI_DEV_CHANGES.md](GUI_DEV_CHANGES.md) â€” GitHub project overview and Web GUI integration handoff notes
