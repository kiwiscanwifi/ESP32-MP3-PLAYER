/**
 * @file web_server.h
 * Project: ESP32-MP3-PLAYER
 * @brief Custom WebServer subclass with non-destructive raw TCP MSG_PEEK query inspection.
 *
 * Dependencies: Arduino.h, WebServer.h, sys/socket.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Renamed AtomWebServer to generic PlayerWebServer with MSG_PEEK ?all query fast-path.
 */
#pragma once
#include <Arduino.h>
#include <WebServer.h>

/**
 * @brief WebServer subclass that peeks the HTTP request line for "?all" / "&all" flags
 *        before WebServer parses or consumes the socket stream.
 */
class PlayerWebServer : public WebServer {
public:
  bool rawQueryHasAll = false;
  bool rawQueryChecked = false;

  /**
   * @brief Construct the HTTP server on the given TCP port.
   * @param port Listening TCP port (default 80).
   */
  explicit PlayerWebServer(int port = 80) : WebServer(port) {}

  /**
   * @brief Poll incoming client connections, peek query flags, and dispatch WebServer::handleClient().
   */
  void handleClient() override {
    if (_currentStatus == HC_NONE) {
      _currentClient = _server.accept();
      if (!_currentClient) {
        if (_nullDelay) delay(1);
        return;
      }
      _currentStatus = HC_WAIT_READ;
      _statusChange = millis();
      rawQueryHasAll = false;
      rawQueryChecked = false;
    }
    if (_currentStatus == HC_WAIT_READ && !rawQueryChecked && _currentClient.connected()) {
      int sock = _currentClient.fd();
      if (sock >= 0) {
        char peekBuf[96];
        int n = ::recv(sock, peekBuf, sizeof(peekBuf) - 1, MSG_PEEK | MSG_DONTWAIT);
        if (n > 0) {
          rawQueryChecked = true;
          peekBuf[n] = '\0';
          char* nl = strchr(peekBuf, '\r');
          if (nl) *nl = '\0';
          rawQueryHasAll = (strstr(peekBuf, "?all ") != nullptr ||
                            strstr(peekBuf, "?all&") != nullptr ||
                            strstr(peekBuf, "&all ") != nullptr ||
                            strstr(peekBuf, "&all&") != nullptr ||
                            strstr(peekBuf, "?all=") != nullptr ||
                            strstr(peekBuf, "&all=") != nullptr);
        }
      }
    }
    WebServer::handleClient();
  }
};
