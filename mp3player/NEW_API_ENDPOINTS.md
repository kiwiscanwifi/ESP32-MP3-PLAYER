# New ESP32 API Endpoints & Config Extensions

This document specifies the new HTTP endpoints and `/config` fields used by the updated multi-user **ATOM MP3 Player** Web UI. Because all settings are stored exclusively on the ESP32 (no browser `localStorage`), these endpoints allow multiple phones and users to stay in sync across devices.

All endpoints should include the standard CORS headers (`Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`) to support remote and multi-device access.

---

## 1. Extended `/config` Fields (Live & Full Config)

### `application_name` (string, max 32 chars)
- **Storage**: Saved in `/config.json` (default: `"ATOM MP3"`).
- **Read**: Returned in `GET /config` (and optionally in `GET /status` so the header stays in sync immediately).
- **Write**:
  - Accepted in `POST /config?noreboot=1` as `{ "application_name": "Matius MP3" }` to rename the player live without rebooting.
  - Also accepted in full `POST /config` saves.
- **Purpose**: Displays a custom room or owner name (e.g., `Matius MP3`) in the app header and browser tab title across all connected phones.

### `admin_pin` & `has_admin_pin` (string / boolean)
- **Storage**: Saved in `/config.json` (default: `""`, disabled).
- **Read (`GET /config`)**:
  - Recommended: return `"has_admin_pin": true/false` (and omit raw `admin_pin` for stronger security) **or** return `"admin_pin": "1234"`. The Web UI supports both patterns.
- **Write**:
  - Accepted live via `POST /config?noreboot=1` as `{ "admin_pin": "1234" }` to enable/change, or `{ "admin_pin": "" }` to disable.
  - Also accepted in full `POST /config` saves (when omitted or blank during a full save, keep existing PIN unless explicitly cleared via live Clear).
- **Purpose**: Protects the **Schedule** and **Settings** tabs with a shared device PIN while keeping **Play** and **Tracks** freely accessible for everyday listening.

### `POST /verify_pin` (Optional — Required only if `GET /config` omits raw `admin_pin`)
- **Request Body**:
  ```json
  { "pin": "1234" }
  ```
- **Response**:
  - `200 OK`: `{ "ok": true }`
  - `403 Forbidden`: `{ "ok": false, "error": "Invalid PIN" }`
- **Purpose**: Verifies the user-entered PIN on the ESP32 without exposing the stored PIN in `GET /config`.

---

## 2. Daily Schedules & Quiet Windows (`/schedules`)

Stores schedule rules (**Play**, **Fade Volume**, **Stop**, and **Quiet**) in `/schedules.json` on LittleFS. Quiet events define a time span (`time` start and `endTime`) and override any active playback or scheduled alarms during that window.

### `GET /schedules`
- **Response (`200 OK`, `application/json`)**:
  ```json
  {
    "rules": [
      {
        "id": "1732449600001",
        "type": "quiet",
        "time": "22:00",
        "endTime": "07:00",
        "days": [1, 2, 3, 4, 5],
        "enabled": true
      },
      {
        "id": "1732449600002",
        "type": "fade",
        "time": "20:50",
        "vol": 40,
        "fadeMin": 10,
        "days": [],
        "enabled": true
      },
      {
        "id": "1732449600003",
        "type": "stop",
        "time": "21:00",
        "days": [],
        "enabled": true
      }
    ]
  }
  ```
- **Field Notes**:
  - `days`: Array of day integers (`0` = Sunday … `6` = Saturday). Events only apply to explicitly selected days (an empty array `[]` is inactive and does not trigger on any day).
  - `rules[].type`:
    - `"quiet"`: Defines a quiet window between `time` (start) and `endTime` (end). Supports overnight intervals (e.g. `22:00` to `07:00`). When active, ongoing playback is halted and all scheduled alarms/events are blocked.
    - `"fade"`: Gradually ramps volume to `vol` over `fadeMin` minutes starting at `time`.
    - `"stop"`: Pauses/stops active playback at `time` and clears any active alarm.
    - `"play"`: Wake-up / playback schedule rule (stored in `/alarms.json` or `/schedules.json`).

### `POST /schedules`
- **Request Body**: Same JSON schema as `GET /schedules`.
- **Behavior**:
  1. Validates JSON and writes atomically to `/schedules.json` on LittleFS.
  2. Reloads in-memory schedule table immediately (no reboot).
  3. **Firmware execution loop (1-second or 1-minute NTP tick)**:
     - While local time falls inside any active `"quiet"` rule matching today's day of week, block automatic/scheduled playback and halt active audio.
     - At a matching `"fade"` rule's `time`, linearly step `volume` from current volume to `vol` over `fadeMin * 60` seconds (unless suppressed by quiet window).
     - At a matching `"stop"` rule's `time`, pause/stop playback and clear any active alarm.
- **Response**: `200 OK` (`{ "ok": true }`).

---

## 3. Custom Cross-Folder Playlists (`/playlists` & `/play_playlist`)

Allows users to group tracks from any folder into named playlists shared across all connected phones.

### `GET /playlists`
- **Storage**: `/playlists.json` on LittleFS.
- **Response (`200 OK`, `application/json`)**:
  ```json
  [
    {
      "id": "pl_1732449700000",
      "name": "Bedtime Mix",
      "coverUrl": "https://images.example.com/bedtime.jpg",
      "items": [
        { "folder": "/lullabies", "track": "rain.mp3" },
        { "folder": "/", "track": "ocean.mp3" }
      ]
    }
  ]
  ```
- **Note**: `coverUrl` is optional and may contain either an `http(s)://` URL or a small resized 128×128 JPEG `data:image/jpeg;base64,...` string.

### `POST /playlists`
- **Request Body**: Full JSON array of playlist objects (same schema as `GET /playlists`).
- **Behavior**: Saves to `/playlists.json` on LittleFS and reloads in-memory playlist registry.
- **Response**: `200 OK` (`{ "ok": true }`).

### `GET /play_playlist?id=<playlist_id>&i=<start_index>`
- **Query Parameters**:
  - `id` (required): Playlist ID (e.g., `pl_1732449700000`).
  - `i` (optional, default `0`): Zero-based track index within `items` to start playing from.
- **Behavior**:
  1. Looks up the playlist by `id`, enters playlist playback mode starting at `items[i]`.
  2. Switches to `items[i].folder` and starts decoding `items[i].track`.
  3. When a track finishes, automatically advances to `items[i + 1]` (switching folders transparently if needed), respecting Shuffle and Loop flags.
- **Response**: Returns the standard `/status` JSON payload (matching inline command status behavior).
- **Fallback**: If this endpoint returns `404`, the Web UI automatically falls back to `GET /folder?f=<folder>` followed by `GET /play?i=<idx>` for single-track playback.

---

## 4. Folder Management (`/folder_rename` & `/folder_delete`)

Completes folder administration in **Settings → Manage** without requiring manual filesystem tools.

### `GET /folder_rename?from=<old_folder>&to=<new_name>`
- **Query Parameters**:
  - `from`: Existing folder path (e.g., `/evening`). Root `/` must be rejected with `400 Bad Request`.
  - `to`: New sanitized folder name (`[a-zA-Z0-9_-]+`, with or without leading `/`).
- **Behavior**:
  1. Renames the directory on LittleFS (`LittleFS.rename(fromPath, toPath)`).
  2. Updates `currentFolder` if the renamed folder was active, and optionally updates matching `folder` paths in `/alarms.json` and `/playlists.json`.
- **Response**: `200 OK` (`{ "ok": true, "folder": "/new_name" }`) or `400`/`409` on invalid name or collision.

### `GET /folder_delete?f=<folder_path>`
- **Query Parameters**:
  - `f`: Target folder path (e.g., `/old_mix`). Root `/` must be rejected with `400 Bad Request`.
- **Behavior**:
  1. Stops playback if a track inside `f` is currently playing.
  2. Deletes all files inside `f` (including `playlist.json`) and removes the directory from LittleFS.
  3. Switches `currentFolder` back to `/` if `f` was active.
- **Response**: `200 OK` (`{ "ok": true }`).

---

## 5. Multi-Device Endpoint Directory (`/devices`)

Stores a shared list of MP3 players on the local network so any user on any phone can switch between rooms (e.g., *Matius MP3*, *Living Room MP3*) from the app header without relying on browser `localStorage`.

### `GET /devices`
- **Storage**: `/devices.json` on LittleFS.
- **Response (`200 OK`, `application/json`)**:
  ```json
  [
    { "name": "Matius MP3", "url": "http://192.168.0.68", "version": "2.0.261124" },
    { "name": "Bedroom MP3", "url": "http://192.168.0.69", "version": "2.0.261124" }
  ]
  ```

### `POST /devices`
- **Request Body**: Full JSON array of `{ "name": string, "url": string, "version"?: string }` objects.
- **Behavior**: Saves to `/devices.json` on LittleFS.
- **Response**: `200 OK` (`{ "ok": true }`).
- **Note**: Users can also enter any custom IP/mDNS URL directly in the UI switcher even before `/devices` is implemented in firmware.

---

## 6. Progressive Local Audio Streaming (`GET /stream` & `HEAD /stream`)

Allows a phone or browser to stream and seek any `.mp3` stored on LittleFS locally via HTML5 `<audio>` **independently of the active Bluetooth broadcast** (including playing a different track simultaneously).

### `GET /stream?f=<folder>&t=<track>` (and `HEAD /stream?f=<folder>&t=<track>`)
- **Query Parameters**:
  - `f` (optional, default `/`): Folder path on LittleFS (e.g., `/`, `/bedtime`).
  - `t` (required): MP3 filename inside `f` (e.g., `rain.mp3`).
- **Path Validation (Security)**:
  - Reject any `f` or `t` containing `..` or non-`.mp3` extensions with `400 Bad Request` / `403 Forbidden`.
  - Construct full path safely (`(f == "/" ? "" : f) + "/" + t`), returning `404 Not Found` if missing.
- **Required HTTP Headers**:
  - `Content-Type: audio/mpeg`
  - `Accept-Ranges: bytes`
  - `Cache-Control: no-store`
  - `Access-Control-Allow-Origin: *`
  - `Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length`
- **HTTP Range Support (`206 Partial Content` — Required for iOS Safari & Seeking)**:
  - Collect the `Range` header via `server.collectHeaders({"If-None-Match", "Range"}, 2)` in `setup()`.
  - When a `Range: bytes=<start>-<end>` header is present (e.g., `Range: bytes=0-` or `Range: bytes=65536-`):
    1. Parse `start` (default `0`) and `end` (if omitted, cap the chunk window to e.g. `min(fileSize - 1, start + 65535)` or `start + 131071` so each HTTP request finishes quickly and frees the single-client ESP32 `WebServer` socket for `/status` and playback commands).
    2. Respond with HTTP **`206 Partial Content`**, `Content-Range: bytes <start>-<end>/<fileSize>`, and `Content-Length: <end - start + 1>`.
    3. Seek the file (`f.seek(start)`) and stream only `<end - start + 1>` bytes.
  - When no `Range` header is present, respond with **`200 OK`** and `Content-Length: <fileSize>` (for `HEAD`, send headers only with no body).
- **ESP32 Bluetooth Coexistence Guidelines (Critical)**:
  - **Separate Read-Only Handle**: `LittleFS.begin(true, "/littlefs", 6)` supports up to 6 open files concurrently. Open a fresh `File streamFile = LittleFS.open(fullPath, "r")` on Core 1 for the HTTP response without touching the audio task's file handle on Core 0.
  - **Never Hold `audioMutex` During Socket Writes**: Only touch the local `streamFile`—never acquire `audioMutex` while streaming HTTP bytes so Bluetooth MP3 decoding is never blocked.
  - **Small Yielding Chunks**: Write in 2 KB–4 KB stack/static buffers (`uint8_t buf[2048]`) and call `vTaskDelay(pdMS_TO_TICKS(2))` (or `delay(1)`) between chunks, aborting immediately if `!client.connected()`. This prevents LittleFS flash reads and Wi-Fi TX bursts from causing Bluetooth A2DP ring-buffer underruns.

---

## 7. Audio Books & Progress Bookmarks (`/audiobooks`)

Persists audiobook records, chapter listings, and playback resume bookmarks on LittleFS so that progress is maintained across sessions and shared across multiple devices.

### `GET /audiobooks`
- **Storage**: `/audiobooks.json` on LittleFS.
- **Response (`200 OK`, `application/json`)**:
  ```json
  [
    {
      "id": "bk_1732488800000",
      "title": "The Hound of the Baskervilles",
      "author": "Arthur Conan Doyle",
      "source": "folder",
      "folder": "/Audiobooks/Hound",
      "coverUrl": "https://example.com/hound.jpg",
      "progress": {
        "chapterIdx": 1,
        "positionSec": 348,
        "durationSec": 1920,
        "finished": false,
        "updatedAt": "2026-11-24T20:15:00.000Z"
      },
      "chapters": [
        { "title": "Chapter 1: Mr. Sherlock Holmes", "url": "http://192.168.0.68/stream?f=/Audiobooks/Hound&t=01.mp3" },
        { "title": "Chapter 2: The Curse of the Baskervilles", "url": "http://192.168.0.68/stream?f=/Audiobooks/Hound&t=02.mp3" }
      ]
    }
  ]
  ```
- **Fallback**: If `/audiobooks.json` is missing, returns `[]`.

### `POST /audiobooks`
- **Request Body**: Full JSON array of audiobook objects (matching the schema above).
- **Behavior**:
  1. Validates JSON structure.
  2. Atomically writes to `/.audiobooks.tmp` and renames to `/audiobooks.json` on LittleFS.
  3. Reloads the active audiobook registry in memory.
- **Response**: `200 OK` (`{ "ok": true }`) or `400 Bad Request` (`{ "ok": false, "error": "Invalid JSON" }`).

### Audiobook Resume & Playback Logic:
- When starting an audiobook, the Web GUI triggers `GET /play?i=<chapterIdx>` in the audiobook's `folder`.
- If `positionSec > 0`, it immediately follows with `GET /seek?sec=<positionSec>` to restore the exact playback position.
- Progress updates are debounced and saved back to `/audiobooks` on pause, track change, sleep timer, or every 10–15 seconds during continuous playback.

---

## 8. Feeds: Internet Radio Stations & Podcasts (`/feeds`) & Speaker Streaming (`/play_url`)

Persists user-curated live radio streams and podcast subscriptions on the player.

### `GET /feeds`
- **Storage**: `/feeds.json` on LittleFS.
- **Response (`200 OK`, `application/json`)**:
  ```json
  {
    "stations": [
      {
        "id": "st_1732488800001",
        "name": "Groove Salad",
        "category": "Chill / Ambient",
        "url": "http://ice1.somafm.com/groovesalad-128-mp3",
        "coverUrl": "https://somafm.com/img/groovesalad120.png"
      }
    ],
    "podcasts": [
      {
        "id": "pod_1732488800002",
        "title": "Science Friday",
        "feedUrl": "https://feeds.simplecast.com/54nAGcIl",
        "artwork": "https://images.example.com/scifri.jpg",
        "bookmarks": {
          "guid-episode-101": 845
        },
        "manualEpisodes": [
          {
            "guid": "m_1732488800003",
            "title": "Bonus Interview",
            "url": "http://192.168.0.100/episodes/bonus.mp3",
            "pubDate": "Added",
            "duration": "24:15"
          }
        ]
      }
    ]
  }
  ```
- **Fallback**: If `/feeds.json` is missing, returns `{ "stations": [], "podcasts": [] }`.

### `POST /feeds`
- **Request Body**: Full JSON object containing `stations` and `podcasts` arrays.
- **Behavior**: Atomically writes to `/feeds.json` on LittleFS and returns `200 OK` (`{ "ok": true }`).

### `GET /play_url?u=<url>&type=<radio|podcast|audiobook>&id=<id>&title=<title>&sec=<startSec>`
- **Query Parameters**:
  - `u` (required): URL-encoded HTTP audio stream address (e.g. `http://ice1.somafm.com/groovesalad-128-mp3`).
  - `type` (optional): Media type identifier (`"radio"`, `"podcast"`, `"audiobook"`).
  - `id` (optional): Unique item identifier.
  - `title` (optional): Display title.
  - `sec` (optional): Starting seek position in seconds for podcasts/audiobooks.
- **Behavior**:
  1. Opens an HTTP/1.1 client connection to the remote stream.
  2. Feeds incoming audio bytes to the fixed-point MP3 decoder (Helix) on Core 0.
  3. Transmits 44.1 kHz 16-bit stereo PCM across the Classic Bluetooth A2DP pipeline to connected speakers.
- **Response**: Returns standard `/status` JSON (`200 OK`) on success. If streaming is unsupported or network is unreachable, returns `404 Not Found` or `500 Internal Server Error`.
- **Note on HTTPS**: For HTTPS links, the Web GUI routes through an optional local Home Stream Relay (`config.stream_relay_url`) or provides seamless in-browser playback on the user's phone.

---

## 9. Cover Art Storage & Dedicated Streaming (`/cover`)

Supports custom album art across music folders, audiobooks, playlists, and radio cards.

### `GET /cover?f=<folder_path>&v=<optional_rev>`
- **Query Parameters**:
  - `f` (required): Folder path on LittleFS (e.g. `/`, `/Jazz`, `/Audiobooks/Hound`).
  - `v` (optional): Cache-busting timestamp appended by the Web GUI after uploading/removing a cover (ignored by firmware).
- **Behavior**:
  1. Checks for `cover.jpg` (or `cover.png`) in the specified directory.
  2. If found, opens the image file and streams bytes to the HTTP client.
  3. If missing, returns `404 Not Found` (client automatically falls back to procedural title art).
- **Required Headers**:
  - `Content-Type: image/jpeg` (or `image/png`)
  - `Cache-Control: public, max-age=86400`
  - `Access-Control-Allow-Origin: *`

### Folder Cover Upload & Delete Workflow:
- **Upload**: The Web GUI resizes picked image files down to **240×240 pixels** (`image/jpeg` at 82% quality, ~12–25 KB) via client canvas, switches to the target folder (`GET /folder?f=<folder>`), and uploads the file via standard `POST /upload` with filename `cover.jpg`.
- **Delete**: Resetting a folder cover switches to the folder (`GET /folder?f=<folder>`) and calls `GET /delete?f=cover.jpg`.
- **Important Firmware Guards**:
  - `POST /upload` and `GET /delete` must permit `cover.jpg` inside any folder.
  - `GET /library` must exclude `cover.jpg` from the `tracks` array.
  - `GET /delete` must continue protecting system JSON files: `config.json`, `alarms.json`, `schedules.json`, `playlists.json`, `devices.json`, `audiobooks.json`, `feeds.json`, `playlist.json`, `.upload.tmp`.
  - When an LCD display is present (e.g. M5Stack Core2), the firmware decodes `cover.jpg` to display album art on the physical screen.

### Remote Cover URL Mapping (`config.folder_covers`):
- To save LittleFS flash space, users can also specify external image URLs.
- Saved in `/config.json` under `folder_covers` via `POST /config?noreboot=1`:
  ```json
  {
    "folder_covers": {
      "/Jazz": "https://images.example.com/jazz.jpg",
      "/Rock": "https://images.example.com/rock.jpg"
    }
  }
  ```

---

## 10. Live Playback Seeking & Scrubbing (`/seek`)

Allows continuous slider scrubbing on the Play screen and Quick Skip buttons (`-15s` / `+30s`) for spoken word and audiobooks.

### `GET /seek?sec=<target_sec>`
- **Query Parameter**: `sec` (non-negative integer representing target playback timestamp in seconds).
- **Behavior**:
  1. Clamps `sec` between `0` and the current track duration.
  2. The Core 0 audio task calculates the byte offset using the average bit rate from the MP3 frame header or frame seek table.
  3. Repositions the file handle (`f.seek(byteOffset)`).
  4. Resets the Helix decoder sync and flushes the `12,288 B` PCM ring buffer.
  5. Continues A2DP audio playback smoothly from the new timestamp.
- **Response**: Returns the updated `/status` JSON with the updated `pos_sec` and `dur_sec`.

### `GET /seek?delta=<+/-seconds>`
- **Query Parameter**: `delta` (signed integer representing relative jump, e.g. `+30` or `-15`).
- **Behavior**: Computes `newSec = clamp(pos_sec + delta, 0, dur_sec)` and performs seek.
- **Response**: Returns the updated `/status` JSON.

---

## 11. Peer Discovery & Identity (`/peers`, `/identity`) & Unified Versioning

Enables discovery of all ATOM MP3 players on the local Wi-Fi network and standardizes version reporting.

### `GET /identity`
- **Purpose**: Fast, lightweight player identification without the CPU and RAM overhead of the full 39-field `/status`.
- **Response (`200 OK`, `application/json`)**:
  ```json
  {
    "name": "Living Room MP3",
    "application_name": "Living Room MP3",
    "service": "_mp3._tcp",
    "product": "atom-mp3",
    "fw": "2.0",
    "gui": "261124",
    "version": "2.0.261124",
    "playing": false,
    "bt_connected": true,
    "bt_speaker": "Ryobi P760"
  }
  ```

### `GET /peers`
- **Purpose**: Facilitated player-assisted LAN peer discovery using mDNS.
- **Response (`200 OK`, `application/json`)**:
  ```json
  [
    {
      "name": "Bedroom Player",
      "ip": "192.168.0.75",
      "url": "http://192.168.0.75",
      "service": "_mp3._tcp",
      "fw": "2.0",
      "gui": "261124",
      "version": "2.0.261124",
      "playing": true,
      "bt_connected": true,
      "bt_speaker": "JBL Flip",
      "self": false
    }
  ]
  ```

### Standardized Unified Version String (`x.x.yymmdd`):
- All players report software version as a single combined string:
  - `x.x`: Firmware semantic version (e.g. `2.0`).
  - `yymmdd`: Web GUI date stamp build (e.g. `261124`).
  - **Single String**: `2.0.261124` (or displayed with `v` prefix: `v2.0.261124`).
- **Used In**:
  - Discovered peers list (`#dev-peers-list`).
  - Saved players list (`#dev-modal-list`).
  - Connected player header (`#dev-modal-active`).
  - Firmware Update page current version card (`#ota-current-ver`).
  - Settings menu summary chips (`sm-ota-val`).
  - Advanced diagnostics grid (`inspectFullStatus()`).

---

## 12. Extended `/status`, `/alarms`, and `/config` Fields Summary

### New `/status` Fields (Returned by `GET /status` & Inline Commands)
Include these keys when they differ from defaults (or always on `/status?all`):

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `media_type` | string | `"music"` | Active media mode: `"music"`, `"audiobook"`, `"radio"`, or `"podcast"` |
| `media_id` | string | `""` | Active audiobook, station, or podcast ID (used for cover art & bookmarks) |
| `stream_title` | string | `""` | Live stream metadata (e.g. ICY track title) or episode subtitle |
| `pos_sec` | int | `0` | Current playback position in seconds (drives seek bar & audiobook bookmarks) |
| `dur_sec` | int | `0` | Current track/chapter duration in seconds (`0` for live streams) |
| `has_cover` | bool | `false` | `true` if the active folder contains a `cover.jpg` file |
| `has_display` | bool | `false` | `true` on hardware with a built-in LCD (e.g. M5Stack Core2) |
| `display_w` | int | `320` | Built-in LCD width in pixels |
| `display_h` | int | `240` | Built-in LCD height in pixels |
| `battery_pct` | int | `-1` | Battery percentage (`0–100`) on portable hardware, or `-1` if mains-powered |
| `fw` | string | `"2.0"` | Firmware semantic version (`x.x`); combined by GUI into `x.x.yymmdd` |
| `gamepad_connected` | bool | `false` | `true` when a BLE HID gamepad is actively paired and connected |
| `gamepad_name` | string | `""` | Connected gamepad device advertising name (e.g. `"8BitDo Micro"`) |
| `gamepad_mac` | string | `""` | Connected gamepad Bluetooth MAC address |
| `gamepad_battery` | int | `-1` | Gamepad battery level (`0–100%`) via BLE Battery Service, or `-1` |
| `gamepad_last_btn` | string | `""` | Last received button identifier (`"btn_a"`, `"dpad_up"`, etc.) |

### Extended `/alarms` Fields (`POST /alarms` & `GET /alarms`)
Existing wake-up Play alarms retain `{ time, folder, vol, days, enabled }`, and may now optionally specify an audiobook or radio station target:
- `source_type` (`"audiobook"` or `"radio"`; omitted for standard folder alarms)
- `target_id` (audiobook `id` or radio station `id`)
- `target_label` (display title shown in the schedule list)
- `stream_url` (resolved HTTP stream URL when `source_type === "radio"`)

### Complete Modern `/config` Keys (`GET /config` & `POST /config?noreboot=1`)

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `application_name` | string | `"ATOM MP3"` | Friendly player name shown across all UIs |
| `network_priority` | string | `"ethernet_first"` | Default interface priority (`"ethernet_first"`, `"wifi_first"`, `"auto"`) |
| `eth_disable_wifi` | bool | `false` | Disable 2.4 GHz Wi-Fi radio when Ethernet cable is connected |
| `admin_pin` / `has_admin_pin` | string / bool | `""` / `false` | Security PIN protecting Schedule & Settings |
| `firmware_version` / `fw` | string (read-only) | `"2.0"` | Firmware version (`x.x`) used to form unified `x.x.yymmdd` version |
| `folder_covers` | object | `{}` | Map of LittleFS directory paths to external image URLs |
| `stream_relay_url` | string | `""` | Local HTTP proxy prefix for HTTPS streams |
| `display_brightness` | int (`10–100`) | `80` | Built-in LCD screen backlight brightness percentage |
| `display_timeout_sec` | int (`0,30,60,300`) | `60` | Seconds before display enters standby (`0` = always on) |
| `display_rotation` | int (`0` or `180`) | `0` | Built-in LCD screen rotation in degrees |
| `display_show_cover` | bool | `true` | Show folder `cover.jpg` artwork on built-in LCD |
| `display_clock_standby` | bool | `true` | Show clock face on LCD during standby |
| `display_visual_style` | string | `"album_art"` | Screen visual style (`"album_art"`, `"cassette"`, `"vu_meter"`, `"large_clock"`) |
| `display_theme` | string | `"emerald"` | Screen color theme (`"emerald"`, `"cyan"`, `"amber"`, `"mono"`, `"cyberpunk"`) |
| `display_nav_layout` | string | `"bottom"` | Touch navigation bar layout (`"bottom"`, `"side_right"`, `"side_left"`, `"buttons_only"`) |
| `display_touch_mode` | string (`"both"`\|`"buttons"`) | `"both"` | Built-in touchscreen input mode (`"both"` or physical `"buttons"` only) |
| `status_poll_sec` | int | `5` | Background UI `/status` polling interval (`0` = manual) |
| `http_sparse_status` | bool | `true` | Return sparse `/status` payloads to save RAM |
| `http_inline_cmd_status` | bool | `true` | Return updated status JSON directly from commands |
| `http_etag_cache` | bool | `true` | Use ETag caching for `index.html` |
| `bt_coex_mode` | string | `"balanced"` | Bluetooth/Wi-Fi coexistence profile (`"balanced"` / `"prefer_bt"`) |
| `ble_gamepad_en` | bool | `false` | Master enable switch for ESP32 BLE HID Host stack (0 KB DRAM when off) |
| `ble_gamepad_mac` | string | `""` | Stored controller BLE MAC address for dedicated pairing (blank = auto) |
| `ble_gamepad_map` | object | `{...}` | Custom button-to-command action mapping dictionary |

---

## 13. Bluetooth Low Energy Gamepad Remote (`/gamepad/status`, `/gamepad/scan`, & `/config`)

Enables direct wireless hardware control using off-the-shelf Bluetooth Low Energy gamepads and media clickers (e.g., 8BitDo Micro, 8BitDo Zero 2, Xbox Wireless Controller, generic VR/media remotes) without requiring a smartphone, tablet, or web browser to relay commands.

### Architecture & Memory Optimization
- **Direct Hardware Host**: The ESP32 hardware acts as a BLE Central/Host (NimBLE HID client) connecting directly over 2.4 GHz RF to the gamepad peripheral.
- **Zero-Allocation Default**: When `ble_gamepad_en: false` (default), the NimBLE BLE client and scanner are never instantiated in firmware, conserving ~25–35 KB of precious internal SRAM (DRAM) for audio decoding, LittleFS buffers, and web sockets.
- **On-Demand Activation**: Toggling `ble_gamepad_en: true` initializes the NimBLE host, initiates scanning for nearby advertising BLE HID gamepads, and binds incoming button report packets to player commands.

### Extended `/config` Keys

```json
{
  "ble_gamepad_en": true,
  "ble_gamepad_mac": "84:F7:03:1A:2B:3C",
  "ble_gamepad_map": {
    "btn_a": "toggle",
    "btn_b": "stop",
    "btn_x": "folder_next",
    "btn_y": "folder_prev",
    "dpad_up": "vol_up",
    "dpad_down": "vol_down",
    "dpad_left": "prev",
    "dpad_right": "next",
    "btn_l1": "prev",
    "btn_r1": "next",
    "btn_start": "toggle",
    "btn_select": "mute"
  }
}
```

#### Button Key Names
- Face buttons: `btn_a`, `btn_b`, `btn_x`, `btn_y`
- Directional D-pad: `dpad_up`, `dpad_down`, `dpad_left`, `dpad_right`
- Shoulders & system: `btn_l1`, `btn_r1`, `btn_start`, `btn_select`

#### Allowed Command Actions
- `"toggle"`: Play / Pause toggle (`/toggle`)
- `"next"`: Skip to next track or station (`/next`)
- `"prev"`: Skip to previous track or station (`/prev`)
- `"vol_up"`: Increase volume by 5% (`/vol?delta=5`)
- `"vol_down"`: Decrease volume by 5% (`/vol?delta=-5`)
- `"folder_next"`: Switch to next music folder
- `"folder_prev"`: Switch to previous music folder
- `"mute"`: Mute or unmute audio (`/mute`)
- `"stop"`: Stop playback (`/stop`)
- `"none"`: Disabled (no action taken)

### Dedicated Endpoints

#### `GET /gamepad/status`
Returns real-time hardware connection telemetry and last received button code:
```json
{
  "enabled": true,
  "connected": true,
  "device_name": "8BitDo Micro",
  "mac": "84:F7:03:1A:2B:3C",
  "battery_pct": 92,
  "rssi": -64,
  "last_button": "btn_a",
  "last_action": "toggle"
}
```

#### `POST /gamepad/scan`
Triggers an active 5-second BLE scan for advertising HID gamepads.
- **Response (`200 OK`)**:
  ```json
  { "scanning": true, "message": "Scanning for BLE HID gamepads..." }
  ```

#### `POST /gamepad/forget`
Clears the stored controller MAC address from `ble_gamepad_mac` and disconnects the active peripheral.
- **Response (`200 OK`)**:
  ```json
  { "ok": true }
  ```

---

## 14. Static Web Assets (Modular LittleFS Hosting & Offline CDN Fallbacks)

To minimize ESP32 memory pressure, achieve instant (<50 ms) Time-To-Interactive, prevent lwIP socket exhaustion, and guarantee 100% offline resilience in isolated SoftAP mode (`192.168.4.1`), the web UI is split into a lightweight HTML shell, local `/cdn/*` vendor fallbacks, an ultra-lean core script, sequentially prefetched primary media modules, and strictly on-demand secondary modules:

| Route | LittleFS Path | Content-Type | Load Timing |
| :--- | :--- | :--- | :--- |
| `GET /` or `GET /index.html` | `/index.html` | `text/html; charset=utf-8` | Initial load |
| `GET /cdn/tailwind-fallback.css` | `/cdn/tailwind-fallback.css` | `text/css; charset=utf-8` | Initial load (offline-first styles; upgraded async if online) |
| `GET /styles.css` | `/styles.css` | `text/css; charset=utf-8` | Initial load |
| `GET /cdn/lucide.min.js` | `/cdn/lucide.min.js` | `application/javascript; charset=utf-8` | Initial load (`defer`; falls back to `unpkg.com` on error) |
| `GET /app.js` | `/app.js` | `application/javascript; charset=utf-8` | Initial load (`defer`) — Play, Local Audio, BT, Schedule, PIN & Core UI |
| `GET /music.js` | `/music.js` | `application/javascript; charset=utf-8` | **Sequential post-boot prefetch #1** (or instant on-demand if tapped first) |
| `GET /audiobooks.js` | `/audiobooks.js` | `application/javascript; charset=utf-8` | **Sequential post-boot prefetch #2** (40 ms breather after `music.js`) |
| `GET /radio.js` | `/radio.js` | `application/javascript; charset=utf-8` | On-demand lazy load when opening **Library -> Radio** |
| `GET /cover-editor.js` | `/cover-editor.js` | `application/javascript; charset=utf-8` | On-demand lazy load when editing cover art or extracting MP3 ID3 artwork |
| `GET /system-tools.js` | `/system-tools.js` | `application/javascript; charset=utf-8` | On-demand lazy load when opening **Wi-Fi & Clock**, **Firmware Update**, or **Advanced** |
| `GET /system-health.js` | `/system-health.js` | `application/javascript; charset=utf-8` | On-demand lazy load when opening **Settings -> System Health** |
| `GET /gamepad.js` | `/gamepad.js` | `application/javascript; charset=utf-8` | On-demand lazy load when opening **Settings -> Bluetooth Gamepad** |
| `GET /display-preview.js` | `/display-preview.js` | `application/javascript; charset=utf-8` | On-demand lazy load when opening **Settings -> Display & Screen** |
| `GET /system-logs.js` | `/system-logs.js` | `application/javascript; charset=utf-8` | On-demand lazy load when opening **Settings -> System Management -> System Logs** |

### Recommended ESP32 Static Hosting Practices
1. **Sequential Post-Boot Prefetching**: Immediately after Tab 1 initializes and `bootSequence()` completes its critical API calls, `app.js` enqueues `/music.js` followed by `/audiobooks.js` one socket at a time with a 40 ms gap. If the user taps **Library** before prefetch finishes, the UI shares the exact same in-flight promise (zero duplicate requests).
2. **Cache Headers & ETag**: Serve all `.css` and `.js` assets (including `/cdn/*`) with `Cache-Control: public, max-age=86400` (or `no-cache` with a firmware-version `ETag` such as `ETag: "fw-2.1.0"` and `304 Not Modified` support). On repeat visits, the browser loads static assets directly from local cache without taxing the ESP32 socket pool.
3. **Pre-Compressed `.gz` Files (Optional)**: Store pre-gzipped assets (e.g., `/index.html.gz`, `/app.js.gz`, `/cdn/lucide.min.js.gz`, `/music.js.gz`, `/system-health.js.gz`, etc.) on LittleFS. When the client sends `Accept-Encoding: gzip` and `<path>.gz` exists, respond with `Content-Encoding: gzip` and the uncompressed MIME `Content-Type`. This reduces total flash + wire payload by ~70–75%.
4. **Offline / AP-Mode Resilience**: Both `/cdn/tailwind-fallback.css` and `/cdn/lucide.min.js` (containing all 84 app icons) are hosted locally on LittleFS so the interface renders instantaneously with zero external CDN timeout hangs on an isolated ESP32 Wi-Fi access point. When internet access is available, Tailwind CSS upgrades asynchronously in the background.

---

## 15. System Health Diagnostics, Multi-Volume Storage & Force Restart (`/status?all` & `/reboot`)

Powers the **Settings → System Health** dashboard with real-time ESP32 hardware telemetry, internal flash + SD card / external / local storage visibility, consolidated heap/audio diagnostics, and a guarded remote reboot command.

### Extended `GET /status?all` Fields

All fields below are optional—older firmware builds continue to work with graceful `--` fallbacks and `/library` internal storage totals.

```json
{
  "wifi_rssi": -58,
  "wifi_mode": "sta",
  "wifi_ssid": "HomeWiFi",
  "ip": "192.168.0.68",
  "cpu_temp_c": 46.8,
  "uptime_sec": 188294,
  "storage": [
    {
      "id": "littlefs",
      "label": "Internal Flash",
      "type": "internal",
      "fs": "LittleFS",
      "mounted": true,
      "used_kb": 1820,
      "total_kb": 2816
    },
    {
      "id": "sd",
      "label": "SD Card",
      "type": "sd",
      "card_type": "SDHC",
      "fs": "FAT32",
      "mounted": true,
      "used_mb": 4210,
      "total_mb": 15104
    }
  ],
  "freeHeap": 98432,
  "maxAlloc": 65536,
  "audioStackMin": 2144,
  "pcm_underruns": 0,
  "ring_min_avail": 8192,
  "pcm_ring_size": 12288,
  "bt_cb_max_gap_ms": 22,
  "http_reqs": 148,
  "http_tx_bytes": 421888
}
```

#### Field Reference
- **`wifi_rssi`** (or `rssi`, int): Current Wi-Fi STA signal strength in dBm (`WiFi.RSSI()`). Omit or set `wifi_mode: "ap"` in SoftAP mode.
- **`cpu_temp_c`** (or `temp_c`, float): ESP32 internal die temperature in °C (`temperatureRead()`).
- **`uptime_sec`** (or `uptime_ms`, int): Time elapsed since last boot (`esp_timer_get_time() / 1000000ULL` or `millis() / 1000`).
- **`storage`** (or `volumes`, array — **recommended for multi-volume setups**): Array of configured storage targets (Internal Flash / LittleFS, SD / microSD card, SPIFFS, USB, or other external/local mounts). Each entry supports `id`, `label`, `type` (`"internal" | "sd" | "external" | "local"`), `mounted` (boolean), optional `fs` & `card_type`, and capacity in any unit (`used_bytes`/`total_bytes`, `used_kb`/`total_kb`, or `used_mb`/`total_mb`).
- **Compact Flat Storage Shortcuts (Alternative to `storage[]`)**:
  - Internal Flash: `storage_used_kb` & `storage_total_kb` (or falls back automatically to `/library` `usedKB` / `totalKB`).
  - SD Card: `sd_configured` (bool), `sd_mounted` (bool), `sd_type` (e.g. `"SDHC"`), `sd_fs` (e.g. `"FAT32"`), `sd_used_kb`/`sd_total_kb` or `sd_used_mb`/`sd_total_mb` or `sd_used_bytes`/`sd_total_bytes`.
  - External / USB: `ext_configured`, `ext_mounted`, `ext_label`, `ext_used_kb`/`ext_total_kb` (or `_mb` / `_bytes`).

### `POST /reboot` (Force System Restart)

Triggers a clean software restart of the ESP32 from the full-screen confirmation dialog in **Settings → System Health**.

- **Method**: `POST /reboot` (Web UI falls back to `GET /reboot` automatically if the server returns `405 Method Not Allowed`).
- **Response (`200 OK`, `application/json`)**:
  ```json
  { "ok": true, "restarting": true }
  ```
- **ESP32 Implementation Note**: Send the HTTP `200 OK` JSON response first, flush the client socket (`delay(150)`), cleanly stop active audio/LittleFS writes, and then invoke `ESP.restart()`. The Web UI automatically enters a reconnect tracker and polls `GET /status?all` until the player comes back online.

---

## 16. ESP32 Diagnostic Logs & SD-Card Log Configuration (`/logs`, `/logs/clear` & `/config`)

Powers the **Settings → System Management → System Logs** module. Diagnostic events are saved directly to the microSD card (`/sd/logs/`) to preserve internal flash longevity and prevent wear on LittleFS.

### Storage Requirement: SD Card / Local Storage
- Logs are stored on the microSD card in `/sd/logs/` (e.g. `hardware.log`, `startup.log`, `playback.log`, `system.log`).
- If an SD card is unmounted or missing, `GET /logs` reports `"sd_mounted": false`, and the Web UI displays an amber callout explaining that a microSD card is required for persistent logging.

### `GET /logs?cat=<category>&tail=<count>`

Reads recent log lines for a specific diagnostic category or all categories combined.

- **Query Parameters**:
  - `cat` (optional, default `"all"`): Log category filter:
    - `"all"`: Merged recent lines across all active categories.
    - `"hardware"`: Wi-Fi radio, Bluetooth chip, SD card bus, and I2S DAC events.
    - `"startup"`: Bootloader, partition mounts, network DHCP acquisition, and initial audio setup.
    - `"playback"`: MP3 decoder state, ring buffer levels, Bluetooth packet streaming, and track changes.
    - `"system"`: HTTP API requests, mDNS, NTP clock synchronization, and heap allocator warnings.
  - `tail` (optional, default `200`): Maximum number of recent lines to return.
- **Response (`200 OK`, `application/json` or `text/plain`)**:
  ```json
  {
    "category": "startup",
    "storage": "sd",
    "sd_mounted": true,
    "size_bytes": 12450,
    "lines": [
      "[2026-11-26 09:30:01] [INFO] [BOOT] ESP32-D0WD-V3 chip rev 3, CPU freq 240 MHz",
      "[2026-11-26 09:30:02] [INFO] [FS] LittleFS mounted successfully (3.0 MB total)",
      "[2026-11-26 09:30:02] [INFO] [SD] MicroSD Card detected: SDHC FAT32 (16 GB)",
      "[2026-11-26 09:30:03] [INFO] [WIFI] Connected to HomeWiFi (RSSI: -58 dBm, IP: 192.168.0.68)",
      "[2026-11-26 09:30:04] [INFO] [AUDIO] I2S DAC initialized at 44.1 kHz, DMA buffer size 12288 B"
    ]
  }
  ```
- **Fallback / Plain Text Support**: The Web UI also accepts raw newline-delimited plain text (`text/plain`) from earlier firmware versions, as well as an array of strings `["..."]`.

### `POST /logs/clear?cat=<category>`

Clears log files on the SD card for the specified category or all categories.

- **Query Parameters**:
  - `cat` (optional, default `"all"`): Category to truncate (`all`, `hardware`, `startup`, `playback`, `system`).
- **Behavior**:
  - Empties the target log file(s) in `/sd/logs/`.
- **Response**: `200 OK` (`{ "ok": true, "cleared": "all" }`).

### Extended `/config` Log Fields (Live & Full Config)

- **`logging_enabled`** (boolean, default `true`): Master switch enabling/disabling file logging to the microSD card.
- **`logging_storage`** (string, default `"sd"`): Storage destination for log files (`"sd"` for microSD card).
- **`log_levels`** (object): Detail level per log category:
  ```json
  {
    "logging_enabled": true,
    "logging_storage": "sd",
    "log_levels": {
      "hardware": "info",
      "startup": "info",
      "playback": "warn",
      "system": "warn"
    }
  }
  ```
  - Supported levels:
    - `"none"`: Disabled (no events written for this category).
    - `"warn"`: Warnings & Errors only.
    - `"info"`: Normal Informational messages and status updates (Default for Hardware & Startup).
    - `"debug"`: Verbose debugging output for troubleshooting.
- **Live Save**: Sent to `POST /config?noreboot=1` to update logging levels immediately without restarting the ESP32.

