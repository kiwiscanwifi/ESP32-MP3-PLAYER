/**
 * @file board_caps.h
 * Project: ESP32-MP3-PLAYER
 * @brief Compile-time and runtime hardware capability manifest builder (/capabilities, /identity, /peers).
 *
 * Dependencies: Arduino.h, ArduinoJson.h, board_config.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added GET /capabilities manifest and compact capability token helpers.
 */
#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>
#include "board_config.h"

/**
 * @brief Append compact capability string identifiers for the active board to a JSON array.
 * @param arr Target JsonArray populated with supported feature tokens.
 */
inline void appendCompactCaps(JsonArray arr) {
  if (HAS_DISPLAY)           arr.add("display");
  if (HAS_TOUCH)             arr.add("touch");
  if (HAS_BEZEL_BUTTONS > 0) arr.add("bezel_buttons");
  if (HAS_CLASSIC_BT_A2DP)   arr.add("bt_a2dp");
  if (HAS_BLE_GAMEPAD)       arr.add("ble_gamepad");
  if (HAS_I2S_AUDIO)         arr.add("i2s");
  if (HAS_ES8388_CODEC)      arr.add("es8388");
  if (HAS_SD_CARD)           arr.add("sd");
  if (HAS_ETHERNET_W5500)    arr.add("eth");
  if (HAS_SIDE_LEDS && (LED_COUNT > 0)) arr.add("leds");
  if (HAS_ASR_VOICE)         arr.add("asr");
  if (HAS_BATTERY_PMIC)      arr.add("battery");
  if (HAS_RTC)               arr.add("rtc");
  if (HAS_PSRAM_SUPPORT)     arr.add("psram");
}

/**
 * @brief Populate full board identity, memory, audio output, and feature flags JSON manifest.
 * @param doc Target JsonDocument to populate for GET /capabilities.
 */
inline void writeCapabilitiesJson(JsonDocument& doc) {
  doc["board_id"]   = HW_BOARD_ID;
  doc["board_name"] = HW_BOARD_NAME;
  doc["mcu"]        = HW_BOARD_MCU;
  doc["fw"]         = FW_VERSION;
  doc["gui"]        = activeGuiVersion;
  doc["version"]    = activeUnifiedVersion;
  doc["flash_mb"]   = static_cast<uint32_t>(ESP.getFlashChipSize() / (1024UL * 1024UL));
  doc["psram_bytes"] = static_cast<uint32_t>(ESP.getPsramSize());

  JsonArray outs = doc["audio_outputs"].to<JsonArray>();
  if (HAS_CLASSIC_BT_A2DP) outs.add("bt_a2dp");
  if (HAS_I2S_AUDIO)       outs.add("i2s");
  if (HAS_ES8388_CODEC)    outs.add("es8388");
  outs.add("auto");

  JsonObject feat = doc["features"].to<JsonObject>();
  JsonObject disp = feat["display"].to<JsonObject>();
  disp["supported"]     = (HAS_DISPLAY != 0);
  disp["w"]             = DISPLAY_WIDTH;
  disp["h"]             = DISPLAY_HEIGHT;
  disp["touch"]         = (HAS_TOUCH != 0);
  disp["bezel_buttons"] = HAS_BEZEL_BUTTONS;

  feat["classic_bt_a2dp"] = (HAS_CLASSIC_BT_A2DP != 0);
  feat["ble_gamepad"]     = (HAS_BLE_GAMEPAD != 0);
  feat["i2s_audio"]       = (HAS_I2S_AUDIO != 0);

  JsonObject codec = feat["es8388_codec"].to<JsonObject>();
  codec["supported"] = (HAS_ES8388_CODEC != 0);
  codec["detected"]  = (HAS_ES8388_CODEC != 0) && es8388Detected;

  JsonObject sd = feat["sd_card"].to<JsonObject>();
  sd["supported"] = (HAS_SD_CARD != 0);
  sd["mounted"]   = (HAS_SD_CARD != 0) && sdMounted;

  JsonObject eth = feat["ethernet"].to<JsonObject>();
  eth["supported"] = (HAS_ETHERNET_W5500 != 0);
  eth["connected"] = (HAS_ETHERNET_W5500 != 0) && ethConnected;

  JsonObject leds = feat["leds"].to<JsonObject>();
  leds["supported"] = (HAS_SIDE_LEDS != 0) && (LED_COUNT > 0);
  leds["count"]     = LED_COUNT;
  leds["vu_meter"]  = (HAS_SIDE_LEDS != 0) && (LED_COUNT > 0);

  JsonObject asr = feat["asr_voice"].to<JsonObject>();
  asr["supported"] = (HAS_ASR_VOICE != 0);
  asr["ready"]     = (HAS_ASR_VOICE != 0) && asrReady;

  feat["battery"] = (HAS_BATTERY_PMIC != 0);
  feat["rtc"]     = (HAS_RTC != 0);
}
