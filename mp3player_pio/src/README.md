# `mp3player_pio/src/` — ESP-IDF Application Component Entry

Entry point for the PlatformIO hybrid Arduino + ESP-IDF build. Instead of duplicating firmware code, `main.cpp` includes `../../mp3player/mp3player.ino` directly.

## Expected & Supported Files

| File | Purpose |
| :--- | :--- |
| `main.cpp` | Includes `<Arduino.h>` and `../../mp3player/mp3player.ino`. |
| `CMakeLists.txt` | Registers `main.cpp`, `../../mp3player/i18n.cpp`, and `../../mp3player/json_buf_writer.cpp`, and adds `../../mp3player` to `INCLUDE_DIRS`. |
