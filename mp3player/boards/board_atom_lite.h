/**
 * @file board_atom_lite.h
 * Project: ESP32-MP3-PLAYER
 * @brief Hardware pinout and capability profile for M5Stack ATOM Lite (ESP32-PICO-D4).
 *
 * Dependencies: ESP32-PICO-D4, single SK6812 NeoPixel on GPIO 27, physical button on GPIO 39.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added M5Stack ATOM Lite pinout and single-LED capability profile.
 */
#pragma once
#include <stdint.h>

#define HW_BOARD_ID           "m5stack_atom_lite"
#define HW_BOARD_NAME         "M5Stack Atom Lite"
#define HW_BOARD_MCU          "esp32"
#define HW_DEFAULT_OUTPUT     "bt_a2dp"

// Hardware Capability Flags (preprocessor-evaluated in #if directives)
#define HAS_DISPLAY           0
#define DISPLAY_WIDTH         0
#define DISPLAY_HEIGHT        0
#define HAS_TOUCH             0
#define HAS_BEZEL_BUTTONS     0
#define HAS_CLASSIC_BT_A2DP   1
#define HAS_BLE_GAMEPAD       1
#define HAS_I2S_AUDIO         0
#define HAS_ES8388_CODEC      0
#define HAS_SD_CARD           0
#define HAS_ETHERNET_W5500    0
#define HAS_SIDE_LEDS         1
#define LED_COUNT             1   // Single NeoPixel on GPIO 27
#define HAS_BATTERY_PMIC      0
#define HAS_RTC               0
#define HAS_ASR_VOICE         0
#define HAS_PSRAM_SUPPORT     0
#define BTN_PIN               39

// M5Stack Atom Lite Hardware Pins
static constexpr int8_t   SPI_SCK_PIN      = -1;
static constexpr int8_t   SPI_MOSI_PIN     = -1;
static constexpr int8_t   SPI_MISO_PIN     = -1;
static constexpr int8_t   SD_CS_PIN        = -1;
static constexpr int8_t   LCD_CS_PIN       = -1;
static constexpr int8_t   LCD_DC_PIN       = -1;
static constexpr int8_t   ETH_CS_PIN       = -1;
static constexpr int8_t   ETH_INT_PIN      = -1;
static constexpr int8_t   ETH_RST_PIN      = -1;
static constexpr int8_t   I2S_BCLK_PIN     = -1;
static constexpr int8_t   I2S_LRCK_PIN     = -1;
static constexpr int8_t   I2S_DOUT_PIN     = -1;
static constexpr int8_t   LED_PIN          = 27;

// Unused ES8388 / ASR placeholders
static constexpr int8_t   ES8388_MCLK_PIN  = -1;
static constexpr int8_t   ES8388_BCLK_PIN  = -1;
static constexpr int8_t   ES8388_LRCK_PIN  = -1;
static constexpr int8_t   ES8388_DOUT_PIN  = -1;
static constexpr int8_t   ES8388_DIN_PIN   = -1;
static constexpr uint8_t  ES8388_I2C_ADDR  = 0x10;
static constexpr uint8_t  ES8388_MCU_ADDR  = 0x33;
static constexpr int8_t   ASR_RX_PIN       = -1;
static constexpr int8_t   ASR_TX_PIN       = -1;
static constexpr uint32_t ASR_BAUD         = 115200;
