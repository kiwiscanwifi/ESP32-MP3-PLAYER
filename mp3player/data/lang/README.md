# `mp3player/data/lang/` — Firmware & UI Localization Packs

Optional runtime language override files stored on LittleFS (`/lang/<code>.json`). `GET /languages` scans this directory and reports available language packs alongside the built-in `"en"` default.

## Expected & Supported Files

| File | URL Route | Purpose |
| :--- | :--- | :--- |
| `<code>.json` (e.g., `es.json`, `fr.json`) | `GET /lang/<code>.json` | JSON dictionary overriding firmware strings (`i18n.cpp`) and Web GUI labels for that language code. |
| `<code>.json.gz` | `GET /lang/<code>.json` | Optional gzip-compressed language pack (served automatically with `Content-Encoding: gzip` when present). |

> When no matching file exists for `config.language`, the firmware falls back to the built-in English strings in `../../i18n.cpp`.
