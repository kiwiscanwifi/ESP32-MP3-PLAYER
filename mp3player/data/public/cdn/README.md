# `mp3player/data/public/cdn/` — Offline Local CDN Assets

Stores self-hosted third-party frontend libraries so the Web Studio renders cleanly in AP Setup Mode (`192.168.4.1`) or offline LAN environments without internet access.

## Expected & Supported Files

| File | Purpose |
| :--- | :--- |
| `lucide.min.js` (or `.js.gz`) | Local Lucide icon bundle used by the Web Studio UI. |
| `tailwind-fallback.css` (or `.css.gz`) | Local Tailwind utility fallback stylesheet for offline rendering. |

> Files listed in `AppPaths::kWebGuiCdnFiles` (`lucide.min.js`, `tailwind-fallback.css`) uploaded via `POST /upload` are automatically routed to `/public/cdn/` and served at both `/public/cdn/<file>` and `/cdn/<file>`.
