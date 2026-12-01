/**
 * @file web_api.h
 * Project: ESP32-MP3-PLAYER
 * @brief Consolidated HTTP REST API router, status serializer, config, playback, and BT endpoints.
 *
 * Dependencies: Arduino.h, json_buf_writer.h, board_caps.h, web_helpers.h, web_streaming.h,
 * web_upload_ota.h, web_modules_api.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>
#include "json_buf_writer.h"
#include "board_caps.h"
#include "web_helpers.h"
#include "web_streaming.h"
#include "web_upload_ota.h"
#include "web_modules_api.h"

/** @brief Serialize sparse or full runtime telemetry into caller buffer using JsonBufWriter. */
size_t buildStatusJsonBuf(bool includeAll, char* out, size_t outSize) {
  struct tm timeinfo;
  char timeBuf[24] = "Clock Unsynced";
  if (getLocalTime(&timeinfo, 5)) {
    strftime(timeBuf, sizeof(timeBuf), "%a %H:%M", &timeinfo);
  }

  bool scanning = false;
  if (btMutex && xSemaphoreTake(btMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
    scanning = isBtScanning;
    xSemaphoreGive(btMutex);
  }

  JsonBufWriter w(out, outSize);
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  long sleepRemSec = 0;
  uint32_t nowMs = millis();
  if (sleepTimerActive && static_cast<int32_t>(sleepEndMillis - nowMs) > 0) {
    sleepRemSec = static_cast<long>(static_cast<int32_t>(sleepEndMillis - nowMs)) / 1000L;
  }

  bool validTrack = (!trackList.empty() && currentIndex >= 0 && currentIndex < static_cast<int>(trackList.size()));

  w.addStr("time", timeBuf);
  if (includeAll || isUrlStream) {
    w.addStr("track", isUrlStream ? currentStreamTitle.c_str() : (validTrack ? trackList[currentIndex].c_str() : "Folder Empty"));
  }
  if (isUrlStream) {
    w.addStr("stream_url", currentStreamUrl.c_str());
    if (currentStreamType.length() > 0) {
      w.addStr("stream_type", currentStreamType.c_str());
      w.addStr("media_type", currentStreamType.c_str());
    }
    if (currentStreamId.length() > 0) {
      w.addStr("stream_id", currentStreamId.c_str());
      w.addStr("media_id", currentStreamId.c_str());
    }
    if (currentStreamTitle.length() > 0) {
      w.addStr("stream_title", currentStreamTitle.c_str());
    }
  } else if (includeAll) {
    w.addStr("media_type", "music");
  }
  if (includeAll || isPlaying || currentPosSec > 0 || currentDurationSec > 0) {
    w.addUInt("pos_sec", static_cast<uint32_t>(currentPosSec));
    w.addUInt("dur_sec", static_cast<uint32_t>(currentDurationSec));
  }
  if (includeAll) {
    w.addStr("board_id", HW_BOARD_ID);
    w.addStr("board_name", HW_BOARD_NAME);
    w.addStr("mcu", HW_BOARD_MCU);
    w.addStr("fw", FW_VERSION);
    w.addStr("gui", activeGuiVersion.c_str());
    w.addStr("version", activeUnifiedVersion.c_str());
    w.addStr("reset_reason", getResetReasonStr());
    w.addBool("has_display", HAS_DISPLAY != 0);
    w.addInt("display_w", DISPLAY_WIDTH);
    w.addInt("display_h", DISPLAY_HEIGHT);
    w.addInt("battery_pct", displayGetBatteryPct());
  }
  if (includeAll || currentFolder != "/")                    w.addStr("folder", currentFolder.c_str());
  if (includeAll || currentIndex != 0)                       w.addInt("index", currentIndex);
  if (includeAll || isPlaying)                               w.addBool("playing", isPlaying);
  if (includeAll || isMuted)                                 w.addBool("muted", isMuted);
  if (includeAll || isAlarming)                              w.addBool("alarming", isAlarming);
  if (includeAll || shuffleMode)                             w.addBool("shuffle", shuffleMode);
  if (includeAll || loopSingle)                              w.addBool("loop", loopSingle);
  if (includeAll || currentVolume != 80)                     w.addInt("vol", currentVolume);
  if (includeAll || sleepRemSec != 0)                        w.addInt("sleepSec", sleepRemSec);
  if (includeAll || isBtConnected)                           w.addBool("bt_connected", isBtConnected);
  if (includeAll || isBtConnecting)                          w.addBool("bt_connecting", isBtConnecting);
  if (includeAll || scanning)                                w.addBool("bt_scanning", scanning);
  if (includeAll || isBtAudioStarted)                        w.addBool("bt_audio_started", isBtAudioStarted);
  if (includeAll || btPendingPlay)                           w.addBool("bt_pending_play", btPendingPlay);
  if (includeAll || !config.bt_a2dp_en)                      w.addBool("bt_a2dp_en", config.bt_a2dp_en);
  if (includeAll || config.audio_output != "bt_a2dp")        w.addStr("audio_output", config.audio_output.c_str());
  if (includeAll || config.ble_gamepad_en)                   w.addBool("ble_gamepad_en", config.ble_gamepad_en);
  if (includeAll || es8388Detected)                          w.addBool("es8388_detected", es8388Detected);
  if (includeAll || es8388HpInserted)                        w.addBool("hp_inserted", es8388HpInserted);
  if (includeAll || config.led_mode != "status")             w.addStr("led_mode", config.led_mode.c_str());
  if (includeAll || config.led_brightness != 40)             w.addInt("led_brightness", config.led_brightness);
  if (includeAll || !config.asr_enabled)                     w.addBool("asr_enabled", config.asr_enabled);
  if (includeAll || asrReady)                                w.addBool("asr_ready", asrReady);
  if (asrLastCmdId >= 0)                                     w.addInt("asr_last_cmd", asrLastCmdId);
  if (asrLastAction.length() > 0)                            w.addStr("asr_last_action", asrLastAction.c_str());
  if (includeAll || gamepadState.connected) {
    w.addBool("gamepad_connected", gamepadState.connected);
    if (gamepadState.name.length() > 0) w.addStr("gamepad_name", gamepadState.name.c_str());
    if (gamepadState.mac.length() > 0)  w.addStr("gamepad_mac", gamepadState.mac.c_str());
    if (gamepadState.batteryPct >= 0)   w.addInt("gamepad_battery", gamepadState.batteryPct);
  }
  if (includeAll || config.application_name != "ATOM MP3")   w.addStr("application_name", config.application_name.c_str());
  if (includeAll || config.language != "en")                 w.addStr("language", config.language.c_str());
  if (includeAll || config.bt_speaker != "Ryobi P760")       w.addStr("bt_speaker", config.bt_speaker.c_str());
  if (includeAll || config.mdns_enabled)                     w.addBool("mdns_enabled", config.mdns_enabled);
  if (includeAll || config.dhcp_enabled)                     w.addBool("dhcp_enabled", config.dhcp_enabled);
  if (includeAll || isUploading)                             w.addBool("uploading", isUploading);
  if (includeAll || lastWarningMsg.length() > 0)             w.addStr("last_warning", lastWarningMsg.c_str());
  if (includeAll || ethConnected) {
    w.addBool("eth_connected", ethConnected);
    w.addStr("eth_ip", ethIpStr);
  }
  if (includeAll || wifiHasIp) {
    w.addBool("wifi_connected", wifiHasIp);
    w.addStr("wifi_ip", wifiIpStr);
  }

  if (includeAll || config.status_poll_sec != 5)             w.addInt("status_poll_sec", config.status_poll_sec);
  if (includeAll || !config.http_sparse_status)              w.addBool("http_sparse_status", config.http_sparse_status);
  if (includeAll || !config.http_inline_cmd_status)          w.addBool("http_inline_cmd_status", config.http_inline_cmd_status);
  if (includeAll || !config.http_etag_cache)                 w.addBool("http_etag_cache", config.http_etag_cache);
  if (includeAll || !config.http_pause_hidden_tab)           w.addBool("http_pause_hidden_tab", config.http_pause_hidden_tab);
  if (includeAll || !config.http_suppress_probes)            w.addBool("http_suppress_probes", config.http_suppress_probes);
  if (includeAll || config.bt_scan_poll_ms != 2000)          w.addInt("bt_scan_poll_ms", config.bt_scan_poll_ms);
  if (includeAll || config.bt_coex_mode != "balanced")       w.addStr("bt_coex_mode", config.bt_coex_mode.c_str());

  if (includeAll) {
    w.addUInt("pcm_sent", static_cast<uint32_t>(pcmBytesSentToBt));
    w.addUInt("pcm_underruns", static_cast<uint32_t>(pcmUnderrunCalls));
    w.addUInt("bt_cb_max_gap_ms", static_cast<uint32_t>(btCbMaxGapMs));
    w.addUInt("ring_min_avail", static_cast<uint32_t>(pcmRingMinAvail));
    w.addUInt("pcm_ring_size", static_cast<uint32_t>(PCM_RING_SIZE));
    w.addUInt("psram_total", static_cast<uint32_t>(ESP.getPsramSize()));
    w.addUInt("psram_free", static_cast<uint32_t>(ESP.getFreePsram()));
    w.addUInt("stream_buf_size", static_cast<uint32_t>(psramStreamCap));
    w.addUInt("stream_buf_avail", static_cast<uint32_t>(psramStreamAvailable()));
    w.addUInt("http_reqs", static_cast<uint32_t>(httpReqCount));
    w.addUInt("http_tx_bytes", static_cast<uint32_t>(httpTxBytes));
    w.addStr("wifi_mode", apModeActive ? "ap" : "sta");
    w.addStr("wifi_ssid", config.wifi_ssid.c_str());
    w.addStr("ip", currentIpStr);
    wifi_ap_record_t apInfo = {};
    if (!apModeActive && wifiStaConnected && esp_wifi_sta_get_ap_info(&apInfo) == ESP_OK) {
      w.addInt("wifi_rssi", static_cast<long>(apInfo.rssi));
    }
    size_t lfsTotal = LittleFS.totalBytes();
    size_t lfsUsed  = LittleFS.usedBytes();
    size_t lfsFree  = (lfsTotal > lfsUsed) ? (lfsTotal - lfsUsed) : 0;
    char storBuf[384];
    if (sdMounted) {
      uint64_t sdFree = (sdTotalBytes > sdUsedBytes) ? (sdTotalBytes - sdUsedBytes) : 0;
      snprintf(storBuf, sizeof(storBuf),
               "[{\"id\":\"littlefs\",\"label\":\"Built-in Storage\",\"type\":\"internal\",\"fs\":\"LittleFS\",\"mounted\":true,\"used_bytes\":%lu,\"total_bytes\":%lu,\"free_bytes\":%lu},"
               "{\"id\":\"sd\",\"label\":\"SD Card\",\"type\":\"sd\",\"card_type\":\"%s\",\"fs\":\"FAT32\",\"mounted\":true,\"used_bytes\":%llu,\"total_bytes\":%llu,\"free_bytes\":%llu}]",
               static_cast<unsigned long>(lfsUsed), static_cast<unsigned long>(lfsTotal), static_cast<unsigned long>(lfsFree),
               sdCardTypeStr.c_str(),
               static_cast<unsigned long long>(sdUsedBytes), static_cast<unsigned long long>(sdTotalBytes), static_cast<unsigned long long>(sdFree));
    } else {
      snprintf(storBuf, sizeof(storBuf),
               "[{\"id\":\"littlefs\",\"label\":\"Built-in Storage\",\"type\":\"internal\",\"fs\":\"LittleFS\",\"mounted\":true,\"used_bytes\":%lu,\"total_bytes\":%lu,\"free_bytes\":%lu},"
               "{\"id\":\"sd\",\"label\":\"SD Card\",\"type\":\"sd\",\"fs\":\"FAT32\",\"mounted\":false,\"used_bytes\":0,\"total_bytes\":0,\"free_bytes\":0}]",
               static_cast<unsigned long>(lfsUsed), static_cast<unsigned long>(lfsTotal), static_cast<unsigned long>(lfsFree));
    }
    w.addRawJson("storage", storBuf);
  }
  xSemaphoreGive(audioMutex);

  if (includeAll) {
    w.addFloat("cpu_temp_c", temperatureRead(), 1);
    w.addUInt("uptime_sec", static_cast<uint32_t>(esp_timer_get_time() / 1000000ULL));
    w.addUInt("freeHeap", ESP.getFreeHeap());
    w.addUInt("maxAlloc", ESP.getMaxAllocHeap());
    w.addUInt("audioStackMin", audioTaskHandle ? static_cast<uint32_t>(uxTaskGetStackHighWaterMark(audioTaskHandle)) : 0U);
  }

  return w.finish();
}

void handleLanguages() {
  JsonDocument doc;
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  doc["current"] = config.language;
  xSemaphoreGive(audioMutex);

  JsonArray arr = doc["languages"].to<JsonArray>();
  arr.add("en");
  File dir = LittleFS.open(AppPaths::DIR_LANG);
  if (dir && dir.isDirectory()) {
    File f = dir.openNextFile();
    while (f) {
      String name = String(f.name());
      int sl = name.lastIndexOf('/');
      if (sl >= 0) name = name.substring(sl + 1);
      if (name.endsWith(".json")) {
        String code = name.substring(0, name.length() - 5);
        if (code.length() > 0 && code != "en") arr.add(code);
      }
      f.close();
      f = dir.openNextFile();
    }
    dir.close();
  }
  sendJsonDoc(200, doc);
}

void handleStatus() {
  bool includeAll = server.rawQueryHasAll || server.hasArg("all") || (server.uri() == "/status/all");
  if (!includeAll) {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    includeAll = !config.http_sparse_status;
    xSemaphoreGive(audioMutex);
  }
  size_t len = buildStatusJsonBuf(includeAll, statusJsonBuf, sizeof(statusJsonBuf));
  httpTxBytes = httpTxBytes + static_cast<uint32_t>(len);
  server.client().setNoDelay(true);
  server.setContentLength(len);
  server.send(200, "application/json; charset=utf-8", "");
  server.sendContent(statusJsonBuf, len);
}

void sendCmdReply() {
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  bool inlineStatus = config.http_inline_cmd_status;
  bool sparse       = config.http_sparse_status;
  xSemaphoreGive(audioMutex);

  server.client().setNoDelay(true);
  if (inlineStatus) {
    size_t len = buildStatusJsonBuf(!sparse, statusJsonBuf, sizeof(statusJsonBuf));
    httpTxBytes = httpTxBytes + static_cast<uint32_t>(len);
    server.setContentLength(len);
    server.send(200, "application/json; charset=utf-8", "");
    server.sendContent(statusJsonBuf, len);
  } else {
    httpTxBytes = httpTxBytes + 2;
    server.send(200, "text/plain; charset=utf-8", "OK");
  }
}

void handleLibrary() {
  JsonDocument doc;
  {
    ScopedLock lk(audioMutex);
    doc["folder"]  = currentFolder;
    doc["usedKB"]  = LittleFS.usedBytes() / 1024;
    doc["totalKB"] = LittleFS.totalBytes() / 1024;

    JsonArray fArr = doc["folders"].to<JsonArray>();
    for (const auto& f : folderList) fArr.add(f);

    JsonArray tArr = doc["tracks"].to<JsonArray>();
    for (const auto& t : trackList) tArr.add(t);
  }
  sendJsonDoc(200, doc);
}

void handleCapabilities() {
  JsonDocument doc;
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  writeCapabilitiesJson(doc);
  xSemaphoreGive(audioMutex);
  sendJsonDoc(200, doc);
}

void handleIdentity() {
  JsonDocument doc;
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  doc["name"]             = config.application_name;
  doc["application_name"] = config.application_name;
  doc["service"]          = "_mp3._tcp";
  doc["product"]          = HW_BOARD_ID;
  doc["board_id"]         = HW_BOARD_ID;
  doc["board_name"]       = HW_BOARD_NAME;
  doc["mcu"]              = HW_BOARD_MCU;
  doc["fw"]               = FW_VERSION;
  doc["gui"]              = activeGuiVersion;
  doc["version"]          = activeUnifiedVersion;
  doc["playing"]          = isPlaying;
  doc["bt_connected"]     = isBtConnected;
  doc["bt_speaker"]       = config.bt_speaker;
  xSemaphoreGive(audioMutex);
  appendCompactCaps(doc["caps"].to<JsonArray>());
  sendJsonDoc(200, doc);
}

void handlePeers() {
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  JsonObject selfObj = arr.add<JsonObject>();
  selfObj["name"]         = config.application_name;
  selfObj["ip"]           = currentIpStr;
  selfObj["url"]          = String("http://") + String(currentIpStr);
  selfObj["service"]      = "_mp3._tcp";
  selfObj["product"]      = HW_BOARD_ID;
  selfObj["board_id"]     = HW_BOARD_ID;
  selfObj["board_name"]   = HW_BOARD_NAME;
  selfObj["mcu"]          = HW_BOARD_MCU;
  selfObj["fw"]           = FW_VERSION;
  selfObj["gui"]          = activeGuiVersion;
  selfObj["version"]      = activeUnifiedVersion;
  selfObj["playing"]      = isPlaying;
  selfObj["bt_connected"] = isBtConnected;
  selfObj["bt_speaker"]   = config.bt_speaker;
  selfObj["self"]         = true;
  appendCompactCaps(selfObj["caps"].to<JsonArray>());
  bool mdnsOn = mdnsStarted;
  xSemaphoreGive(audioMutex);

  if (mdnsOn) {
    mdns_result_t* results = nullptr;
    if (mdns_query_ptr("_mp3", "_tcp", 1200, 10, &results) == ESP_OK && results) {
      for (mdns_result_t* r = results; r != nullptr; r = r->next) {
        char ipBuf[20] = "";
        for (mdns_ip_addr_t* a = r->addr; a != nullptr; a = a->next) {
          if (a->addr.type == ESP_IPADDR_TYPE_V4) {
            esp_ip4addr_ntoa(&a->addr.u_addr.ip4, ipBuf, sizeof(ipBuf));
            break;
          }
        }
        if (ipBuf[0] == '\0' || strcmp(ipBuf, currentIpStr) == 0) continue;

        String pName = r->instance_name ? String(r->instance_name) : String(ipBuf);
        String pFw = "";
        String pGui = "";
        String pVer = "";
        String pBoard = "";
        for (size_t i = 0; i < r->txt_count; i++) {
          if (!r->txt[i].key || !r->txt[i].value) continue;
          if (strcmp(r->txt[i].key, "name") == 0 && strlen(r->txt[i].value) > 0) pName = r->txt[i].value;
          else if (strcmp(r->txt[i].key, "fw") == 0) pFw = r->txt[i].value;
          else if (strcmp(r->txt[i].key, "gui") == 0) pGui = r->txt[i].value;
          else if (strcmp(r->txt[i].key, "version") == 0) pVer = r->txt[i].value;
          else if ((strcmp(r->txt[i].key, "board") == 0 || strcmp(r->txt[i].key, "product") == 0) && strlen(r->txt[i].value) > 0) {
            pBoard = r->txt[i].value;
          }
        }
        JsonObject pObj = arr.add<JsonObject>();
        pObj["name"]    = pName;
        pObj["ip"]      = ipBuf;
        pObj["url"]     = String("http://") + String(ipBuf);
        pObj["service"] = "_mp3._tcp";
        if (pBoard.length() > 0) {
          pObj["product"]  = pBoard;
          pObj["board_id"] = pBoard;
        }
        if (pFw.length() > 0)  pObj["fw"]      = pFw;
        if (pGui.length() > 0) pObj["gui"]     = pGui;
        if (pVer.length() > 0) pObj["version"] = pVer;
        pObj["self"]    = false;
      }
      mdns_query_results_free(results);
    }
  }

  sendJsonDoc(200, doc);
}

bool writeJsonAtomicLocked(const char* tmpPath, const char* finalPath, JsonDocument& doc) {
  File f = LittleFS.open(tmpPath, "w");
  if (!f) return false;
  serializeJson(doc, f);
  f.close();
  LittleFS.remove(finalPath);
  if (!LittleFS.rename(tmpPath, finalPath)) {
    LittleFS.remove(tmpPath);
    return false;
  }
  return true;
}

void sendJsonFileOrDefault(const char* vfsPath, const char* fallbackJson) {
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  int fd = ::open(vfsPath, O_RDONLY);
  struct stat st = {};
  if (fd < 0 || ::fstat(fd, &st) != 0 || st.st_size <= 0) {
    if (fd >= 0) ::close(fd);
    xSemaphoreGive(audioMutex);
    size_t flen = strlen(fallbackJson);
    httpTxBytes = httpTxBytes + static_cast<uint32_t>(flen);
    server.client().setNoDelay(true);
    server.send(200, "application/json; charset=utf-8", fallbackJson);
    return;
  }
  size_t totalBytes = static_cast<size_t>(st.st_size);
  xSemaphoreGive(audioMutex);

  server.client().setNoDelay(true);
  server.setContentLength(totalBytes);
  server.send(200, "application/json; charset=utf-8", "");

  NetworkClient client = server.client();
  size_t remaining = totalBytes;
  while (remaining > 0 && client.connected()) {
    size_t toRead = (remaining > sizeof(httpSlowBuf.rootChunk)) ? sizeof(httpSlowBuf.rootChunk) : remaining;
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    ssize_t n = ::read(fd, httpSlowBuf.rootChunk, toRead);
    xSemaphoreGive(audioMutex);
    if (n <= 0) break;

    size_t bytesRead = static_cast<size_t>(n);
    size_t sent = 0;
    uint32_t t0 = millis();
    while (sent < bytesRead && client.connected()) {
      size_t w = client.write(httpSlowBuf.rootChunk + sent, bytesRead - sent);
      if (w > 0) {
        sent += w;
        httpTxBytes = httpTxBytes + static_cast<uint32_t>(w);
        t0 = millis();
      } else {
        if (millis() - t0 > 2000) break;
        delay(2);
      }
    }
    if (sent < bytesRead) break;
    remaining -= bytesRead;
  }
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  ::close(fd);
  xSemaphoreGive(audioMutex);
  if (remaining > 0) client.stop();
}

// --- MicroSD Storage, Diagnostic Logger, BLE Gamepad API, Reboot & Modular Static Hosting ---

void handleFeedProxy() {
  String curUrl = server.hasArg("url") ? server.arg("url") : String("");
  curUrl.trim();
  if (curUrl.length() == 0) {
    sendJsonErr(400, tr(STR_ERR_MISSING_URL));
    return;
  }

  NetworkClient httpCli;
  NetworkClientSecure* httpsCli = nullptr;
  Client* cli = nullptr;
  size_t contentLen = 0;
  int errCode = 502;
  String errMsg = "Feed unreachable";

  if (!openHttpOrHttpsStream(curUrl, 4, "Accept: application/rss+xml, application/xml, text/xml, */*\r\n",
                             httpCli, httpsCli, cli, contentLen, errCode, errMsg) || !cli) {
    cleanupStreamClients(httpCli, httpsCli, cli);
    sendJsonErr(errCode, errMsg.c_str());
    return;
  }

  server.client().setNoDelay(true);
  server.setContentLength(CONTENT_LENGTH_UNKNOWN);
  server.send(200, "application/xml; charset=utf-8", "");

  size_t totalSent = 0;
  static constexpr size_t MAX_FEED_BYTES = 196608; // 192 KB safety cap
  uint32_t lastRxMs = millis();

  while (totalSent < MAX_FEED_BYTES && server.client().connected()) {
    feedCore1Watchdog();
    int avail = cli->available();
    if (avail > 0) {
      size_t toRead = min(sizeof(httpSlowBuf.rootChunk), min(static_cast<size_t>(avail), MAX_FEED_BYTES - totalSent));
      int n = cli->read(httpSlowBuf.rootChunk, toRead);
      if (n > 0) {
        server.sendContent_P(reinterpret_cast<const char*>(httpSlowBuf.rootChunk), static_cast<size_t>(n));
        totalSent += static_cast<size_t>(n);
        lastRxMs = millis();
        delay(1);
        continue;
      }
    }
    if (!cli->connected() && cli->available() == 0) break;
    if (millis() - lastRxMs > 5000UL) break;
    delay(2);
  }

  server.sendContent("");
  httpTxBytes = httpTxBytes + static_cast<uint32_t>(totalSent);
  cleanupStreamClients(httpCli, httpsCli, cli);
}

void handleJsonCollectionEndpoint(const char* tmpPath,
                                  const char* finalPath,
                                  const char* defaultJson,
                                  bool expectArray,
                                  void (*onReloadLocked)(),
                                  bool plainTextReply = false) {
  if (server.method() == HTTP_GET) {
    sendJsonFileOrDefault((String("/littlefs") + finalPath).c_str(), defaultJson);
    return;
  }
  if (server.method() == HTTP_POST) {
    if (!requireAdminPin()) return;
    if (server.hasArg("plain")) {
      JsonDocument doc;
      if (!deserializeJson(doc, server.arg("plain")) &&
          (expectArray ? doc.is<JsonArray>() : doc.is<JsonObject>())) {
        xSemaphoreTake(audioMutex, portMAX_DELAY);
        bool ok = writeJsonAtomicLocked(tmpPath, finalPath, doc);
        if (ok && onReloadLocked) onReloadLocked();
        xSemaphoreGive(audioMutex);
        if (plainTextReply) {
          server.send(ok ? 200 : 500, "text/plain; charset=utf-8", ok ? "Saved" : "Write failed");
        } else {
          server.send(ok ? 200 : 500, "application/json; charset=utf-8",
                      ok ? "{\"ok\":true}" : "{\"ok\":false,\"error\":\"Write failed\"}");
        }
        return;
      }
    }
    server.send(400, plainTextReply ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
                plainTextReply ? "Invalid Data" : "{\"ok\":false,\"error\":\"Invalid JSON\"}");
  }
}

// Consolidated Web Route Dispatcher
static void serializeBtDiscoveredToArray(JsonArray arr, const std::vector<BtDiscoveredDevice>& snapshot) {
  for (const auto& d : snapshot) {
    JsonObject obj = arr.add<JsonObject>();
    obj["name"] = d.name;
    obj["rssi"] = d.rssi;
  }
}

void handleWifiScan() {
  wifi_scan_config_t scanCfg = {};
  scanCfg.show_hidden = false;
  esp_err_t serr = esp_wifi_scan_start(&scanCfg, true);
  uint16_t count = 0;
  if (serr == ESP_OK) {
    esp_wifi_scan_get_ap_num(&count);
  }
  uint16_t maxRecs = (count > 20) ? 20 : count;
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();
  if (maxRecs > 0) {
    std::vector<wifi_ap_record_t> recs(maxRecs);
    if (esp_wifi_scan_get_ap_records(&maxRecs, recs.data()) == ESP_OK) {
      for (uint16_t i = 0; i < maxRecs; i++) {
        char ssidBuf[33];
        memcpy(ssidBuf, recs[i].ssid, 32);
        ssidBuf[32] = '\0';
        if (strlen(ssidBuf) == 0) continue;
        JsonObject obj = arr.add<JsonObject>();
        obj["ssid"] = ssidBuf;
        obj["rssi"] = recs[i].rssi;
      }
    }
  }
  esp_wifi_clear_ap_list();
  sendJsonDoc(200, doc);
}

void handleFolderRename() {
  if (!requireAdminPin()) return;
  String fromFolder = server.hasArg("from") ? sanitizeFolderName(server.arg("from")) : String("");
  String toFolder   = server.hasArg("to") ? sanitizeFolderName(server.arg("to")) : String("");
  if (fromFolder.length() == 0 || toFolder.length() == 0 || fromFolder == "/" || toFolder == "/") {
    sendJson(400, "{\"ok\":false,\"error\":\"Invalid folder name\"}");
    return;
  }
  if (fromFolder == toFolder) {
    sendJson(200, String("{\"ok\":true,\"folder\":\"") + toFolder + "\"}");
    return;
  }

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  bool wasActive = (currentFolder == fromFolder);
  xSemaphoreGive(audioMutex);
  if (wasActive) stopAudioAndWaitUnlocked(true);

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  String fromFs = toLibraryFsPath(fromFolder);
  String toFs   = toLibraryFsPath(toFolder);
  if (!LittleFS.exists(fromFs)) {
    xSemaphoreGive(audioMutex);
    sendJson(404, "{\"ok\":false,\"error\":\"Folder not found\"}");
    return;
  }
  if (LittleFS.exists(toFs)) {
    xSemaphoreGive(audioMutex);
    sendJson(409, "{\"ok\":false,\"error\":\"Target folder already exists\"}");
    return;
  }
  ensureDirsExistLocked(toFs);
  LittleFS.rmdir(toFs);
  if (!LittleFS.rename(fromFs, toFs)) {
    xSemaphoreGive(audioMutex);
    sendJson(500, "{\"ok\":false,\"error\":\"Rename failed\"}");
    return;
  }
  if (wasActive) {
    currentFolder = toFolder;
    if (config.default_folder == fromFolder) {
      config.default_folder = toFolder;
      saveConfigLocked();
    }
    pausedTrackPath = "";
    pausedFileOffset = 0;
  }
  bool alarmsChanged = false;
  for (auto& al : alarmList) {
    if (al.folder == fromFolder) {
      al.folder = toFolder;
      alarmsChanged = true;
    }
  }
  if (alarmsChanged) saveAlarmsLocked();

  bool plChanged = false;
  for (auto& pl : customPlaylists) {
    for (auto& it : pl.items) {
      if (it.folder == fromFolder) {
        it.folder = toFolder;
        plChanged = true;
      }
    }
  }
  if (plChanged) savePlaylistsLocked();

  auto covIt = config.folder_covers.find(fromFolder);
  if (covIt != config.folder_covers.end()) {
    String covUrl = covIt->second;
    config.folder_covers.erase(covIt);
    config.folder_covers[toFolder] = covUrl;
    saveConfigLocked();
  }

  scanFoldersLocked();
  scanTracksLocked();
  clampCurrentIndexLocked();
  xSemaphoreGive(audioMutex);
  sendJson(200, String("{\"ok\":true,\"folder\":\"") + toFolder + "\"}");
}

void handleFolderDelete() {
  if (!requireAdminPin()) return;
  String targetFolder = server.hasArg("f") ? sanitizeFolderName(server.arg("f")) : String("");
  if (targetFolder.length() == 0 || targetFolder == "/") {
    sendJson(400, "{\"ok\":false,\"error\":\"Invalid folder path\"}");
    return;
  }

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  bool wasActive = (currentFolder == targetFolder);
  xSemaphoreGive(audioMutex);
  if (wasActive) stopAudioAndWaitUnlocked(true);

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  String targetFs = toLibraryFsPath(targetFolder);
  File dir = LittleFS.open(targetFs);
  if (!dir || !dir.isDirectory()) {
    if (dir) dir.close();
    xSemaphoreGive(audioMutex);
    sendJson(404, "{\"ok\":false,\"error\":\"Folder not found\"}");
    return;
  }
  std::vector<String> filesToRemove;
  File entry = dir.openNextFile();
  while (entry) {
    if (!entry.isDirectory()) {
      String fname = String(entry.name());
      int sl = fname.lastIndexOf('/');
      if (sl >= 0) fname = fname.substring(sl + 1);
      filesToRemove.push_back(targetFs + "/" + fname);
    }
    entry.close();
    entry = dir.openNextFile();
  }
  dir.close();
  for (const auto& p : filesToRemove) {
    LittleFS.remove(p);
  }
  bool removed = LittleFS.rmdir(targetFs);
  if (wasActive) {
    currentFolder = "/";
    if (config.default_folder == targetFolder) {
      config.default_folder = "/";
      saveConfigLocked();
    }
    pausedTrackPath = "";
    pausedFileOffset = 0;
    activePlaylistMode = false;
  }
  if (config.folder_covers.erase(targetFolder) > 0) {
    saveConfigLocked();
  }
  scanFoldersLocked();
  scanTracksLocked();
  clampCurrentIndexLocked();
  xSemaphoreGive(audioMutex);
  sendJson(removed ? 200 : 500, removed ? "{\"ok\":true}" : "{\"ok\":false,\"error\":\"Delete failed\"}");
}

static String snapshotPlayingTrackLocked() {
  return (!trackList.empty() && currentIndex >= 0 && currentIndex < (int)trackList.size())
           ? trackList[currentIndex]
           : "";
}

static void restoreTrackIndexLocked(const String& playingTrack) {
  if (playingTrack.length() > 0) {
    for (size_t i = 0; i < trackList.size(); i++) {
      if (trackList[i] == playingTrack) {
        currentIndex = i;
        break;
      }
    }
  }
  clampCurrentIndexLocked();
  saveFolderPlaylistLocked(currentFolder, trackList);
}

void handleReorder() {
  JsonDocument doc;
  if (server.hasArg("plain") && !deserializeJson(doc, server.arg("plain")) && doc.is<JsonArray>()) {
    {
      ScopedLock lk(audioMutex);
      String playingTrack = snapshotPlayingTrackLocked();
      trackList.clear();
      for (const char* t : doc.as<JsonArray>()) {
        if (t && strlen(t) > 0) {
          String safeT = sanitizeFilename(String(t));
          if (safeT.length() > 0) trackList.push_back(safeT);
        }
      }
      restoreTrackIndexLocked(playingTrack);
    }
    sendText(200, "Reordered");
    return;
  }
  sendText(400, "Invalid Data");
}

void handleSortTracks() {
  if (!server.hasArg("mode")) {
    sendText(400, "Missing mode");
    return;
  }
  String mode = server.arg("mode");
  {
    ScopedLock lk(audioMutex);
    String playingTrack = snapshotPlayingTrackLocked();
    if (mode == "az") {
      std::sort(trackList.begin(), trackList.end());
    } else if (mode == "za") {
      std::sort(trackList.begin(), trackList.end(), std::greater<String>());
    }
    restoreTrackIndexLocked(playingTrack);
  }
  sendText(200, "Sorted");
}

void handleVerifyPin() {
  if (server.hasArg("plain")) {
    JsonDocument doc;
    if (!deserializeJson(doc, server.arg("plain")) && doc["pin"].is<const char*>()) {
      String submitted = String(doc["pin"].as<const char*>());
      submitted.trim();
      xSemaphoreTake(audioMutex, portMAX_DELAY);
      bool ok = (config.admin_pin.length() == 0 || submitted == config.admin_pin);
      xSemaphoreGive(audioMutex);
      if (ok) {
        sendJson(200, "{\"ok\":true}");
      } else {
        sendJson(403, "{\"ok\":false,\"error\":\"Invalid PIN\"}");
      }
      return;
    }
  }
  sendJson(400, "{\"ok\":false,\"error\":\"Invalid JSON\"}");
}

void handlePlayUrl() {
  String rawUrl = server.hasArg("u") ? server.arg("u") : String("");
  rawUrl.trim();
  if (rawUrl.length() == 0) {
    sendJson(400, "{\"ok\":false,\"error\":\"Missing url\"}");
    return;
  }

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  if (rawUrl.startsWith("https://") && config.stream_relay_url.length() > 0) {
    rawUrl = config.stream_relay_url + rawUrl;
  }
  bool isHttps = false;
  String host, path;
  uint16_t port = 80;
  if (!parseHttpUrlParts(rawUrl, isHttps, host, port, path)) {
    xSemaphoreGive(audioMutex);
    sendJson(400, "{\"ok\":false,\"error\":\"Only http:// and https:// streams are supported\"}");
    return;
  }

  isAlarming = false;
  isFading   = false;
  activePlaylistMode = false;
  pendingUrlStr      = rawUrl;
  pendingUrlType     = server.hasArg("type") ? server.arg("type") : String("radio");
  pendingUrlId       = server.hasArg("id") ? server.arg("id") : String("");
  pendingUrlTitle    = server.hasArg("title") ? server.arg("title") : rawUrl;
  pendingUrlStartSec = server.hasArg("sec") ? max(0, static_cast<int>(server.arg("sec").toInt())) : 0;

  if (isAudioSinkReady()) {
    btPendingPlay = false;
    btPendingUrl  = false;
    lastWarningMsg = "";
    isPlaying = true;
    pendingAudioCmd = AUDIO_CMD_PLAY_URL;
    updateStatusLed();
    if (audioTaskHandle != NULL) {
      xTaskNotifyGive(audioTaskHandle);
    }
    xSemaphoreGive(audioMutex);
    sendCmdReply();
    return;
  }

  isPlaying = false;
  btPendingPlay = false;
  btPendingUrl  = true;
  lastWarningMsg = "Connecting to Bluetooth speaker...";
  updateStatusLed();
  xSemaphoreGive(audioMutex);

  if (!startPriorityConnectAsync()) {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    btPendingUrl = false;
    lastWarningMsg = "No Bluetooth speaker configured";
    updateStatusLed();
    xSemaphoreGive(audioMutex);
    flashLedNonBlocking(LED_RED, 600);
  }
  sendCmdReply();
}

void handleSeek() {
  bool hasSec = server.hasArg("sec");
  bool hasDelta = server.hasArg("delta");
  if (!hasSec && !hasDelta) {
    sendJson(400, "{\"ok\":false,\"error\":\"Missing sec or delta\"}");
    return;
  }

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  int curSec = static_cast<int>(currentPosSec);
  int durSec = static_cast<int>(currentDurationSec);
  int targetSec = hasSec ? static_cast<int>(server.arg("sec").toInt())
                         : (curSec + static_cast<int>(server.arg("delta").toInt()));
  if (targetSec < 0) targetSec = 0;
  if (durSec > 0 && targetSec > durSec) targetSec = durSec;

  if (isPlaying && !isUrlStream && audioDecoderActive && currentAudioFd >= 0) {
    pendingSeekSec = targetSec;
    pendingAudioCmd = AUDIO_CMD_SEEK;
    currentPosSec = static_cast<uint32_t>(targetSec);
    if (audioTaskHandle != NULL) {
      xTaskNotifyGive(audioTaskHandle);
    }
  } else if (!isPlaying && pausedTrackPath.length() > 0 && currentTrackBitrate > 0) {
    pausedFileOffset = currentTrackId3End + static_cast<size_t>((static_cast<uint64_t>(targetSec) * currentTrackBitrate) / 8ULL);
    currentPosSec = static_cast<uint32_t>(targetSec);
  }
  xSemaphoreGive(audioMutex);
  sendCmdReply();
}

void handleConfig() {
  if (server.method() == HTTP_GET) {
    JsonDocument doc;
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    ConfigManager::toJson(config, doc, false);
    xSemaphoreGive(audioMutex);
    sendJsonDoc(200, doc);
    return;
  }
  if (server.method() == HTTP_POST) {
    if (server.hasArg("plain")) {
      JsonDocument doc;
      if (!deserializeJson(doc, server.arg("plain"))) {
        bool noReboot = server.hasArg("noreboot") && server.arg("noreboot") != "0";
        xSemaphoreTake(audioMutex, portMAX_DELAY);
        String prevLang = config.language;
        ConfigManager::fromJson(config, doc, true, noReboot);
        bool langChanged = (config.language != prevLang);
        btPreferCoex = (config.bt_coex_mode == "prefer_bt");
        saveConfigLocked();
        applyBtCoexState();
        xSemaphoreGive(audioMutex);
        if (langChanged) i18nLoadLanguage(config.language);

        sendText(200, "Saved");
        if (noReboot) {
          applyDisplayConfig();
          applyAudioOutputConfig();
          initCi1302Asr();
          ledColorSet = false;
          updateStatusLed();
        } else {
          delay(500);
          ESP.restart();
        }
        return;
      }
    }
    sendText(400, "Invalid JSON");
  }
}

void handleWebRequest() {
  httpReqCount = httpReqCount + 1;
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  bool suppressProbes = config.http_suppress_probes;
  xSemaphoreGive(audioMutex);

  if (server.method() == HTTP_OPTIONS) {
    if (suppressProbes) {
      server.sendHeader("Access-Control-Max-Age", "86400");
    }
    server.send(204, "text/plain; charset=utf-8", "");
    return;
  }

  String uri = server.uri();

  if (suppressProbes && (uri == "/favicon.ico" || uri == "/robots.txt" || uri.startsWith("/apple-touch-icon"))) {
    server.sendHeader("Cache-Control", "public, max-age=86400");
    server.send(204, "text/plain; charset=utf-8", "");
    return;
  }

  if (uri == "/") {
    handleRoot();
    return;
  }
  if (uri == "/setup") {
    handleSetup();
    return;
  }
  if (uri == "/status" || uri == "/status/all") {
    handleStatus();
    return;
  }
  if (uri == "/library") {
    handleLibrary();
    return;
  }
  if (uri == "/stream") {
    handleStream();
    return;
  }
  if (uri == "/cover") {
    handleCover();
    return;
  }
  if (uri == "/identity") {
    handleIdentity();
    return;
  }
  if (uri == "/capabilities") {
    handleCapabilities();
    return;
  }
  if (uri == "/peers") {
    handlePeers();
    return;
  }
  if (uri == "/languages") {
    handleLanguages();
    return;
  }
  if (uri == "/mute") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    isMuted = !isMuted;
    xSemaphoreGive(audioMutex);
    sendCmdReply();
    return;
  }
  if (uri == "/stop") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    btPendingPlay = false;
    btPendingAlarm = false;
    cancelAlarmLocked();
    pausedTrackPath = "";
    pausedFileOffset = 0;
    xSemaphoreGive(audioMutex);
    sendCmdReply();
    return;
  }
  if (uri == "/gamepad/status") {
    handleGamepadStatus();
    return;
  }
  if (uri == "/gamepad/scan" && server.method() == HTTP_POST) {
    handleGamepadScan();
    return;
  }
  if (uri == "/gamepad/forget" && server.method() == HTTP_POST) {
    handleGamepadForget();
    return;
  }
  if (uri == "/api/feed-proxy") {
    handleFeedProxy();
    return;
  }
  if (uri == "/asr/status") {
    handleAsrStatus();
    return;
  }
  if (uri == "/asr/words") {
    if (server.method() == HTTP_GET) {
      handleAsrWordsGet();
    } else if (server.method() == HTTP_POST) {
      handleAsrWordsPost();
    } else if (server.method() == HTTP_DELETE) {
      handleAsrWordsDelete();
    } else {
      server.send(405, "application/json; charset=utf-8", "{\"ok\":false,\"error\":\"Method not allowed\"}");
    }
    return;
  }
  if (uri == "/asr/words/delete" && server.method() == HTTP_POST) {
    handleAsrWordsDelete();
    return;
  }
  if (uri == "/asr/test" && server.method() == HTTP_POST) {
    handleAsrTest();
    return;
  }
  if (uri == "/logs") {
    handleLogs();
    return;
  }
  if (uri == "/logs/clear" && server.method() == HTTP_POST) {
    handleLogsClear();
    return;
  }
  if (uri == "/reboot") {
    handleReboot();
    return;
  }
  if (uri == "/wifi_scan") {
    handleWifiScan();
    return;
  }
  if (uri == "/cancel_alarm") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    btPendingPlay = false;
    btPendingAlarm = false;
    cancelAlarmLocked();
    xSemaphoreGive(audioMutex);
    sendCmdReply();
    return;
  }
  if (uri == "/toggle") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (isAlarming) {
      btPendingPlay = false;
      cancelAlarmLocked();
      xSemaphoreGive(audioMutex);
    } else if (isPlaying) {
      btPendingPlay = false;
      stopPlaybackLocked();
      xSemaphoreGive(audioMutex);
    } else if (btPendingPlay) {
      btPendingPlay = false;
      lastWarningMsg = "";
      updateStatusLed();
      xSemaphoreGive(audioMutex);
#if HAS_CLASSIC_BT_A2DP
  #if HAS_CLASSIC_BT_A2DP
    esp_bt_gap_cancel_discovery();
#endif
      btConnectActive = false;
      btConnPhase = BT_PHASE_IDLE;
      isBtConnecting = false;
      pendingConnectReady = false;
      btConnectReadyToDial = false;
      esp_coex_preference_set(ESP_COEX_PREFER_BALANCE);
#endif
    } else {
      int idx = currentIndex;
      xSemaphoreGive(audioMutex);
      requestPlayOrReconnect(idx, false);
    }
    sendCmdReply();
    return;
  }
  if (uri == "/next") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    bool plMode = activePlaylistMode;
    int nextIdx = 0;
    bool hasPlTarget = false;
    if (plMode) {
      int step = loopSingle ? 0 : 1;
      hasPlTarget = selectPlaylistEntryLocked(activePlaylistId, activePlaylistIdx + step, nextIdx);
    }
    xSemaphoreGive(audioMutex);
    if (plMode && hasPlTarget) {
      requestPlayOrReconnect(nextIdx, false);
    } else {
      requestPlayOrReconnect(0, true);
    }
    sendCmdReply();
    return;
  }
  if (uri == "/prev") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    bool plMode = activePlaylistMode;
    int idx = currentIndex - 1;
    bool hasPlTarget = false;
    if (plMode) {
      hasPlTarget = selectPlaylistEntryLocked(activePlaylistId, activePlaylistIdx - 1, idx);
    }
    xSemaphoreGive(audioMutex);
    requestPlayOrReconnect(idx, false);
    sendCmdReply();
    return;
  }
  if (uri == "/play") {
    if (server.hasArg("i")) {
      xSemaphoreTake(audioMutex, portMAX_DELAY);
      activePlaylistMode = false;
      xSemaphoreGive(audioMutex);
      requestPlayOrReconnect(server.arg("i").toInt(), false);
    }
    sendCmdReply();
    return;
  }
  if (uri == "/play_playlist") {
    if (!server.hasArg("id") || server.arg("id").length() == 0) {
      sendJsonErr(400, "Missing id");
      return;
    }
    String plId = server.arg("id");
    int itemIdx = server.hasArg("i") ? server.arg("i").toInt() : 0;
    int outTrackIdx = 0;
    bool ok = false;
    {
      ScopedLock lk(audioMutex);
      ok = selectPlaylistEntryLocked(plId, itemIdx, outTrackIdx);
    }
    if (!ok) {
      sendJsonErr(404, "Playlist or track not found");
      return;
    }
    requestPlayOrReconnect(outTrackIdx, false);
    sendCmdReply();
    return;
  }
  if (uri == "/folder") {
    if (!server.hasArg("f")) {
      sendText(400, "Missing folder");
      return;
    }
    String safeFolder = sanitizeFolderName(server.arg("f"));
    if (safeFolder.length() == 0) {
      sendText(400, tr(STR_ERR_INVALID_FOLDER));
      return;
    }
    {
      ScopedLock lk(audioMutex);
      isAlarming = false;
      isFading   = false;
      btPendingPlay = false;
      activePlaylistMode = false;
      switchFolderLocked(safeFolder, isAudioSinkReady(), true);
      config.default_folder = currentFolder;
      saveConfigLocked();
    }
    sendText(200, "OK");
    return;
  }
  if (uri == "/folder_next" || uri == "/folder_prev") {
    int step = (uri == "/folder_next") ? 1 : -1;
    {
      ScopedLock lk(audioMutex);
      stepFolderLocked(step);
    }
    sendCmdReply();
    return;
  }
  if (uri == "/folder_rename") {
    handleFolderRename();
    return;
  }
  if (uri == "/folder_delete") {
    handleFolderDelete();
    return;
  }
  if (uri == "/delete") {
    if (!requireAdminPin()) return;
    if (!server.hasArg("f")) {
      sendText(400, "Missing filename");
      return;
    }
    String safeTarget = sanitizeFilename(server.arg("f"));
    if (safeTarget.length() == 0 || isReservedSystemFile(safeTarget)) {
      sendText(400, tr(STR_ERR_INVALID_FILENAME));
      return;
    }

    stopAudioAndWaitUnlocked(true);
    {
      ScopedLock lk(audioMutex);
      String path = getTrackFullPath(currentFolder, safeTarget);
      LittleFS.remove(path);
      if (path == pausedTrackPath) {
        pausedTrackPath = "";
        pausedFileOffset = 0;
      }
      switchFolderLocked(currentFolder, false, false);
      saveFolderPlaylistLocked(currentFolder, trackList);
    }
    sendText(200, "OK");
    return;
  }
  if (uri == "/reorder" && server.method() == HTTP_POST) {
    handleReorder();
    return;
  }
  if (uri == "/sort_tracks") {
    handleSortTracks();
    return;
  }
  if (uri == "/shuffle") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    shuffleMode = !shuffleMode;
    config.shuffle = shuffleMode;
    saveConfigLocked();
    xSemaphoreGive(audioMutex);
    sendCmdReply();
    return;
  }
  if (uri == "/loop") {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    loopSingle = !loopSingle;
    config.loop_single = loopSingle;
    saveConfigLocked();
    xSemaphoreGive(audioMutex);
    sendCmdReply();
    return;
  }
  if (uri == "/vol") {
    if (server.hasArg("v")) {
      int v = constrain(server.arg("v").toInt(), 0, 100);
      xSemaphoreTake(audioMutex, portMAX_DELAY);
      isFading = false;
      currentVolume = v;
      xSemaphoreGive(audioMutex);
    }
    sendCmdReply();
    return;
  }
  if (uri == "/sleep") {
    if (server.hasArg("m")) {
      long mins = server.arg("m").toInt();
      xSemaphoreTake(audioMutex, portMAX_DELAY);
      if (mins > 0) {
        sleepTimerActive = true;
        sleepEndMillis = millis() + static_cast<uint32_t>(mins) * 60000UL;
      } else {
        sleepTimerActive = false;
        sleepEndMillis = 0;
      }
      xSemaphoreGive(audioMutex);
    }
    sendCmdReply();
    return;
  }
  if (uri == "/bt_reconnect") {
    if (isBtConnected) {
      server.send(200, "text/plain; charset=utf-8", "Connected");
      return;
    }
    bool started = startPriorityConnectAsync();
    server.send(started ? 200 : 400, "text/plain; charset=utf-8", started ? "Connecting" : "No speaker configured");
    return;
  }
  if (uri == "/bt_connect") {
    if (!server.hasArg("name") || server.arg("name").length() == 0) {
      server.send(400, "text/plain; charset=utf-8", "Missing name");
      return;
    }
    String spk = server.arg("name");
    startSpeakerConnectAsync(spk, true);
    server.send(200, "text/plain; charset=utf-8", "Connecting");
    return;
  }
  if (uri == "/bt_speakers" && server.method() == HTTP_POST) {
    if (server.hasArg("plain")) {
      JsonDocument doc;
      if (!deserializeJson(doc, server.arg("plain")) && doc["bt_speakers"].is<JsonArray>()) {
        xSemaphoreTake(audioMutex, portMAX_DELAY);
        config.bt_speakers.clear();
        for (const char* s : doc["bt_speakers"].as<JsonArray>()) {
          if (s && strlen(s) > 0) config.bt_speakers.push_back(String(s));
        }
        saveConfigLocked();
        xSemaphoreGive(audioMutex);
        server.send(200, "text/plain; charset=utf-8", "Saved");
        return;
      }
    }
    server.send(400, "text/plain; charset=utf-8", "Invalid Data");
    return;
  }
  if (uri == "/bt_scan_start") {
    startBtScanAsync();
    server.send(200, "application/json; charset=utf-8", "{\"scanning\":true}");
    return;
  }
  if (uri == "/bt_scan_results") {
    JsonDocument doc;
    bool scanning = false;
    std::vector<BtDiscoveredDevice> snapshot;

    if (btMutex && xSemaphoreTake(btMutex, portMAX_DELAY) == pdTRUE) {
      scanning = isBtScanning;
      snapshot = btDiscovered;
      xSemaphoreGive(btMutex);
    }

    doc["scanning"] = scanning;
    serializeBtDiscoveredToArray(doc["devices"].to<JsonArray>(), snapshot);
    sendJsonDoc(200, doc);
    return;
  }
  if (uri == "/bt_scan") {
    startBtScanAsync();
    uint32_t start = millis();
    while (millis() - start < (BT_SCAN_DURATION_MS + 200)) {
      processBluetoothScan();
      processBluetoothConnection();
      processVolumeFade();
      processButton();
      updateStatusLed();

      bool stillScanning = false;
      if (btMutex && xSemaphoreTake(btMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
        stillScanning = isBtScanning;
        xSemaphoreGive(btMutex);
      }
      if (!stillScanning) break;
      feedCore1Watchdog();
      delay(25);
    }

    std::vector<BtDiscoveredDevice> snapshot;
    if (btMutex && xSemaphoreTake(btMutex, portMAX_DELAY) == pdTRUE) {
      isBtScanning = false;
      snapshot = btDiscovered;
      xSemaphoreGive(btMutex);
    }
#if HAS_CLASSIC_BT_A2DP
    esp_bt_gap_cancel_discovery();
#endif

    JsonDocument doc;
    serializeBtDiscoveredToArray(doc.to<JsonArray>(), snapshot);
    sendJsonDoc(200, doc);
    return;
  }
  if (uri == "/alarms") {
    handleJsonCollectionEndpoint(AppPaths::ALARMS_TMP, AppPaths::ALARMS_JSON, "[]", true, loadAlarmsLocked, true);
    return;
  }
  if (uri == "/verify_pin" && server.method() == HTTP_POST) {
    handleVerifyPin();
    return;
  }
  if (uri == "/schedules") {
    handleJsonCollectionEndpoint(
      AppPaths::SCHEDULES_TMP, AppPaths::SCHEDULES_JSON,
      "{\"quiet_hours\":{\"enabled\":false,\"start\":\"21:00\",\"end\":\"06:30\",\"days\":[]},\"rules\":[]}",
      false, []() { loadSchedulesLocked(); lastSchedRuleEpochMin = -1; });
    return;
  }
  if (uri == "/playlists") {
    handleJsonCollectionEndpoint(AppPaths::PLAYLISTS_TMP, AppPaths::PLAYLISTS_JSON, "[]", true, loadPlaylistsLocked);
    return;
  }
  if (uri == "/devices") {
    handleJsonCollectionEndpoint(AppPaths::DEVICES_TMP, AppPaths::DEVICES_JSON, "[]", true, nullptr);
    return;
  }
  if (uri == "/audiobooks") {
    handleJsonCollectionEndpoint(AppPaths::AUDIOBOOKS_TMP, AppPaths::AUDIOBOOKS_JSON, "[]", true, nullptr);
    return;
  }
  if (uri == "/themes") {
    if (server.method() == HTTP_POST && !requireAdminPin()) return;
    handleJsonCollectionEndpoint(AppPaths::THEMES_TMP, AppPaths::THEMES_JSON, "{}", false, loadDisplayThemeLocked);
    return;
  }
  if (uri == "/feeds") {
    handleJsonCollectionEndpoint(AppPaths::FEEDS_TMP, AppPaths::FEEDS_JSON, "{\"stations\":[],\"podcasts\":[]}", false, nullptr);
    return;
  }
  if (uri == "/play_url") {
    handlePlayUrl();
    return;
  }
  if (uri == "/seek") {
    handleSeek();
    return;
  }
  if (uri == "/config") {
    handleConfig();
    return;
  }

  if (handleStaticAsset(uri)) {
    return;
  }

  server.send(404, "text/plain; charset=utf-8", "Not Found");
}

inline void initWebServer() {
  server.enableCORS(true);
  server.on("/upload", HTTP_POST, []() {
    server.send(uploadErrorCode, "text/plain; charset=utf-8", uploadErrorMsg);
  }, handleFileUpload);

  server.on("/ota", HTTP_POST, []() {
    if (otaAuthFailed) {
      sendJsonErr(403, tr(STR_ERR_INVALID_PIN));
    } else if (otaSuccess && !Update.hasError()) {
      sendText(200, "OK");
      delay(500);
      ESP.restart();
    } else {
      sendText(500, "FAIL");
    }
  }, handleOTA);

  const char* headerKeys[] = {"If-None-Match", "Range", "X-Admin-Pin"};
  server.collectHeaders(headerKeys, 3);
  server.onNotFound(handleWebRequest);
  server.begin();
}
