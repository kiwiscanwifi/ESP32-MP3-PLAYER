/**
 * @file es8388_codec.h
 * Project: ESP32-MP3-PLAYER
 * @brief M5Stack Module Audio (ES8388 I2S DAC + STM32G030F6P6 jack-detect co-MCU) I2C driver.
 *
 * Dependencies: Arduino.h, M5Unified.h, board_config.h (ES8388_I2C_ADDR, ES8388_MCU_ADDR).
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added ES8388 I2C codec init, idempotent volume/mute sync, and STM32 jack-detect polling.
 */
#pragma once
#include <Arduino.h>
#if HAS_ES8388_CODEC
#include <M5Unified.h>

/**
 * @brief Diag log.
 * @param category Parameter for diagLog.
 * @param level Parameter for diagLog.
 * @param msg Parameter for diagLog.
 */
void diagLog(const char* category, const char* level, const char* msg);

static bool es8388Probed = false;
static int es8388LastVolReg = -1;
static int es8388LastMuteState = -1;
static uint32_t es8388LastJackPollMs = 0;

/** @brief Write a single 8-bit register to the ES8388 codec over internal I2C. */
inline bool es8388WriteReg(uint8_t reg, uint8_t val) {
  return M5.In_I2C.writeRegister8(ES8388_I2C_ADDR, reg, val, 100000);
}

/**
 * @brief Es8388 set volume.
 * @param volPct Parameter for es8388SetVolume.
 */
inline void es8388SetVolume(int volPct) {
  if (!es8388Detected) return;
  int clamped = constrain(volPct, 0, 100);
  // ES8388 LOUT1/ROUT1/LOUT2/ROUT2 analog gain: 0x00 (-45dB) .. 0x21 (+4.5dB)
  uint8_t regVal = static_cast<uint8_t>((clamped * 33) / 100);
  if (static_cast<int>(regVal) == es8388LastVolReg) return;
  es8388LastVolReg = static_cast<int>(regVal);
  es8388WriteReg(0x2E, regVal); // LOUT1VOL
  es8388WriteReg(0x2F, regVal); // ROUT1VOL
  es8388WriteReg(0x30, regVal); // LOUT2VOL
  es8388WriteReg(0x31, regVal); // ROUT2VOL
}

/**
 * @brief Es8388 set mute.
 * @param muted Parameter for es8388SetMute.
 */
inline void es8388SetMute(bool muted) {
  if (!es8388Detected) return;
  int m = muted ? 1 : 0;
  if (m == es8388LastMuteState) return;
  es8388LastMuteState = m;
  // Reg 0x19 (DACControl3): bit2 = DACMUTE
  es8388WriteReg(0x19, muted ? 0x04 : 0x00);
}

/**
 * @brief Es8388 probe and init.
 * @return Result from es8388ProbeAndInit.
 */
inline bool es8388ProbeAndInit() {
  if (es8388Probed) return es8388Detected;
  es8388Probed = true;

  if (!M5.In_I2C.scanID(ES8388_I2C_ADDR, 100000)) {
    es8388Detected = false;
    Serial.print("[ES8388] Not detected on I2C 0x10. In_I2C devices:");
    int found = 0;
    for (uint8_t addr = 0x08; addr < 0x78; addr++) {
      if (M5.In_I2C.scanID(addr, 100000)) {
        Serial.printf(" 0x%02X", addr);
        found++;
      }
    }
    if (found == 0) Serial.print(" (none)");
    Serial.println();
    return false;
  }

  es8388McuDetected = M5.In_I2C.scanID(ES8388_MCU_ADDR, 100000);
  if (es8388McuDetected) {
    uint8_t jackReg = M5.In_I2C.readRegister8(ES8388_MCU_ADDR, 0x00, 100000);
    es8388HpInserted = (jackReg & 0x01) != 0;
  }

  // Initialize ES8388 DAC for 44.1 kHz 16-bit I2S Slave output to LOUT1/ROUT1 + LOUT2/ROUT2
  es8388WriteReg(0x00, 0x12); // ChipControl1
  es8388WriteReg(0x01, 0x50); // ChipControl2
  es8388WriteReg(0x02, 0xF3); // ChipPower: reset state
  delay(5);
  es8388WriteReg(0x02, 0x00); // ChipPower: power up
  es8388WriteReg(0x08, 0x00); // MasterMode: I2S Slave
  es8388WriteReg(0x04, 0x3C); // DACPower: enable LOUT1/ROUT1/LOUT2/ROUT2
  es8388WriteReg(0x17, 0x18); // DACControl1: 16-bit I2S
  es8388WriteReg(0x18, 0x02); // DACControl2: MCLK/LRCK = 256
  es8388WriteReg(0x1A, 0x00); // LDACVOL: 0 dB
  es8388WriteReg(0x1B, 0x00); // RDACVOL: 0 dB
  es8388WriteReg(0x27, 0xB8); // DACControl17: LDAC -> LMIX
  es8388WriteReg(0x2A, 0xB8); // DACControl20: RDAC -> RMIX

  es8388Detected = true;
  es8388LastVolReg = -1;
  es8388LastMuteState = -1;
  es8388SetVolume(currentVolume);
  es8388SetMute(isMuted);

  Serial.printf("[ES8388] Detected on I2C 0x10 (MCU 0x33=%d, hp=%d)\n",
                es8388McuDetected ? 1 : 0, es8388HpInserted ? 1 : 0);
  diagLog("hardware", "INFO", "ES8388 audio codec detected on I2C 0x10");
  return true;
}

/** @brief Poll the STM32 jack-detect co-MCU every 2 seconds for headphone insertion changes. */
inline void es8388PollJackDetect() {
  if (!es8388Detected || !es8388McuDetected) return;
  uint32_t now = millis();
  if (now - es8388LastJackPollMs < 2000UL) return;
  es8388LastJackPollMs = now;
  uint8_t val = M5.In_I2C.readRegister8(ES8388_MCU_ADDR, 0x00, 100000);
  es8388HpInserted = (val & 0x01) != 0;
}
#else
/**
 * @brief Es8388 set volume.
 * @param volPct Parameter for es8388SetVolume.
 */
inline void es8388SetVolume(int volPct) { (void)volPct; }
/**
 * @brief Es8388 set mute.
 * @param muted Parameter for es8388SetMute.
 */
inline void es8388SetMute(bool muted) { (void)muted; }
/**
 * @brief Es8388 probe and init.
 * @return Result from es8388ProbeAndInit.
 */
inline bool es8388ProbeAndInit() { return false; }
/**
 * @brief Es8388 poll jack detect.
 */
inline void es8388PollJackDetect() {}
#endif
