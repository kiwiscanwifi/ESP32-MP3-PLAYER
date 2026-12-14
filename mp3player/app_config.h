/**
 * @file app_config.h
 * Project: ESP32-MP3-PLAYER
 * @brief Persistent application configuration (AppConfig) and atomic LittleFS ConfigManager.
 *
 * Dependencies: Arduino.h, LittleFS.h, ArduinoJson.h, <vector>, <map>.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Moved config persistence to /config/config.json, added custom display_theme ID support, auto-created /config.
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>
#include <ArduinoJson.h>
#include <vector>
#include <map>

/** @brief Sanitize a folder path to begin with '/' and exclude traversal sequences. */
String sanitizeFolderName(const String& raw);

/**
 * @brief Runtime configuration structure persisted to /config.json.
 */
struct AppConfig {
  String application_name       = "ATOM MP3";
  String admin_pin              = "";
  String wifi_ssid              = "";
  String wifi_password          = "";
  bool mdns_enabled             = true;
  String mdns_name              = "mp3";
  bool dhcp_enabled             = true;
  String static_ip              = NetDefaults::WIFI_STATIC_IP;
  String gateway                = NetDefaults::GATEWAY;
  String subnet                 = NetDefaults::SUBNET;
  String dns_server             = NetDefaults::DNS_SERVER;
  String ntp_server             = NetDefaults::NTP_SERVER;
  String bt_speaker             = "Ryobi P760";
  std::vector<String> bt_speakers = {"Ryobi P760", "Mark's JBL LIVE770NC"};
  std::map<String, String> bt_bdas;
  int default_volume            = 80;
  String default_folder         = "/";
  String timezone               = "NZST-12NZDT,M9.5.0,M4.1.0/3";
  int alarm_fade_sec            = 30;
  bool play_on_boot             = false;
  bool shuffle                  = false;
  bool loop_single              = false;
  int status_poll_sec           = 5;
  bool http_sparse_status       = true;
  bool http_inline_cmd_status   = true;
  bool http_etag_cache          = true;
  bool http_pause_hidden_tab    = true;
  bool http_suppress_probes     = true;
  int bt_scan_poll_ms           = 2000;
  String bt_coex_mode           = "balanced";
  std::map<String, String> folder_covers;
  String stream_relay_url       = "";
  // BT A2DP, I2S & BLE Gamepad
  bool bt_a2dp_en               = (HAS_CLASSIC_BT_A2DP != 0);
  String audio_output           = HW_DEFAULT_OUTPUT; // "bt_a2dp" | "i2s" | "es8388" | "auto"
  bool ble_gamepad_en           = false;
  String ble_gamepad_mac        = "";
  std::map<String, String> ble_gamepad_map;
  // W5500 Ethernet & Dual-Interface Networking
  String network_priority       = "ethernet_first"; // "ethernet_first" | "wifi_first" | "auto"
  bool eth_disable_wifi         = false;
  bool eth_dhcp_enabled         = true;
  String eth_static_ip          = NetDefaults::ETH_STATIC_IP;
  String eth_subnet             = NetDefaults::SUBNET;
  String eth_gateway            = NetDefaults::GATEWAY;
  String eth_dns_server         = NetDefaults::DNS_SERVER;
  // SD-Card / Rotated Diagnostic Logging
  bool logging_enabled          = true;
  String logging_storage        = "sd";
  String log_lvl_hardware       = "info";
  String log_lvl_startup        = "info";
  String log_lvl_playback       = "warn";
  String log_lvl_system         = "warn";
  // Core2 Display & Touch Gestures
  int display_brightness        = 80;
  int display_timeout_sec       = 60;
  int display_rotation          = 0;
  bool display_show_cover       = true;
  bool display_clock_standby    = true;
  String display_touch_mode     = "both";
  String display_visual_style   = "album_art";
  String display_theme          = "emerald";
  String display_clock_face     = "digital";
  int display_screensaver_min   = 5;
  String display_nav_layout     = "bottom";
  String display_touch_profile  = "studio";
  std::map<String, String> display_touch_map;
  // Core2 AWS Side SK6812 LEDs
  String led_mode               = "status"; // "status" | "vu" | "strobe" | "party" | "rainbow" | "sparkle" | "fire" | "breathe" | "siren" | "off"
  String led_color              = "cyan";   // "cyan" | "green" | "purple" | "orange" | "red" | "white"
  bool internal_speaker_enabled = true;
  String ui_tap_sound           = "soft_pop"; // "soft_pop" | "crystal" | "woodblock" | "retro_blip" | "off"
  int display_font_size         = 2;          // 1 (Normal) | 2 (Large)
  int led_brightness            = 40;       // 0..100
  // CI1302 Offline Voice Recognition (ASR)
  bool asr_enabled              = true;
  std::map<String, String> asr_map;
  // Localization
  String language               = "en";
};

class ConfigManager {
public:
  struct StringField { const char* key; String AppConfig::* member; };
  struct BoolField   { const char* key; bool   AppConfig::* member; };
  struct IntField    { const char* key; int    AppConfig::* member; int minVal; int maxVal; };
  struct MapField    { const char* key; std::map<String, String> AppConfig::* member; };

  static void initDefaults(AppConfig& cfg) {
    if (cfg.ble_gamepad_map.empty()) {
      cfg.ble_gamepad_map["btn_a"]      = "toggle";
      cfg.ble_gamepad_map["btn_b"]      = "stop";
      cfg.ble_gamepad_map["btn_x"]      = "folder_next";
      cfg.ble_gamepad_map["btn_y"]      = "folder_prev";
      cfg.ble_gamepad_map["dpad_up"]    = "vol_up";
      cfg.ble_gamepad_map["dpad_down"]  = "vol_down";
      cfg.ble_gamepad_map["dpad_left"]  = "prev";
      cfg.ble_gamepad_map["dpad_right"] = "next";
      cfg.ble_gamepad_map["btn_l1"]     = "prev";
      cfg.ble_gamepad_map["btn_r1"]     = "next";
      cfg.ble_gamepad_map["btn_start"]  = "toggle";
      cfg.ble_gamepad_map["btn_select"] = "mute";
    }
    if (cfg.display_touch_map.empty()) {
      cfg.display_touch_map["swipe_top"]    = "cycle_visual";
      cfg.display_touch_map["swipe_bottom"] = "seek_scrub";
      cfg.display_touch_map["tap_left"]     = "prev_or_back";
      cfg.display_touch_map["tap_center"]   = "toggle";
      cfg.display_touch_map["tap_right"]    = "next_or_fwd";
      cfg.display_touch_map["swipe_up"]     = "vol_up";
      cfg.display_touch_map["swipe_down"]   = "vol_down";
      cfg.display_touch_map["btn_a"]        = "prev_or_back";
      cfg.display_touch_map["btn_b"]        = "toggle";
      cfg.display_touch_map["btn_c"]        = "next_or_fwd";
    }
    if (cfg.asr_map.empty()) {
      cfg.asr_map["1"] = "toggle";
      cfg.asr_map["2"] = "stop";
      cfg.asr_map["3"] = "next";
      cfg.asr_map["4"] = "prev";
      cfg.asr_map["5"] = "vol_up";
      cfg.asr_map["6"] = "vol_down";
      cfg.asr_map["7"] = "mute";
      cfg.asr_map["8"] = "shuffle";
      cfg.asr_map["9"] = "folder_next";
    }
  }

  static void toJson(const AppConfig& cfg, JsonDocument& doc, bool includeSecrets) {
    static constexpr StringField kStrings[] = {
      { "mdns_name",       &AppConfig::mdns_name },
      { "static_ip",       &AppConfig::static_ip },
      { "gateway",         &AppConfig::gateway },
      { "subnet",          &AppConfig::subnet },
      { "dns_server",      &AppConfig::dns_server },
      { "ntp_server",      &AppConfig::ntp_server },
      { "bt_speaker",      &AppConfig::bt_speaker },
      { "default_folder",  &AppConfig::default_folder },
      { "timezone",        &AppConfig::timezone },
      { "bt_coex_mode",    &AppConfig::bt_coex_mode },
      { "stream_relay_url",&AppConfig::stream_relay_url },
      { "audio_output",    &AppConfig::audio_output },
      { "ble_gamepad_mac", &AppConfig::ble_gamepad_mac },
      { "network_priority",&AppConfig::network_priority },
      { "eth_static_ip",   &AppConfig::eth_static_ip },
      { "eth_subnet",      &AppConfig::eth_subnet },
      { "eth_gateway",     &AppConfig::eth_gateway },
      { "eth_dns_server",  &AppConfig::eth_dns_server },
      { "logging_storage", &AppConfig::logging_storage },
      { "display_touch_mode",    &AppConfig::display_touch_mode },
      { "display_visual_style",  &AppConfig::display_visual_style },
      { "display_theme",         &AppConfig::display_theme },
      { "display_clock_face",    &AppConfig::display_clock_face },
      { "display_nav_layout",    &AppConfig::display_nav_layout },
      { "display_touch_profile", &AppConfig::display_touch_profile },
      { "led_mode",        &AppConfig::led_mode },
      { "language",        &AppConfig::language }
    };
    static constexpr BoolField kBools[] = {
      { "mdns_enabled",          &AppConfig::mdns_enabled },
      { "dhcp_enabled",          &AppConfig::dhcp_enabled },
      { "play_on_boot",          &AppConfig::play_on_boot },
      { "shuffle",               &AppConfig::shuffle },
      { "loop_single",           &AppConfig::loop_single },
      { "http_sparse_status",    &AppConfig::http_sparse_status },
      { "http_inline_cmd_status",&AppConfig::http_inline_cmd_status },
      { "http_etag_cache",       &AppConfig::http_etag_cache },
      { "http_pause_hidden_tab", &AppConfig::http_pause_hidden_tab },
      { "http_suppress_probes",  &AppConfig::http_suppress_probes },
      { "bt_a2dp_en",            &AppConfig::bt_a2dp_en },
      { "ble_gamepad_en",        &AppConfig::ble_gamepad_en },
      { "eth_disable_wifi",      &AppConfig::eth_disable_wifi },
      { "eth_dhcp_enabled",      &AppConfig::eth_dhcp_enabled },
      { "logging_enabled",       &AppConfig::logging_enabled },
      { "display_show_cover",    &AppConfig::display_show_cover },
      { "display_clock_standby", &AppConfig::display_clock_standby },
      { "asr_enabled",           &AppConfig::asr_enabled }
    };
    static constexpr IntField kInts[] = {
      { "default_volume",        &AppConfig::default_volume,        0, 100 },
      { "alarm_fade_sec",        &AppConfig::alarm_fade_sec,        0, 300 },
      { "status_poll_sec",       &AppConfig::status_poll_sec,       0, 60 },
      { "bt_scan_poll_ms",       &AppConfig::bt_scan_poll_ms,       500, 10000 },
      { "display_brightness",    &AppConfig::display_brightness,    0, 100 },
      { "display_timeout_sec",   &AppConfig::display_timeout_sec,   0, 3600 },
      { "display_rotation",      &AppConfig::display_rotation,      0, 180 },
      { "display_screensaver_min",&AppConfig::display_screensaver_min, 0, 1440 },
      { "led_brightness",        &AppConfig::led_brightness,        0, 100 }
    };
    static constexpr MapField kMaps[] = {
      { "ble_gamepad_map",   &AppConfig::ble_gamepad_map },
      { "display_touch_map", &AppConfig::display_touch_map },
      { "asr_map",           &AppConfig::asr_map }
    };

    doc["application_name"] = cfg.application_name;
    doc["wifi_ssid"]        = cfg.wifi_ssid;
    if (includeSecrets) {
      doc["admin_pin"]     = cfg.admin_pin;
      doc["wifi_password"] = cfg.wifi_password;
    } else {
      doc["has_admin_pin"]     = (cfg.admin_pin.length() > 0);
      doc["has_wifi_password"] = (cfg.wifi_password.length() > 0);
    }

    for (const auto& f : kStrings) doc[f.key] = cfg.*(f.member);
    for (const auto& f : kBools)   doc[f.key] = cfg.*(f.member);
    for (const auto& f : kInts)    doc[f.key] = cfg.*(f.member);
    for (const auto& m : kMaps) {
      JsonObject obj = doc[m.key].to<JsonObject>();
      for (const auto& kv : cfg.*(m.member)) obj[kv.first] = kv.second;
    }

    JsonArray spkArr = doc["bt_speakers"].to<JsonArray>();
    for (const auto& s : cfg.bt_speakers) spkArr.add(s);

    JsonObject bdaObj = doc["bt_bdas"].to<JsonObject>();
    for (const auto& kv : cfg.bt_bdas) {
      if (!includeSecrets || (kv.first.length() > 0 && kv.second.length() == 17)) {
        bdaObj[kv.first] = kv.second;
      }
    }
    JsonObject fcObj = doc["folder_covers"].to<JsonObject>();
    for (const auto& kv : cfg.folder_covers) {
      if (!includeSecrets || (kv.first.length() > 0 && kv.second.length() > 0)) {
        fcObj[kv.first] = kv.second;
      }
    }
    JsonObject logLvls = doc["log_levels"].to<JsonObject>();
    logLvls["hardware"] = cfg.log_lvl_hardware;
    logLvls["startup"]  = cfg.log_lvl_startup;
    logLvls["playback"] = cfg.log_lvl_playback;
    logLvls["system"]   = cfg.log_lvl_system;
  }

  static void fromJson(AppConfig& cfg, const JsonDocument& doc, bool isLivePost, bool noReboot) {
    static constexpr StringField kDirectStrings[] = {
      { "wifi_ssid",       &AppConfig::wifi_ssid },
      { "mdns_name",       &AppConfig::mdns_name },
      { "static_ip",       &AppConfig::static_ip },
      { "gateway",         &AppConfig::gateway },
      { "subnet",          &AppConfig::subnet },
      { "dns_server",      &AppConfig::dns_server },
      { "ntp_server",      &AppConfig::ntp_server },
      { "bt_speaker",      &AppConfig::bt_speaker },
      { "default_folder",  &AppConfig::default_folder },
      { "timezone",        &AppConfig::timezone },
      { "eth_static_ip",   &AppConfig::eth_static_ip },
      { "eth_subnet",      &AppConfig::eth_subnet },
      { "eth_gateway",     &AppConfig::eth_gateway },
      { "eth_dns_server",  &AppConfig::eth_dns_server },
      { "logging_storage", &AppConfig::logging_storage }
    };
    static constexpr BoolField kBools[] = {
      { "mdns_enabled",          &AppConfig::mdns_enabled },
      { "dhcp_enabled",          &AppConfig::dhcp_enabled },
      { "play_on_boot",          &AppConfig::play_on_boot },
      { "http_sparse_status",    &AppConfig::http_sparse_status },
      { "http_inline_cmd_status",&AppConfig::http_inline_cmd_status },
      { "http_etag_cache",       &AppConfig::http_etag_cache },
      { "http_pause_hidden_tab", &AppConfig::http_pause_hidden_tab },
      { "http_suppress_probes",  &AppConfig::http_suppress_probes },
      { "bt_a2dp_en",            &AppConfig::bt_a2dp_en },
      { "ble_gamepad_en",        &AppConfig::ble_gamepad_en },
      { "eth_disable_wifi",      &AppConfig::eth_disable_wifi },
      { "eth_dhcp_enabled",      &AppConfig::eth_dhcp_enabled },
      { "logging_enabled",       &AppConfig::logging_enabled },
      { "display_show_cover",    &AppConfig::display_show_cover },
      { "display_clock_standby", &AppConfig::display_clock_standby },
      { "asr_enabled",           &AppConfig::asr_enabled }
    };
    static constexpr IntField kClampedInts[] = {
      { "default_volume",        &AppConfig::default_volume,        0, 100 },
      { "alarm_fade_sec",        &AppConfig::alarm_fade_sec,        0, 300 },
      { "status_poll_sec",       &AppConfig::status_poll_sec,       0, 60 },
      { "bt_scan_poll_ms",       &AppConfig::bt_scan_poll_ms,       500, 10000 },
      { "display_brightness",    &AppConfig::display_brightness,    0, 100 },
      { "display_timeout_sec",   &AppConfig::display_timeout_sec,   0, 3600 },
      { "display_screensaver_min",&AppConfig::display_screensaver_min, 0, 1440 },
      { "led_brightness",        &AppConfig::led_brightness,        0, 100 }
    };
    static constexpr MapField kMaps[] = {
      { "ble_gamepad_map",   &AppConfig::ble_gamepad_map },
      { "display_touch_map", &AppConfig::display_touch_map },
      { "asr_map",           &AppConfig::asr_map }
    };

    if (doc["application_name"].is<const char*>()) {
      String appName = String(doc["application_name"].as<const char*>());
      appName.trim();
      if (appName.length() > 0) cfg.application_name = appName.substring(0, 32);
    }
    if (doc["admin_pin"].is<const char*>()) {
      String pin = String(doc["admin_pin"].as<const char*>());
      pin.trim();
      if (!isLivePost || pin.length() > 0) cfg.admin_pin = pin.substring(0, 16);
      else if (noReboot) cfg.admin_pin = "";
    }
    if (doc["wifi_password"].is<const char*>()) {
      String pw = String(doc["wifi_password"].as<const char*>());
      if (!isLivePost || pw.length() > 0) cfg.wifi_password = pw;
    }

    for (const auto& f : kDirectStrings) cfg.*(f.member) = doc[f.key] | cfg.*(f.member);
    for (const auto& f : kBools) {
      if (doc[f.key].is<bool>()) cfg.*(f.member) = doc[f.key].as<bool>();
    }
    if (!isLivePost) {
      cfg.shuffle     = doc["shuffle"]     | cfg.shuffle;
      cfg.loop_single = doc["loop_single"] | cfg.loop_single;
    }
    for (const auto& f : kClampedInts) {
      if (doc[f.key].is<int>()) cfg.*(f.member) = constrain(doc[f.key].as<int>(), f.minVal, f.maxVal);
    }
    if (doc["display_rotation"].is<int>()) {
      cfg.display_rotation = (doc["display_rotation"].as<int>() == 180) ? 180 : 0;
    }
    for (const auto& m : kMaps) {
      if (doc[m.key].is<JsonObject>()) {
        for (JsonPairConst kv : doc[m.key].as<JsonObjectConst>()) {
          (cfg.*(m.member))[String(kv.key().c_str())] = kv.value().as<String>();
        }
      }
    }

    if (doc["bt_speakers"].is<JsonArray>()) {
      cfg.bt_speakers.clear();
      for (const char* s : doc["bt_speakers"].as<JsonArrayConst>()) {
        if (s && strlen(s) > 0) cfg.bt_speakers.push_back(String(s));
      }
    }
    if (cfg.bt_speakers.empty() && cfg.bt_speaker.length() > 0) {
      cfg.bt_speakers.push_back(cfg.bt_speaker);
    }
    if (doc["bt_bdas"].is<JsonObject>()) {
      cfg.bt_bdas.clear();
      for (JsonPairConst kv : doc["bt_bdas"].as<JsonObjectConst>()) {
        String k = String(kv.key().c_str());
        String v = kv.value().as<String>();
        if (k.length() > 0 && v.length() == 17) cfg.bt_bdas[k] = v;
      }
    }
    if (doc["folder_covers"].is<JsonObject>()) {
      cfg.folder_covers.clear();
      for (JsonPairConst kv : doc["folder_covers"].as<JsonObjectConst>()) {
        String k = sanitizeFolderName(String(kv.key().c_str()));
        String v = kv.value().as<String>();
        v.trim();
        if (k.length() > 0 && v.length() > 0) cfg.folder_covers[k] = v.substring(0, 192);
      }
    }
    if (doc["stream_relay_url"].is<const char*>()) {
      String r = String(doc["stream_relay_url"].as<const char*>());
      r.trim();
      cfg.stream_relay_url = r.substring(0, 160);
    }
    if (doc["ble_gamepad_mac"].is<const char*>()) {
      String gm = String(doc["ble_gamepad_mac"].as<const char*>());
      gm.trim();
      cfg.ble_gamepad_mac = gm.substring(0, 24);
    }
    if (doc["language"].is<const char*>()) {
      String lang = String(doc["language"].as<const char*>());
      lang.trim();
      lang.toLowerCase();
      if (lang.length() > 0 && lang.length() <= 12) cfg.language = lang;
    }

    auto readEnum = [&](const char* key, String& target, std::initializer_list<const char*> allowed) {
      if (!doc[key].is<const char*>()) return;
      String val = String(doc[key].as<const char*>());
      for (const char* opt : allowed) {
        if (val == opt) { target = val; return; }
      }
    };
    readEnum("bt_coex_mode",          cfg.bt_coex_mode,          {"balanced", "prefer_bt"});
    readEnum("audio_output",          cfg.audio_output,          {"bt_a2dp", "i2s", "es8388", "auto"});
    readEnum("network_priority",      cfg.network_priority,      {"ethernet_first", "wifi_first", "auto"});
    readEnum("display_touch_mode",    cfg.display_touch_mode,    {"both", "buttons"});
    readEnum("display_visual_style",  cfg.display_visual_style,  {"album_art", "cassette", "vu_meter", "large_clock"});
    if (doc["display_theme"].is<const char*>()) {
      String th = String(doc["display_theme"].as<const char*>());
      th.trim();
      th.toLowerCase();
      bool valid = (th.length() > 0 && th.length() <= 24);
      for (size_t i = 0; valid && i < th.length(); i++) {
        char c = th[i];
        if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-')) valid = false;
      }
      if (valid) cfg.display_theme = th;
    }
    readEnum("display_clock_face",    cfg.display_clock_face,    {"digital", "analog", "retro"});
    readEnum("display_nav_layout",    cfg.display_nav_layout,    {"bottom", "side_right", "side_left", "buttons_only"});
    readEnum("display_touch_profile", cfg.display_touch_profile, {"studio", "spoken", "bedside", "locked"});
    readEnum("led_mode",              cfg.led_mode,              {"status", "vu", "strobe", "party", "rainbow", "sparkle", "fire", "breathe", "siren", "off"});
    readEnum("led_color",             cfg.led_color,             {"cyan", "green", "purple", "orange", "red", "white"});
    if (doc["internal_speaker_enabled"].is<bool>()) cfg.internal_speaker_enabled = doc["internal_speaker_enabled"].as<bool>();
    readEnum("ui_tap_sound",          cfg.ui_tap_sound,          {"soft_pop", "crystal", "woodblock", "retro_blip", "off"});
    if (doc["display_font_size"].is<int>()) {
      int fs = doc["display_font_size"].as<int>();
      cfg.display_font_size = (fs == 1) ? 1 : 2;
    }

    if (doc["log_levels"].is<JsonObject>()) {
      JsonObjectConst ll = doc["log_levels"].as<JsonObjectConst>();
      if (ll["hardware"].is<const char*>()) cfg.log_lvl_hardware = String(ll["hardware"].as<const char*>());
      if (ll["startup"].is<const char*>())  cfg.log_lvl_startup  = String(ll["startup"].as<const char*>());
      if (ll["playback"].is<const char*>()) cfg.log_lvl_playback = String(ll["playback"].as<const char*>());
      if (ll["system"].is<const char*>())   cfg.log_lvl_system   = String(ll["system"].as<const char*>());
    }
  }

  static void save(const AppConfig& cfg) {
    if (!LittleFS.exists(AppPaths::DIR_CONFIG)) {
      LittleFS.mkdir(AppPaths::DIR_CONFIG);
    }
    JsonDocument doc;
    toJson(cfg, doc, true);
    File file = LittleFS.open(AppPaths::CONFIG_JSON, "w");
    if (file) {
      serializeJsonPretty(doc, file);
      file.close();
    }
  }

  static void load(AppConfig& cfg) {
    if (!LittleFS.exists(AppPaths::CONFIG_JSON)) {
      if (cfg.bt_speakers.empty() && cfg.bt_speaker.length() > 0) {
        cfg.bt_speakers.push_back(cfg.bt_speaker);
      }
      save(cfg);
      return;
    }
    File file = LittleFS.open(AppPaths::CONFIG_JSON, "r");
    if (!file) return;
    JsonDocument doc;
    if (!deserializeJson(doc, file)) {
      fromJson(cfg, doc, false, false);
    }
    file.close();
  }
};
