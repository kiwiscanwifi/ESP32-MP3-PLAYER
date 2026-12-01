/**
 * @file network_common.h
 * Project: ESP32-MP3-PLAYER
 * @brief Shared interface-agnostic networking helpers (route priority and mDNS lifecycle).
 *
 * Dependencies: Arduino.h, ETH.h, esp_netif.h, mdns.h, board_config.h, app_state.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Extracted applyDefaultRoutePriority() from eth_w5500.h and startMdnsIfEnabled()/stopMdnsIfRunning() from wifi_network.h.
 */
#pragma once
#include <Arduino.h>
#include <ETH.h>
#include <esp_netif.h>
#include "mdns.h"

/**
 * @brief Apply default route priority between Ethernet and Wi-Fi STA interfaces.
 */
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

/**
 * @brief Initialize or restart mDNS responder and advertise _http and _mp3 services if enabled.
 */
void startMdnsIfEnabled() {
  if (!config.mdns_enabled) {
    mdnsStarted = false;
    return;
  }
  if (mdnsStarted) {
    mdns_free();
    mdnsStarted = false;
  }
  if (mdns_init() == ESP_OK) {
    mdns_hostname_set(config.mdns_name.c_str());
    mdns_service_add(NULL, "_http", "_tcp", 80, NULL, 0);
    mdns_txt_item_t mp3Txt[6] = {
      {"product", HW_BOARD_ID},
      {"board", HW_BOARD_ID},
      {"fw", FW_VERSION},
      {"gui", activeGuiVersion.c_str()},
      {"version", activeUnifiedVersion.c_str()},
      {"name", config.application_name.c_str()}
    };
    mdns_service_add(NULL, "_mp3", "_tcp", 80, mp3Txt, 6);
    mdnsStarted = true;
  }
}

/**
 * @brief Stop the mDNS responder if currently running.
 */
void stopMdnsIfRunning() {
  if (mdnsStarted) {
    mdns_free();
    mdnsStarted = false;
  }
}
