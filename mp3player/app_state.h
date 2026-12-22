/**
 * @file app_state.h
 * Project: ESP32-MP3-PLAYER
 * @brief Global runtime state, FreeRTOS synchronization primitives, audio/PCM ring buffers, and network/BT state.
 *
 * Dependencies: Arduino.h, app_models.h, web_server.h.
 * @author Mark Dyer <intelliservenz@gmail.com> (Blenheim, New Zealand)
 * @see https://github.com/kiwiscanwifi/ESP32-MP3-PLAYER
 * Date: 2026-12-01 | License: MIT
 * Changelog:
 *   - 2026-12-01 (v2.1): Renamed server to PlayerWebServer, converted timers to uint32_t, removed redundant exists() check.
 */
#pragma once
#include <Arduino.h>
#include "app_models.h"
#include "web_server.h"

AppConfig config;

SET_LOOP_TASK_STACK_SIZE(8192);

PlayerWebServer server(80);

// Decoder PCM frame buffer (DRAM) & static RTC_SLOW_MEM read-ahead buffer (3.5 KB MP3 read-ahead = ~150 ms)
static constexpr size_t MP3_PCM_BUF_SAMPS = MAX_NGRAN * MAX_NCHAN * MAX_NSAMP; // 2,304 shorts (4,608 B)
static constexpr size_t STATUS_JSON_BUF_SIZE = 3072;
HMP3Decoder mp3Dec = nullptr;
static short* mp3PcmBuf = nullptr;
static RTC_SLOW_ATTR uint8_t mp3InBuf[MP3_IN_BUF_SIZE];
union SharedHttpSlowBuf {
  uint8_t rootChunk[1436];
};
static RTC_SLOW_ATTR SharedHttpSlowBuf httpSlowBuf;
static char* statusJsonBuf = nullptr;
int currentAudioFd = -1;
size_t currentAudioSize = 0;
size_t currentAudioPos = 0;
int mp3BytesLeft = 0;
uint8_t* mp3ReadPtr = nullptr;
volatile bool audioDecoderActive = false;
String currentPlayingPath = "";
String pausedTrackPath = "";
size_t pausedFileOffset = 0;

// Lock-free Single-Producer Single-Consumer (SPSC) 12 KB PCM Ring Buffer (69.7 ms @ 44.1 kHz stereo 16-bit)
// Producer: Core 0 audioTask | Consumer: Bluedroid A2DP media task (non-blocking)
static uint8_t* pcmRingBuf = nullptr;
static volatile uint32_t pcmRingHead = 0;

/** @brief Allocate a buffer in PSRAM when available, falling back to internal heap. */
inline void* allocPsramOrHeap(size_t sz) {
#if HAS_PSRAM_SUPPORT
  void* p = heap_caps_malloc(sz, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (p) return p;
#endif
  return malloc(sz);
}

/** @brief Allocate core audio/status buffers in PSRAM before BT/Wi-Fi init to preserve internal DRAM. */
inline void initCoreBuffers() {
  if (!mp3PcmBuf)     mp3PcmBuf     = static_cast<short*>(allocPsramOrHeap(MP3_PCM_BUF_SAMPS * sizeof(short)));
  if (!statusJsonBuf) statusJsonBuf = static_cast<char*>(allocPsramOrHeap(STATUS_JSON_BUF_SIZE));
  if (!pcmRingBuf)    pcmRingBuf    = static_cast<uint8_t*>(allocPsramOrHeap(PCM_RING_SIZE));
}
static volatile uint32_t pcmRingTail = 0;
static volatile bool pcmPrimed = false;
static volatile uint32_t pcmBytesWritten = 0;
static volatile uint32_t pcmBytesSentToBt = 0;
static volatile uint32_t pcmUnderrunCalls = 0;
static volatile uint32_t pcmUnderrunBytes = 0;
static volatile uint32_t btCbMaxGapMs = 0;
static volatile uint32_t btCbLastMs = 0;
static volatile uint32_t pcmRingMinAvail = PCM_RING_SIZE;
static volatile bool pcmMidTrackRecovery = false;
static volatile bool btPreferCoex = false;
static volatile uint32_t httpReqCount = 0;
static volatile uint32_t httpTxBytes = 0;
static volatile uint32_t indexHtmlRevision = 1;
static volatile bool isBtAudioStarted = false;
static bool loggedTrackFormat = false;
static uint32_t resamplePhase = 0;
static int16_t resamplePrevL = 0;
static int16_t resamplePrevR = 0;
static bool resampleHasPrev = false;

volatile AudioCommand pendingAudioCmd = AUDIO_CMD_NONE;
volatile int pendingAudioIdx = 0;

size_t currentTrackId3End = 0;
uint32_t currentTrackBitrate = 0;
volatile uint32_t currentPosSec = 0;
volatile uint32_t currentDurationSec = 0;
volatile int pendingSeekSec = 0;

NetworkClient urlStreamHttpClient;
NetworkClientSecure* urlStreamHttpsClient = nullptr;
Client* urlActiveClient = nullptr;

/** @brief Close active HTTP/HTTPS stream client sockets and release TLS wrapper if allocated. */
inline void closeUrlStreamClient() {
  if (urlActiveClient) {
    urlActiveClient->stop();
    urlActiveClient = nullptr;
  }
  urlStreamHttpClient.stop();
  if (urlStreamHttpsClient) {
    urlStreamHttpsClient->stop();
    delete urlStreamHttpsClient;
    urlStreamHttpsClient = nullptr;
  }
}
volatile bool isUrlStream = false;
String currentStreamUrl = "";
String currentStreamType = "";
String currentStreamId = "";
String currentStreamTitle = "";
String pendingUrlStr = "";
String pendingUrlType = "";
String pendingUrlId = "";
String pendingUrlTitle = "";
int pendingUrlStartSec = 0;
volatile bool btPendingUrl = false;
uint32_t lastUrlDataMs = 0;

// FreeRTOS Synchronization (Strict lock order rule: never hold audioMutex and btMutex simultaneously)
SemaphoreHandle_t audioMutex = nullptr;
SemaphoreHandle_t btMutex    = nullptr;
SemaphoreHandle_t spiMutex   = nullptr;
TaskHandle_t audioTaskHandle = NULL;

// Native ESP-IDF Wi-Fi / W5500 Ethernet / Netif / NTP state
static esp_netif_t* staNetif          = nullptr;
static esp_netif_t* apNetif           = nullptr;
static bool wifiDriverInited          = false;
static bool wifiEventsRegistered      = false;
static volatile bool wifiStaConnected = false;
static volatile bool wifiHasIp        = false;
static volatile bool wifiRetryNeeded  = false;
static volatile bool ethConnected     = false;
static char currentIpStr[20]          = "0.0.0.0";
static char wifiIpStr[20]             = "0.0.0.0";
static char ethIpStr[20]              = "0.0.0.0";
static char ntpServerBuf[64]          = NET_DEFAULT_NTP_STR;
static volatile uint8_t wifiLastDisconnectReason = 0;
static char wifiLastErrorStr[32]      = "None";
static uint32_t wifiLastConnectedMs   = 0;
static uint32_t wifiLastDisconnectedMs = 0;
static uint32_t ethLastConnectedMs    = 0;
static uint32_t ethLastDisconnectedMs = 0;
static char asrLastRawHex[32]         = "--";

// MicroSD Storage & Diagnostic Logger State
static bool sdMounted                 = false;
static String sdCardTypeStr           = "";
static uint64_t sdTotalBytes          = 0;
static uint64_t sdUsedBytes           = 0;

// Bluetooth Controller Mode & BLE Gamepad State
static bool btA2dpActive              = false;
static bool bleActive                 = false;
GamepadState gamepadState;

// Pluggable Audio Output, ES8388 Codec, CI1302 ASR & Mute State
volatile bool isMuted                 = false;
volatile bool i2sOutputReady          = false;
bool es8388Detected                   = false;
bool es8388McuDetected                = false;
bool es8388HpInserted                 = false;
bool asrReady                         = false;
bool asrHardwarePresent               = false; // Latched once at boot (not hot-pluggable)
bool ethHardwarePresent               = false; // Latched once at boot (not hot-pluggable)
int asrLastCmdId                      = -1;
String asrLastAction                  = "";
uint32_t asrLastMs                    = 0;

std::vector<String> folderList;
std::vector<String> trackList;
std::vector<AlarmItem> alarmList;
QuietHoursConfig quietHours;
std::vector<ScheduleRule> scheduleRules;
std::vector<CustomPlaylist> customPlaylists;
std::vector<BtDiscoveredDevice> btDiscovered;

bool activePlaylistMode     = false;
String activePlaylistId     = "";
int activePlaylistIdx       = 0;

String currentFolder        = "/";
int currentIndex            = 0;
volatile int currentVolume  = 80;
volatile bool isPlaying     = false;
volatile bool isAlarming    = false;
volatile bool shuffleMode   = false;
volatile bool loopSingle    = false;
bool apModeActive           = false;
bool wifiEnabled            = true;

// Upload, OTA & Radio Pause State
volatile bool isUploading         = false;
bool wasPlayingBeforeUpload       = false;
File fsUploadFile;
String currentUploadTargetPath    = "";
String currentUploadWritePath     = "";
bool uploadUsingTemp              = false;
bool uploadFailed                 = false;
int uploadErrorCode               = 200;
String uploadErrorMsg             = "OK";

bool otaMutexHeld                 = false;
bool otaSuccess                   = false;
bool otaAuthFailed                = false;

// Native Bluetooth State, Discovery & Non-Blocking Connect State Machine
enum BtConnPhase {
  BT_PHASE_IDLE = 0,
  BT_PHASE_WAIT_DISCONN,
  BT_PHASE_DIRECT_PAGE,
  BT_PHASE_INQUIRY,
  BT_PHASE_INQUIRY_CONNECTING
};

volatile bool isBtConnected       = false;
volatile bool isBtConnecting      = false;
volatile bool isBtScanning        = false;
bool btInitialized                = false;
String lastWarningMsg             = "";

String btTargetSpeaker            = "";
bool btConnectActive              = false;
bool btConnectPersistOnSuccess    = false;
BtConnPhase btConnPhase           = BT_PHASE_IDLE;
bool btHasDirectBda               = false;
uint8_t btDirectBda[6]            = {0};
std::vector<String> btConnectQueue;
size_t btConnectIndex             = 0;
uint32_t btConnectAttemptStartMs  = 0;

static uint8_t connectedPeerBda[6] = {0};
static volatile bool hasConnectedPeerBda = false;
static uint8_t pendingConnectBda[6] = {0};
static volatile bool pendingConnectReady = false;
static volatile uint32_t lastMediaCheckMs = 0;
static volatile bool btConnectReadyToDial = false;
static volatile uint32_t btDiscoveryStoppedMs = 0;
static uint8_t lastDialedBda[6] = {0};
static volatile bool btConnFailedEvt = false;
static bool btUnbondRetried = false;

bool btPendingAlarm               = false;
AlarmItem pendingAlarmItem;
String pendingAlarmTimeStr        = "";

volatile bool btPendingPlay       = false;
int btPendingPlayIdx              = 0;

uint32_t btScanStartMs            = 0;

/**
 * @brief Init bluetooth stack.
 */
void initBluetoothStack();
/**
 * @brief Start priority connect async.
 * @return Result from startPriorityConnectAsync.
 */
bool startPriorityConnectAsync();

// Timer, Epoch-Minute Schedule & Fade-In State
bool sleepTimerActive             = false;
uint32_t sleepEndMillis           = 0;
time_t lastEvaluatedEpochMin      = -1;
time_t lastTriggeredEpochMin      = -1;
time_t preAlarmProbeEpochMin      = -1;
time_t lastSchedRuleEpochMin      = -1;

bool isFading                     = false;
uint32_t fadeStartMs              = 0;
uint32_t fadeDurationMs           = 0;
int fadeStartVol                  = 5;
int fadeTargetVol                 = 80;
int lastFadeAppliedVol            = -1;

// Wi-Fi / mDNS Recovery State
uint32_t lastWifiCheckMs              = 0;
uint32_t wifiDisconnectedSinceMs      = 0;
bool mdnsStarted                      = false;

// Runtime GUI Version (loaded from /gui_version.json with compile-time fallback)
String activeGuiVersion               = GUI_VERSION;
String activeUnifiedVersion           = UNIFIED_VERSION;

/** @brief Load active GUI version string from /gui_version.json with compile-time fallback. */
inline void loadGuiVersionLocked() {
  activeGuiVersion     = GUI_VERSION;
  activeUnifiedVersion = String(FW_VERSION) + "." + activeGuiVersion;
  File f = LittleFS.open(AppPaths::GUI_VERSION_JSON, "r");
  if (!f) return;
  JsonDocument doc;
  if (!deserializeJson(doc, f) && doc["gui"].is<const char*>()) {
    String g = String(doc["gui"].as<const char*>());
    g.trim();
    if (g.length() > 0 && g.length() <= 24) {
      activeGuiVersion     = g;
      activeUnifiedVersion = String(FW_VERSION) + "." + activeGuiVersion;
    }
  }
  f.close();
}

/**
 * @brief Init default config maps.
 */
inline void initDefaultConfigMaps() {
  ConfigManager::initDefaults(config);
}
