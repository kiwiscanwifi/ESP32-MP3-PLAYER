# `mp3player/data/` — ESP32 LittleFS Root (`/`)

This folder is packed directly as the root (`/`) of the ESP32 LittleFS flash partition (~9.94 MB) by both **PlatformIO (`pio run -t uploadfs`)** and the **Arduino LittleFS Uploader**. It is organized into 5 dedicated subdirectories with strict separation between public web assets, private configuration databases, and user media:

## Subdirectories

| Folder | LittleFS Path | HTTP Static Access | Purpose |
| :--- | :--- | :--- | :--- |
| `public/` | `/public/` | **Allowed** (Web Root) | Web Studio UI (`index.html`, `setup.html`, JS/CSS, `themes.json`, `gui_version.json`, `cdn/`). |
| `config/` | `/config/` | **Blocked** (API-only) | Private runtime JSON databases (`config.json`, `alarms.json`, `playlists.json`, etc.). |
| `library/` | `/library/` | **Via `/stream` & `/cover`** | User `.mp3` tracks, album subfolders, folder `cover.jpg`/`cover.png`, and `playlist.json`. |
| `lang/` | `/lang/` | **Allowed (`*.json` only)** | Optional firmware/UI translation packs (`<code>.json`). |
| `logs/` | `/logs/` | **Blocked** (via `/logs` API) | Size-rotated LittleFS fallback diagnostic logs (MicroSD `/logs/` preferred when mounted). |

> **Automatic Migration:** On boot, `migrateLegacyFilesLocked()` in `../app_paths.h` automatically moves any legacy root-level JSON configs, HTML assets, or MP3s from `/` into their matching subdirectory.
