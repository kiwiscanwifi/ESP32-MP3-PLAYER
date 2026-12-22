/**
 * @file eth_w5500.h
 * Project: ESP32-MP3-PLAYER
 * @brief Native ESP-IDF W5500 SPI Ethernet driver and route-priority manager.
 *
 * Dependencies: Arduino.h, ETH.h, Network.h, board_config.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Added native ESP-IDF W5500 Ethernet driver and configurable ethernet_first/wifi_first route priority.
 *   - 2026-12-01 (v2.2): Moved applyDefaultRoutePriority() and mDNS helpers to network_common.h.
 */
#pragma once
#include <Arduino.h>
#include <ETH.h>
#include <Network.h>

/**
 * @brief Diag log.
 * @param category Parameter for diagLog.
 * @param level Parameter for diagLog.
 * @param msg Parameter for diagLog.
 */
void diagLog(const char* category, const char* level, const char* msg);

static bool ethDriverStarted = false;
static bool ethEventRegistered = false;

#if HAS_ETHERNET_W5500
/**
 * @brief Eth w5500 event handler.
 * @param event Parameter for ethW5500EventHandler.
 * @param info Parameter for ethW5500EventHandler.
 */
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
      ethLastConnectedMs = millis();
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
      ethLastDisconnectedMs = millis();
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

static bool ethProbed = false;

/**
 * @brief Probe W5500 VERSIONR register (0x0039 == 0x04) over SPI to detect module presence.
 */
static bool probeW5500OnPin(int8_t csPin, uint8_t* outVer) {
  pinMode(csPin, OUTPUT);
  digitalWrite(csPin, HIGH);
  if (spiMutex) xSemaphoreTake(spiMutex, portMAX_DELAY);
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE0));
  digitalWrite(csPin, LOW);
  SPI.transfer(0x00); // Address high: 0x00
  SPI.transfer(0x39); // Address low:  0x39 (VERSIONR)
  SPI.transfer(0x00); // Control byte: common reg, read, VDM
  uint8_t ver = SPI.transfer(0x00);
  digitalWrite(csPin, HIGH);
  SPI.endTransaction();
  if (spiMutex) xSemaphoreGive(spiMutex);
  if (outVer) *outVer = ver;
  return (ver == 0x04);
}

static bool probeW5500Present() {
  uint8_t ver = 0;
  if (probeW5500OnPin(ETH_CS_PIN, &ver)) {
    Serial.printf("[ETH] W5500 detected on CS=%d (VERSIONR=0x%02X)\n", ETH_CS_PIN, ver);
    return true;
  }
  Serial.printf("[ETH] W5500 probe on CS=%d got VERSIONR=0x%02X (expected 0x04); scanning alt CS pins:", ETH_CS_PIN, ver);
  static const int8_t altPins[] = { 26, 33 };
  for (int8_t p : altPins) {
    if (p == ETH_CS_PIN) continue;
    uint8_t av = 0;
    if (probeW5500OnPin(p, &av)) {
      Serial.printf(" CS=%d(OK:0x%02X)", p, av);
    } else if (av != 0x00 && av != 0xFF) {
      Serial.printf(" CS=%d(0x%02X)", p, av);
    }
  }
  Serial.println();
  return false;
}

/**
 * @brief Init ethernet w5500.
 */
inline void initEthernetW5500() {
  if (ethProbed || ethDriverStarted) return;
  ethProbed = true;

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
  if (!probeW5500Present()) {
    ethHardwarePresent = false;
    Serial.println("[ETH] W5500 not detected on SPI; Ethernet disabled until next power cycle");
    return;
  }
  ethHardwarePresent = true;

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
    if (!ip.fromString(config.eth_static_ip))   ip.fromString(NetDefaults::ETH_STATIC_IP);
    if (!gw.fromString(config.eth_gateway))     gw.fromString(NetDefaults::GATEWAY);
    if (!sn.fromString(config.eth_subnet))      sn.fromString(NetDefaults::SUBNET);
    if (!dns.fromString(config.eth_dns_server)) dns.fromString(NetDefaults::DNS_SERVER);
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
/**
 * @brief Init ethernet w5500.
 */
inline void initEthernetW5500() {}
#endif
