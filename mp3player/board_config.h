/**
 * @file board_config.h
 * Project: ESP32-MP3-PLAYER
 * @brief Board profile selector, firmware version constants, audio/FS thresholds, and RGB presets.
 *
 * Dependencies: Arduino.h and one of boards/board_core2_aws.h, board_cores3.h, board_atom_lite.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Multi-board auto-selection (Core2 AWS, CoreS3, ATOM Lite) and uint32_t timing constants.
 */
#pragma once
#include <Arduino.h>

// Auto-select board profile based on explicit override or Arduino/PlatformIO board macro
#if defined(TARGET_BOARD_CORES3) || defined(ARDUINO_M5STACK_CORES3) || defined(CONFIG_IDF_TARGET_ESP32S3)
  #include "boards/board_cores3.h"
#elif defined(TARGET_BOARD_ATOM_LITE) || defined(ARDUINO_M5STACK_ATOM)
  #include "boards/board_atom_lite.h"
#else
  #include "boards/board_core2_aws.h"
#endif

// Firmware & GUI Versioning
static constexpr const char* FW_VERSION      = "2.1";
static constexpr const char* GUI_VERSION     = "261127";
static constexpr const char* UNIFIED_VERSION = "2.1.261127";

// Audio Buffers, Task Stack & Storage Safety Thresholds
static constexpr size_t   MP3_IN_BUF_SIZE         = 3584;
static constexpr size_t   PCM_RING_SIZE           = 12288;
static constexpr size_t   MIN_FS_MARGIN           = 8192;
static constexpr uint32_t HTTPS_MIN_HEAP          = 28000;
static constexpr uint32_t AUDIO_TASK_STACK_SIZE   = 7168;

// Bluetooth & ASR Timing Constants
static constexpr uint32_t BT_DIRECT_CONNECT_TIMEOUT_MS = 4500;
static constexpr uint32_t BT_CONNECT_TIMEOUT_MS        = 8000;
static constexpr uint32_t BT_SCAN_DURATION_MS          = 6500;
static constexpr uint32_t ASR_DEBOUNCE_MS              = 350;

// Default Fallback Network, NTP & AP Setup Values
#define NET_DEFAULT_NTP_STR "192.168.0.1"
namespace NetDefaults {
  static constexpr const char* WIFI_STATIC_IP = "192.168.0.68";
  static constexpr const char* ETH_STATIC_IP  = "192.168.0.69";
  static constexpr const char* GATEWAY        = "192.168.0.1";
  static constexpr const char* SUBNET         = "255.255.255.0";
  static constexpr const char* DNS_SERVER     = "192.168.0.1";
  static constexpr const char* NTP_SERVER     = NET_DEFAULT_NTP_STR;
  static constexpr const char* AP_SETUP_SSID  = "ATOM-MP3-Setup";
  static constexpr const char* AP_SETUP_IP    = "192.168.4.1";
}

/**
 * @brief 24-bit RGB LED color representation with equality operators.
 */
struct RgbColor {
  uint8_t r;
  uint8_t g;
  uint8_t b;
  bool operator==(const RgbColor& o) const { return r == o.r && g == o.g && b == o.b; }
  bool operator!=(const RgbColor& o) const { return !(*this == o); }
};

static const RgbColor LED_BLACK   = {0, 0, 0};
static const RgbColor LED_BLUE    = {0, 0, 255};
static const RgbColor LED_RED     = {255, 0, 0};
static const RgbColor LED_GREEN   = {0, 255, 0};
static const RgbColor LED_YELLOW  = {255, 255, 0};
static const RgbColor LED_ORANGE  = {255, 165, 0};
static const RgbColor LED_CYAN    = {0, 255, 255};
static const RgbColor LED_PURPLE  = {128, 0, 128};
static const RgbColor LED_MAGENTA = {255, 0, 255};
static const RgbColor LED_WHITE   = {255, 255, 255};

/**
 * @brief Format a 6-byte hardware MAC / Bluetooth Device Address as uppercase colon-separated hex.
 * @param mac 6-byte MAC address buffer (Wi-Fi, Ethernet, BLE, or Classic BT BDA).
 * @return Colon-separated uppercase hex string (e.g. "AA:BB:CC:DD:EE:FF").
 */
inline String formatMacAddress(const uint8_t mac[6]) {
  char buf[18];
  snprintf(buf, sizeof(buf), "%02X:%02X:%02X:%02X:%02X:%02X",
           mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  return String(buf);
}

/**
 * @brief Parse a colon-separated hex MAC / BDA string into a 6-byte buffer.
 * @param str Colon-separated MAC address string ("AA:BB:CC:DD:EE:FF").
 * @param out Destination 6-byte array.
 * @return True if str is valid 17-char hex MAC and all 6 octets parsed, false otherwise.
 */
inline bool parseMacAddress(const String& str, uint8_t out[6]) {
  if (str.length() != 17) return false;
  unsigned int b[6];
  if (sscanf(str.c_str(), "%2x:%2x:%2x:%2x:%2x:%2x",
             &b[0], &b[1], &b[2], &b[3], &b[4], &b[5]) != 6) {
    return false;
  }
  for (int i = 0; i < 6; i++) out[i] = static_cast<uint8_t>(b[i]);
  return true;
}
