# `mp3player/data/lang/` — Firmware & UI Localization Packs

Optional runtime language override files stored on LittleFS (`/lang/<code>.json`). `GET /languages` scans this directory and reports available language packs alongside the built-in `"en"` default.

## Expected & Supported Files

| File | URL Route | Purpose |
| :--- | :--- | :--- |
| `en.example.json` | — | Reference English template containing all 38 firmware string keys (`I18N_STRING_TABLE` in `../../i18n.h`). Copy to `<code>.json` to create a translation. |
| `<code>.json` (e.g., `es.json`, `fr.json`) | `GET /lang/<code>.json` | Plain UTF-8 JSON dictionary overriding firmware strings (`i18n.cpp`) and Web GUI labels for that language code. |

> When no matching `/lang/<code>.json` file exists for `config.language`, the firmware falls back to the built-in English strings defined in `../../i18n.h`.
