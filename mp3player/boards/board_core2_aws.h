/**
 * @file board_core2_aws.h
 * Project: ESP32-MP3-PLAYER
 * @brief Hardware pinout and capability profile for M5Stack Core2 AWS v1.3.
 *
 * Dependencies: ESP32-D0WDQ6-V3, ILI9342C LCD, FT6336U Touch, NS4168 I2S,
 * optional W5500 LAN Base (CS=33, INT=35), ES8388 Module Audio (0x10/0x33),
 * CI1302 ASR (Port C UART RX=13, TX=14), and 10x SK6812 side LEDs (GPIO 25).
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Converted numeric pin/I2C/baud macros to static constexpr constants.
 */
#pragma once
#include <stdint.h>

#define HW_BOARD_ID           "m5stack_core2_aws"
#define HW_BOARD_NAME         "M5Stack Core2 AWS"
#define HW_BOARD_MCU          "esp32"
#define HW_DEFAULT_OUTPUT     "bt_a2dp"

// Hardware Capability Flags (preprocessor-evaluated in #if directives)
#define HAS_DISPLAY           1
#define DISPLAY_WIDTH         320
#define DISPLAY_HEIGHT        240
#define HAS_TOUCH             1
#define HAS_BEZEL_BUTTONS     3
#define HAS_CLASSIC_BT_A2DP   1
#define HAS_BLE_GAMEPAD       1
#define HAS_I2S_AUDIO         1
#define HAS_ES8388_CODEC      1
#define HAS_SD_CARD           1
#define HAS_ETHERNET_W5500    1
#define HAS_SIDE_LEDS         1
#define LED_COUNT             10
#define HAS_BATTERY_PMIC      1
#define HAS_RTC               1
#define HAS_ASR_VOICE         1
#define HAS_PSRAM_SUPPORT     1
#define BTN_PIN               39

// M5Stack Core2 AWS v1.3 + W5500 LAN Base Hardware Pins
static constexpr int8_t   SPI_SCK_PIN      = 18;
static constexpr int8_t   SPI_MOSI_PIN     = 23;
static constexpr int8_t   SPI_MISO_PIN     = 38;
static constexpr int8_t   SD_CS_PIN        = 4;
static constexpr int8_t   LCD_CS_PIN       = 5;
static constexpr int8_t   LCD_DC_PIN       = 15;
static constexpr int8_t   ETH_CS_PIN       = 33;
static constexpr int8_t   ETH_INT_PIN      = 35;
static constexpr int8_t   ETH_RST_PIN      = -1;
static constexpr int8_t   I2S_BCLK_PIN     = 12;
static constexpr int8_t   I2S_LRCK_PIN     = 0;
static constexpr int8_t   I2S_DOUT_PIN     = 2;
static constexpr int8_t   LED_PIN          = 25;

// M5Stack Module Audio (ES8388 Codec + STM32 Jack-Detect Co-MCU, Core2 M5-Bus Config A)
static constexpr int8_t   ES8388_MCLK_PIN  = 0;
static constexpr int8_t   ES8388_BCLK_PIN  = 19;
static constexpr int8_t   ES8388_LRCK_PIN  = 27;
static constexpr int8_t   ES8388_DOUT_PIN  = 2;
static constexpr int8_t   ES8388_DIN_PIN   = 34;
static constexpr uint8_t  ES8388_I2C_ADDR  = 0x10;
static constexpr uint8_t  ES8388_MCU_ADDR  = 0x33;

// M5Stack Unit/Module ASR (CI1302 Offline Voice Recognition, Core2 Port C)
static constexpr int8_t   ASR_RX_PIN       = 13;
static constexpr int8_t   ASR_TX_PIN       = 14;
static constexpr uint32_t ASR_BAUD         = 115200;
