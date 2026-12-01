/**
 * @file web_streaming.h
 * Project: ESP32-MP3-PLAYER
 * @brief Static LittleFS web asset streaming (/setup, /, /*.js, /*.css, /stream) with ETag & A2DP safeguard.
 *
 * Dependencies: Arduino.h, web_helpers.h, LittleFS.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 */
#pragma once
#include <Arduino.h>
#include "web_helpers.h"

/** @brief Serve LittleFS /setup.html[.gz] or fall back to PROGMEM SETUP_HTML rescue portal. */
inline void handleSetup() {
  int fd = -1;
  bool isGzip = false;
  size_t totalBytes = 0;

  {
    ScopedLock lk(audioMutex);
    fd = ::open("/littlefs/public/setup.html.gz", O_RDONLY);
    if (fd >= 0) {
      isGzip = true;
    } else {
      fd = ::open("/littlefs/public/setup.html", O_RDONLY);
    }
    if (fd >= 0) {
      struct stat st = {};
      if (::fstat(fd, &st) == 0 && st.st_size > 0) {
        totalBytes = static_cast<size_t>(st.st_size);
      } else {
        ::close(fd);
        fd = -1;
      }
    }
  }

  if (fd >= 0 && totalBytes > 0) {
    server.sendHeader("Cache-Control", "no-cache");
    if (isGzip) {
      server.sendHeader("Content-Encoding", "gzip");
      server.sendHeader("Vary", "Accept-Encoding");
    }
    server.setContentLength(totalBytes);
    server.send(200, "text/html; charset=utf-8", "");
    streamFdToClient(fd, totalBytes, 0, false, false, 0);
    return;
  }
  server.send_P(200, "text/html; charset=utf-8", SETUP_HTML);
}

void handleRoot() {
  if (apModeActive) {
    handleSetup();
    return;
  }

  size_t totalBytes = 0;
  size_t firstRead = 0;
  int fd = -1;
  bool isGzip = false;
  bool useEtag = true;
  char etagBuf[48] = "";

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  useEtag = config.http_etag_cache;
  uint32_t rev = indexHtmlRevision;
  fd = ::open("/littlefs/public/index.html.gz", O_RDONLY);
  if (fd >= 0) {
    isGzip = true;
  } else {
    fd = ::open("/littlefs/public/index.html", O_RDONLY);
  }
  if (fd >= 0) {
    struct stat st = {};
    if (::fstat(fd, &st) == 0 && st.st_size > 0) {
      totalBytes = static_cast<size_t>(st.st_size);
      snprintf(etagBuf, sizeof(etagBuf), "\"%u-%ld-%u-%d\"",
               static_cast<unsigned>(totalBytes),
               static_cast<long>(st.st_mtime),
               static_cast<unsigned>(rev),
               isGzip ? 1 : 0);
      if (useEtag && server.hasHeader("If-None-Match") && server.header("If-None-Match") == etagBuf) {
        ::close(fd);
        xSemaphoreGive(audioMutex);
        server.sendHeader("ETag", etagBuf);
        server.sendHeader("Cache-Control", "no-cache");
        server.send(304, "text/plain; charset=utf-8", "");
        return;
      }
      size_t toRead = (totalBytes > sizeof(httpSlowBuf.rootChunk)) ? sizeof(httpSlowBuf.rootChunk) : totalBytes;
      ssize_t n = ::read(fd, httpSlowBuf.rootChunk, toRead);
      if (n > 0) firstRead = static_cast<size_t>(n);
    }
  }
  if (fd < 0 || totalBytes == 0 || firstRead == 0) {
    Serial.printf("[ROOT] /littlefs/index.html unreadable (fd=%d, size=%u, firstRead=%u, errno=%d)\n",
                  fd,
                  static_cast<unsigned int>(totalBytes),
                  static_cast<unsigned int>(firstRead),
                  errno);
    if (fd >= 0) ::close(fd);
    xSemaphoreGive(audioMutex);
    handleSetup();
    return;
  }
  bool wasPlayingBeforeRoot = false;
  if (isPlaying && !isAlarming && isBtConnected) {
    wasPlayingBeforeRoot = true;
    stopPlaybackLocked();
  }
  xSemaphoreGive(audioMutex);

  if (wasPlayingBeforeRoot) {
    waitAudioStoppedUnlocked();
  }

  bool suspendedA2dp = false;
#if HAS_CLASSIC_BT_A2DP
  if (isBtConnected && isBtAudioStarted) {
    suspendedA2dp = true;
    lastMediaCheckMs = millis();
    esp_a2d_media_ctrl(ESP_A2D_MEDIA_CTRL_SUSPEND);
    uint32_t tSusp = millis();
    while (isBtAudioStarted && isBtConnected && (millis() - tSusp < 350)) {
      delay(10);
    }
  }
#endif

  if (useEtag && etagBuf[0] != '\0') {
    server.sendHeader("ETag", etagBuf);
    server.sendHeader("Cache-Control", "no-cache");
  } else {
    server.sendHeader("Cache-Control", "no-store");
  }
  if (isGzip) {
    server.sendHeader("Content-Encoding", "gzip");
    server.sendHeader("Vary", "Accept-Encoding");
  }
  server.setContentLength(totalBytes);
  server.send(200, "text/html; charset=utf-8", "");

  streamFdToClient(fd, totalBytes, 0, true, true, firstRead);

#if HAS_CLASSIC_BT_A2DP
  if (suspendedA2dp && isBtConnected) {
    lastMediaCheckMs = millis();
    esp_a2d_media_ctrl(ESP_A2D_MEDIA_CTRL_START);
    uint32_t tRes = millis();
    while (!isBtAudioStarted && isBtConnected && (millis() - tRes < 400)) {
      delay(10);
    }
  }
#else
  (void)suspendedA2dp;
#endif
  if (wasPlayingBeforeRoot && isAudioSinkReady() && !isUploading) {
    xSemaphoreTake(audioMutex, portMAX_DELAY);
    if (!trackList.empty()) {
      playTrackLocked(currentIndex);
    }
    xSemaphoreGive(audioMutex);
  }
  applyBtCoexState();
}

void handleStream() {
  if (server.method() != HTTP_GET && server.method() != HTTP_HEAD) {
    server.send(405, "text/plain; charset=utf-8", "Method Not Allowed");
    return;
  }

  String rawFolder = server.hasArg("f") ? server.arg("f") : String("/");
  String rawTrack  = server.hasArg("t") ? server.arg("t") : String("");
  if (rawFolder.indexOf("..") >= 0 || rawTrack.indexOf("..") >= 0) {
    server.send(403, "text/plain; charset=utf-8", "Forbidden");
    return;
  }

  String safeFolder = sanitizeFolderName(rawFolder);
  String safeTrack  = sanitizeFilename(rawTrack);
  if (safeFolder.length() == 0 || safeTrack.length() == 0 ||
      (!safeTrack.endsWith(".mp3") && !safeTrack.endsWith(".MP3"))) {
    server.send(400, "text/plain; charset=utf-8", "Invalid stream parameters");
    return;
  }

  String vfsPath = String("/littlefs") + getTrackFullPath(safeFolder, safeTrack);
  int fd = ::open(vfsPath.c_str(), O_RDONLY);
  if (fd < 0) {
    server.send(404, "text/plain; charset=utf-8", "Track not found");
    return;
  }

  struct stat st = {};
  if (::fstat(fd, &st) != 0 || st.st_size <= 0) {
    ::close(fd);
    server.send(404, "text/plain; charset=utf-8", "Track empty");
    return;
  }

  size_t fileSize = static_cast<size_t>(st.st_size);
  size_t rangeStart = 0;
  size_t rangeEnd = fileSize - 1;
  bool isPartial = false;

  if (server.hasHeader("Range")) {
    String rng = server.header("Range");
    rng.trim();
    if (rng.startsWith("bytes=")) {
      String spec = rng.substring(6);
      int comma = spec.indexOf(',');
      if (comma >= 0) spec = spec.substring(0, comma);
      int dash = spec.indexOf('-');
      if (dash >= 0) {
        String sPart = spec.substring(0, dash);
        String ePart = spec.substring(dash + 1);
        sPart.trim();
        ePart.trim();
        if (sPart.length() > 0) {
          rangeStart = static_cast<size_t>(strtoul(sPart.c_str(), nullptr, 10));
          if (rangeStart >= fileSize) {
            ::close(fd);
            server.sendHeader("Content-Range", String("bytes */") + String(fileSize));
            server.send(416, "text/plain; charset=utf-8", "Range Not Satisfiable");
            return;
          }
          if (ePart.length() > 0) {
            rangeEnd = static_cast<size_t>(strtoul(ePart.c_str(), nullptr, 10));
            if (rangeEnd >= fileSize) rangeEnd = fileSize - 1;
          }
          if (rangeEnd < rangeStart) rangeEnd = rangeStart;
          size_t maxWindowEnd = rangeStart + 65535U;
          if (maxWindowEnd < fileSize - 1 && rangeEnd > maxWindowEnd) {
            rangeEnd = maxWindowEnd;
          }
          isPartial = true;
        }
      }
    }
  }

  size_t sendLen = rangeEnd - rangeStart + 1;
  server.sendHeader("Accept-Ranges", "bytes");
  server.sendHeader("Cache-Control", "no-store");
  server.sendHeader("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length");
  if (isPartial) {
    String cr = String("bytes ") + String(rangeStart) + "-" + String(rangeEnd) + "/" + String(fileSize);
    server.sendHeader("Content-Range", cr);
  }
  server.setContentLength(sendLen);
  server.send(isPartial ? 206 : 200, "audio/mpeg", "");

  if (server.method() == HTTP_HEAD) {
    ::close(fd);
    return;
  }

  if (rangeStart > 0) {
    ::lseek(fd, static_cast<off_t>(rangeStart), SEEK_SET);
  }

  streamFdToClient(fd, sendLen, 2, false, false, 0);
}

void handleCover() {
  if (server.method() != HTTP_GET && server.method() != HTTP_HEAD) {
    server.send(405, "text/plain; charset=utf-8", "Method Not Allowed");
    return;
  }
  String rawFolder = server.hasArg("f") ? server.arg("f") : String("/");
  if (rawFolder.indexOf("..") >= 0) {
    server.send(403, "text/plain; charset=utf-8", "Forbidden");
    return;
  }
  String safeFolder = sanitizeFolderName(rawFolder);
  if (safeFolder.length() == 0) {
    server.send(400, "text/plain; charset=utf-8", "Invalid folder");
    return;
  }

  String base = String("/littlefs") + toLibraryFsPath(safeFolder);
  String jpgPath = base + "/cover.jpg";
  String pngPath = base + "/cover.png";
  const char* mime = "image/jpeg";
  int fd = ::open(jpgPath.c_str(), O_RDONLY);
  if (fd < 0) {
    fd = ::open(pngPath.c_str(), O_RDONLY);
    mime = "image/png";
  }
  if (fd < 0) {
    server.send(404, "text/plain; charset=utf-8", "Cover not found");
    return;
  }

  struct stat st = {};
  if (::fstat(fd, &st) != 0 || st.st_size <= 0) {
    ::close(fd);
    server.send(404, "text/plain; charset=utf-8", "Cover empty");
    return;
  }

  size_t fileSize = static_cast<size_t>(st.st_size);
  server.sendHeader("Cache-Control", "public, max-age=86400");
  server.setContentLength(fileSize);
  server.send(200, mime, "");
  if (server.method() == HTTP_HEAD) {
    ::close(fd);
    return;
  }

  streamFdToClient(fd, fileSize, 1, false, false, 0);
}


const char* mimeForPath(const String& path) {
  if (path.endsWith(".html")) return "text/html; charset=utf-8";
  if (path.endsWith(".js"))   return "application/javascript; charset=utf-8";
  if (path.endsWith(".css"))  return "text/css; charset=utf-8";
  if (path.endsWith(".json")) return "application/json; charset=utf-8";
  if (path.endsWith(".svg"))  return "image/svg+xml";
  if (path.endsWith(".png"))  return "image/png";
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".ico"))  return "image/x-icon";
  return "application/octet-stream";
}

bool handleStaticAsset(const String& uri) {
  if (server.method() != HTTP_GET && server.method() != HTTP_HEAD) return false;
  if (uri.indexOf("..") >= 0 || uri.indexOf('\\') >= 0) return false;
  if (!(uri.endsWith(".js") || uri.endsWith(".css") || uri.endsWith(".html") ||
        uri.endsWith(".svg") || uri.endsWith(".png") || uri.endsWith(".jpg") || uri.endsWith(".ico") ||
        (uri.startsWith("/lang/") && uri.endsWith(".json")))) {
    return false;
  }
  String baseName = uri;
  int sl = baseName.lastIndexOf('/');
  if (sl >= 0) baseName = baseName.substring(sl + 1);
  if (isReservedSystemFile(baseName)) return false;

  bool isGzip = false;
  auto tryOpenAsset = [&](const String& base) -> int {
    isGzip = false;
    int f = ::open((base + ".gz").c_str(), O_RDONLY);
    if (f >= 0) {
      isGzip = true;
      return f;
    }
    return ::open(base.c_str(), O_RDONLY);
  };

  int fd = -1;
  if (uri.startsWith("/lang/") && uri.endsWith(".json")) {
    fd = tryOpenAsset(String("/littlefs") + uri);
  } else if (uri.startsWith("/public/")) {
    fd = tryOpenAsset(String("/littlefs") + uri);
  } else {
    fd = tryOpenAsset(String("/littlefs/public") + uri);
    if (fd < 0 && !uri.startsWith("/resources/") && !uri.startsWith("/cdn/")) {
      fd = tryOpenAsset(String("/littlefs/public/resources") + uri);
    }
  }
  if (fd < 0) return false;

  struct stat st = {};
  if (::fstat(fd, &st) != 0 || st.st_size <= 0) {
    ::close(fd);
    return false;
  }

  size_t totalBytes = static_cast<size_t>(st.st_size);
  char etagBuf[48];
  snprintf(etagBuf, sizeof(etagBuf), "\"%u-%ld-%u-%d\"",
           static_cast<unsigned>(totalBytes),
           static_cast<long>(st.st_mtime),
           static_cast<unsigned>(indexHtmlRevision),
           isGzip ? 1 : 0);

  xSemaphoreTake(audioMutex, portMAX_DELAY);
  bool useEtag = config.http_etag_cache;
  xSemaphoreGive(audioMutex);

  if (useEtag && server.hasHeader("If-None-Match") && server.header("If-None-Match") == etagBuf) {
    ::close(fd);
    server.sendHeader("ETag", etagBuf);
    server.sendHeader("Cache-Control", "public, max-age=86400");
    server.send(304, "text/plain; charset=utf-8", "");
    return true;
  }

  if (useEtag) {
    server.sendHeader("ETag", etagBuf);
    server.sendHeader("Cache-Control", "public, max-age=86400");
  } else {
    server.sendHeader("Cache-Control", "no-store");
  }
  if (isGzip) {
    server.sendHeader("Content-Encoding", "gzip");
    server.sendHeader("Vary", "Accept-Encoding");
  }
  server.setContentLength(totalBytes);
  server.send(200, mimeForPath(uri), "");
  if (server.method() == HTTP_HEAD) {
    ::close(fd);
    return true;
  }

  streamFdToClient(fd, totalBytes, 0, false, false, 0);
  return true;
}
