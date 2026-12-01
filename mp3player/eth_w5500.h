/**
 * @file eth_w5500.h
 * Project: MP3-M5Stack-Core2-AWS
 * @brief Native ESP-IDF W5500 SPI Ethernet driver and route-priority manager.
 *
 * Dependencies: Arduino.h, ETH.h, Network.h, board_config.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/MP3-M5Stack-Core2-AWS
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>
#include <ETH.h>
#include <Network.h>

void diagLog(const char* category, const char* level, const char* msg);
void startMdnsIfEnabled();

static bool ethDriverStarted = false;
static bool ethEventRegistered = false;

inline void applyDefaultRoutePriority() {
  if (ethConnected && config.network_priority != "wifi_first") {
    if (ETH.netif()) esp_netif_set_default_netif(ETH.netif());
    strlcpy(currentIpStr, ethIpStr, sizeof(currentIpStr));
  } else if (wifiHasIp && staNetif) {
    esp_netif_set_default_netif(staNetif);
    strlcpy(currentIpStr, wifiIpStr, sizeof(currentIpStr));
  } else if (ethConnected && ETH.netif()) {
    esp_netif_set_default_netif(ETH.netif());
    strlcpy(currentIpStr, ethIpStr, sizeof(currentIpStr));
  }
}

#if HAS_ETHERNET_W5500
inline void ethW5500EventHandler(arduino_event_id_t event, arduino_event_info_t info) {
  (void)info;
  switch (event) {
    case ARDUINO_EVENT_ETH_START:
      ETH.setHostname(config.mdns_name.length() > 0 ? config.mdns_name.c_str() : HW_BOARD_ID);
      Serial.println("[ETH] W5500 Started");
      break;
    case ARDUINO_EVENT_ETH_CONNECTED:
      Serial.println("[ETH] W5500 Link Up");
      diagLog("hardware", "INFO", "W5500 Ethernet link up");
      break;
    case ARDUINO_EVENT_ETH_GOT_IP: {
      IPAddress ip = ETH.localIP();
      snprintf(ethIpStr, sizeof(ethIpStr), "%u.%u.%u.%u", ip[0], ip[1], ip[2], ip[3]);
      ethConnected = true;
      applyDefaultRoutePriority();
      Serial.printf("[ETH] W5500 IP: %s\n", ethIpStr);
      diagLog("hardware", "INFO", (String("W5500 got IP: ") + ethIpStr).c_str());

      if (config.eth_disable_wifi && wifiDriverInited) {
        esp_wifi_disconnect();
        esp_wifi_stop();
        wifiStaConnected = false;
        wifiHasIp = false;
        wifiEnabled = true; // WebServer stays active over Ethernet
        strlcpy(wifiIpStr, "0.0.0.0", sizeof(wifiIpStr));
        Serial.println("[ETH] Wi-Fi radio stopped (eth_disable_wifi=true)");
      }
      startMdnsIfEnabled();
      break;
    }
    case ARDUINO_EVENT_ETH_DISCONNECTED:
      ethConnected = false;
      strlcpy(ethIpStr, "0.0.0.0", sizeof(ethIpStr));
      applyDefaultRoutePriority();
      Serial.println("[ETH] W5500 Link Down");
      diagLog("hardware", "WARN", "W5500 Ethernet link down");
      if (config.eth_disable_wifi && wifiDriverInited && config.wifi_ssid.length() > 0) {
        esp_wifi_start();
        esp_wifi_connect();
        Serial.println("[ETH] Re-enabling Wi-Fi radio on Ethernet disconnect");
      }
      break;
    case ARDUINO_EVENT_ETH_STOP:
      ethConnected = false;
      strlcpy(ethIpStr, "0.0.0.0", sizeof(ethIpStr));
      break;
    default:
      break;
  }
}

inline void initEthernetW5500() {
  if (ethDriverStarted) return;

  esp_err_t nerr = esp_netif_init();
  if (nerr != ESP_OK && nerr != ESP_ERR_INVALID_STATE) {
    Serial.printf("[ETH] esp_netif_init err=%d\n", nerr);
  }
  esp_err_t lerr = esp_event_loop_create_default();
  if (lerr != ESP_OK && lerr != ESP_ERR_INVALID_STATE) {
    Serial.printf("[ETH] event_loop err=%d\n", lerr);
  }

  if (!ethEventRegistered) {
    Network.onEvent(ethW5500EventHandler);
    ethEventRegistered = true;
  }

  SPI.begin(SPI_SCK_PIN, SPI_MISO_PIN, SPI_MOSI_PIN);
  if (spiMutex) xSemaphoreTake(spiMutex, portMAX_DELAY);
  bool ok = ETH.begin(ETH_PHY_W5500, 1, ETH_CS_PIN, ETH_INT_PIN, ETH_RST_PIN, SPI);
  if (spiMutex) xSemaphoreGive(spiMutex);

  if (!ok) {
    Serial.println("[ETH] W5500 begin() failed (module not present or SPI error)");
    diagLog("hardware", "WARN", "W5500 Ethernet not detected at boot");
    return;
  }
  ethDriverStarted = true;

  if (!config.eth_dhcp_enabled) {
    IPAddress ip, gw, sn, dns;
    if (!ip.fromString(config.eth_static_ip)) ip.fromString("192.168.0.69");
    if (!gw.fromString(config.eth_gateway))   gw.fromString("192.168.0.1");
    if (!sn.fromString(config.eth_subnet))    sn.fromString("255.255.255.0");
    if (!dns.fromString(config.eth_dns_server)) dns.fromString("192.168.0.1");
    ETH.config(ip, gw, sn, dns);
  }

  // Wait briefly for wired link/IP so setupWiFi() knows whether Ethernet is already up
  uint32_t t0 = millis();
  while (!ethConnected && (millis() - t0 < 2500UL)) {
    delay(50);
  }
  if (ethConnected) {
    strlcpy(ntpServerBuf, config.ntp_server.c_str(), sizeof(ntpServerBuf));
    configTzTime(config.timezone.c_str(), ntpServerBuf);
  }
}
#else
inline void initEthernetW5500() {}
#endif
