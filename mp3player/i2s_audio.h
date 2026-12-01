/**
 * @file i2s_audio.h
 * Project: ESP32-MP3-PLAYER
 * @brief ESP-IDF I2S standard TX audio driver and stereo peak metering for NS4168 / AW88298 / ES8388.
 *
 * Dependencies: Arduino.h, driver/i2s_std.h, M5Unified.h, board_config.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added CoreS3/Core2 I2S TX driver, live stereo peak metering, and clean DMA clear.
 */
#pragma once
#include <Arduino.h>
#if HAS_I2S_AUDIO
#include <driver/i2s_std.h>
#include <M5Unified.h>

static i2s_chan_handle_t i2sTxChan = nullptr;
volatile uint16_t audioPeakL = 0;
volatile uint16_t audioPeakR = 0;

/**
 * @brief I2s set amp enabled.
 * @param en Parameter for i2sSetAmpEnabled.
 */
inline void i2sSetAmpEnabled(bool en) {
  // Core2 AWS: NS4168 speaker amp via AXP PMIC SPK_EN; CoreS3: AW88298 via M5.Speaker/PMIC
#if HAS_BATTERY_PMIC
  M5.Power.setExtOutput(en);
#endif
  (void)en;
}

/**
 * @brief Init i2s audio.
 * @return Result from initI2sAudio.
 */
inline bool initI2sAudio() {
  if (i2sTxChan) {
    i2sOutputReady = true;
    return true;
  }

  es8388ProbeAndInit();

  i2s_chan_config_t chanCfg = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  chanCfg.dma_desc_num = 6;
  chanCfg.dma_frame_num = 256;
  esp_err_t err = i2s_new_channel(&chanCfg, &i2sTxChan, nullptr);
  if (err != ESP_OK || !i2sTxChan) {
    Serial.printf("[I2S] i2s_new_channel failed: %d\n", err);
    i2sTxChan = nullptr;
    i2sOutputReady = false;
    return false;
  }

  gpio_num_t mclkPin = es8388Detected ? static_cast<gpio_num_t>(ES8388_MCLK_PIN) : I2S_GPIO_UNUSED;
  gpio_num_t bclkPin = static_cast<gpio_num_t>(es8388Detected ? ES8388_BCLK_PIN : I2S_BCLK_PIN);
  gpio_num_t lrckPin = static_cast<gpio_num_t>(es8388Detected ? ES8388_LRCK_PIN : I2S_LRCK_PIN);
  gpio_num_t doutPin = static_cast<gpio_num_t>(es8388Detected ? ES8388_DOUT_PIN : I2S_DOUT_PIN);

  i2s_std_config_t stdCfg = {
    .clk_cfg  = I2S_STD_CLK_DEFAULT_CONFIG(44100),
    .slot_cfg = I2S_STD_MSB_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO),
    .gpio_cfg = {
      .mclk = mclkPin,
      .bclk = bclkPin,
      .ws   = lrckPin,
      .dout = doutPin,
      .din  = I2S_GPIO_UNUSED,
      .invert_flags = {
        .mclk_inv = false,
        .bclk_inv = false,
        .ws_inv   = false
      }
    }
  };

  err = i2s_channel_init_std_mode(i2sTxChan, &stdCfg);
  if (err != ESP_OK) {
    Serial.printf("[I2S] i2s_channel_init_std_mode failed: %d\n", err);
    i2s_del_channel(i2sTxChan);
    i2sTxChan = nullptr;
    i2sOutputReady = false;
    return false;
  }

  err = i2s_channel_enable(i2sTxChan);
  if (err != ESP_OK) {
    Serial.printf("[I2S] i2s_channel_enable failed: %d\n", err);
    i2s_del_channel(i2sTxChan);
    i2sTxChan = nullptr;
    i2sOutputReady = false;
    return false;
  }

  if (es8388Detected) {
    es8388SetVolume(currentVolume);
    es8388SetMute(isMuted);
    Serial.printf("[I2S] Initialized ES8388 44.1kHz stereo TX (MCLK=%d, BCLK=%d, LRCK=%d, DOUT=%d)\n",
                  ES8388_MCLK_PIN, ES8388_BCLK_PIN, ES8388_LRCK_PIN, ES8388_DOUT_PIN);
  } else {
    i2sSetAmpEnabled(true);
    Serial.printf("[I2S] Initialized 44.1kHz stereo TX (BCLK=%d, LRCK=%d, DOUT=%d)\n",
                  I2S_BCLK_PIN, I2S_LRCK_PIN, I2S_DOUT_PIN);
  }
  i2sOutputReady = true;
  return true;
}

/**
 * @brief Deinit i2s audio.
 */
inline void deinitI2sAudio() {
  i2sOutputReady = false;
  if (es8388Detected) {
    es8388SetMute(true);
  }
  i2sSetAmpEnabled(false);
  if (i2sTxChan) {
    i2s_channel_disable(i2sTxChan);
    i2s_del_channel(i2sTxChan);
    i2sTxChan = nullptr;
  }
}

/**
 * @brief I2s write pcm.
 * @param data Parameter for i2sWritePcm.
 * @param len Parameter for i2sWritePcm.
 */
inline void i2sWritePcm(const uint8_t* data, size_t len) {
  if (!i2sOutputReady || !i2sTxChan || !data || len == 0) return;
  size_t written = 0;
  i2s_channel_write(i2sTxChan, data, len, &written, pdMS_TO_TICKS(50));
}

/**
 * @brief I2s clear dma.
 */
inline void i2sClearDma() {
  if (!i2sOutputReady || !i2sTxChan) return;
  static const uint8_t zeros[256] = {0};
  size_t written = 0;
  i2s_channel_write(i2sTxChan, zeros, sizeof(zeros), &written, pdMS_TO_TICKS(20));
}

/**
 * @brief Apply audio output config.
 */
inline void applyAudioOutputConfig() {
  if (config.audio_output == "i2s" || config.audio_output == "es8388" || config.audio_output == "auto") {
    initI2sAudio();
  } else {
    deinitI2sAudio();
  }
}
#else
volatile uint16_t audioPeakL = 0;
volatile uint16_t audioPeakR = 0;
/**
 * @brief I2s set amp enabled.
 * @param en Parameter for i2sSetAmpEnabled.
 */
inline void i2sSetAmpEnabled(bool en) { (void)en; }
/**
 * @brief Init i2s audio.
 * @return Result from initI2sAudio.
 */
inline bool initI2sAudio() { return false; }
/**
 * @brief Deinit i2s audio.
 */
inline void deinitI2sAudio() {}
/**
 * @brief I2s write pcm.
 * @param data Parameter for i2sWritePcm.
 * @param len Parameter for i2sWritePcm.
 */
inline void i2sWritePcm(const uint8_t* data, size_t len) { (void)data; (void)len; }
/**
 * @brief I2s clear dma.
 */
inline void i2sClearDma() {}
/**
 * @brief Apply audio output config.
 */
inline void applyAudioOutputConfig() {}
#endif
