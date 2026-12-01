# `mp3player/data/public/` — Static HTTP Web Root

This is the **only** directory served as general static web assets by `web_streaming.h`. Keeping all Web GUI files here prevents direct HTTP access to private `/config/*.json` files (which contain Wi-Fi credentials and the Admin PIN).

## Expected & Supported Files

| File / Folder | URL Route | Purpose |
| :--- | :--- | :--- |
| `index.html` (or `.html.gz`) | `GET /` | Main Web Studio single-page interface. |
| `setup.html` (or `.html.gz`) | `GET /setup` | Editable Wi-Fi setup & LittleFS upload portal (also used in AP Setup Mode). |
| `themes.json` | `GET/POST /themes` | Shared `#RRGGBB` color palettes for both the Web GUI and physical LCD (`hexToRgb565()`). |
| `gui_version.json` | Read at boot / upload | Optional `{"gui":"YYMMDD"}` version override surfaced in `/capabilities`, `/identity`, and `/status?all`. |
| `resources/` | `GET /resources/*` or `/*` | Web Studio stylesheets (`styles.css`), modular JS (`app.js`, etc.), and UI images. |
| `cdn/` | `GET /cdn/*` or `/public/cdn/*` | Self-hosted offline icon/CSS bundles (`lucide.min.js`, `tailwind-fallback.css`). |

> **Supported Extensions:** `.html`, `.js`, `.css`, `.svg`, `.png`, `.jpg`, `.ico` (with optional `.gz` pre-compressed counterparts preferred automatically). Documentation files (`*.md`) are never served.
