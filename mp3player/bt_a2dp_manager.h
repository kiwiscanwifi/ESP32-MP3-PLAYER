/**
 * @file bt_a2dp_manager.h
 * Project: ESP32-MP3-PLAYER
 * @brief Classic Bluetooth A2DP Source, AVRCP, GAP inquiry/bonding, and non-blocking reconnect state machine.
 *
 * Dependencies: Arduino.h, esp_bt.h, esp_a2dp_api.h, esp_avrc_api.h, esp_gap_bt_api.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added Classic BT A2DP/AVRCP/GAP state machine, BDA cache, and BLE-only #else stubs.
 */
#pragma once
#include <Arduino.h>

// Never nest btMutex and audioMutex
/**
 * @brief Lookup speaker bda safe.
 * @param name Parameter for lookupSpeakerBdaSafe.
 * @param outBda[6 Parameter for lookupSpeakerBdaSafe.
 * @return Result from lookupSpeakerBdaSafe.
 */
bool lookupSpeakerBdaSafe(const String& name, uint8_t outBda[6]) {
  if (name.length() == 0) return false;
  if (btMutex && xSemaphoreTake(btMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    for (const auto& d : btDiscovered) {
      if (d.hasBda && d.name.equalsIgnoreCase(name)) {
        memcpy(outBda, d.bda, 6);
        xSemaphoreGive(btMutex);
        return true;
      }
    }
    xSemaphoreGive(btMutex);
  }
  String savedStr = "";
  if (audioMutex && xSemaphoreTake(audioMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    for (const auto& kv : config.bt_bdas) {
      if (kv.first.equalsIgnoreCase(name)) {
        savedStr = kv.second;
        break;
      }
    }
    xSemaphoreGive(audioMutex);
  }
  return savedStr.length() == 17 && parseMacAddress(savedStr, outBda);
}

/**
 * @brief Append bt discovered safe.
 * @param name Parameter for appendBtDiscoveredSafe.
 * @param bda Parameter for appendBtDiscoveredSafe.
 * @param rssi Parameter for appendBtDiscoveredSafe.
 */
void appendBtDiscoveredSafe(const String& name, const uint8_t* bda, int rssi) {
  if (!btMutex) return;
  if (xSemaphoreTake(btMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    if (isBtScanning) {
      bool exists = false;
      for (auto& d : btDiscovered) {
        if (d.name == name) {
          d.rssi = rssi;
          if (bda) {
            memcpy(d.bda, bda, 6);
            d.hasBda = true;
          }
          exists = true;
          break;
        }
      }
      if (!exists) {
        BtDiscoveredDevice dev;
        dev.name = name;
        dev.rssi = rssi;
        if (bda) {
          memcpy(dev.bda, bda, 6);
          dev.hasBda = true;
        } else {
          memset(dev.bda, 0, 6);
          dev.hasBda = false;
        }
        btDiscovered.push_back(dev);
        Serial.printf("[BT-SCAN] Discovered: %s (rssi: %d)\n", name.c_str(), rssi);
      }
    }
    xSemaphoreGive(btMutex);
  }
}

/**
 * @brief Matches priority speaker safe.
 * @param devName Parameter for matchesPrioritySpeakerSafe.
 * @return Result from matchesPrioritySpeakerSafe.
 */
bool matchesPrioritySpeakerSafe(const String& devName) {
  String explicitTarget = "";
  if (btMutex && xSemaphoreTake(btMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    explicitTarget = btTargetSpeaker;
    xSemaphoreGive(btMutex);
  }

  if (explicitTarget.length() > 0) {
    return devName.equalsIgnoreCase(explicitTarget);
  }

  bool matched = false;
  if (audioMutex && xSemaphoreTake(audioMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
    for (const auto& spk : config.bt_speakers) {
      if (devName.equalsIgnoreCase(spk)) {
        matched = true;
        break;
      }
    }
    xSemaphoreGive(audioMutex);
  }
  return matched;
}

#if HAS_CLASSIC_BT_A2DP
/**
 * @brief Extract gap device name.
 * @param param Parameter for extractGapDeviceName.
 * @param outName Parameter for extractGapDeviceName.
 * @param outRssi Parameter for extractGapDeviceName.
 * @return Result from extractGapDeviceName.
 */
bool extractGapDeviceName(esp_bt_gap_cb_param_t* param, String& outName, int& outRssi) {
  uint8_t* eir = nullptr;
  uint8_t* bdnameProp = nullptr;
  uint8_t bdnamePropLen = 0;
  outRssi = -129;

  for (int i = 0; i < param->disc_res.num_prop; i++) {
    esp_bt_gap_dev_prop_t* p = param->disc_res.prop + i;
    if (p->type == ESP_BT_GAP_DEV_PROP_RSSI) {
      outRssi = *(reinterpret_cast<int8_t*>(p->val));
    } else if (p->type == ESP_BT_GAP_DEV_PROP_EIR) {
      eir = reinterpret_cast<uint8_t*>(p->val);
    } else if (p->type == ESP_BT_GAP_DEV_PROP_BDNAME) {
      bdnameProp = reinterpret_cast<uint8_t*>(p->val);
      bdnamePropLen = p->len;
    }
  }

  char nameBuf[ESP_BT_GAP_MAX_BDNAME_LEN + 1];
  nameBuf[0] = '\0';

  if (eir) {
    uint8_t eirLen = 0;
    uint8_t* rmt = esp_bt_gap_resolve_eir_data(eir, ESP_BT_EIR_TYPE_CMPL_LOCAL_NAME, &eirLen);
    if (!rmt) {
      rmt = esp_bt_gap_resolve_eir_data(eir, ESP_BT_EIR_TYPE_SHORT_LOCAL_NAME, &eirLen);
    }
    if (rmt && eirLen > 0) {
      uint8_t n = (eirLen > ESP_BT_GAP_MAX_BDNAME_LEN) ? ESP_BT_GAP_MAX_BDNAME_LEN : eirLen;
      memcpy(nameBuf, rmt, n);
      nameBuf[n] = '\0';
    }
  }

  if (nameBuf[0] == '\0' && bdnameProp && bdnamePropLen > 0) {
    uint8_t n = (bdnamePropLen > ESP_BT_GAP_MAX_BDNAME_LEN) ? ESP_BT_GAP_MAX_BDNAME_LEN : bdnamePropLen;
    memcpy(nameBuf, bdnameProp, n);
    nameBuf[n] = '\0';
  }

  outName = String(nameBuf);
  outName.trim();
  return outName.length() > 0;
}

/**
 * @brief Bt gap callback.
 * @param event Parameter for btGapCallback.
 * @param param Parameter for btGapCallback.
 */
void btGapCallback(esp_bt_gap_cb_event_t event, esp_bt_gap_cb_param_t* param) {
  switch (event) {
    case ESP_BT_GAP_DISC_RES_EVT: {
      String devName;
      int rssi = -129;
      if (!extractGapDeviceName(param, devName, rssi)) break;

      bool scanning = false;
      if (btMutex && xSemaphoreTake(btMutex, pdMS_TO_TICKS(20)) == pdTRUE) {
        scanning = isBtScanning;
        xSemaphoreGive(btMutex);
      }

      if (scanning) {
        appendBtDiscoveredSafe(devName, param->disc_res.bda, rssi);
      } else if (btConnectActive && btConnPhase == BT_PHASE_INQUIRY && !pendingConnectReady) {
        if (matchesPrioritySpeakerSafe(devName)) {
          memcpy(pendingConnectBda, param->disc_res.bda, 6);
          pendingConnectReady = true;
          btConnPhase = BT_PHASE_INQUIRY_CONNECTING;
          Serial.printf("[BT-CONNECT] Inquiry matched '%s' (%s) â€â€ connecting...\n",
                        devName.c_str(), formatMacAddress(pendingConnectBda).c_str());
      #if HAS_CLASSIC_BT_A2DP
    esp_bt_gap_cancel_discovery();
#endif
        }
      }
      break;
    }
    case ESP_BT_GAP_DISC_STATE_CHANGED_EVT: {
      if (param->disc_st_chg.state == ESP_BT_GAP_DISCOVERY_STOPPED) {
        if (pendingConnectReady) {
          pendingConnectReady = false;
          btDiscoveryStoppedMs = millis();
          btConnectReadyToDial = true;
        }
      }
      break;
    }
    case ESP_BT_GAP_ACL_CONN_CMPL_STAT_EVT: {
      Serial.printf("[BT-GAP] ACL conn cmpl: stat=0x%02x handle=%u (%s)\n",
                    static_cast<unsigned>(param->acl_conn_cmpl_stat.stat),
                    static_cast<unsigned>(param->acl_conn_cmpl_stat.handle),
                    formatMacAddress(param->acl_conn_cmpl_stat.bda).c_str());
      break;
    }
    case ESP_BT_GAP_ENC_CHG_EVT: {
      Serial.printf("[BT-GAP] Encryption mode=%u (%s)\n",
                    static_cast<unsigned>(param->enc_chg.enc_mode),
                    formatMacAddress(param->enc_chg.bda).c_str());
      break;
    }
    case ESP_BT_GAP_KEY_NOTIF_EVT: {
      Serial.printf("[BT-GAP] SSP passkey notif=%lu\n",
                    static_cast<unsigned long>(param->key_notif.passkey));
      break;
    }
    case ESP_BT_GAP_KEY_REQ_EVT: {
      Serial.println("[BT-GAP] SSP passkey req -> replying 0");
      esp_bt_gap_ssp_passkey_reply(param->key_req.bda, true, 0);
      break;
    }
    case ESP_BT_GAP_MODE_CHG_EVT: {
      Serial.printf("[BT-GAP] PM mode=%u interval=%u\n",
                    static_cast<unsigned>(param->mode_chg.mode),
                    static_cast<unsigned>(param->mode_chg.interval));
      break;
    }
    case ESP_BT_GAP_REMOVE_BOND_DEV_COMPLETE_EVT: {
      Serial.printf("[BT-GAP] Remove bond status=%d (%s)\n",
                    static_cast<int>(param->remove_bond_dev_cmpl.status),
                    formatMacAddress(param->remove_bond_dev_cmpl.bda).c_str());
      break;
    }
    case ESP_BT_GAP_CFM_REQ_EVT: {
      Serial.printf("[BT-GAP] SSP confirm request (%lu)\n",
                    static_cast<unsigned long>(param->cfm_req.num_val));
      esp_bt_gap_ssp_confirm_reply(param->cfm_req.bda, true);
      break;
    }
    case ESP_BT_GAP_PIN_REQ_EVT: {
      esp_bt_pin_code_t pinCode = {'0', '0', '0', '0'};
      esp_bt_gap_pin_reply(param->pin_req.bda, true, 4, pinCode);
      break;
    }
    case ESP_BT_GAP_AUTH_CMPL_EVT: {
      Serial.printf("[BT-GAP] Auth %s (stat=0x%02x lk_type=%u name='%s')\n",
                    param->auth_cmpl.stat == ESP_BT_STATUS_SUCCESS ? "OK" : "FAIL",
                    static_cast<unsigned>(param->auth_cmpl.stat),
                    static_cast<unsigned>(param->auth_cmpl.lk_type),
                    reinterpret_cast<const char*>(param->auth_cmpl.device_name));
      if (param->auth_cmpl.stat != ESP_BT_STATUS_SUCCESS) {
        esp_bt_gap_remove_bond_device(param->auth_cmpl.bda);
      }
      break;
    }
    case ESP_BT_GAP_ACL_DISCONN_CMPL_STAT_EVT: {
      Serial.printf("[BT-GAP] ACL disconnected (reason=0x%02x handle=%u %s)\n",
                    static_cast<unsigned>(param->acl_disconn_cmpl_stat.reason),
                    static_cast<unsigned>(param->acl_disconn_cmpl_stat.handle),
                    formatMacAddress(param->acl_disconn_cmpl_stat.bda).c_str());
      isBtConnected = false;
      isBtAudioStarted = false;
      hasConnectedPeerBda = false;
      break;
    }
    default:
      break;
  }
}

/**
 * @brief Bt avrc ct callback.
 * @param event Parameter for btAvrcCtCallback.
 * @param param Parameter for btAvrcCtCallback.
 */
void btAvrcCtCallback(esp_avrc_ct_cb_event_t event, esp_avrc_ct_cb_param_t* param) {
  if (event == ESP_AVRC_CT_CONNECTION_STATE_EVT) {
    Serial.printf("[BT-AVRC] CT conn=%d (%s)\n",
                  param->conn_stat.connected ? 1 : 0,
                  formatMacAddress(param->conn_stat.remote_bda).c_str());
  }
}

/**
 * @brief Bt a2d callback.
 * @param event Parameter for btA2dCallback.
 * @param param Parameter for btA2dCallback.
 */
void btA2dCallback(esp_a2d_cb_event_t event, esp_a2d_cb_param_t* param) {
  switch (event) {
    case ESP_A2D_CONNECTION_STATE_EVT: {
      esp_a2d_connection_state_t st = param->conn_stat.state;
      static const char* kStates[] = {"DISCONNECTED", "CONNECTING", "CONNECTED", "DISCONNECTING"};
      const char* label = (st >= 0 && st <= 3) ? kStates[st] : "UNKNOWN";
      Serial.printf("[BT-A2DP] Conn state: %s (%s disc_rsn=%d mtu=%u)\n",
                    label,
                    formatMacAddress(param->conn_stat.remote_bda).c_str(),
                    static_cast<int>(param->conn_stat.disc_rsn),
                    static_cast<unsigned>(param->conn_stat.audio_mtu));
      if (st == ESP_A2D_CONNECTION_STATE_CONNECTED) {
        memcpy(connectedPeerBda, param->conn_stat.remote_bda, 6);
        hasConnectedPeerBda = true;
        isBtConnected = true;
        btConnFailedEvt = false;
        isBtAudioStarted = false;
        lastMediaCheckMs = millis();
        applyBtCoexState();
        esp_a2d_media_ctrl(ESP_A2D_MEDIA_CTRL_CHECK_SRC_RDY);
      } else if (st == ESP_A2D_CONNECTION_STATE_DISCONNECTED) {
        isBtConnected = false;
        isBtAudioStarted = false;
        hasConnectedPeerBda = false;
        btConnFailedEvt = true;
        applyBtCoexState();
      }
      break;
    }
    case ESP_A2D_AUDIO_CFG_EVT: {
      Serial.printf("[BT-A2DP] Audio cfg codec=%u\n", static_cast<unsigned>(param->audio_cfg.mcc.type));
      break;
    }
    case ESP_A2D_MEDIA_CTRL_ACK_EVT: {
      esp_a2d_media_ctrl_t cmd = param->media_ctrl_stat.cmd;
      esp_a2d_media_ctrl_ack_t status = param->media_ctrl_stat.status;
      Serial.printf("[BT-A2DP] Media ack: cmd=%d status=%d\n", static_cast<int>(cmd), static_cast<int>(status));
      if (cmd == ESP_A2D_MEDIA_CTRL_CHECK_SRC_RDY && status == ESP_A2D_MEDIA_CTRL_ACK_SUCCESS) {
        esp_a2d_media_ctrl(ESP_A2D_MEDIA_CTRL_START);
      }
      break;
    }
    case ESP_A2D_AUDIO_STATE_EVT: {
      esp_a2d_audio_state_t ast = param->audio_stat.state;
      isBtAudioStarted = (ast == ESP_A2D_AUDIO_STATE_STARTED);
      applyBtCoexState();
      Serial.printf("[BT-A2DP] Audio state: %s\n", isBtAudioStarted ? "STARTED" : "SUSPENDED");
      break;
    }
    case ESP_A2D_PROF_STATE_EVT: {
      Serial.printf("[BT-A2DP] Profile init state=%d\n", static_cast<int>(param->a2d_prof_stat.init_state));
      break;
    }
    default:
      break;
  }
}

/**
 * @brief Init bluetooth stack.
 */
void initBluetoothStack() {
  if (btInitialized) return;

  bool wantA2dp = config.bt_a2dp_en;
  bool wantBle  = config.ble_gamepad_en;

  if (!wantA2dp && !wantBle) {
    esp_bt_controller_mem_release(ESP_BT_MODE_BTDM);
    btA2dpActive = false;
    bleActive    = false;
    btInitialized = true;
    Serial.println("[BT] Both Classic A2DP and BLE disabled; BT controller memory released");
    return;
  }

  bt_mode mode = (wantA2dp && wantBle) ? BT_MODE_BTDM : (wantA2dp ? BT_MODE_CLASSIC_BT : BT_MODE_BLE);
  if (!btStartMode(mode)) {
    Serial.printf("[BT] btStartMode(%d) failed!\n", static_cast<int>(mode));
    return;
  }

  esp_bluedroid_config_t bdCfg = BT_BLUEDROID_INIT_CONFIG_DEFAULT();
  esp_err_t err = esp_bluedroid_init_with_cfg(&bdCfg);
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    Serial.printf("[BT] esp_bluedroid_init_with_cfg failed: %d\n", err);
    return;
  }
  err = esp_bluedroid_enable();
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    Serial.printf("[BT] esp_bluedroid_enable failed: %d\n", err);
    return;
  }

  btA2dpActive = wantA2dp;
  bleActive    = wantBle;

  if (wantA2dp) {
    esp_bt_gap_set_device_name(config.application_name.length() > 0 ? config.application_name.c_str() : HW_BOARD_NAME);
    esp_bt_gap_register_callback(btGapCallback);

    esp_bt_sp_param_t paramType = ESP_BT_SP_IOCAP_MODE;
    esp_bt_io_cap_t iocap = ESP_BT_IO_CAP_NONE;
    esp_bt_gap_set_security_param(paramType, &iocap, sizeof(uint8_t));

    esp_bt_pin_code_t defaultPin = {'0', '0', '0', '0'};
    esp_bt_gap_set_pin(ESP_BT_PIN_TYPE_VARIABLE, 0, defaultPin);

    esp_avrc_ct_init();
    esp_avrc_ct_register_callback(btAvrcCtCallback);

    esp_a2d_register_callback(btA2dCallback);
    esp_a2d_source_register_data_callback(a2dpDataCallback);
    esp_a2d_source_init();
    esp_bt_gap_set_page_timeout(0x3000);
    esp_bt_gap_set_scan_mode(ESP_BT_CONNECTABLE, ESP_BT_NON_DISCOVERABLE);

    int bondNum = esp_bt_gap_get_bond_device_num();
    Serial.printf("[BT] Bonded devices in NVS: %d\n", bondNum);
    if (bondNum > 0) {
      int count = min(bondNum, 8);
      esp_bd_addr_t bonds[8];
      if (esp_bt_gap_get_bond_device_list(&count, bonds) == ESP_OK) {
        for (int i = 0; i < count; i++) {
          Serial.printf("[BT]   Bond[%d]: %s\n", i, formatMacAddress(bonds[i]).c_str());
        }
      }
    }
  }

  Serial.printf("[BT] Initialized (A2DP=%d, BLE=%d)\n", btA2dpActive ? 1 : 0, bleActive ? 1 : 0);
  btInitialized = true;
}

/**
 * @brief Start direct or inquiry step.
 */
void startDirectOrInquiryStep() {
  esp_bt_gap_cancel_discovery();
  pendingConnectReady = false;
  btConnectReadyToDial = false;
  btConnFailedEvt = false;
  btConnectAttemptStartMs = millis();

  if (btHasDirectBda) {
    btConnPhase = BT_PHASE_DIRECT_PAGE;
    memcpy(lastDialedBda, btDirectBda, 6);
    esp_coex_preference_set(ESP_COEX_PREFER_BT);
    esp_err_t err = esp_a2d_source_connect(btDirectBda);
    Serial.printf("[BT-CONNECT] Direct BDA connect (%s) returned %d\n",
                  formatMacAddress(btDirectBda).c_str(), err);
    if (err != ESP_OK) {
      esp_coex_preference_set(ESP_COEX_PREFER_BALANCE);
      btConnPhase = BT_PHASE_INQUIRY;
      esp_err_t derr = esp_bt_gap_start_discovery(ESP_BT_INQ_MODE_GENERAL_INQUIRY, 6, 0);
      Serial.printf("[BT-CONNECT] Fallback inquiry started (err=%d)\n", derr);
    }
  } else {
    btConnPhase = BT_PHASE_INQUIRY;
    esp_err_t derr = esp_bt_gap_start_discovery(ESP_BT_INQ_MODE_GENERAL_INQUIRY, 6, 0);
    Serial.printf("[BT-CONNECT] Inquiry for '%s' started (err=%d)\n",
                  btTargetSpeaker.c_str(), derr);
  }
}

/**
 * @brief Trigger speaker attempt.
 * @param name Parameter for triggerSpeakerAttempt.
 */
void triggerSpeakerAttempt(const String& name) {
  if (name.length() == 0) return;
  initBluetoothStack();
  if (!btA2dpActive) {
    Serial.println("[BT-CONNECT] Classic BT A2DP is disabled in config");
    return;
  }

  uint8_t cachedBda[6] = {0};
  btHasDirectBda = lookupSpeakerBdaSafe(name, cachedBda);
  if (btHasDirectBda) {
    memcpy(btDirectBda, cachedBda, 6);
  }

  if (btMutex && xSemaphoreTake(btMutex, portMAX_DELAY) == pdTRUE) {
    btTargetSpeaker = name;
    isBtScanning = false;
    xSemaphoreGive(btMutex);
  }

  pendingConnectReady = false;
  btConnectReadyToDial = false;
  btConnFailedEvt = false;
  btUnbondRetried = false;
  if (isBtConnected && hasConnectedPeerBda) {
    esp_a2d_source_disconnect(connectedPeerBda);
    btConnPhase = BT_PHASE_WAIT_DISCONN;
    btConnectAttemptStartMs = millis();
    Serial.printf("[BT-CONNECT] Disconnecting current peer before connecting '%s'\n", name.c_str());
    return;
  }

  startDirectOrInquiryStep();
}

/**
 * @brief Start speaker connect async.
 * @param name Parameter for startSpeakerConnectAsync.
 * @param persistOnSuccess Parameter for startSpeakerConnectAsync.
 * @return Result from startSpeakerConnectAsync.
 */
bool startSpeakerConnectAsync(const String& name, bool persistOnSuccess) {
  if (name.length() == 0) return false;
  initBluetoothStack();

  btConnectQueue.clear();
  btConnectQueue.push_back(name);
  btConnectIndex = 0;
  btConnectPersistOnSuccess = persistOnSuccess;
  btConnectActive = true;
  isBtConnecting = true;

  triggerSpeakerAttempt(name);
  return true;
}

/**
 * @brief Start priority connect async.
 * @return Result from startPriorityConnectAsync.
 */
bool startPriorityConnectAsync() {
  if (isBtConnected) {
    return true;
  }
  if (btConnectActive) {
    return true;
  }

  std::vector<String> queueCopy;
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  queueCopy = config.bt_speakers;
  if (queueCopy.empty() && config.bt_speaker.length() > 0) {
    queueCopy.push_back(config.bt_speaker);
  }
  xSemaphoreGive(audioMutex);

  if (queueCopy.empty()) return false;

  btConnectQueue = queueCopy;
  btConnectIndex = 0;
  btConnectPersistOnSuccess = true;
  btConnectActive = true;
  isBtConnecting = true;

  triggerSpeakerAttempt(btConnectQueue[0]);
  return true;
}
#else
/**
 * @brief Init bluetooth stack.
 */
void initBluetoothStack() {
  if (btInitialized) return;
  btA2dpActive = false;
#if HAS_BLE_GAMEPAD
  if (config.ble_gamepad_en) {
    if (!btStartMode(BT_MODE_BLE)) {
      Serial.println("[BLE] btStartMode(BT_MODE_BLE) failed!");
      return;
    }
    esp_bluedroid_config_t bdCfg = BT_BLUEDROID_INIT_CONFIG_DEFAULT();
    esp_err_t err = esp_bluedroid_init_with_cfg(&bdCfg);
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) return;
    err = esp_bluedroid_enable();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) return;
    bleActive = true;
    btInitialized = true;
    Serial.println("[BLE] Initialized BLE-only mode (no Classic BT A2DP on this board)");
    return;
  }
#endif
#if HAS_CLASSIC_BT_A2DP || HAS_BLE_GAMEPAD
  esp_bt_controller_mem_release(ESP_BT_MODE_BLE);
#endif
  bleActive = false;
  btInitialized = true;
}

/**
 * @brief Start speaker connect async.
 * @param name Parameter for startSpeakerConnectAsync.
 * @param persistOnSuccess Parameter for startSpeakerConnectAsync.
 * @return Result from startSpeakerConnectAsync.
 */
inline bool startSpeakerConnectAsync(const String& name, bool persistOnSuccess = true) {
  (void)name;
  (void)persistOnSuccess;
  return false;
}

/**
 * @brief Start priority connect async.
 * @return Result from startPriorityConnectAsync.
 */
inline bool startPriorityConnectAsync() {
  return false;
}
#endif

// Launch alarm audio immediately (Caller must hold audioMutex)
/**
 * @brief Launch alarm locked (caller must hold audioMutex).
 * @param al Parameter for launchAlarmLocked.
 */
void launchAlarmLocked(const AlarmItem& al) {
  lastWarningMsg = "";
  activePlaylistMode = false;
  isAlarming = true;
  int targetVol = constrain(al.vol, 0, 100);

  if (config.alarm_fade_sec > 0 && targetVol > 5) {
    isFading           = true;
    fadeStartMs        = millis();
    fadeDurationMs     = static_cast<uint32_t>(config.alarm_fade_sec) * 1000UL;
    fadeStartVol       = 5;
    fadeTargetVol      = targetVol;
    lastFadeAppliedVol = fadeStartVol;
    currentVolume      = fadeStartVol;
  } else {
    isFading      = false;
    currentVolume = targetVol;
  }

  switchFolderLocked(al.folder, true, true);
}

#if HAS_CLASSIC_BT_A2DP
/**
 * @brief Process bluetooth connection.
 */
void processBluetoothConnection() {
  if (isBtConnected && !isBtAudioStarted && (millis() - lastMediaCheckMs >= 3000)) {
    lastMediaCheckMs = millis();
    esp_a2d_media_ctrl(ESP_A2D_MEDIA_CTRL_CHECK_SRC_RDY);
  }

  if (!btConnectActive) return;

  if (btConnPhase == BT_PHASE_WAIT_DISCONN) {
    if (!isBtConnected || (millis() - btConnectAttemptStartMs >= 2000)) {
      startDirectOrInquiryStep();
    }
    return;
  }

  if (isBtConnected) {
    String activeName = (btConnectIndex < btConnectQueue.size()) ? btConnectQueue[btConnectIndex] : "";

    if (btMutex && xSemaphoreTake(btMutex, portMAX_DELAY) == pdTRUE) {
      btTargetSpeaker = "";
      xSemaphoreGive(btMutex);
    }

    xSemaphoreTake(audioMutex, portMAX_DELAY);
    bool configDirty = false;
    if (activeName.length() > 0) {
      if (config.bt_speaker != activeName) {
        config.bt_speaker = activeName;
        if (btConnectPersistOnSuccess) configDirty = true;
      }
      if (hasConnectedPeerBda) {
        String bdaStr = formatMacAddress(connectedPeerBda);
        if (config.bt_bdas[activeName] != bdaStr) {
          config.bt_bdas[activeName] = bdaStr;
          configDirty = true;
        }
      }
    }
    if (configDirty) {
      saveConfigLocked();
    }

    if (btPendingAlarm) {
      launchAlarmLocked(pendingAlarmItem);
      btPendingAlarm = false;
      btPendingPlay = false;
      btPendingUrl = false;
    } else if (btPendingUrl) {
      btPendingUrl = false;
      btPendingPlay = false;
      lastWarningMsg = "";
      isPlaying = true;
      pendingAudioCmd = AUDIO_CMD_PLAY_URL;
      updateStatusLed();
      if (audioTaskHandle != NULL) {
        xTaskNotifyGive(audioTaskHandle);
      }
    } else if (btPendingPlay) {
      lastWarningMsg = "";
      int target = btPendingPlayIdx;
      btPendingPlay = false;
      playTrackLocked(target);
    }
    xSemaphoreGive(audioMutex);

    btConnectActive = false;
    btConnectReadyToDial = false;
    btConnPhase = BT_PHASE_IDLE;
    isBtConnecting = false;
    esp_coex_preference_set(ESP_COEX_PREFER_BALANCE);
    Serial.printf("[BT-CONNECT] Connected to '%s'\n", activeName.c_str());
    return;
  }

  if (btConnectReadyToDial && (millis() - btDiscoveryStoppedMs >= 150)) {
    btConnectReadyToDial = false;
    btConnFailedEvt = false;
    memcpy(lastDialedBda, pendingConnectBda, 6);
    esp_coex_preference_set(ESP_COEX_PREFER_BT);
    esp_err_t err = esp_a2d_source_connect(pendingConnectBda);
    btConnectAttemptStartMs = millis();
    Serial.printf("[BT-CONNECT] Dialing %s (err=%d)\n", formatMacAddress(pendingConnectBda).c_str(), err);
    return;
  }

  if (btConnFailedEvt && (btConnPhase == BT_PHASE_INQUIRY_CONNECTING || btConnPhase == BT_PHASE_DIRECT_PAGE)) {
    btConnFailedEvt = false;
    if (!btUnbondRetried) {
      btUnbondRetried = true;
      esp_bt_gap_remove_bond_device(lastDialedBda);
      memcpy(pendingConnectBda, lastDialedBda, 6);
      btDiscoveryStoppedMs = millis();
      btConnectReadyToDial = true;
      Serial.printf("[BT-CONNECT] Cleared bond & retrying once for %s\n", formatMacAddress(lastDialedBda).c_str());
      return;
    }
    if (btConnPhase == BT_PHASE_DIRECT_PAGE) {
      Serial.println("[BT-CONNECT] Direct BDA connect failed, falling back to inquiry...");
      btHasDirectBda = false;
      startDirectOrInquiryStep();
      return;
    }
    btConnectAttemptStartMs = millis() - (BT_CONNECT_TIMEOUT_MS + 4000UL);
  }

  if (btConnPhase == BT_PHASE_DIRECT_PAGE) {
    if (millis() - btConnectAttemptStartMs >= BT_DIRECT_CONNECT_TIMEOUT_MS) {
      Serial.println("[BT-CONNECT] Direct BDA page timed out, falling back to inquiry...");
      btHasDirectBda = false;
      startDirectOrInquiryStep();
    }
    return;
  }

  uint32_t phaseTimeout = (btConnPhase == BT_PHASE_INQUIRY_CONNECTING)
                              ? (BT_CONNECT_TIMEOUT_MS + 3000UL)
                              : BT_CONNECT_TIMEOUT_MS;
  if (millis() - btConnectAttemptStartMs >= phaseTimeout) {
    btConnectIndex++;
    if (btConnectIndex < btConnectQueue.size()) {
      triggerSpeakerAttempt(btConnectQueue[btConnectIndex]);
    } else {
  #if HAS_CLASSIC_BT_A2DP
    esp_bt_gap_cancel_discovery();
#endif
      pendingConnectReady = false;
      btConnectReadyToDial = false;
      esp_coex_preference_set(ESP_COEX_PREFER_BALANCE);
      if (btMutex && xSemaphoreTake(btMutex, portMAX_DELAY) == pdTRUE) {
        btTargetSpeaker = "";
        xSemaphoreGive(btMutex);
      }

      btConnectActive = false;
      btConnPhase = BT_PHASE_IDLE;
      isBtConnecting = false;

      if (btPendingAlarm) {
        xSemaphoreTake(audioMutex, portMAX_DELAY);
        lastWarningMsg = "Alarm at " + pendingAlarmTimeStr + " skipped: No Bluetooth speaker reachable";
        btPendingAlarm = false;
        btPendingPlay = false;
        xSemaphoreGive(audioMutex);
        flashLedNonBlocking(LED_RED, 600);
      } else if (btPendingPlay || btPendingUrl) {
        xSemaphoreTake(audioMutex, portMAX_DELAY);
        btPendingPlay = false;
        btPendingUrl = false;
        isPlaying = false;
        lastWarningMsg = tr(STR_PAUSED_BT_UNREACH);
        updateStatusLed();
        xSemaphoreGive(audioMutex);
        flashLedNonBlocking(LED_RED, 600);
      }
      Serial.println("[BT-CONNECT] All priority speakers unreachable");
    }
  }
}

/**
 * @brief Start bt scan async.
 */
void startBtScanAsync() {
  initBluetoothStack();
  if (!btA2dpActive) {
    if (btMutex && xSemaphoreTake(btMutex, portMAX_DELAY) == pdTRUE) {
      isBtScanning = false;
      xSemaphoreGive(btMutex);
    }
    return;
  }

  btConnectActive = false;
  btConnPhase = BT_PHASE_IDLE;
  isBtConnecting = false;
  pendingConnectReady = false;
  btConnectReadyToDial = false;
  btPendingPlay = false;
  esp_coex_preference_set(ESP_COEX_PREFER_BALANCE);

  String activeSpk = "";
  bool connectedNow = isBtConnected;
  if (connectedNow) {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    activeSpk = config.bt_speaker;
    xSemaphoreGive(audioMutex);
  }

  esp_bt_gap_cancel_discovery();

  if (btMutex && xSemaphoreTake(btMutex, portMAX_DELAY) == pdTRUE) {
    btTargetSpeaker = "";
    btDiscovered.clear();
    if (connectedNow && activeSpk.length() > 0) {
      BtDiscoveredDevice d;
      d.name = activeSpk + tr(STR_CONNECTED_SUFFIX);
      d.rssi = 0;
      if (hasConnectedPeerBda) {
        memcpy(d.bda, connectedPeerBda, 6);
        d.hasBda = true;
      } else {
        memset(d.bda, 0, 6);
        d.hasBda = false;
      }
      btDiscovered.push_back(d);
    }
    isBtScanning = true;
    btScanStartMs = millis();
    xSemaphoreGive(btMutex);
  }

  esp_err_t err = esp_bt_gap_start_discovery(ESP_BT_INQ_MODE_GENERAL_INQUIRY, 5, 0);
  Serial.printf("[BT-SCAN] Start inquiry returned: %d\n", err);
  if (err != ESP_OK) {
    if (btMutex && xSemaphoreTake(btMutex, portMAX_DELAY) == pdTRUE) {
      isBtScanning = false;
      xSemaphoreGive(btMutex);
    }
  }
}

/**
 * @brief Process bluetooth scan.
 */
void processBluetoothScan() {
  bool shouldStop = false;
  if (btMutex && xSemaphoreTake(btMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    if (isBtScanning && (millis() - btScanStartMs >= BT_SCAN_DURATION_MS)) {
      isBtScanning = false;
      shouldStop = true;
    }
    xSemaphoreGive(btMutex);
  }
  if (shouldStop) {
#if HAS_CLASSIC_BT_A2DP
    esp_bt_gap_cancel_discovery();
#endif
    Serial.println("[BT-SCAN] Inquiry window completed");
  }
}
#else
/**
 * @brief Process bluetooth connection.
 */
inline void processBluetoothConnection() {}
/**
 * @brief Start bt scan async.
 */
inline void startBtScanAsync() {}
/**
 * @brief Process bluetooth scan.
 */
inline void processBluetoothScan() {}
#endif
