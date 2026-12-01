/**
 * @file setup_portal.h
 * Project: ESP32-MP3-PLAYER
 * @brief Minimal PROGMEM emergency rescue HTML portal when LittleFS /setup.html is absent.
 *
 * Dependencies: pgmspace.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Shrunk to compact PROGMEM rescue stub when LittleFS /public/setup.html is absent.
 */
#pragma once
#include <pgmspace.h>

/** @brief Minimal fallback setup/upload HTML stored in flash PROGMEM. */
const char SETUP_HTML[] PROGMEM = R"rawliteral(
<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MP3 Setup Rescue</title>
<style>body{font-family:sans-serif;background:#121212;color:#fff;padding:18px;max-width:420px;margin:auto}input,button{width:100%;padding:10px;margin-top:8px;border-radius:6px;border:1px solid #374151;background:#111827;color:#fff;box-sizing:border-box}button{background:#10b981;color:#000;font-weight:bold;border:none}</style>
</head><body><h2>MP3 Rescue Setup</h2>
<input id="s" placeholder="Wi-Fi SSID"><input id="p" type="password" placeholder="Wi-Fi Password">
<button onclick="fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({wifi_ssid:s.value,wifi_password:p.value})}).then(()=>m.textContent='Rebooting...')">Save &amp; Reboot</button>
<hr style="border-color:#2d3542;margin:16px 0"><input id="f" type="file">
<button onclick="const d=new FormData();d.append('file',f.files[0]);fetch('/upload',{method:'POST',body:d}).then(r=>r.text()).then(t=>m.textContent=t)">Upload File to LittleFS</button>
<p id="m" style="color:#10b981"></p></body></html>
)rawliteral";
