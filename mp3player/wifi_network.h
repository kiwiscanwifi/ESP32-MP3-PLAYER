/**
 * @file wifi_network.h
 * Project: ESP32-MP3-PLAYER
 * @brief Native ESP-IDF Wi-Fi STA/AP manager, static IPv4 config, mDNS, NTP, and auto-reconnect.
 *
 * Dependencies: Arduino.h, esp_wifi.h, mdns.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added STA/AP setup, mDNS/NTP config, and /library-scoped recursive folder scanner.
 *   - 2026-12-01 (v2.2): Moved mDNS helpers to network_common.h and scanFoldersRecursiveLocked() to media_library.h.
 */
#pragma once
#include <Arduino.h>
#include "esp_wifi.h"
#include "esp_coexist.h"
#include "mdns.h"

/** @brief Handle ESP-IDF Wi-Fi and IP netif lifecycle events. */
void wifiAndIpEventHandler(void* arg, esp_event_base_t eventBase, int32_t eventId, void* eventData) {
  (void)arg;
  if (eventBase == WIFI_EVENT) {
    if (eventId == WIFI_EVENT_STA_CONNECTED) {
      wifiStaConnected = true;
      wifiRetryNeeded = false;
      if (!config.dhcp_enabled && staNetif) {
        esp_netif_ip_info_t info = {};
        if (esp_netif_get_ip_info(staNetif, &info) == ESP_OK && info.ip.addr != 0) {
          esp_ip4addr_ntoa(&info.ip, currentIpStr, sizeof(currentIpStr));
          wifiHasIp = true;
          wifiDisconnectedSinceMs = 0;
        }
      }
    } else if (eventId == WIFI_EVENT_STA_DISCONNECTED) {
      wifi_event_sta_disconnected_t* dis = reinterpret_cast<wifi_event_sta_disconnected_t*>(eventData);
      uint8_t reason = dis ? dis->reason : 0;
      wifiLastDisconnectReason = reason;
      switch (reason) {
        case 1:   snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Unspecified (%u)", reason); break;
        case 2:   snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Auth expired (%u)", reason); break;
        case 4:   snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Inactivity (%u)", reason); break;
        case 5:   snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "AP full (%u)", reason); break;
        case 8:   snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Left AP (%u)", reason); break;
        case 15:  snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Bad pass/4way (%u)", reason); break;
        case 201: snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "No AP found (%u)", reason); break;
        case 202: snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Auth fail (%u)", reason); break;
        case 203: snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Assoc fail (%u)", reason); break;
        case 204: snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Handshake TO (%u)", reason); break;
        case 205: snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Conn fail (%u)", reason); break;
        default:  snprintf(wifiLastErrorStr, sizeof(wifiLastErrorStr), "Code %u", reason); break;
      }
      Serial.printf("[WIFI] STA disconnected (reason=%u)\n", reason);
      wifiStaConnected = false;
      wifiHasIp = false;
      wifiRetryNeeded = true;
      strlcpy(wifiIpStr, "0.0.0.0", sizeof(wifiIpStr));
      if (!ethConnected) strlcpy(currentIpStr, "0.0.0.0", sizeof(currentIpStr));
      if (wifiDisconnectedSinceMs == 0) {
        wifiDisconnectedSinceMs = millis();
      }
      wifiLastDisconnectedMs = millis();
    }
  } else if (eventBase == IP_EVENT && eventId == IP_EVENT_STA_GOT_IP) {
    ip_event_got_ip_t* ev = reinterpret_cast<ip_event_got_ip_t*>(eventData);
    esp_ip4addr_ntoa(&ev->ip_info.ip, wifiIpStr, sizeof(wifiIpStr));
    if (!ethConnected || config.network_priority == "wifi_first") {
      strlcpy(currentIpStr, wifiIpStr, sizeof(currentIpStr));
    }
    wifiStaConnected = true;
    wifiHasIp = true;
    wifiRetryNeeded = false;
    wifiDisconnectedSinceMs = 0;
    wifiLastConnectedMs = millis();
    wifiLastDisconnectReason = 0;
    strlcpy(wifiLastErrorStr, "None", sizeof(wifiLastErrorStr));
  }
}

/**
 * @brief Ensure wifi driver init.
 */
void ensureWifiDriverInit() {
  if (wifiDriverInited) return;

  esp_err_t err = esp_netif_init();
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    Serial.printf("[WIFI] esp_netif_init err=%d\n", err);
  }
  err = esp_event_loop_create_default();
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    Serial.printf("[WIFI] event_loop err=%d\n", err);
  }

  wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
  cfg.static_rx_buf_num  = 3;
  cfg.dynamic_rx_buf_num = 6;
  cfg.tx_buf_type        = 1;
  cfg.static_tx_buf_num  = 0;
  cfg.dynamic_tx_buf_num = 8;
  cfg.cache_tx_buf_num   = 0;
  cfg.ampdu_rx_enable    = 0;
  cfg.ampdu_tx_enable    = 0;
  cfg.rx_ba_win          = 0;
  cfg.mgmt_sbuf_num      = 6;
  cfg.nvs_enable         = 0;

  esp_err_t werr = esp_wifi_init(&cfg);
  if (werr != ESP_OK) {
    Serial.printf("[WIFI] esp_wifi_init err=%d\n", werr);
    return;
  }
  esp_wifi_set_storage(WIFI_STORAGE_RAM);

  if (!wifiEventsRegistered) {
    esp_event_handler_instance_register(WIFI_EVENT, ESP_EVENT_ANY_ID, &wifiAndIpEventHandler, nullptr, nullptr);
    esp_event_handler_instance_register(IP_EVENT, IP_EVENT_STA_GOT_IP, &wifiAndIpEventHandler, nullptr, nullptr);
    wifiEventsRegistered = true;
  }
  wifiDriverInited = true;
}

static DNSServer apDnsServer;
static bool apDnsStarted = false;

/** @brief Service wildcard DNS requests in AP Setup Mode so captive-portal probes resolve to 192.168.4.1. */
inline void processApDns() {
  if (apModeActive && apDnsStarted) {
    apDnsServer.processNextRequest();
  }
}

/**
 * @brief Setup wi fi.
 */
void setupWiFi() {
  wifiEnabled = true;
  if (ethConnected && config.eth_disable_wifi) {
    apModeActive = false;
    Serial.println("[WIFI] Skipped Wi-Fi startup (Ethernet active & eth_disable_wifi=true)");
    return;
  }
  wifiHasIp = false;
  wifiStaConnected = false;
  wifiRetryNeeded = false;
  ensureWifiDriverInit();

  if (!staNetif) {
    staNetif = esp_netif_create_default_wifi_sta();
  }

  if (config.dhcp_enabled) {
    esp_netif_dhcpc_start(staNetif);
  } else {
    esp_netif_dhcpc_stop(staNetif);
    esp_netif_ip_info_t ipInfo = {};
    if (esp_netif_str_to_ip4(config.static_ip.c_str(), &ipInfo.ip) != ESP_OK) {
      esp_netif_str_to_ip4(NetDefaults::WIFI_STATIC_IP, &ipInfo.ip);
    }
    if (esp_netif_str_to_ip4(config.subnet.c_str(), &ipInfo.netmask) != ESP_OK) {
      esp_netif_str_to_ip4(NetDefaults::SUBNET, &ipInfo.netmask);
    }
    if (esp_netif_str_to_ip4(config.gateway.c_str(), &ipInfo.gw) != ESP_OK) {
      esp_netif_str_to_ip4(NetDefaults::GATEWAY, &ipInfo.gw);
    }
    esp_netif_set_ip_info(staNetif, &ipInfo);

    esp_netif_dns_info_t dnsInfo = {};
    dnsInfo.ip.type = ESP_IPADDR_TYPE_V4;
    if (esp_netif_str_to_ip4(config.dns_server.c_str(), &dnsInfo.ip.u_addr.ip4) != ESP_OK) {
      dnsInfo.ip.u_addr.ip4 = ipInfo.gw;
    }
    esp_netif_set_dns_info(staNetif, ESP_NETIF_DNS_MAIN, &dnsInfo);
  }

  esp_wifi_set_mode(WIFI_MODE_STA);

  bool hasCredentials = (config.wifi_ssid.length() > 0 && config.wifi_ssid != "Your_WiFi_SSID");
  Serial.printf("[WIFI] Loaded SSID='%s' (hasPass=%d, passLen=%u, dhcp=%d, mdns=%d)\n",
                config.wifi_ssid.c_str(),
                config.wifi_password.length() > 0 ? 1 : 0,
                static_cast<unsigned>(config.wifi_password.length()),
                config.dhcp_enabled ? 1 : 0,
                config.mdns_enabled ? 1 : 0);

  if (hasCredentials) {
    wifi_config_t staCfg = {};
    strlcpy(reinterpret_cast<char*>(staCfg.sta.ssid), config.wifi_ssid.c_str(), sizeof(staCfg.sta.ssid));
    strlcpy(reinterpret_cast<char*>(staCfg.sta.password), config.wifi_password.c_str(), sizeof(staCfg.sta.password));
    staCfg.sta.threshold.authmode = (config.wifi_password.length() > 0) ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;
    staCfg.sta.scan_method = WIFI_ALL_CHANNEL_SCAN;
    staCfg.sta.sort_method = WIFI_CONNECT_AP_BY_SIGNAL;
    staCfg.sta.pmf_cfg.capable = false;
    staCfg.sta.pmf_cfg.required = false;

    esp_wifi_set_config(WIFI_IF_STA, &staCfg);
    esp_wifi_start();
    esp_wifi_set_bandwidth(WIFI_IF_STA, WIFI_BW_HT20);
    esp_wifi_set_protocol(WIFI_IF_STA, WIFI_PROTOCOL_11B | WIFI_PROTOCOL_11G | WIFI_PROTOCOL_11N);
    esp_wifi_set_ps(WIFI_PS_NONE);
    esp_coex_preference_set(ESP_COEX_PREFER_WIFI);
    wifiRetryNeeded = false;
    esp_wifi_connect();

    uint32_t startAttempt = millis();
    uint32_t lastRetryMs = startAttempt;
    bool blinkState = false;
    while (!(wifiStaConnected && wifiHasIp) && millis() - startAttempt < 15000) {
      if (wifiRetryNeeded && (millis() - lastRetryMs >= 2500)) {
        wifiRetryNeeded = false;
        lastRetryMs = millis();
        esp_wifi_connect();
      }
      blinkState = !blinkState;
      setLedColor(blinkState ? LED_BLUE : LED_BLACK);
      delay(250);
    }
  }

  if (wifiStaConnected && wifiHasIp) {
    esp_coex_preference_set(ESP_COEX_PREFER_BALANCE);
    apModeActive = false;
    wifiDisconnectedSinceMs = 0;
    startMdnsIfEnabled();
    strlcpy(ntpServerBuf,
            config.ntp_server.length() > 0 ? config.ntp_server.c_str() : NetDefaults::NTP_SERVER,
            sizeof(ntpServerBuf));
    configTzTime(config.timezone.c_str(), ntpServerBuf);
    Serial.printf("[WIFI] Connected! IP=%s (dhcp=%d mdns=%d ntp=%s)\n",
                  currentIpStr, config.dhcp_enabled ? 1 : 0, config.mdns_enabled ? 1 : 0, ntpServerBuf);
  } else {
    apModeActive = true;
    stopMdnsIfRunning();
    esp_wifi_disconnect();
    esp_wifi_stop();
    if (!apNetif) {
      apNetif = esp_netif_create_default_wifi_ap();
    }
    wifi_config_t apCfg = {};
    strlcpy(reinterpret_cast<char*>(apCfg.ap.ssid), NetDefaults::AP_SETUP_SSID, sizeof(apCfg.ap.ssid));
    apCfg.ap.ssid_len = static_cast<uint8_t>(strlen(NetDefaults::AP_SETUP_SSID));
    apCfg.ap.channel = 1;
    apCfg.ap.max_connection = 4;
    apCfg.ap.authmode = WIFI_AUTH_OPEN;

    esp_wifi_set_mode(WIFI_MODE_AP);
    esp_wifi_set_config(WIFI_IF_AP, &apCfg);
    esp_wifi_start();
    esp_wifi_set_ps(WIFI_PS_NONE);
    if (apNetif) {
      esp_netif_set_default_netif(apNetif);
    }
    apDnsServer.start(53, "*", IPAddress(192, 168, 4, 1));
    apDnsStarted = true;
    strlcpy(currentIpStr, NetDefaults::AP_SETUP_IP, sizeof(currentIpStr));
    setLedColor(LED_ORANGE);
    Serial.printf("[WIFI] AP Setup Mode active: %s (%s)\n",
                  NetDefaults::AP_SETUP_SSID, NetDefaults::AP_SETUP_IP);
  }
}

/** @brief Periodically check STA link health and trigger reconnect or AP fallback on timeout. */
void processWiFiRecovery() {
  if (!wifiEnabled || apModeActive) return;

  uint32_t nowMs = millis();
  if (nowMs - lastWifiCheckMs < 10000) return;
  lastWifiCheckMs = nowMs;

  if (wifiHasIp) {
    if (wifiDisconnectedSinceMs != 0) {
      wifiDisconnectedSinceMs = 0;
      startMdnsIfEnabled();
      Serial.printf("[WIFI] Reconnected! IP: %s\n", currentIpStr);
      updateStatusLed();
    } else if (config.mdns_enabled && !mdnsStarted) {
      startMdnsIfEnabled();
    }
  } else {
    if (wifiDisconnectedSinceMs == 0) {
      wifiDisconnectedSinceMs = nowMs;
    }
    Serial.println("[WIFI] Connection dropped, triggering non-blocking reconnect...");
    esp_wifi_connect();
  }
}

/** @brief Retry Wi-Fi connection using saved credentials (tears down AP setup mode if active). */
inline void wifiRetrySaved() {
  if (config.wifi_ssid.length() == 0) {
    strlcpy(wifiLastErrorStr, "No SSID saved", sizeof(wifiLastErrorStr));
    return;
  }
  if (apModeActive && apDnsStarted) {
    apDnsServer.stop();
    apDnsStarted = false;
  }
  apModeActive = false;
  wifiLastDisconnectReason = 0;
  strlcpy(wifiLastErrorStr, "Retrying...", sizeof(wifiLastErrorStr));
  setupWiFi();
}

/** @brief Switch Wi-Fi into MP3-Setup AP mode on demand. */
inline void wifiStartApMode() {
  esp_wifi_disconnect();
  apModeActive = true;
  if (!apNetif) apNetif = esp_netif_create_default_wifi_ap();
  wifi_config_t apCfg = {};
  strlcpy(reinterpret_cast<char*>(apCfg.ap.ssid), NetDefaults::AP_SETUP_SSID, sizeof(apCfg.ap.ssid));
  apCfg.ap.ssid_len = strlen(NetDefaults::AP_SETUP_SSID);
  apCfg.ap.channel = 1;
  apCfg.ap.authmode = WIFI_AUTH_OPEN;
  apCfg.ap.max_connection = 4;
  esp_wifi_set_mode(WIFI_MODE_AP);
  esp_wifi_set_config(WIFI_IF_AP, &apCfg);
  esp_wifi_start();
  if (apNetif) esp_netif_dhcps_start(apNetif);
  if (!apDnsStarted) {
    apDnsServer.start(53, "*", IPAddress(192, 168, 4, 1));
    apDnsStarted = true;
  }
  strlcpy(wifiLastErrorStr, "AP Mode", sizeof(wifiLastErrorStr));
}
