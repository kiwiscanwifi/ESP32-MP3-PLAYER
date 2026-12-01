/**
 * @file app_models.h
 * Project: ESP32-MP3-PLAYER
 * @brief Core data structures and enums for alarms, schedules, playlists, Bluetooth, and gamepad state.
 *
 * Dependencies: Arduino.h, <vector>, <stdint.h>.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Centralized audio, alarm, schedule, playlist, BT, and uint32_t gamepad state models.
 */
#pragma once
#include <Arduino.h>
#include <vector>

/** @brief Scheduled alarm entry stored in /alarms.json. */
struct AlarmItem {
  String time;
  String folder;
  int vol;
  std::vector<int> days;
  bool enabled;
};

/** @brief Quiet-hours window suppressing automatic playback and lowering volume. */
struct QuietHoursConfig {
  bool enabled = false;
  String start = "21:00";
  String end   = "06:30";
  std::vector<int> days;
};

/** @brief Scheduled fade-in or auto-stop automation rule stored in /schedules.json. */
struct ScheduleRule {
  String id;
  String type; // "fade" or "stop"
  String time; // "HH:MM"
  int vol = 40;
  int fadeMin = 10;
  std::vector<int> days;
  bool enabled = true;
};

/** @brief Single track reference within a custom cross-folder playlist. */
struct PlaylistEntry {
  String folder;
  String track;
};

/** @brief Named custom playlist stored in /playlists.json. */
struct CustomPlaylist {
  String id;
  String name;
  std::vector<PlaylistEntry> items;
};

/** @brief Classic Bluetooth A2DP sink discovered during inquiry scan. */
struct BtDiscoveredDevice {
  String name;
  int rssi;
  uint8_t bda[6];
  bool hasBda;
};

/** @brief Asynchronous command queued from Core 1 control handlers to the Core 0 audio task. */
enum AudioCommand {
  AUDIO_CMD_NONE     = 0,
  AUDIO_CMD_PLAY     = 1,
  AUDIO_CMD_STOP     = 2,
  AUDIO_CMD_PLAY_URL = 3,
  AUDIO_CMD_SEEK     = 4
};

/** @brief Runtime connection and scan state for BLE HID gamepad input. */
struct GamepadState {
  bool connected        = false;
  bool scanning         = false;
  uint32_t scanStartMs  = 0;
  String name           = "";
  String mac            = "";
  int batteryPct        = -1;
  String lastButton     = "";
};
