/**
 * @file web_upload_ota.h
 * Project: ESP32-MP3-PLAYER
 * @brief LittleFS multipart file upload handler (POST /upload) and Dual-OTA firmware updater (POST /ota).
 *
 * Dependencies: Arduino.h, LittleFS.h, Update.h, web_helpers.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>
#include "web_helpers.h"

/** @brief Handle LittleFS multipart file uploads with Admin PIN check, space check, and atomic temp rename. */
void handleFileUpload() {
  HTTPUpload& upload = server.upload();

  if (upload.status == UPLOAD_FILE_START) {
    uploadFailed = false;
    uploadErrorCode = 200;
    uploadErrorMsg = "OK";
    uploadUsingTemp = false;
    currentUploadTargetPath = "";
    currentUploadWritePath = "";

    if (!checkAdminPinValue()) {
      uploadFailed = true;
      uploadErrorCode = 403;
      uploadErrorMsg = tr(STR_ERR_INVALID_PIN);
      return;
    }
    String safeName = sanitizeFilename(upload.filename);
    if (safeName.length() == 0 || AppPaths::isReservedSystemFile(safeName)) {
      uploadFailed = true;
      uploadErrorCode = 400;
      uploadErrorMsg = tr(STR_ERR_INVALID_FILENAME);
      return;
    }

    xSemaphoreTake(audioMutex, portMAX_DELAY);
    wasPlayingBeforeUpload = isPlaying && !isAlarming;
    cancelAlarmLocked();
    bool needWaitStop = audioDecoderActive || (pendingAudioCmd == AUDIO_CMD_STOP);
    xSemaphoreGive(audioMutex);
    if (needWaitStop) {
      waitAudioStoppedUnlocked();
    }
    xSemaphoreTake(audioMutex, portMAX_DELAY);

    bool uploadToRoot = (server.hasArg("root") && server.arg("root") != "0") ||
                        AppPaths::isWebGuiRootFile(safeName) ||
                        AppPaths::isWebGuiResourceFile(safeName);
    String targetPath;
    if (AppPaths::isWebGuiCdnFile(safeName)) {
      ensureDirsExistLocked(AppPaths::DIR_CDN);
      targetPath = String(AppPaths::DIR_CDN) + "/" + safeName;
    } else if (uploadToRoot) {
      if (AppPaths::isWebGuiResourceFile(safeName) ||
          safeName.endsWith(".js") || safeName.endsWith(".css") ||
          safeName.endsWith(".svg") || safeName.endsWith(".ico") ||
          safeName.endsWith(".png") || safeName.endsWith(".jpg") || safeName.endsWith(".jpeg")) {
        ensureDirsExistLocked(AppPaths::DIR_RESOURCES);
        targetPath = String(AppPaths::DIR_RESOURCES) + "/" + safeName;
      } else if (AppPaths::isWebGuiRootFile(safeName)) {
        ensureDirsExistLocked(AppPaths::DIR_PUBLIC);
        targetPath = String(AppPaths::DIR_PUBLIC) + "/" + safeName;
      } else {
        targetPath = String("/") + safeName;
      }
    } else {
      ensureDirsExistLocked(toLibraryFsPath(currentFolder));
      targetPath = getTrackFullPath(currentFolder, safeName);
    }

    size_t totalB = LittleFS.totalBytes();
    size_t usedB  = LittleFS.usedBytes();
    size_t freeB  = (totalB > usedB) ? (totalB - usedB) : 0;

    size_t existingSize = 0;
    if (LittleFS.exists(targetPath)) {
      File ef = LittleFS.open(targetPath, "r");
      if (ef) {
        existingSize = ef.size();
        ef.close();
      }
    }

    int reqLen = server.clientContentLength();
    size_t estFileBytes = 0;
    if (reqLen > 0) {
      estFileBytes = (reqLen > 1024) ? static_cast<size_t>(reqLen - 1024) : static_cast<size_t>(reqLen);
    }

    if (existingSize > 0 && freeB >= estFileBytes + MIN_FS_MARGIN) {
      currentUploadWritePath = AppPaths::UPLOAD_TMP;
      uploadUsingTemp = true;
    } else if (freeB + existingSize >= estFileBytes + MIN_FS_MARGIN) {
      currentUploadWritePath = targetPath;
      uploadUsingTemp = false;
    } else {
      uploadFailed = true;
      uploadErrorCode = 507;
      uploadErrorMsg = tr(STR_ERR_INSUFFICIENT_SPACE);
      updateStatusLed();
      xSemaphoreGive(audioMutex);
      return;
    }

    fsUploadFile = LittleFS.open(currentUploadWritePath, "w");
    if (!fsUploadFile) {
      uploadFailed = true;
      uploadErrorCode = 500;
      uploadErrorMsg = tr(STR_ERR_OPEN_UPLOAD);
      updateStatusLed();
      xSemaphoreGive(audioMutex);
      return;
    }

    currentUploadTargetPath = targetPath;
    isUploading = true;
    updateStatusLed();
    xSemaphoreGive(audioMutex);
  } else if (upload.status == UPLOAD_FILE_WRITE) {
    feedCore1Watchdog();
    if (uploadFailed || !fsUploadFile) return;
    if (fsUploadFile.write(upload.buf, upload.currentSize) != upload.currentSize) {
      xSemaphoreTake(audioMutex, portMAX_DELAY);
      fsUploadFile.close();
      if (currentUploadWritePath.length() > 0) LittleFS.remove(currentUploadWritePath);
      uploadFailed = true;
      uploadErrorCode = 507;
      uploadErrorMsg = tr(STR_ERR_STORAGE_FULL);
      isUploading = false;
      updateStatusLed();
      xSemaphoreGive(audioMutex);
    }
  } else if (upload.status == UPLOAD_FILE_END) {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (fsUploadFile) fsUploadFile.close();

    if (!uploadFailed) {
      if (uploadUsingTemp) {
        LittleFS.remove(currentUploadTargetPath);
        if (!LittleFS.rename(currentUploadWritePath, currentUploadTargetPath)) {
          LittleFS.remove(currentUploadWritePath);
          uploadFailed = true;
          uploadErrorCode = 500;
          uploadErrorMsg = tr(STR_ERR_FINALIZE_UPLOAD);
        }
      }
      if (!uploadFailed) {
        if (currentUploadTargetPath == AppPaths::INDEX_HTML_GZ) {
          LittleFS.remove(AppPaths::INDEX_HTML);
          indexHtmlRevision = indexHtmlRevision + 1;
        } else if (currentUploadTargetPath == AppPaths::INDEX_HTML) {
          LittleFS.remove(AppPaths::INDEX_HTML_GZ);
          indexHtmlRevision = indexHtmlRevision + 1;
        } else if (currentUploadTargetPath == AppPaths::SETUP_HTML_GZ) {
          LittleFS.remove(AppPaths::SETUP_HTML);
          indexHtmlRevision = indexHtmlRevision + 1;
        } else if (currentUploadTargetPath == AppPaths::SETUP_HTML) {
          LittleFS.remove(AppPaths::SETUP_HTML_GZ);
          indexHtmlRevision = indexHtmlRevision + 1;
        } else if (currentUploadTargetPath == AppPaths::GUI_VERSION_JSON) {
          loadGuiVersionLocked();
          indexHtmlRevision = indexHtmlRevision + 1;
        } else if (currentUploadTargetPath == AppPaths::THEMES_JSON) {
          loadDisplayThemeLocked();
          indexHtmlRevision = indexHtmlRevision + 1;
        } else if (currentUploadTargetPath.endsWith(".js") || currentUploadTargetPath.endsWith(".css")) {
          indexHtmlRevision = indexHtmlRevision + 1;
        }
        if (currentUploadTargetPath.endsWith(".mp3") || currentUploadTargetPath.endsWith(".MP3") ||
            currentUploadTargetPath.endsWith(".jpg") || currentUploadTargetPath.endsWith(".png")) {
          switchFolderLocked(currentFolder, false, false);
          saveFolderPlaylistLocked(currentFolder, trackList);
        }
      }
    }

    isUploading = false;
    if (!uploadFailed && wasPlayingBeforeUpload && !trackList.empty() && isAudioSinkReady()) {
      playTrackLocked(currentIndex);
    }
    updateStatusLed();
    xSemaphoreGive(audioMutex);
  } else if (upload.status == UPLOAD_FILE_ABORTED) {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (fsUploadFile) fsUploadFile.close();
    if (currentUploadWritePath.length() > 0) {
      LittleFS.remove(currentUploadWritePath);
    }
    uploadFailed = true;
    uploadErrorCode = 499;
    uploadErrorMsg = tr(STR_ERR_UPLOAD_ABORTED);
    isUploading = false;
    updateStatusLed();
    xSemaphoreGive(audioMutex);
  }
}

void handleOTA() {
  HTTPUpload& upload = server.upload();

  if (upload.status == UPLOAD_FILE_START) {
    otaSuccess = false;
    otaAuthFailed = false;
    if (!checkAdminPinValue()) {
      otaAuthFailed = true;
      return;
    }
    stopAudioAndWaitUnlocked(true);
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    otaMutexHeld = true;
    setLedColor(LED_CYAN);

    const esp_partition_t* runningPart = esp_ota_get_running_partition();
    const esp_partition_t* nextOtaPart = esp_ota_get_next_update_partition(NULL);
    if (!nextOtaPart || nextOtaPart == runningPart) {
      Serial.println("[OTA] Rejected: single-app partition table has no secondary OTA slot");
      otaSuccess = false;
    } else if (!Update.begin(UPDATE_SIZE_UNKNOWN)) {
      Update.printError(Serial);
    }
  } else if (upload.status == UPLOAD_FILE_WRITE) {
    feedCore1Watchdog();
    if (Update.isRunning()) {
      if (Update.write(upload.buf, upload.currentSize) != upload.currentSize) {
        Update.printError(Serial);
      }
    }
  } else if (upload.status == UPLOAD_FILE_END) {
    if (Update.isRunning()) {
      if (!Update.hasError() && upload.totalSize >= 4096) {
        otaSuccess = Update.end(true);
        if (!otaSuccess) {
          Update.printError(Serial);
        }
      } else {
        Update.abort();
        otaSuccess = false;
      }
    }
    updateStatusLed();
    if (otaMutexHeld) {
      xSemaphoreGive(audioMutex);
      otaMutexHeld = false;
    }
  } else if (upload.status == UPLOAD_FILE_ABORTED) {
    if (Update.isRunning()) {
      Update.abort();
    }
    otaSuccess = false;
    updateStatusLed();
    if (otaMutexHeld) {
      xSemaphoreGive(audioMutex);
      otaMutexHeld = false;
    }
  }
}
