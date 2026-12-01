# Web GUI Developer Handoff â€” Firmware API & Asset Changes

This document summarizes the recent firmware changes in `mp3player` that require corresponding updates in the Web GUI (`data/app.js`, `data/display-preview.js`, and supporting JS/HTML/CSS assets).

---

## 1. Shared Theme Reference (`/themes.json`, `GET /themes`, `POST /themes`)

### What Changed in Firmware
- The firmware no longer owns a fixed 5-theme list. Theme palettes now live in LittleFS at `/themes.json` (served and updated via `GET /themes` and `POST /themes`), with the 5 built-ins (`emerald`, `cyan`, `amber`, `mono`, `cyberpunk`) retained as fallbacks when `/themes.json` is absent or missing a key.
- `AppConfig::display_theme` accepts any lowercase identifier matching `^[a-z0-9_-]{1,24}$` (trimmed and lowercased server-side).
- On `POST /themes` or uploading `themes.json` via `POST /upload`, the firmware immediately reloads `activeDisplayTheme`, updates the touch-swipe theme cycle list (`availableDisplayThemes`), converts `#RRGGBB` hex values to RGB565, and schedules an immediate LCD redraw.

### `/themes.json` Schema
```json
{
  "emerald":   { "bg": "#000808", "card": "#081418", "border": "#182838", "topBar": "#081018", "accent": "#10B880", "textMain": "#FFFFFF", "textMuted": "#90A4B8" },
  "cyan":      { "bg": "#000C10", "card": "#081820", "border": "#103040", "topBar": "#081420", "accent": "#00B4D8", "textMain": "#FFFFFF", "textMuted": "#78D0F8" },
  "amber":     { "bg": "#100C00", "card": "#181008", "border": "#382410", "topBar": "#180C08", "accent": "#FFA400", "textMain": "#FFFFFF", "textMuted": "#D09800" },
  "mono":      { "bg": "#000000", "card": "#101010", "border": "#282828", "topBar": "#080808", "accent": "#FFFFFF", "textMain": "#FFFFFF", "textMuted": "#A0A0A0" },
  "cyberpunk": { "bg": "#080410", "card": "#100C28", "border": "#301850", "topBar": "#100820", "accent": "#D844E8", "textMain": "#FFFFFF", "textMuted": "#C084F8" }
}
```
- **Endpoint**: `GET /themes` -> returns the JSON object above (or `{}` if missing).
- **Endpoint**: `POST /themes` -> requires `X-Admin-Pin` header (or `?pin=`) when `admin_pin` is configured; expects a JSON object body; overwrites `/themes.json` atomically, increments cache revision, and refreshes the physical LCD immediately.

### Required Web GUI Changes
1. **`data/app.js`** (currently hardcodes `const validThemes = ['emerald', 'cyan', 'amber', 'mono', 'cyberpunk'];` around line 1903):
   - Replace the fixed `validThemes` check with validation against the keys loaded from `GET /themes` (or regex `/^[a-z0-9_-]{1,24}$/`), falling back to `'emerald'` only when empty/invalid.
2. **`data/display-preview.js`** (currently hardcodes `CORE2_THEMES`, `THEMES_OPTIONS`, `validThemes`, and the swipe-cycle array):
   - Fetch `GET /themes` during GUI initialization (keeping the 5 built-in palettes as an offline/missing fallback).
   - Build `THEMES_OPTIONS`, theme swatches, CSS preview colors, and the top-edge swipe cycle list dynamically from the fetched `/themes` keys.
   - Optionally expose a theme color editor in the Display settings panel that `POST`s updated palettes to `/themes` (with `X-Admin-Pin`), enabling live LCD + Web GUI color tuning with zero firmware recompile.

---

## 2. Multi-Board Capability Discovery (`GET /capabilities`, `/identity`, `/peers`)

### What Changed in Firmware
- Added `GET /capabilities` combining compile-time board flags (`boards/*.h`) with live runtime hardware detection (`sd.mounted`, `es8388_codec.detected`, `ethernet.connected`, `asr_voice.ready`).
- Enriched `GET /identity` and `GET /peers` entries with `board_id`, `board_name`, `mcu`, `fw`, `gui`, `version`, and `audio_outputs`.

### Example `GET /capabilities` Response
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

### Required Web GUI Changes
Fetch `GET /capabilities` on startup and gate UI sections accordingly (e.g., for **M5Stack CoreS3**, where Classic BT A2DP, ES8388, side LEDs, and capacitive bezel buttons are absent):
- **`features.classic_bt_a2dp === false`**: Hide Classic Bluetooth speaker scan/pair/disconnect UI; populate the Audio Output `<select>` strictly from `audio_outputs` (e.g. `["i2s"]` on CoreS3).
- **`features.display.supported === false`**: Hide Display / Theme / Standby Clock tabs.
- **`features.display.bezel_buttons === 0`**: Hide `btn_a`, `btn_b`, `btn_c` touch-map bindings.
- **`features.leds.supported === false`**: Hide Side LED & VU Meter controls.
- **`features.ethernet.supported === false`**: Hide W5500 Ethernet settings.
- **`features.asr_voice.supported === false`**: Hide CI1302 Voice Recognition settings/tab.
- **`features.ble_gamepad === false`**: Hide BLE Gamepad HID settings/tab.

---

## 3. Server-Side Admin PIN Enforcement (`X-Admin-Pin` / `?pin=`)

### What Changed in Firmware
- Mutating endpoints now enforce `admin_pin` server-side via `X-Admin-Pin` HTTP header (collected in `server.collectHeaders`) or `?pin=` query parameter.
- `GET /config` never returns `admin_pin` or `wifi_password`; it returns booleans `has_admin_pin` and `has_wifi_password`.
- Invalid or missing PIN returns HTTP `403`: `{"ok":false,"error":"Invalid PIN"}` (or plain text `"Invalid PIN"` on `/upload`).
- Protected endpoints include: `POST /config`, `POST /themes`, `POST /alarms`, `POST /schedules`, `POST /playlists`, `POST /devices`, `POST /audiobooks`, `POST /feeds`, `POST /asr/words`, `POST /upload`, `POST /ota`, `POST /delete`, `POST /folder`, `POST /reboot`.

### Required Web GUI Changes
- Include `X-Admin-Pin: <pin>` on **all** mutating `fetch()` requests (including `POST /themes`, `POST /alarms`, `POST /schedules`, `POST /playlists`, `POST /devices`, `POST /audiobooks`, `POST /feeds`, `POST /asr/words`, `POST /delete`, `POST /folder`, `POST /reboot`, `POST /upload`, `POST /ota`).
- Handle HTTP `403` responses by prompting the user to unlock/re-enter the Admin PIN instead of silently failing.

---

## 4. Editable Setup / Rescue Portal (`GET /setup`, `/setup.html`)

### What Changed in Firmware
- `GET /setup` (also used as the AP captive portal and fallback when `/public/index.html` is missing) now streams `/public/setup.html.gz` or `/public/setup.html` from LittleFS first, falling back to a minimal `PROGMEM` rescue stub (`SETUP_HTML`) only when LittleFS has no `setup.html`.
- Uploading `setup.html`, `setup.html.gz`, `index.html`, `themes.json`, or `gui_version.json` via `POST /upload` routes into `/public/`, GUI JS/CSS/image assets route into `/public/resources/`, and CDN assets route into `/public/cdn/`, while private JSON databases live in `/config/` and are never exposed via static HTTP GET.

### Required Web GUI Changes
- Treat `data/public/setup.html` as the authoritative editable setup portal asset alongside `data/public/index.html`.
- Ensure GUI deploy/upload scripts include `setup.html` (and/or `setup.html.gz`) when syncing Web GUI assets to the device.

---

## 5. Dynamic GUI Version File (`/gui_version.json`)

### What Changed in Firmware
- Firmware reads `/gui_version.json` (`{"gui":"261127"}`) at boot and live-reloads it when `gui_version.json` is uploaded via `POST /upload`, surfacing the `gui` and combined `version` (`"<fw>.<gui>"`) fields in `/capabilities`, `/identity`, `/peers`, and `/status?all`.

### Required Web GUI Changes
- Include `gui_version.json` (`{"gui":"YYMMDD"}`) in Web GUI release bundles and upload flows so OTA/LittleFS GUI updates automatically report the new version without recompiling firmware.
