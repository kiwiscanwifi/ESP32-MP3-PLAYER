/**
 * @file ble_gamepad.h
 * Project: ESP32-MP3-PLAYER
 * @brief ESP32 BLE GATTC HID & Battery service host for wireless gamepad media control.
 *
 * Dependencies: Arduino.h, esp_gap_ble_api.h, esp_gattc_api.h, esp_bt_defs.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added Bluedroid BLE GATTC HID & Battery service host mapped to executePlayerAction().
 */
#pragma once
#include <Arduino.h>
#if HAS_BLE_GAMEPAD
#include "esp_gap_ble_api.h"
#include "esp_gattc_api.h"
#include "esp_bt_defs.h"

/**
 * @brief Execute player action.
 * @param act Parameter for executePlayerAction.
 */
void executePlayerAction(const String& act);

static esp_gatt_if_t bleGattcIf = ESP_GATT_IF_NONE;
static uint16_t bleConnId = 0xFFFF;
static bool bleHasConn = false;
static esp_bd_addr_t bleRemoteBda = {0};
static uint16_t bleHidStartHandle = 0, bleHidEndHandle = 0;
static uint16_t bleBatStartHandle = 0, bleBatEndHandle = 0;
static uint16_t bleHidReportHandle = 0;
static uint16_t bleBatLevelHandle = 0;
static bool blePendingConnect = false;
static esp_bd_addr_t bleTargetBda = {0};
static esp_ble_addr_type_t bleTargetAddrType = BLE_ADDR_TYPE_PUBLIC;
static String bleTargetName = "";
static portMUX_TYPE bleActionMux = portMUX_INITIALIZER_UNLOCKED;
static String pendingGamepadAction = "";
static uint8_t prevHidBtns[4] = {0};

/**
 * @brief Queue gamepad btn action.
 * @param btnId Parameter for queueGamepadBtnAction.
 */
inline void queueGamepadBtnAction(const char* btnId) {
  if (!btnId) return;
  gamepadState.lastButton = String(btnId);
  auto it = config.ble_gamepad_map.find(gamepadState.lastButton);
  if (it != config.ble_gamepad_map.end() && it->second != "none" && it->second.length() > 0) {
    portENTER_CRITICAL(&bleActionMux);
    pendingGamepadAction = it->second;
    portEXIT_CRITICAL(&bleActionMux);
  }
}

/**
 * @brief Adv has hid service.
 * @param adv Parameter for advHasHidService.
 * @param advLen Parameter for advHasHidService.
 * @return Result from advHasHidService.
 */
inline bool advHasHidService(const uint8_t* adv, uint8_t advLen) {
  uint8_t idx = 0;
  while (idx + 1 < advLen) {
    uint8_t fieldLen = adv[idx];
    if (fieldLen == 0 || idx + 1 + fieldLen > advLen) break;
    uint8_t adType = adv[idx + 1];
    if (adType == ESP_BLE_AD_TYPE_16SRV_CMPL || adType == ESP_BLE_AD_TYPE_16SRV_PART) {
      for (uint8_t p = 1; p + 1 < fieldLen; p += 2) {
        uint16_t uuid = adv[idx + 1 + p] | (adv[idx + 2 + p] << 8);
        if (uuid == 0x1812) return true;
      }
    }
    idx += 1 + fieldLen;
  }
  return false;
}

/**
 * @brief Extract ble adv name.
 * @param adv Parameter for extractBleAdvName.
 * @param advLen Parameter for extractBleAdvName.
 * @return Result from extractBleAdvName.
 */
inline String extractBleAdvName(const uint8_t* adv, uint8_t advLen) {
  uint8_t len = 0;
  const uint8_t* namePtr = esp_ble_resolve_adv_data(const_cast<uint8_t*>(adv), ESP_BLE_AD_TYPE_NAME_CMPL, &len);
  if (!namePtr || len == 0) {
    namePtr = esp_ble_resolve_adv_data(const_cast<uint8_t*>(adv), ESP_BLE_AD_TYPE_NAME_SHORT, &len);
  }
  if (!namePtr || len == 0) return "";
  String s;
  for (uint8_t i = 0; i < len && i < 32; i++) s += static_cast<char>(namePtr[i]);
  return s;
}

/**
 * @brief Ble gap callback.
 * @param event Parameter for bleGapCallback.
 * @param param Parameter for bleGapCallback.
 */
inline void bleGapCallback(esp_gap_ble_cb_event_t event, esp_ble_gap_cb_param_t* param) {
  if (!bleActive) return;
  switch (event) {
    case ESP_GAP_BLE_SCAN_RESULT_EVT: {
      if (param->scan_rst.search_evt == ESP_GAP_SEARCH_INQ_RES_EVT) {
        String mac = formatMacAddress(param->scan_rst.bda);
        bool macMatch = (config.ble_gamepad_mac.length() == 17 && mac.equalsIgnoreCase(config.ble_gamepad_mac));
        bool hidMatch = advHasHidService(param->scan_rst.ble_adv, param->scan_rst.adv_data_len);
        if ((macMatch || (gamepadState.scanning && hidMatch)) && !bleHasConn && !blePendingConnect) {
          blePendingConnect = true;
          gamepadState.scanning = false;
          memcpy(bleTargetBda, param->scan_rst.bda, 6);
          bleTargetAddrType = param->scan_rst.ble_addr_type;
          bleTargetName = extractBleAdvName(param->scan_rst.ble_adv, param->scan_rst.adv_data_len);
          if (bleTargetName.length() == 0) bleTargetName = "BLE Controller";
          esp_ble_gap_stop_scanning();
          if (bleGattcIf != ESP_GATT_IF_NONE) {
            esp_ble_gattc_open(bleGattcIf, bleTargetBda, bleTargetAddrType, true);
          }
        }
      } else if (param->scan_rst.search_evt == ESP_GAP_SEARCH_INQ_CMPL_EVT) {
        gamepadState.scanning = false;
      }
      break;
    }
    case ESP_GAP_BLE_SEC_REQ_EVT:
      esp_ble_gap_security_rsp(param->ble_security.ble_req.bd_addr, true);
      break;
    default:
      break;
  }
}

/**
 * @brief Ble gattc callback.
 * @param event Parameter for bleGattcCallback.
 * @param gattcIf Parameter for bleGattcCallback.
 * @param param Parameter for bleGattcCallback.
 */
inline void bleGattcCallback(esp_gattc_cb_event_t event, esp_gatt_if_t gattcIf, esp_ble_gattc_cb_param_t* param) {
  if (!bleActive) return;
  switch (event) {
    case ESP_GATTC_REG_EVT:
      if (param->reg.status == ESP_GATT_OK) bleGattcIf = gattcIf;
      break;
    case ESP_GATTC_OPEN_EVT:
      blePendingConnect = false;
      if (param->open.status == ESP_GATT_OK) {
        bleConnId = param->open.conn_id;
        bleHasConn = true;
        memcpy(bleRemoteBda, param->open.remote_bda, 6);
        gamepadState.connected = true;
        gamepadState.mac = formatMacAddress(bleRemoteBda);
        gamepadState.name = bleTargetName.length() > 0 ? bleTargetName : "BLE Controller";
        config.ble_gamepad_mac = gamepadState.mac;
        bleHidStartHandle = bleHidEndHandle = 0;
        bleBatStartHandle = bleBatEndHandle = 0;
        esp_ble_gattc_search_service(gattcIf, bleConnId, nullptr);
        Serial.printf("[BLE-GP] Connected to %s (%s)\n", gamepadState.name.c_str(), gamepadState.mac.c_str());
      } else {
        gamepadState.connected = false;
      }
      break;
    case ESP_GATTC_DISCONNECT_EVT:
      bleHasConn = false;
      blePendingConnect = false;
      gamepadState.connected = false;
      gamepadState.batteryPct = -1;
      Serial.println("[BLE-GP] Disconnected");
      break;
    case ESP_GATTC_SEARCH_RES_EVT: {
      esp_bt_uuid_t* u = &param->search_res.srvc_id.uuid;
      if (u->len == ESP_UUID_LEN_16) {
        if (u->uuid.uuid16 == 0x1812) {
          bleHidStartHandle = param->search_res.start_handle;
          bleHidEndHandle   = param->search_res.end_handle;
        } else if (u->uuid.uuid16 == 0x180F) {
          bleBatStartHandle = param->search_res.start_handle;
          bleBatEndHandle   = param->search_res.end_handle;
        }
      }
      break;
    }
    case ESP_GATTC_SEARCH_CMPL_EVT: {
      if (bleHidStartHandle > 0) {
        uint16_t count = 8;
        esp_gattc_char_elem_t chars[8];
        if (esp_ble_gattc_get_all_char(gattcIf, bleConnId, bleHidStartHandle, bleHidEndHandle, chars, &count, 0) == ESP_GATT_OK) {
          for (uint16_t i = 0; i < count; i++) {
            if (chars[i].uuid.len == ESP_UUID_LEN_16 && chars[i].uuid.uuid.uuid16 == 0x2A4D &&
                (chars[i].properties & ESP_GATT_CHAR_PROP_BIT_NOTIFY)) {
              bleHidReportHandle = chars[i].char_handle;
              esp_ble_gattc_register_for_notify(gattcIf, bleRemoteBda, bleHidReportHandle);
            }
          }
        }
      }
      if (bleBatStartHandle > 0) {
        uint16_t count = 4;
        esp_gattc_char_elem_t chars[4];
        if (esp_ble_gattc_get_all_char(gattcIf, bleConnId, bleBatStartHandle, bleBatEndHandle, chars, &count, 0) == ESP_GATT_OK) {
          for (uint16_t i = 0; i < count; i++) {
            if (chars[i].uuid.len == ESP_UUID_LEN_16 && chars[i].uuid.uuid.uuid16 == 0x2A19) {
              bleBatLevelHandle = chars[i].char_handle;
              esp_ble_gattc_read_char(gattcIf, bleConnId, bleBatLevelHandle, ESP_GATT_AUTH_REQ_NONE);
              if (chars[i].properties & ESP_GATT_CHAR_PROP_BIT_NOTIFY) {
                esp_ble_gattc_register_for_notify(gattcIf, bleRemoteBda, bleBatLevelHandle);
              }
            }
          }
        }
      }
      break;
    }
    case ESP_GATTC_REG_FOR_NOTIFY_EVT: {
      if (param->reg_for_notify.status == ESP_GATT_OK) {
        uint16_t count = 2;
        esp_gattc_descr_elem_t descrs[2];
        esp_bt_uuid_t cccdUuid = { .len = ESP_UUID_LEN_16, .uuid = { .uuid16 = ESP_GATT_UUID_CHAR_CLIENT_CONFIG } };
        if (esp_ble_gattc_get_descr_by_char_handle(gattcIf, bleConnId, param->reg_for_notify.handle, cccdUuid, descrs, &count) == ESP_GATT_OK && count > 0) {
          uint8_t notifyEn[2] = {0x01, 0x00};
          esp_ble_gattc_write_char_descr(gattcIf, bleConnId, descrs[0].handle, sizeof(notifyEn), notifyEn, ESP_GATT_WRITE_TYPE_RSP, ESP_GATT_AUTH_REQ_NONE);
        }
      }
      break;
    }
    case ESP_GATTC_READ_CHAR_EVT:
      if (param->read.status == ESP_GATT_OK && param->read.handle == bleBatLevelHandle && param->read.value_len >= 1) {
        gamepadState.batteryPct = constrain(static_cast<int>(param->read.value[0]), 0, 100);
      }
      break;
    case ESP_GATTC_NOTIFY_EVT:
      if (param->notify.handle == bleBatLevelHandle && param->notify.value_len >= 1) {
        gamepadState.batteryPct = constrain(static_cast<int>(param->notify.value[0]), 0, 100);
      } else if (param->notify.value_len >= 2) {
        uint8_t b0 = param->notify.value[0];
        uint8_t b1 = param->notify.value[1];
        if ((b0 & 0x01) && !(prevHidBtns[0] & 0x01)) queueGamepadBtnAction("btn_a");
        if ((b0 & 0x02) && !(prevHidBtns[0] & 0x02)) queueGamepadBtnAction("btn_b");
        if ((b0 & 0x08) && !(prevHidBtns[0] & 0x08)) queueGamepadBtnAction("btn_x");
        if ((b0 & 0x10) && !(prevHidBtns[0] & 0x10)) queueGamepadBtnAction("btn_y");
        if ((b0 & 0x40) && !(prevHidBtns[0] & 0x40)) queueGamepadBtnAction("btn_l1");
        if ((b0 & 0x80) && !(prevHidBtns[0] & 0x80)) queueGamepadBtnAction("btn_r1");
        if ((b1 & 0x04) && !(prevHidBtns[1] & 0x04)) queueGamepadBtnAction("btn_select");
        if ((b1 & 0x08) && !(prevHidBtns[1] & 0x08)) queueGamepadBtnAction("btn_start");
        if ((b1 & 0x10) && !(prevHidBtns[1] & 0x10)) queueGamepadBtnAction("dpad_up");
        if ((b1 & 0x20) && !(prevHidBtns[1] & 0x20)) queueGamepadBtnAction("dpad_down");
        if ((b1 & 0x40) && !(prevHidBtns[1] & 0x40)) queueGamepadBtnAction("dpad_left");
        if ((b1 & 0x80) && !(prevHidBtns[1] & 0x80)) queueGamepadBtnAction("dpad_right");
        prevHidBtns[0] = b0;
        prevHidBtns[1] = b1;
      }
      break;
    default:
      break;
  }
}

/**
 * @brief Ble gamepad start scan.
 * @param durationSec Parameter for bleGamepadStartScan.
 */
inline void bleGamepadStartScan(uint32_t durationSec = 5) {
  if (!bleActive) return;
  gamepadState.scanning = true;
  gamepadState.scanStartMs = millis();
  static esp_ble_scan_params_t scanParams = {
    .scan_type          = BLE_SCAN_TYPE_ACTIVE,
    .own_addr_type      = BLE_ADDR_TYPE_PUBLIC,
    .scan_filter_policy = BLE_SCAN_FILTER_ALLOW_ALL,
    .scan_interval      = 0x50,
    .scan_window        = 0x30,
    .scan_duplicate     = BLE_SCAN_DUPLICATE_DISABLE
  };
  esp_ble_gap_set_scan_params(&scanParams);
  esp_ble_gap_start_scanning(durationSec);
}

/**
 * @brief Ble gamepad disconnect and forget.
 */
inline void bleGamepadDisconnectAndForget() {
  if (bleActive && bleHasConn && bleGattcIf != ESP_GATT_IF_NONE) {
    esp_ble_gattc_close(bleGattcIf, bleConnId);
  }
  bleHasConn = false;
  blePendingConnect = false;
}

/**
 * @brief Ble gamepad init.
 */
inline void bleGamepadInit() {
  if (!bleActive) return;
  esp_ble_gap_register_callback(bleGapCallback);
  esp_ble_gattc_register_callback(bleGattcCallback);
  esp_ble_gattc_app_register(0);

  esp_ble_auth_req_t authReq = ESP_LE_AUTH_BOND;
  esp_ble_io_cap_t iocap = ESP_IO_CAP_NONE;
  uint8_t keySize = 16;
  uint8_t initKey = ESP_BLE_ENC_KEY_MASK | ESP_BLE_ID_KEY_MASK;
  uint8_t rspKey  = ESP_BLE_ENC_KEY_MASK | ESP_BLE_ID_KEY_MASK;
  esp_ble_gap_set_security_param(ESP_BLE_SM_AUTHEN_REQ_MODE, &authReq, sizeof(uint8_t));
  esp_ble_gap_set_security_param(ESP_BLE_SM_IOCAP_MODE, &iocap, sizeof(uint8_t));
  esp_ble_gap_set_security_param(ESP_BLE_SM_MAX_KEY_SIZE, &keySize, sizeof(uint8_t));
  esp_ble_gap_set_security_param(ESP_BLE_SM_SET_INIT_KEY, &initKey, sizeof(uint8_t));
  esp_ble_gap_set_security_param(ESP_BLE_SM_SET_RSP_KEY, &rspKey, sizeof(uint8_t));

  if (config.ble_gamepad_mac.length() == 17) {
    bleGamepadStartScan(5);
  }
}

/**
 * @brief Ble gamepad dispatch pending.
 */
inline void bleGamepadDispatchPending() {
  String act;
  portENTER_CRITICAL(&bleActionMux);
  if (pendingGamepadAction.length() > 0) {
    act = pendingGamepadAction;
    pendingGamepadAction = "";
  }
  portEXIT_CRITICAL(&bleActionMux);
  if (act.length() > 0) {
    executePlayerAction(act);
  }
}
#else
/**
 * @brief Ble gamepad start scan.
 * @param durationSec Parameter for bleGamepadStartScan.
 */
inline void bleGamepadStartScan(uint32_t durationSec = 5) { (void)durationSec; }
/**
 * @brief Ble gamepad disconnect and forget.
 */
inline void bleGamepadDisconnectAndForget() {}
/**
 * @brief Ble gamepad init.
 */
inline void bleGamepadInit() {}
/**
 * @brief Ble gamepad dispatch pending.
 */
inline void bleGamepadDispatchPending() {}
#endif
