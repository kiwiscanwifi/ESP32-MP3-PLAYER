/**
 * @file scheduler_alarms.h
 * Project: MP3-M5Stack-Core2-AWS
 * @brief Alarm, quiet-hours, scheduled fade/stop rules, and sleep timer persistence & evaluation.
 *
 * Dependencies: Arduino.h, LittleFS.h, ArduinoJson.h, app_paths.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/MP3-M5Stack-Core2-AWS
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>
#include <LittleFS.h>
#include <ArduinoJson.h>

/** @brief Load alarms from /alarms.json (caller must hold audioMutex). */
void loadAlarmsLocked() {
  alarmList.clear();
  if (!LittleFS.exists(AppPaths::ALARMS_JSON)) return;
  File file = LittleFS.open(AppPaths::ALARMS_JSON, "r");
  if (!file) return;

  JsonDocument doc;
  if (!deserializeJson(doc, file)) {
    JsonArray arr = doc.as<JsonArray>();
    for (JsonObject obj : arr) {
      AlarmItem item;
      item.time    = obj["time"]    | "07:00";
      item.folder  = obj["folder"]  | "/";
      item.vol     = obj["vol"]     | 80;
      item.enabled = obj["enabled"] | true;
      for (int d : obj["days"].as<JsonArray>()) {
        item.days.push_back(d);
      }
      alarmList.push_back(item);
    }
  }
  file.close();
}

void saveAlarmsLocked() {
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();
  for (const auto& al : alarmList) {
    JsonObject obj = arr.add<JsonObject>();
    obj["time"] = al.time;
    obj["folder"] = al.folder;
    obj["vol"] = al.vol;
    obj["enabled"] = al.enabled;
    JsonArray days = obj["days"].to<JsonArray>();
    for (int d : al.days) days.add(d);
  }
  File f = LittleFS.open(AppPaths::ALARMS_JSON, "w");
  if (f) {
    serializeJson(doc, f);
    f.close();
  }
}

void loadSchedulesLocked() {
  quietHours = QuietHoursConfig{};
  scheduleRules.clear();
  if (!LittleFS.exists(AppPaths::SCHEDULES_JSON)) return;
  File file = LittleFS.open(AppPaths::SCHEDULES_JSON, "r");
  if (!file) return;

  JsonDocument doc;
  if (!deserializeJson(doc, file) && doc.is<JsonObject>()) {
    if (doc["quiet_hours"].is<JsonObject>()) {
      JsonObject qh = doc["quiet_hours"].as<JsonObject>();
      quietHours.enabled = qh["enabled"] | false;
      quietHours.start   = qh["start"]   | "21:00";
      quietHours.end     = qh["end"]     | "06:30";
      if (qh["days"].is<JsonArray>()) {
        for (int d : qh["days"].as<JsonArray>()) quietHours.days.push_back(d);
      }
    }
    if (doc["rules"].is<JsonArray>()) {
      for (JsonObject rObj : doc["rules"].as<JsonArray>()) {
        ScheduleRule r;
        r.id      = rObj["id"]      | "";
        r.type    = rObj["type"]    | "stop";
        r.time    = rObj["time"]    | "21:00";
        r.vol     = constrain(rObj["vol"] | 40, 0, 100);
        r.fadeMin = constrain(rObj["fadeMin"] | 10, 0, 180);
        r.enabled = rObj["enabled"] | true;
        if (rObj["days"].is<JsonArray>()) {
          for (int d : rObj["days"].as<JsonArray>()) r.days.push_back(d);
        }
        scheduleRules.push_back(r);
      }
    }
  }
  file.close();
}

void loadPlaylistsLocked() {
  customPlaylists.clear();
  if (!LittleFS.exists(AppPaths::PLAYLISTS_JSON)) return;
  File file = LittleFS.open(AppPaths::PLAYLISTS_JSON, "r");
  if (!file) return;

  JsonDocument doc;
  if (!deserializeJson(doc, file) && doc.is<JsonArray>()) {
    for (JsonObject obj : doc.as<JsonArray>()) {
      CustomPlaylist pl;
      pl.id   = obj["id"]   | "";
      pl.name = obj["name"] | "Playlist";
      if (obj["items"].is<JsonArray>()) {
        for (JsonObject it : obj["items"].as<JsonArray>()) {
          PlaylistEntry e;
          e.folder = sanitizeFolderName(it["folder"] | "/");
          if (e.folder.length() == 0) e.folder = "/";
          e.track  = sanitizeFilename(it["track"] | "");
          if (e.track.length() > 0) pl.items.push_back(e);
        }
      }
      if (pl.id.length() > 0) customPlaylists.push_back(pl);
    }
  }
  file.close();
}

void savePlaylistsLocked() {
  JsonDocument doc;
  JsonArray arr = doc.to<JsonArray>();
  for (const auto& pl : customPlaylists) {
    JsonObject obj = arr.add<JsonObject>();
    obj["id"]   = pl.id;
    obj["name"] = pl.name;
    JsonArray items = obj["items"].to<JsonArray>();
    for (const auto& e : pl.items) {
      JsonObject it = items.add<JsonObject>();
      it["folder"] = e.folder;
      it["track"]  = e.track;
    }
  }
  File f = LittleFS.open(AppPaths::PLAYLISTS_JSON, "w");
  if (f) {
    serializeJson(doc, f);
    f.close();
  }
}

// --- Process Smooth Alarm Volume Fade-In (Called on Core 1) ---
void processVolumeFade() {
  if (!isFading) return;
  xSemaphoreTake(audioMutex, portMAX_DELAY);
  if (!isFading || !isPlaying) {
    xSemaphoreGive(audioMutex);
    return;
  }

  uint32_t elapsed = millis() - fadeStartMs;
  int newVol;

  if (elapsed >= fadeDurationMs || fadeDurationMs == 0) {
    newVol = fadeTargetVol;
    isFading = false;
  } else {
    float progress = (float)elapsed / (float)fadeDurationMs;
    newVol = fadeStartVol + (int)((fadeTargetVol - fadeStartVol) * progress);
  }

  newVol = constrain(newVol, 0, 100);
  if (newVol != lastFadeAppliedVol) {
    lastFadeAppliedVol = newVol;
    currentVolume = newVol;
  }
  xSemaphoreGive(audioMutex);
}

/** @brief Evaluate sleep timer, alarms, quiet hours, and schedule rules on Core 1 (non-blocking). */
void checkTimersAndAlarms() {
  static uint32_t lastTimerCheckMs = 0;
  uint32_t nowMs = millis();
  if (nowMs - lastTimerCheckMs < 500) return;
  lastTimerCheckMs = nowMs;

  if (sleepTimerActive) {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (sleepTimerActive && static_cast<int32_t>(sleepEndMillis - millis()) <= 0) {
      sleepTimerActive = false;
      sleepEndMillis = 0;
      cancelAlarmLocked();
    }
    xSemaphoreGive(audioMutex);
  }

  time_t nowEpoch = time(nullptr);
  if (nowEpoch < 1700000000) return;

  time_t currentEpochMin = nowEpoch / 60;
  if (currentEpochMin == lastEvaluatedEpochMin && currentEpochMin == preAlarmProbeEpochMin && currentEpochMin == lastSchedRuleEpochMin) {
    return;
  }

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  std::vector<AlarmItem> alarmsCopy = alarmList;
  QuietHoursConfig qhCopy = quietHours;
  std::vector<ScheduleRule> rulesCopy = scheduleRules;
  xSemaphoreGive(audioMutex);

  if (currentEpochMin != lastSchedRuleEpochMin) {
    lastSchedRuleEpochMin = currentEpochMin;
    if (!rulesCopy.empty()) {
      struct tm ruleTm;
      localtime_r(&nowEpoch, &ruleTm);
      char ruleTimeBuf[16];
      snprintf(ruleTimeBuf, sizeof(ruleTimeBuf), "%02d:%02d", ruleTm.tm_hour, ruleTm.tm_min);
      String ruleTimeStr = String(ruleTimeBuf);

      for (const auto& r : rulesCopy) {
        if (!r.enabled || r.time != ruleTimeStr) continue;
        bool dayMatch = r.days.empty() || (std::find(r.days.begin(), r.days.end(), ruleTm.tm_wday) != r.days.end());
        if (!dayMatch) continue;

        if (r.type == "stop") {
          xSemaphoreTake(audioMutex, portMAX_DELAY);
          btPendingPlay = false;
          btPendingAlarm = false;
          cancelAlarmLocked();
          xSemaphoreGive(audioMutex);
        } else if (r.type == "fade") {
          xSemaphoreTake(audioMutex, portMAX_DELAY);
          isFading = true;
          fadeStartMs = millis();
          fadeDurationMs = static_cast<uint32_t>(max(0, r.fadeMin)) * 60000UL;
          fadeStartVol = currentVolume;
          fadeTargetVol = constrain(r.vol, 0, 100);
          lastFadeAppliedVol = currentVolume;
          xSemaphoreGive(audioMutex);
        }
      }
    }
  }

  if (alarmsCopy.empty()) {
    lastEvaluatedEpochMin = currentEpochMin;
    return;
  }

  // Pre-Alarm Probe at T-60s
  if (currentEpochMin != preAlarmProbeEpochMin) {
    time_t probeSec = (currentEpochMin + 1) * 60;
    struct tm probeTm;
    localtime_r(&probeSec, &probeTm);
    if (!isWithinQuietHours(probeTm, qhCopy)) {
      char nextTimeBuf[16];
      snprintf(nextTimeBuf, sizeof(nextTimeBuf), "%02d:%02d", probeTm.tm_hour, probeTm.tm_min);
      String nextTimeStr = String(nextTimeBuf);

      for (const auto& al : alarmsCopy) {
        if (!al.enabled || al.time != nextTimeStr) continue;
        bool dayMatch = al.days.empty() || (std::find(al.days.begin(), al.days.end(), probeTm.tm_wday) != al.days.end());
        if (dayMatch) {
          preAlarmProbeEpochMin = currentEpochMin;
          if (!isAudioSinkReady()) {
            startPriorityConnectAsync();
          }
          break;
        }
      }
    }
  }

  time_t startMin = currentEpochMin;
  if (lastEvaluatedEpochMin != -1 && currentEpochMin > lastEvaluatedEpochMin) {
    time_t delta = currentEpochMin - lastEvaluatedEpochMin;
    if (delta <= 2) {
      startMin = lastEvaluatedEpochMin + 1;
    }
  }
  lastEvaluatedEpochMin = currentEpochMin;

  for (time_t evalMin = startMin; evalMin <= currentEpochMin; evalMin++) {
    if (evalMin == lastTriggeredEpochMin) continue;

    time_t evalSec = evalMin * 60;
    struct tm evalTm;
    localtime_r(&evalSec, &evalTm);
    if (isWithinQuietHours(evalTm, qhCopy)) continue;
    char timeBuf[16];
    snprintf(timeBuf, sizeof(timeBuf), "%02d:%02d", evalTm.tm_hour, evalTm.tm_min);
    String evalStr = String(timeBuf);

    for (const auto& al : alarmsCopy) {
      if (!al.enabled || al.time != evalStr) continue;
      bool dayMatch = al.days.empty() || (std::find(al.days.begin(), al.days.end(), evalTm.tm_wday) != al.days.end());
      if (dayMatch) {
        lastTriggeredEpochMin = evalMin;
        if (isAudioSinkReady()) {
          ScopedLock lk(audioMutex);
          launchAlarmLocked(al);
        } else {
          xSemaphoreTake(audioMutex, portMAX_DELAY);
          pendingAlarmItem = al;
          pendingAlarmTimeStr = evalStr;
          btPendingAlarm = true;
          xSemaphoreGive(audioMutex);
          if (!startPriorityConnectAsync()) {
            xSemaphoreTake(audioMutex, portMAX_DELAY);
            lastWarningMsg = "Alarm at " + evalStr + " skipped: No Bluetooth speaker configured";
            btPendingAlarm = false;
            xSemaphoreGive(audioMutex);
            flashLedNonBlocking(LED_RED, 600);
          }
        }
        return;
      }
    }
  }
}
