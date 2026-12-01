# `mp3player/data/library/` — User MP3 Music Library & Album Folders

Dedicated storage root on LittleFS (`/library/`) for user audio files, album/playlist subfolders, folder cover art, and per-folder track ordering. Separating media here keeps the LittleFS root clean while preserving logical `"/"` and `"/<folder>"` API paths via `toLibraryFsPath()`.

## Expected & Supported Files

| File / Folder | Purpose |
| :--- | :--- |
| `*.mp3` / `*.MP3` | MP3 audio tracks (decoded on Core 0 via `libhelix` and streamed over HTTP byte-range via `GET /stream`). |
| `<subfolder>/` | User-created album/playlist folders (up to 3 levels deep, e.g., `/chill`, `/alarms`, `/audiobooks`). |
| `cover.jpg` / `cover.png` | Optional per-folder album cover art (`<= 32 KB` JPEG recommended for LCD rendering; served via `GET /cover`). |
| `playlist.json` | Auto-generated JSON array preserving custom track playback order inside each folder. |

> **Git / Upload Note:** Local `.mp3` files are excluded by `.gitignore`. An empty `.gitkeep` keeps the `library/` directory structure in the repository.
