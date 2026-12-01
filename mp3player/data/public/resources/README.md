# `mp3player/data/public/resources/` — Web GUI Scripts, Styles & Images

Stores modular Web Studio JavaScript files, CSS stylesheets, and UI image assets (`/public/resources/*`). Separating these from `/public/` keeps the root clean (`index.html`, `setup.html`, `themes.json`, `gui_version.json`) while `web_streaming.h` serves both `/resources/<file>` and root-relative `/<file>` URLs seamlessly.

## Expected & Supported Files

| File / Type | URL Routes | Purpose |
| :--- | :--- | :--- |
| `styles.css` | `/resources/styles.css` or `/styles.css` | Web Studio stylesheet. |
| `app.js` | `/resources/app.js` or `/app.js` | Main Web Studio shell, state, polling, and shared helpers. |
| `music.js`, `audiobooks.js`, `radio.js`, `cover-editor.js`, `display-preview.js`, `gamepad.js`, `system-health.js`, `system-logs.js`, `system-tools.js`, `core2-modules.js` | `/resources/*.js` or `/*.js` | Lazy-loaded Web Studio feature modules. |
| `*.png`, `*.jpg`, `*.svg`, `*.ico` | `/resources/*` or `/*` | Web UI icons, logos, favicons, and static images. |

> Files listed in `AppPaths::kWebGuiResourceFiles` (or uploaded with `?root=1` as `.js`/`.css`/`.svg`/`.ico`/`.png`/`.jpg`) via `POST /upload` are automatically routed into `/public/resources/`.
