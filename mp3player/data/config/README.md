# `mp3player/data/config/` — Private JSON Databases (API-Only)

Stores all persistent runtime configuration and user automation databases on LittleFS (`/config/*`). Files in this directory are **never** exposed by the static HTTP file server and can only be read or updated via the REST API (with `X-Admin-Pin` enforcement and atomic `.tmp` writes).

## Expected Files & Templates

| Runtime File *(Gitignored)* | Template in Repo | REST Endpoint | Purpose |
| :--- | :--- | :--- | :--- |
| `config.json` | `config.example.json` | `GET/POST /config` | Wi-Fi/Ethernet, BT speaker(s), audio output, display/LED settings, NTP timezone, and Admin PIN. |
| `alarms.json` | `alarms.example.json` | `GET/POST /alarms` | Recurring alarm schedules (`time`, `folder`, `vol`, `days`, `enabled`). |
| `schedules.json` | `schedules.example.json` | `GET/POST /schedules` | Quiet-hours window and timed `fade`/`stop` automation rules. |
| `playlists.json` | `playlists.example.json` | `GET/POST /playlists` | Custom cross-folder track playlists. |
| `devices.json` | `devices.example.json` | `GET/POST /devices` | Saved peer player endpoints (`name`, `url`, `version`). |
| `audiobooks.json` | `audiobooks.example.json` | `GET/POST /audiobooks` | Audiobook playback resume bookmarks (`pos_sec`, `dur_sec`). |
| `feeds.json` | `feeds.example.json` | `GET/POST /feeds` | Saved internet radio stations and podcast RSS feed URLs. |
| `asr_words.json` | `asr_words.example.json` | `GET/POST /asr/words` | CI1302 offline voice command ID-to-action mappings. |

> **Security:** All live runtime `*.json` files in this folder are excluded by `.gitignore` so personal Wi-Fi passwords, PINs, and local schedules are never committed to GitHub.
