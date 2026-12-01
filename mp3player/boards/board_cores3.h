/**
 * @file board_cores3.h
 * Project: ESP32-MP3-PLAYER
 * @brief Hardware pinout and capability profile for M5Stack CoreS3 (ESP32-S3).
 *
 * Dependencies: ESP32-S3, AW88298 I2S Amp, AXP2101 PMIC, BM8563 RTC,
 * MicroSD (CS=4), optional W5500 LAN Module 13.2 (CS=1, INT=10), CI1302 ASR (Port C).
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added M5Stack CoreS3 (ESP32-S3) pinout and BLE-only capability flags.
 */
#pragma once
#include <stdint.h>

#define HW_BOARD_ID           "m5stack_cores3"
#define HW_BOARD_NAME         "M5Stack CoreS3"
#define HW_BOARD_MCU          "esp32s3"
#define HW_DEFAULT_OUTPUT     "i2s"

// Hardware Capability Flags (preprocessor-evaluated in #if directives)
#define HAS_DISPLAY           1
#define DISPLAY_WIDTH         320
#define DISPLAY_HEIGHT        240
#define HAS_TOUCH             1
#define HAS_BEZEL_BUTTONS     0   // CoreS3 has no capacitive A/B/C bezel buttons
#define HAS_CLASSIC_BT_A2DP   0   // ESP32-S3 has BLE 5.0 only (no Classic BT A2DP)
#if defined(CONFIG_BT_BLUEDROID_ENABLED)
#define HAS_BLE_GAMEPAD       1
#else
#define HAS_BLE_GAMEPAD       0
#endif
#define HAS_I2S_AUDIO         1   // Built-in AW88298 I2S Amp
#define HAS_ES8388_CODEC      0
#define HAS_SD_CARD           1   // SPI SCK=36, MOSI=37, MISO=35, CS=4
#define HAS_ETHERNET_W5500    1   // LAN Module 13.2
#define HAS_SIDE_LEDS         0
#define LED_COUNT             0
#define HAS_BATTERY_PMIC      1   // AXP2101
#define HAS_RTC               1   // BM8563
#define HAS_ASR_VOICE         1   // Port C UART (RX=18, TX=17)
#define HAS_PSRAM_SUPPORT     1   // 8 MB OPI PSRAM
#define BTN_PIN               -1

// M5Stack CoreS3 Hardware Pins
static constexpr int8_t   SPI_SCK_PIN      = 36;
static constexpr int8_t   SPI_MOSI_PIN     = 37;
static constexpr int8_t   SPI_MISO_PIN     = 35;
static constexpr int8_t   SD_CS_PIN        = 4;
static constexpr int8_t   LCD_CS_PIN       = 3;
static constexpr int8_t   LCD_DC_PIN       = 35;
static constexpr int8_t   ETH_CS_PIN       = 1;
static constexpr int8_t   ETH_INT_PIN      = 10;
static constexpr int8_t   ETH_RST_PIN      = -1;
static constexpr int8_t   I2S_BCLK_PIN     = 34;
static constexpr int8_t   I2S_LRCK_PIN     = 33;
static constexpr int8_t   I2S_DOUT_PIN     = 13;
static constexpr int8_t   LED_PIN          = -1;

// Unused ES8388 placeholders (HAS_ES8388_CODEC == 0)
static constexpr int8_t   ES8388_MCLK_PIN  = -1;
static constexpr int8_t   ES8388_BCLK_PIN  = -1;
static constexpr int8_t   ES8388_LRCK_PIN  = -1;
static constexpr int8_t   ES8388_DOUT_PIN  = -1;
static constexpr int8_t   ES8388_DIN_PIN   = -1;
static constexpr uint8_t  ES8388_I2C_ADDR  = 0x10;
static constexpr uint8_t  ES8388_MCU_ADDR  = 0x33;

// M5Stack Unit/Module ASR (CoreS3 Port C UART)
static constexpr int8_t   ASR_RX_PIN       = 18;
static constexpr int8_t   ASR_TX_PIN       = 17;
static constexpr uint32_t ASR_BAUD         = 115200;
