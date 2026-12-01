# `mp3player/data/logs/` — Diagnostic Log Storage (LittleFS Fallback)

Stores size-rotated diagnostic log files on LittleFS (`/logs/`) when an external FAT32 MicroSD card is not mounted. When a MicroSD card is present, `diag_logger.h` writes logs to `/logs/` on the SD card instead (`128 KB` rotation) to minimize internal flash wear.

## Expected & Supported Files

| File | Rotation Cap | Purpose |
| :--- | :--- | :--- |
| `hardware.log` | `16 KB` (LittleFS) / `128 KB` (SD) | Hardware probe, I2S/ES8388, W5500, SD, and ASR events. |
| `startup.log` | `16 KB` (LittleFS) / `128 KB` (SD) | Boot heap, LittleFS mount, config load, and task creation events. |
| `playback.log` | `16 KB` (LittleFS) / `128 KB` (SD) | Track start/stop, URL stream, BT A2DP, and alarm triggers. |
| `system.log` | `16 KB` (LittleFS) / `128 KB` (SD) | Wi-Fi/OTA/config/system health events. |

> Accessed via `GET /logs?cat=<category>&tail=<lines>`. Live `*.log` files are excluded by `.gitignore`.
