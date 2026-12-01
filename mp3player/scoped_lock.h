/**
 * @file scoped_lock.h
 * Project: ESP32-MP3-PLAYER
 * @brief RAII FreeRTOS mutex guard preventing leaked locks on early returns.
 *
 * Dependencies: FreeRTOS semaphore API (<freertos/FreeRTOS.h>, <freertos/semphr.h>).
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Encapsulated _mtx/_locked as private class members with RAII unlock/relock support.
 */
#pragma once
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

/**
 * @brief RAII wrapper around a FreeRTOS SemaphoreHandle_t mutex.
 */
class ScopedLock {
public:
  /**
   * @brief Acquire the mutex on construction.
   * @param mtx FreeRTOS mutex handle (nullable).
   * @param timeout Maximum ticks to wait for acquisition.
   */
  explicit ScopedLock(SemaphoreHandle_t mtx, TickType_t timeout = portMAX_DELAY)
      : _mtx(mtx), _locked(false) {
    if (_mtx) {
      _locked = (xSemaphoreTake(_mtx, timeout) == pdTRUE);
    }
  }

  /**
   * @brief Automatically release the mutex on destruction if still held.
   */
  ~ScopedLock() {
    if (_mtx && _locked) {
      xSemaphoreGive(_mtx);
    }
  }

  /**
   * @brief Manually release the mutex before scope exit.
   */
  void unlock() {
    if (_mtx && _locked) {
      xSemaphoreGive(_mtx);
      _locked = false;
    }
  }

  /**
   * @brief Re-acquire a previously unlocked mutex.
   * @param timeout Maximum ticks to wait for acquisition.
   */
  void relock(TickType_t timeout = portMAX_DELAY) {
    if (_mtx && !_locked) {
      _locked = (xSemaphoreTake(_mtx, timeout) == pdTRUE);
    }
  }

  /**
   * @brief Check whether this guard currently holds the mutex.
   * @return True if locked by this instance, false otherwise.
   */
  bool ownsLock() const { return _locked; }

  ScopedLock(const ScopedLock&) = delete;
  ScopedLock& operator=(const ScopedLock&) = delete;

private:
  SemaphoreHandle_t _mtx;
  bool _locked;
};
