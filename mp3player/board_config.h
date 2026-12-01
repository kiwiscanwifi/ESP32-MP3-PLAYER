/**
 * @file board_config.h
 * Project: MP3-M5Stack-Core2-AWS
 * @brief Board profile selector, firmware version constants, audio/FS thresholds, and RGB presets.
 *
 * Dependencies: Arduino.h and one of boards/board_core2_aws.h, board_cores3.h, board_atom_lite.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/MP3-M5Stack-Core2-AWS
 * Date: 2026-12-01 | License: MIT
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
