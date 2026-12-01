// Build: 261129
// ATOM MP3 Web GUI — Lean Core Application (v2.1)
// All secondary domain modules (music.js, audiobooks.js, radio.js, cover-editor.js, system-tools.js, system-health.js, system-logs.js, gamepad.js, display-preview.js, core2-modules.js) load strictly on demand.

// --- Core State & Constants ---
let currentTracks = [], allFolders = ['/'], loadedFolder = '/', currentIdx = -1;
let libraryLoaded = false, libraryInFlight = false;
let alarms = [], playlists = [], configData = {}, configLoaded = false;
let extraRules = [], schedType = 'play', editingSched = null;
let volTimer = null, draggingVol = false, lastSentVol = null, toastTimer = null;
let statusPollSec = 5, statusPollTimer = null, statusInFlight = false;
let httpInlineCmdStatus = true, httpPauseHiddenTab = true, httpSuppressProbes = true;
let btScanPollMs = 2000, btScanPollTimer = null;
let activeTab = 'play', tracksView = 'folders', libraryMode = 'music', radioView = 'stations', lastPlayMode = null;
let trackSearchQuery = '';
let delFolderConfirm = false, plTargetTrack = null;
let openBrowsePlId = null, openManagePlId = null, openBookId = null, openPodcastId = null;
let activeSettingsPage = null, parentSettingsPage = null, helpReturnTab = null, lastBtMenuText = 'Disconnected', lastStoragePct = '--', lastStorageText = '-- / -- KB', lastStoragePctNum = 0, lastStorageUsedKB = null, lastStorageTotalKB = null, lastClockText = '';
let hwOffline = false, hwConsecutiveFails = 0, hwLastOkTs = 0, hwLastError = '', hwOfflineToastShown = false;
let settingsMenuMounted = false, mountedCoreSubs = {};
let apiBaseOverride = '', savedDevices = [];
let discoveredPeers = [], peerDiscoveryTimer = null, peerScanInFlight = false;
let hasAdminPin = false, pinUnlocked = false, pendingPinAction = null;
let deferredInstallPrompt = null, pwaStandalone = false;
let localQueue = [], localQueueIdx = -1, localSeeking = false, localVol = 1, localMuted = false;
let localSpeed = 1, localPendingSeek = 0, lastBookmarkSaveTs = 0, lastSpeakerBookSaveTs = 0;
let audiobooks = [], radioStations = [], podcasts = [], podcastEpisodesCache = {};
let editingBookId = null, bookModalSource = 'folder', editingStationId = null;
let pendingStreamFallback = null;
let activeMediaType = 'music', activeMediaId = '', activeStreamTitle = '', activePosSec = 0, activeDurSec = 0;
let seekingMain = false;
let folderCoverUrlMap = {}, folderCoverRev = {}, folderCoverMissing = {}, folderCoverLocalDataUrl = {};
let pendingBookCover = null, coverEditorCtx = null, coverEditorPendingBlob = null, coverEditorRemoved = false;
let lastStatusSnap = null, hasHwDisplay = false, hwDisplayW = 320, hwDisplayH = 240, hwBatteryPct = -1;
let core2BrowseOpen = false, core2BrowseTab = 'folders';
const TOUCH_DEFAULT_MAP = {
  swipe_top: 'cycle_visual',
  swipe_bottom: 'seek_scrub',
  tap_left: 'prev_or_back',
  tap_center: 'toggle',
  tap_right: 'next_or_fwd',
  swipe_up: 'vol_up',
  swipe_down: 'vol_down',
  btn_a: 'prev_or_back',
  btn_b: 'toggle',
  btn_c: 'next_or_fwd'
};
let displayCfg = {
  display_brightness: 80, display_timeout_sec: 60, display_rotation: 0,
  display_show_cover: true, display_clock_standby: true, display_touch_mode: 'both',
  display_visual_style: 'album_art', display_theme: 'emerald', display_clock_face: 'digital',
  display_screensaver_min: 5, display_nav_layout: 'bottom',
  display_touch_profile: 'studio',
  display_touch_map: Object.assign({}, TOUCH_DEFAULT_MAP)
};
const GAMEPAD_DEFAULT_MAP = {
  btn_a: 'toggle', btn_b: 'stop', btn_x: 'folder_next', btn_y: 'folder_prev',
  dpad_up: 'vol_up', dpad_down: 'vol_down', dpad_left: 'prev', dpad_right: 'next',
  btn_l1: 'prev', btn_r1: 'next', btn_start: 'toggle', btn_select: 'mute'
};
let gamepadCfg = { ble_gamepad_en: false, ble_gamepad_mac: '', ble_gamepad_map: Object.assign({}, GAMEPAD_DEFAULT_MAP) };
let gamepadStatus = { connected: false, name: '', mac: '', battery: -1, scanning: false, last_btn: '', last_action: '' };

// Unified firmware core2ExecuteAction() actions shared by display_touch_map, ble_gamepad_map & asr_map
const CORE2_UNIFIED_ACTIONS = [
  ['toggle', 'Play / Pause Toggle'],
  ['stop', 'Stop Playback'],
  ['next', 'Next Track'],
  ['prev', 'Previous Track'],
  ['next_or_fwd', 'Smart Next (+30s / Next Track)'],
  ['prev_or_back', 'Smart Previous (-15s / Prev Track)'],
  ['seek_back_15', 'Seek Back 15s'],
  ['seek_fwd_30', 'Seek Forward 30s'],
  ['vol_up', 'Volume Up (+10%)'],
  ['vol_down', 'Volume Down (-10%)'],
  ['mute', 'Mute / Unmute'],
  ['shuffle', 'Toggle Shuffle'],
  ['loop', 'Toggle Repeat Loop'],
  ['folder_next', 'Next Folder'],
  ['folder_prev', 'Previous Folder'],
  ['sleep_timer', 'Toggle 15m Sleep Timer'],
  ['cycle_visual', 'Cycle Screen Visual Style'],
  ['cycle_theme', 'Cycle Screen Color Theme'],
  ['toggle_browse', 'Toggle Screen Library Browser'],
  ['toggle_standby', 'Toggle Clock Standby Screen'],
  ['none', 'Wake Word Only / No Action']
];
window.CORE2_UNIFIED_ACTIONS = CORE2_UNIFIED_ACTIONS;

let audioCfg = {
  audio_output: 'bt_a2dp', bt_a2dp_en: true, led_mode: 'status', led_brightness: 40
};
let audioStatus = {
  output: 'bt_a2dp', bt_a2dp_en: true, es8388_detected: false, hp_inserted: false,
  muted: false, led_mode: 'status', led_brightness: 40
};
let asrCfg = {
  asr_enabled: true, asr_map: {}
};
let asrStatus = {
  enabled: true, ready: false, uart_rx: 13, uart_tx: 14, baud: 115200,
  word_count: 0, last_cmd_id: -1, last_cmd_hex: '', last_phrase: '', last_action: '', last_ms: 0
};

const GUI_BUILD_DATE = '261129';
const DEFAULT_FW_SEMVER = '2.1';
const LOCAL_SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STATUS_DEFAULTS = {
  bt_connected: false, bt_connecting: false, bt_scanning: false, bt_pending_play: false,
  bt_speaker: '', bt_a2dp_en: true, playing: false, muted: false, alarming: false,
  shuffle: false, loop: false, uploading: false, sleepSec: 0, last_warning: '',
  time: '--:--', vol: 80, folder: '/', track: '', index: -1, media_type: 'music',
  media_id: '', stream_title: '', pos_sec: 0, dur_sec: 0, has_cover: false,
  has_display: false, display_w: 320, display_h: 240, battery_pct: -1,
  gamepad_connected: false, gamepad_name: '', gamepad_mac: '', gamepad_battery: -1,
  audio_output: 'bt_a2dp', es8388_detected: false, hp_inserted: false,
  led_mode: 'status', led_brightness: 40,
  asr_enabled: true, asr_ready: false, asr_last_cmd: -1, asr_last_action: ''
};
const SETTINGS_TITLES = {
  folders: 'Folders & Tracks', playlists: 'Playlists', upload: 'Upload Music',
  audio: 'Audio Output & LEDs', bt: 'Bluetooth Speakers',
  asr: 'Voice Control (ASR)',
  'asr-words': 'Registered Voice Words',
  'asr-editor': 'Add / Edit Voice Word',
  gamepad: 'Bluetooth Gamepad', name: 'Player Name',
  display: 'Display & Screen',
  'display-preview': 'Screen Preview',
  'display-touch': 'Touch Screen',
  'display-visuals': 'Theme',
  'display-hardware': 'Screen Settings',
  startup: 'Startup & Alarms', pin: 'Security PIN',
  wifi: 'Wi-Fi & Clock', health: 'System Health', system: 'System Management',
  ota: 'Software Update', advanced: 'Advanced', logs: 'System Logs',
  tuning: 'Connection Tuning', backup: 'Backup & Restore',
  players: 'Select MP3 Player',
  help: 'Help & Support',
  'help-connection': 'Player Not Responding',
  'help-voice': 'Voice Control Guide',
  'help-audio': 'Audio Output & Quick Start',
  'help-about': 'About This Player',
  'help-contact': 'Contact & Support'
};
const DISPLAY_SUBPAGES = new Set(['display', 'display-preview', 'display-touch', 'display-visuals', 'display-hardware']);
const ASR_SUBPAGES = new Set(['asr', 'asr-words', 'asr-editor']);
const HELP_SUBPAGES = new Set(['help', 'help-connection', 'help-voice', 'help-audio', 'help-about', 'help-contact']);
window.ASR_SUBPAGES = ASR_SUBPAGES;
window.HELP_SUBPAGES = HELP_SUBPAGES;
const SETTINGS_SECTIONS = [
  { heading: 'Library & Audio', items: [
    { sub: 'folders', icon: 'folder', title: 'Folders & Tracks', subText: 'Create, rename, reorder & delete' },
    { sub: 'playlists', icon: 'list-music', title: 'Playlists', subText: 'Mix tracks across folders' },
    { sub: 'upload', icon: 'upload-cloud', title: 'Upload Music', subText: 'Add MP3 files to a folder' },
    { sub: 'audio', icon: 'headphones', title: 'Audio Output & LEDs', subText: 'Auto, BT A2DP, 3.5mm ES8388, Speaker & Side LEDs' },
    { sub: 'bt', icon: 'bluetooth', title: 'Bluetooth Speakers', subText: 'Scan, connect & speaker order' },
    { sub: 'gamepad', icon: 'gamepad-2', title: 'Bluetooth Gamepad', subText: 'Wireless remote & button mapping' }
  ]},
  { heading: 'Player & Personalization', items: [
    { sub: 'name', icon: 'tag', title: 'Player Name', subText: 'Shown in header & browser tab' },
    { sub: 'display', icon: 'monitor', title: 'Display & Screen', subText: 'Built-in screen preview & settings' },
    { sub: 'startup', icon: 'power', title: 'Startup & Alarms', subText: 'Boot volume, auto-play & fade-in' },
    { sub: 'players', icon: 'arrow-left-right', title: 'Select MP3 Player', subText: 'Switch between players on Wi-Fi' },
    { id: 'sm-install-row', icon: 'smartphone', title: 'Add to Home Screen', subText: 'Install as a full-screen phone app', onClick: () => triggerPwaInstall() }
  ]},
  { heading: 'Network & System', items: [
    { sub: 'health', icon: 'activity', title: 'System Health', subText: 'Wi-Fi signal, storage, temperature & diagnostics' },
    { sub: 'asr', icon: 'mic', title: 'Voice Control (ASR)', subText: 'CI1302 wake words, voice commands & actions' },
    { sub: 'system', icon: 'settings', title: 'System Management', subText: 'Network, firmware, security, logs & tuning' }
  ]},
  { heading: 'Help & Support', items: [
    { sub: 'help', icon: 'circle-help', title: 'Help & Support', subText: 'Troubleshooting, voice guide, audio, about & contact' }
  ]}
];

// --- Core DOM & API Helpers ---
const $ = id => document.getElementById(id);
const show = (elOrId, vis) => {
  const el = typeof elOrId === 'string' ? $(elOrId) : elOrId;
  if (el) el.classList.toggle('hidden', !vis);
};
const isHttpUrl = u => /^https?:\/\//i.test((u || '').trim());
const getResumeSec = s => Math.max(0, Math.floor(Number(s) || 0) - 3);
const apiUrl = path => apiBaseOverride ? (apiBaseOverride + path) : path;
const mk = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const ic = (name, cls) => {
  const i = document.createElement('i');
  i.setAttribute('data-lucide', name);
  if (cls) i.className = cls;
  return i;
};
const mkCard = (extra) => mk('div', 'card p-4 ' + (extra || 'space-y-3.5'));
function mkCardHeader(title, desc, icon) {
  const d = mk('div');
  const h = mk('h3', 'text-sm font-bold text-white' + (icon ? ' flex items-center gap-2' : ''));
  if (icon) h.appendChild(ic(icon, 'w-4 h-4 text-emerald-500'));
  h.appendChild(document.createTextNode(title));
  d.appendChild(h);
  if (desc) d.appendChild(mk('p', 'text-xs text-zinc-400 mt-0.5', desc));
  return d;
}
function mkActionsFoot(okLabel, okFn, cancelFn) {
  const w = mk('div', 'space-y-2 pt-2 border-t border-line');
  w.append(
    mkBtn({ cls: 'btn btn-p w-full min-h-[46px] text-sm font-bold', label: okLabel, onClick: okFn }),
    mkBtn({ cls: 'btn w-full min-h-[42px] text-sm text-zinc-300', label: 'Cancel', onClick: cancelFn })
  );
  return w;
}
function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '--';
  if (bytes < 1024) return Math.round(bytes) + ' B';
  const kb = bytes / 1024;
  if (kb < 1024) return (kb >= 100 ? Math.round(kb) : Math.round(kb * 10) / 10) + ' KB';
  const mb = kb / 1024;
  if (mb < 1024) return (mb >= 100 ? mb.toFixed(1) : mb.toFixed(2)) + ' MB';
  const gb = mb / 1024;
  return (gb >= 100 ? gb.toFixed(1) : gb.toFixed(2)) + ' GB';
}
function downloadTextFile(filename, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function refreshIcons(root) {
  if (!window.lucide || typeof window.lucide.createIcons !== 'function') return;
  const scope = typeof root === 'string' ? $(root) : root;
  if (scope) {
    if (scope.querySelector('i[data-lucide]')) window.lucide.createIcons({ root: scope });
  } else {
    window.lucide.createIcons();
  }
}

function postJson(path, body) {
  return fetch(apiUrl(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
async function apiGet(path, fallback) {
  try {
    const r = await fetch(apiUrl(path));
    if (!r.ok) return fallback;
    return await r.json();
  } catch (_) { return fallback; }
}
async function apiSave(path, body, opts) {
  try {
    const r = await postJson(path, body);
    if (r.ok) return { ok: true, status: r.status, res: r };
    if (!opts || !opts.silent) showToast((opts && opts.errPrefix || 'Could not save') + ' (error ' + r.status + ').', true);
    return { ok: false, status: r.status, res: r };
  } catch (_) {
    if (!opts || !opts.silent) showToast((opts && opts.netErr) || 'Could not reach the player.', true);
    return { ok: false, status: 0, res: null };
  }
}
function uploadSingleFileXHR(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl('/upload'), true);
    xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded, e.total); };
    xhr.onload = () => resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, text: xhr.responseText || '' });
    xhr.onerror = () => reject(new Error('Network error'));
    const fd = new FormData(); fd.append('file', file); xhr.send(fd);
  });
}

function mkBtn(opts) {
  const b = mk('button', opts.cls || 'btn');
  b.type = 'button';
  if (opts.id) b.id = opts.id;
  if (opts.title) b.title = opts.title;
  if (opts.ariaLabel) b.setAttribute('aria-label', opts.ariaLabel);
  if (opts.disabled) b.disabled = true;
  if (opts.icon) b.appendChild(ic(opts.icon, opts.icCls || 'w-4 h-4'));
  if (opts.label) b.appendChild(mk('span', opts.lblCls || '', opts.label));
  if (opts.onClick) b.onclick = opts.onClick;
  return b;
}

function populateSelect(selOrId, items, opts) {
  const sel = typeof selOrId === 'string' ? $(selOrId) : selOrId;
  if (!sel) return;
  const o = opts || {};
  const prev = o.preserve ? sel.value : null;
  sel.innerHTML = '';
  if (!items.length && o.emptyLabel !== undefined) {
    const opt = mk('option', '', o.emptyLabel);
    opt.value = '';
    sel.appendChild(opt);
    return;
  }
  items.forEach(it => {
    const val = o.getValue ? o.getValue(it) : (Array.isArray(it) ? it[0] : it);
    const lbl = o.getLabel ? o.getLabel(it) : (Array.isArray(it) ? it[1] : it);
    const opt = mk('option', '', lbl);
    opt.value = val;
    if ((o.selected !== undefined && val === o.selected) || (prev && val === prev)) opt.selected = true;
    sel.appendChild(opt);
  });
}

function mountFormFields(parent, fields) {
  fields.forEach(f => {
    if (f.type === 'grid') {
      const g = mk('div', 'grid gap-2.5 ' + (f.cols === 3 ? 'grid-cols-3' : 'grid-cols-2'));
      mountFormFields(g, f.fields);
      parent.appendChild(g);
    } else if (f.type === 'range') {
      const w = mk('div', 'space-y-1.5');
      const top = mk('div', 'flex items-center justify-between');
      const lbl = mk('label', 'text-xs text-zinc-400', f.label);
      lbl.htmlFor = f.id;
      const valSpan = mk('span', 'font-mono text-xs font-bold text-white tabular-nums');
      const numSpan = Object.assign(mk('span', '', String(f.value ?? 80)), { id: f.valId });
      valSpan.append(numSpan, document.createTextNode('%'));
      top.append(lbl, valSpan);
      const inp = Object.assign(mk('input', 'w-full h-9 block'), {
        type: 'range', id: f.id, min: String(f.min ?? 0), max: String(f.max ?? 100),
        step: String(f.step ?? 10), value: String(f.value ?? 80)
      });
      if (f.ariaLabel) inp.setAttribute('aria-label', f.ariaLabel);
      if (f.onInput) inp.oninput = f.onInput;
      w.append(top, inp);
      if (f.ticks) w.appendChild(mk('div', 'vol-ticks flex justify-between px-1 text-[9px] font-mono text-zinc-500 tabular-nums select-none'));
      parent.appendChild(w);
    } else if (f.type === 'checkboxRow') {
      const lbl = mk('label', 'flex items-center justify-between gap-3 py-1.5 cursor-pointer min-h-[42px]' + (f.borderTop ? ' border-t border-line' : ''));
      const cb = Object.assign(mk('input', 'w-5 h-5 accent-emerald-500 rounded shrink-0'), { type: 'checkbox', id: f.id, checked: !!f.checked });
      if (f.onChange) cb.onchange = f.onChange;
      lbl.append(mk('span', 'text-xs font-medium text-zinc-200', f.label), cb);
      parent.appendChild(lbl);
    } else if (f.type === 'checkbox') {
      const lbl = mk('label', 'flex items-start gap-2.5 cursor-pointer ' + (f.cls || 'text-xs text-zinc-200 py-0.5'));
      const cb = Object.assign(mk('input', f.cbCls || 'mt-0.5'), { type: 'checkbox', id: f.id, checked: !!f.checked });
      if (f.onChange) cb.onchange = f.onChange;
      lbl.append(cb, mk('span', '', f.label));
      parent.appendChild(lbl);
    } else if (f.type === 'select') {
      const w = mk('div', f.wrapCls || '');
      if (f.label) { const l = mk('label', f.labelCls || 'block text-xs text-zinc-400 mb-1.5', f.label); l.htmlFor = f.id; w.appendChild(l); }
      const sel = Object.assign(mk('select', f.cls || 'inp'), { id: f.id });
      if (f.options) populateSelect(sel, f.options, { selected: f.value });
      if (f.onChange) sel.onchange = f.onChange;
      w.appendChild(sel);
      if (f.note) w.appendChild(mk('p', 'text-[11px] text-zinc-400 mt-1.5 leading-relaxed', f.note));
      parent.appendChild(w);
    } else if (f.type === 'textarea') {
      const w = mk('div', f.wrapCls || '');
      if (f.label) { const l = mk('label', 'block text-xs text-zinc-400 mb-1.5', f.label); l.htmlFor = f.id; w.appendChild(l); }
      const ta = Object.assign(mk('textarea', f.cls || 'inp py-2.5 font-mono text-xs min-h-[104px]'), { id: f.id, rows: f.rows || 4, placeholder: f.placeholder || '' });
      w.appendChild(ta);
      if (f.note) w.appendChild(mk('p', 'text-[11px] text-zinc-400 mt-1.5 leading-relaxed', f.note));
      parent.appendChild(w);
    } else {
      const w = mk('div', f.wrapCls || '');
      if (f.wrapId) w.id = f.wrapId;
      if (f.label) { const l = mk('label', f.labelCls || 'block text-xs text-zinc-400 mb-1.5', f.label); l.htmlFor = f.id; w.appendChild(l); }
      const inp = Object.assign(mk('input', f.cls || 'inp'), { type: f.type || 'text', id: f.id, placeholder: f.placeholder || '' });
      if (f.maxLength) inp.maxLength = f.maxLength;
      if (f.min !== undefined) inp.min = String(f.min);
      if (f.max !== undefined) inp.max = String(f.max);
      if (f.inputMode) inp.inputMode = f.inputMode;
      if (f.onInput) inp.oninput = () => f.onInput(inp.value);
      if (f.onEnter) inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); f.onEnter(); } };
      w.appendChild(inp);
      if (f.hintId || f.note) {
        const p = mk('p', 'text-[11px] text-zinc-400 mt-1.5 leading-relaxed', f.note || '');
        if (f.hintId) p.id = f.hintId;
        w.appendChild(p);
      }
      parent.appendChild(w);
    }
  });
}

function mountSubPageHeader(opts) {
  const row = mk('div', 'flex items-center justify-between gap-2.5 pb-1');
  const backBtn = mk('button', 'btn btn-sm min-h-[40px] px-2.5 shrink-0');
  backBtn.type = 'button'; backBtn.setAttribute('aria-label', 'Back');
  backBtn.onclick = opts.onBack;
  backBtn.append(ic('chevron-left', 'w-4 h-4 text-emerald-400'), Object.assign(mk('span', '', opts.backLabel || 'Back'), { id: opts.id + '-back-lbl' }));
  if (opts.subTextId) {
    const box = mk('div', 'min-w-0 flex-1 text-right');
    box.append(mk('h2', 'text-base font-bold text-white truncate', opts.title), Object.assign(mk('p', 'text-xs text-zinc-400 truncate mt-0.5'), { id: opts.subTextId }));
    row.append(backBtn, box);
  } else {
    const h2 = mk('h2', 'text-base font-bold text-white truncate min-w-0 flex items-center justify-end gap-2 text-right');
    if (opts.titleElId) h2.id = opts.titleElId;
    if (opts.icon) h2.appendChild(ic(opts.icon, 'w-4 h-4 shrink-0 ' + (opts.iconCls || 'text-emerald-500')));
    const tSpan = mk('span', 'truncate', opts.title);
    if (opts.titleTextId) tSpan.id = opts.titleTextId;
    h2.appendChild(tSpan);
    row.append(backBtn, h2);
  }
  return row;
}

// --- Lazy Script Module Loader & Sequential Post-Boot Prefetch Queue ---
const lazyModules = {};
const moduleReady = {};
function loadLazyModule(key, src, targetId) {
  if (lazyModules[key]) return lazyModules[key];
  const host = targetId ? $(targetId) : null;
  if (host && !host.children.length) {
    host.innerHTML = '<div class="card p-6 text-center text-xs text-zinc-400">Loading module...</div>';
  }
  lazyModules[key] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => {
      delete lazyModules[key];
      if (host) host.innerHTML = '<div class="card p-5 text-center text-xs text-red-400">Could not load module. Check connection and try again.</div>';
      reject(new Error('Failed to load ' + src));
    };
    document.head.appendChild(s);
  });
  return lazyModules[key];
}

function ensureModule(key, src, targetId, initGlobal) {
  if (!moduleReady[key]) {
    moduleReady[key] = loadLazyModule(key, src, targetId)
      .then(() => { if (initGlobal && typeof window[initGlobal] === 'function') window[initGlobal](); })
      .catch(err => { delete moduleReady[key]; throw err; });
  }
  return moduleReady[key];
}
function ensureMusicModule(targetId) {
  ensureSubPanelShells(['folders', 'playlists', 'upload']);
  return ensureModule('music', '/music.js', targetId, 'initMusicModule');
}
const ensureAudiobooksModule = () => ensureModule('audiobooks', '/audiobooks.js', null, 'initAudiobooksModule');
const ensureRadioModule = () => ensureModule('radio', '/radio.js', null, 'initRadioModule');
const ensureCoverEditorModule = () => ensureModule('cover', '/cover-editor.js');
function ensureSystemToolsModule(targetId) {
  ensureSubPanelShells(['wifi', 'ota', 'tuning', 'backup']);
  return ensureModule('system-tools', '/system-tools.js', targetId);
}

// --- Standardized UI Builders & Confirmations ---
function showToast(msg, err, opts) {
  const t = $('toast');
  if (!t) return;
  const o = opts && typeof opts === 'object' ? opts : {};
  t.innerHTML = '';
  if (o.actionLabel && typeof o.onAction === 'function') {
    t.className = 'absolute z-50 left-1/2 -translate-x-1/2 bottom-[70px] w-[calc(100%-28px)] px-3.5 py-2.5 rounded-xl border text-xs font-medium shadow-xl flex items-center justify-between gap-2.5 ' +
      (err ? 'bg-red-950 border-red-500/50 text-red-100' : 'bg-elevated border-line text-white');
    const txt = mk('span', 'text-left leading-snug flex-1 min-w-0', msg);
    const actBtn = mk('button', 'px-2.5 py-1.5 rounded-lg text-xs font-bold shrink-0 ' + (err ? 'bg-red-500 hover:bg-red-400 text-zinc-950' : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'), o.actionLabel);
    actBtn.type = 'button';
    actBtn.onclick = () => { t.classList.add('hidden'); clearTimeout(toastTimer); o.onAction(); };
    t.append(txt, actBtn);
  } else {
    t.textContent = msg;
    t.className = 'absolute z-50 left-1/2 -translate-x-1/2 bottom-[70px] w-[calc(100%-28px)] px-3.5 py-2.5 rounded-xl border text-xs font-medium shadow-xl text-center ' +
      (err ? 'bg-red-950 border-red-500/40 text-red-200' : 'bg-elevated border-line text-white');
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), o.duration || 3400);
}
function getHardwareConnState() {
  return {
    offline: hwOffline,
    fails: hwConsecutiveFails,
    lastOkTs: hwLastOkTs,
    lastError: hwLastError,
    target: apiBaseOverride || window.location.origin
  };
}
function markHardwareOnline() {
  const wasOffline = hwOffline;
  hwOffline = false;
  hwConsecutiveFails = 0;
  hwLastOkTs = Date.now();
  hwLastError = '';
  hwOfflineToastShown = false;
  show('hdr-offline-btn', false);
  show('offline-banner', false);
  if (wasOffline) {
    showToast('Player hardware reconnected.');
    syncAudioOutputUi();
  }
  if (window.syncHelpLiveStatus) window.syncHelpLiveStatus();
}
function markHardwareOffline(reason, immediate) {
  hwConsecutiveFails += 1;
  hwLastError = reason || 'No response from player';
  if (!immediate && hwConsecutiveFails < 2) return;
  const newlyOffline = !hwOffline;
  hwOffline = true;
  show('hdr-offline-btn', true);
  if ($('offline-banner-text')) {
    $('offline-banner-text').textContent = 'Cannot reach ' + (apiBaseOverride || 'the MP3 player') + '. Tap Help to see what happened and how to fix it.';
  }
  syncAudioOutputUi();
  const bannerOpen = $('offline-banner') && !$('offline-banner').classList.contains('hidden');
  if (!bannerOpen && (newlyOffline || immediate || !hwOfflineToastShown)) {
    hwOfflineToastShown = true;
    showToast('MP3 player hardware is not responding.', true, {
      actionLabel: 'Help',
      onAction: () => openHelpTopic('help-connection'),
      duration: 6500
    });
  }
  if (window.syncHelpLiveStatus) window.syncHelpLiveStatus();
}
function toggleOfflineBanner() {
  const el = $('offline-banner');
  if (!el) return;
  const willShow = el.classList.contains('hidden');
  el.classList.toggle('hidden', !willShow);
  if (willShow) {
    if ($('toast')) { $('toast').classList.add('hidden'); clearTimeout(toastTimer); }
    if ($('app-scroll')) $('app-scroll').scrollTop = 0;
  }
}
function openHelpHub() {
  if (activeTab !== 'settings') helpReturnTab = activeTab;
  else if (!activeSettingsPage) helpReturnTab = null;
  parentSettingsPage = null;
  openSettingsSub('help', true);
}
function openHelpTopic(topic) {
  const target = HELP_SUBPAGES.has(topic) ? topic : 'help';
  if (activeTab !== 'settings') helpReturnTab = activeTab;
  else if (!activeSettingsPage) helpReturnTab = null;
  parentSettingsPage = target === 'help' ? null : 'help';
  openSettingsSub(target, true);
}
Object.assign(window, { getHardwareConnState, toggleOfflineBanner, openHelpHub, openHelpTopic });
function setStatusMsg(elOrId, text, tone) {
  const el = typeof elOrId === 'string' ? $(elOrId) : elOrId;
  if (!el) return;
  const col = tone === 'ok' ? 'text-emerald-400' : (tone === 'err' ? 'text-red-400' : (tone === 'warn' ? 'text-amber-300' : 'text-zinc-400'));
  el.className = 'text-xs font-medium min-h-[16px] ' + col;
  el.textContent = text || '';
}
function syncVolReadout(inputId, outId) {
  const inp = $(inputId), out = $(outId);
  if (!inp || !out) return;
  const v = snapVol(inp.value);
  inp.value = String(v);
  out.textContent = String(v);
}
function syncSegTabs(selector, dataKey, activeVal, baseCls, onCls, offCls) {
  const active = onCls || 'bg-emerald-500 text-zinc-950 font-bold';
  const idle = offCls || 'text-zinc-400 hover:text-zinc-100';
  document.querySelectorAll(selector).forEach(b => {
    const on = b.dataset[dataKey] === activeVal;
    b.className = baseCls + ' ' + (on ? active : idle);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}
function mkCoverEl(opts) {
  const wrap = mk(opts.tag || 'div', opts.boxCls || 'w-12 h-12 rounded-xl bg-elevated border border-line relative overflow-hidden shrink-0');
  if (opts.tag === 'button') {
    wrap.type = 'button';
    if (opts.title) wrap.title = opts.title;
    if (opts.ariaLabel) wrap.setAttribute('aria-label', opts.ariaLabel);
    if (opts.onClick) wrap.onclick = opts.onClick;
  }
  const img = mk('img', opts.imgCls || 'w-full h-full object-cover cover-img-transition');
  img.alt = opts.alt || 'Cover';
  if (opts.directSrc) { img.src = opts.directSrc; wrap.appendChild(img); return wrap; }
  img.referrerPolicy = 'no-referrer';
  const fb = mk('div', 'w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 ' + (opts.fbCls || 'text-emerald-400'));
  fb.appendChild(ic(opts.icon || 'music', opts.iconCls || 'w-5 h-5'));
  wrap.append(img, fb);
  applyCoverSlot(img, fb, opts.url || '', opts.folderKey || '', null, opts.autoUrl || '');
  return wrap;
}
function mkCoverEditBtn(label, hoverCls, onClick) {
  const b = mk('button', 'absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-black/70 hover:bg-black/90 border border-white/15 text-zinc-200 flex items-center justify-center ' + (hoverCls || 'hover:text-emerald-400'));
  b.type = 'button'; b.title = 'Change cover for ' + label; b.setAttribute('aria-label', 'Change cover for ' + label);
  b.appendChild(ic('image', 'w-3.5 h-3.5'));
  b.onclick = e => { e.stopPropagation(); onClick(); };
  return b;
}
function mkEmptyCard(opts) {
  const box = mk('div', 'card p-7 text-center space-y-2.5');
  if (opts.icon) {
    const badge = mk('div', 'w-12 h-12 mx-auto rounded-2xl bg-elevated flex items-center justify-center');
    badge.appendChild(ic(opts.icon, 'w-6 h-6 ' + (opts.iconCls || 'text-emerald-400')));
    box.appendChild(badge);
  }
  box.append(mk('div', 'text-sm font-bold text-white', opts.title), mk('p', 'text-xs text-zinc-400 leading-relaxed', opts.desc));
  if (opts.btnLabel && opts.onClick) box.appendChild(mkBtn({ cls: 'btn btn-sm text-emerald-400', label: opts.btnLabel, onClick: opts.onClick }));
  return box;
}
function mkSearchEmpty(noun, asCard) {
  const emp = mk('div', (asCard ? 'card ' : '') + 'p-7 text-center space-y-2');
  emp.append(mk('div', 'text-xs text-zinc-400', 'No ' + noun + ' match "' + trackSearchQuery + '".'));
  emp.appendChild(mkBtn({ cls: 'btn btn-sm text-emerald-400', label: 'Clear Search', onClick: clearTrackSearch }));
  return emp;
}
function mkPhoneRowBtn(opts) {
  const active = !!opts.active, playing = active && !!opts.playing;
  const b = mk('button', (opts.w || 'w-11') + ' ' + (opts.minH || 'min-h-[52px]') + ' shrink-0 flex items-center justify-center border-l border-line/60 transition-colors ' +
    (active ? 'bg-sky-500/20 text-sky-400' : 'text-sky-400/80 hover:bg-sky-500/10 hover:text-sky-400'));
  b.type = 'button';
  b.title = opts.title || 'Listen on this phone';
  if (opts.ariaLabel) b.setAttribute('aria-label', opts.ariaLabel);
  b.appendChild(ic(playing ? 'pause' : 'headphones', 'w-4 h-4'));
  b.onclick = opts.onClick;
  return b;
}
function mkMediaRow(opts) {
  const row = mk('div', 'flex items-stretch transition-colors ' + (opts.active ? 'bg-emerald-500/10' : (opts.localActive ? 'bg-sky-500/10' : (opts.rowCls || 'hover:bg-elevated/50'))));
  if (opts.leftExtra) row.appendChild(opts.leftExtra);
  const main = mk('button', opts.mainCls || 'flex-1 min-w-0 flex items-center gap-2.5 pl-4 pr-2.5 py-3 min-h-[52px] text-left');
  main.type = 'button';
  if (opts.speakerTitle) main.title = opts.speakerTitle;
  opts.content.forEach(c => main.appendChild(c));
  main.onclick = opts.onSpeaker;
  row.appendChild(main);
  if (opts.phoneOpts) row.appendChild(mkPhoneRowBtn(opts.phoneOpts));
  if (opts.extraRight) opts.extraRight.forEach(el => row.appendChild(el));
  return row;
}

const delConfirmState = {};
function mkDelConfirmBtn(opts) {
  const cfm = delConfirmState[opts.scope] === opts.key;
  const b = mk('button', cfm ? (opts.cfmCls || 'btn btn-sm bg-red-600 border-transparent text-white') : (opts.idleCls || 'btn btn-d ic-btn'));
  b.type = 'button';
  if (opts.label) b.setAttribute('aria-label', opts.label);
  if (cfm) b.textContent = 'Delete?';
  else b.appendChild(ic('trash-2', opts.iconSize || 'w-3.5 h-3.5'));
  b.onclick = () => {
    if (delConfirmState[opts.scope] === opts.key) {
      delConfirmState[opts.scope] = null;
      opts.onConfirm();
    } else {
      delConfirmState[opts.scope] = opts.key;
      opts.onRender();
      setTimeout(() => { if (delConfirmState[opts.scope] === opts.key) { delConfirmState[opts.scope] = null; opts.onRender(); } }, 3500);
    }
  };
  return b;
}

function mountDayPickers() {
  document.querySelectorAll('.day-picker-mount').forEach(box => {
    box.innerHTML = '';
    DAYS.forEach((lbl, idx) => {
      const b = mk('button', 'day-btn min-h-[40px] rounded-xl font-semibold text-xs', lbl);
      b.type = 'button'; b.dataset.d = String(idx);
      b.onclick = () => { b.classList.toggle('sel'); syncDayButtons('#' + box.id); };
      box.appendChild(b);
    });
    syncDayButtons('#' + box.id);
  });
}
function getSelectedDays(sel) {
  return Array.from(document.querySelectorAll(sel + ' .day-btn.sel')).map(b => parseInt(b.dataset.d, 10));
}
function mountVolTicks() {
  document.querySelectorAll('.vol-ticks').forEach(box => {
    if (box.childElementCount) return;
    for (let v = 0; v <= 100; v += 10) box.appendChild(mk('span', '', String(v)));
  });
}

// --- Player Name & Unified Version (x.x.yymmdd) ---
function applyAppName(name) {
  const clean = (name || '').trim() || 'ATOM MP3';
  document.title = clean;
  if ($('app-name')) $('app-name').textContent = clean;
  if ($('cfg-app-name') && document.activeElement !== $('cfg-app-name')) $('cfg-app-name').value = clean;
}
function getLatestAppBuildDate() {
  if (window.appLatestBuildDate && /^\d{6}$/.test(window.appLatestBuildDate)) return window.appLatestBuildDate;
  try {
    const cached = localStorage.getItem('app_latest_build');
    if (cached && /^\d{6}$/.test(cached)) return cached;
  } catch (_) {}
  return GUI_BUILD_DATE;
}
function formatAppVersion(fwVal, guiDate) {
  let fw = String(fwVal || '').trim().replace(/^v/i, '');
  const gui = String(guiDate || getLatestAppBuildDate()).trim();
  if (/^\d+\.\d+\.\d{6}$/.test(fw)) return fw;
  const m = fw.match(/^(\d+\.\d+)/);
  return (m ? m[1] : DEFAULT_FW_SEMVER) + '.' + gui;
}
function getLocalAppVersion() {
  const fw = (lastStatusSnap && lastStatusSnap.fw) || (configData && configData.fw) || DEFAULT_FW_SEMVER;
  return formatAppVersion(fw, getLatestAppBuildDate());
}

// --- Add to Home Screen (PWA Install) ---
function initPwaInstall() {
  pwaStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (pwaStandalone) show('sm-install-row', false);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstallPrompt = e; });
  window.addEventListener('appinstalled', () => { deferredInstallPrompt = null; pwaStandalone = true; show('sm-install-row', false); showToast('Added to your home screen!'); });
}
async function triggerPwaInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    try { await deferredInstallPrompt.userChoice; } catch (_) {}
    deferredInstallPrompt = null;
    return;
  }
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const steps = $('install-steps');
  if (steps) {
    steps.innerHTML = '';
    const list = isIos
      ? ['1. Tap the Share button (square with up arrow) in Safari.', '2. Scroll down and tap "Add to Home Screen".', '3. Tap "Add" to place the player icon on your home screen.']
      : ['1. Tap the browser menu button (⋮) in the top corner.', '2. Tap "Add to Home screen" or "Install app".', '3. Confirm to open the player full-screen like a native app.'];
    list.forEach(t => steps.appendChild(mk('div', '', t)));
  }
  openSubPage('install-modal', 'Settings');
}
const closeInstallModal = () => closeSubPage();

// --- Unified Lightweight Menu Builder & Lazy Settings Menu ---
function renderMenuGroups(container, groups) {
  if (!container) return;
  const frag = document.createDocumentFragment();
  groups.forEach(sec => {
    const visibleItems = (sec.items || []).filter(it => !(it.id === 'sm-install-row' && pwaStandalone));
    if (!visibleItems.length) return;
    const grp = mk('div', 'space-y-2');
    if (sec.heading) {
      grp.appendChild(mk('div', 'px-1 text-[11px] font-bold text-zinc-400 uppercase tracking-wider', sec.heading));
    }
    const card = mk('div', 'card overflow-hidden divide-y divide-line');
    visibleItems.forEach(it => {
      const btn = mk('button', 'settings-row w-full px-4 py-3.5 min-h-[58px] flex items-center justify-between gap-3 text-left hover:bg-elevated/60 transition-colors');
      btn.type = 'button';
      if (it.id) btn.id = it.id;
      btn.onclick = it.onClick || (() => openSettingsSub(it.sub));
      const left = mk('div', 'flex items-center gap-3 min-w-0');
      const badge = mk('div', 'w-9 h-9 rounded-xl ' + (it.badgeCls || 'bg-elevated text-emerald-500') + ' flex items-center justify-center shrink-0');
      badge.appendChild(ic(it.icon, 'w-4 h-4'));
      const txt = mk('div', 'min-w-0');
      const subEl = mk('div', 'text-xs text-zinc-400 truncate', it.subText);
      if (it.subId) subEl.id = it.subId;
      txt.append(mk('div', 'text-sm font-semibold text-white', it.title), subEl);
      left.append(badge, txt);
      btn.append(left, ic('chevron-right', 'w-4 h-4 text-zinc-500 shrink-0'));
      card.appendChild(btn);
    });
    grp.appendChild(card);
    frag.appendChild(grp);
  });
  container.appendChild(frag);
}
window.renderMenuGroups = renderMenuGroups;

function ensureSettingsMenuMounted() {
  if (settingsMenuMounted) return;
  const menu = $('settings-menu');
  if (!menu) return;
  menu.innerHTML = '';
  renderMenuGroups(menu, SETTINGS_SECTIONS);
  settingsMenuMounted = true;
  refreshIcons(menu);
}

// --- Multi-Device Switcher & Peer Discovery ---
function updateApiBaseDisplay() {
  const lbl = $('dev-modal-active');
  if (lbl) {
    const dev = savedDevices.find(d => (d.url || '').replace(/\/+$/, '') === apiBaseOverride);
    const localNm = ($('app-name') && $('app-name').textContent) || 'This player';
    lbl.textContent = (apiBaseOverride ? ((dev ? dev.name + ' · ' : '') + apiBaseOverride) : (localNm + ' (this player)')) + ' · v' + getLocalAppVersion();
  }
}
function loadDevices() {
  return apiGet('/devices', []).then(d => {
    savedDevices = Array.isArray(d) ? d : [];
    renderDeviceModal();
    updateApiBaseDisplay();
  });
}
function saveDevicesToEsp() { apiSave('/devices', savedDevices, { silent: true }); }
function applyApiBaseOverride(url, label) {
  const clean = (url || '').trim().replace(/\/+$/, '');
  if (clean && !isHttpUrl(clean)) return showToast('Address must start with http:// or https://', true);
  closeLocalPlayer(true);
  apiBaseOverride = clean;
  configLoaded = false;
  libraryLoaded = false;
  folderCoverMissing = {};
  folderCoverLocalDataUrl = {};
  updateApiBaseDisplay();
  bootSequence();
  showToast(clean ? ('Connected to ' + (label || clean)) : 'Using current player');
}
const resetApiBaseOverride = () => applyApiBaseOverride('');
function connectCustomDevice() {
  const url = ($('dev-add-url').value || '').trim().replace(/\/+$/, '');
  if (!url) return showToast('Enter a player address.', true);
  applyApiBaseOverride(url);
  switchTab('play', true);
}

function stopPeerDiscovery() {
  if (peerDiscoveryTimer) { clearInterval(peerDiscoveryTimer); peerDiscoveryTimer = null; }
}
async function fetchPeersFromPlayer(silent) {
  if (peerScanInFlight) return;
  peerScanInFlight = true;
  const btn = $('dev-discover-btn'), lbl = $('dev-discover-lbl'), st = $('dev-discover-status');
  if (btn) btn.disabled = true;
  if (lbl) lbl.textContent = 'Finding...';
  if (st && !silent) { st.textContent = 'Looking for other MP3 players on your Wi-Fi...'; show(st, true); }
  try {
    const r = await fetch(apiUrl('/peers'));
    if (r.ok) {
      const rawList = await r.json();
      discoveredPeers = (Array.isArray(rawList) ? rawList : []).filter(p => p && (p.url || p.ip)).map(p => ({
        name: (p.name || p.ip || 'MP3 Player').trim(),
        url: (p.url || ('http://' + p.ip)).replace(/\/+$/, ''),
        ip: p.ip || '', playing: !!p.playing, bt_connected: !!p.bt_connected,
        bt_speaker: p.bt_speaker || '', version: formatAppVersion(p.fw, p.gui),
        self: !!p.self
      }));
      if (st) {
        st.textContent = discoveredPeers.length ? ('Found ' + discoveredPeers.length + (discoveredPeers.length === 1 ? ' player on Wi-Fi' : ' players on Wi-Fi')) : 'No other players found yet. Make sure they are on the same Wi-Fi.';
        show(st, true);
      }
    } else if (st && !silent) {
      st.textContent = 'Could not check nearby players right now.'; show(st, true);
    }
  } catch (_) {
    if (st && !silent) { st.textContent = 'Could not reach this player to search Wi-Fi.'; show(st, true); }
  } finally {
    peerScanInFlight = false;
    if (btn) btn.disabled = false;
    if (lbl) lbl.textContent = 'Find Players';
    renderDiscoveredPeers();
  }
}
function triggerPeerDiscovery() {
  stopPeerDiscovery();
  fetchPeersFromPlayer(false);
  let ticks = 0;
  peerDiscoveryTimer = setInterval(() => {
    ticks++;
    if (activeSettingsPage !== 'players' || ticks >= 3) return stopPeerDiscovery();
    fetchPeersFromPlayer(true);
  }, 5000);
}
function renderDiscoveredPeers() {
  const box = $('dev-peers-list');
  if (!box) return;
  box.innerHTML = '';
  const curUrl = (apiBaseOverride || location.origin || '').replace(/\/+$/, '');
  const selfName = ($('app-name') && $('app-name').textContent) || 'ATOM MP3';
  const rows = discoveredPeers.slice();
  if (!rows.some(p => p.self || p.url === curUrl)) {
    rows.unshift({
      name: selfName, url: apiBaseOverride || '', ip: apiBaseOverride ? apiBaseOverride.replace(/^https?:\/\//i, '') : location.host,
      playing: !!(lastStatusSnap && lastStatusSnap.playing), bt_connected: !!(lastStatusSnap && lastStatusSnap.bt_connected),
      bt_speaker: (lastStatusSnap && lastStatusSnap.bt_speaker) || '', version: getLocalAppVersion(), self: true
    });
  }
  rows.forEach(peer => {
    const cleanUrl = (peer.url || '').replace(/\/+$/, '');
    const isCurrent = peer.self || (cleanUrl && cleanUrl === curUrl);
    const alreadySaved = cleanUrl && savedDevices.some(d => (d.url || '').replace(/\/+$/, '') === cleanUrl);
    const row = mk('div', 'px-3 py-2.5 flex items-center justify-between gap-2 ' + (isCurrent ? 'bg-emerald-500/10' : ''));
    const info = mk('div', 'min-w-0 flex-1');
    const titleRow = mk('div', 'flex items-center gap-1.5 min-w-0');
    titleRow.appendChild(mk('span', 'text-xs font-bold truncate ' + (isCurrent ? 'text-emerald-300' : 'text-white'), peer.name));
    if (isCurrent) titleRow.appendChild(mk('span', 'text-[10px] font-semibold text-emerald-400 shrink-0', '· Connected'));
    const subParts = [];
    if (peer.playing) subParts.push('Playing');
    else if (peer.bt_connected && peer.bt_speaker) subParts.push(peer.bt_speaker);
    if (peer.ip || cleanUrl) subParts.push(peer.ip || cleanUrl.replace(/^https?:\/\//i, ''));
    if (peer.version) subParts.push('v' + formatAppVersion(peer.version));
    info.append(titleRow, mk('div', 'text-[11px] text-zinc-400 font-mono truncate mt-0.5', subParts.join(' · ') || 'Ready'));

    const acts = mk('div', 'flex items-center gap-1.5 shrink-0');
    if (!isCurrent && cleanUrl) {
      if (!alreadySaved) {
        acts.appendChild(mkBtn({
          cls: 'btn btn-sm min-h-[34px] text-zinc-300', label: 'Save',
          onClick: () => {
            savedDevices.push({ name: peer.name, url: cleanUrl, version: peer.version });
            saveDevicesToEsp(); renderDeviceModal(); renderDiscoveredPeers();
            showToast('Saved "' + peer.name + '".');
          }
        }));
      }
      acts.appendChild(mkBtn({
        cls: 'btn btn-p btn-sm min-h-[34px]', label: 'Switch',
        onClick: () => { applyApiBaseOverride(cleanUrl, peer.name); switchTab('play', true); }
      }));
    } else if (isCurrent) {
      acts.appendChild(mk('span', 'text-[11px] font-semibold text-emerald-400 px-1.5', 'Active'));
    }
    row.append(info, acts);
    box.appendChild(row);
  });
}
function renderDeviceModal() {
  const list = $('dev-modal-list');
  if (!list) return;
  show('dev-saved-wrap', savedDevices.length > 0);
  list.innerHTML = '';
  savedDevices.forEach((d, i) => {
    const clean = (d.url || '').replace(/\/+$/, '');
    const active = clean === apiBaseOverride;
    const row = mk('div', 'px-3 py-2.5 flex items-center justify-between gap-2 ' + (active ? 'bg-emerald-500/10' : ''));
    const sel = mk('button', 'flex-1 min-w-0 text-left');
    sel.type = 'button';
    sel.append(
      mk('div', 'text-xs font-bold truncate ' + (active ? 'text-emerald-300' : 'text-white'), d.name || clean),
      mk('div', 'font-mono text-[11px] text-zinc-400 truncate mt-0.5', clean.replace(/^https?:\/\//i, '') + (d.version ? (' · v' + formatAppVersion(d.version)) : ''))
    );
    sel.onclick = () => { applyApiBaseOverride(clean, d.name); switchTab('play', true); };
    const del = mkBtn({ cls: 'btn btn-d ic-btn', icon: 'trash-2', icCls: 'w-3.5 h-3.5', ariaLabel: 'Remove saved player', onClick: () => { savedDevices.splice(i, 1); renderDeviceModal(); renderDiscoveredPeers(); saveDevicesToEsp(); } });
    row.append(sel, del);
    list.appendChild(row);
  });
  refreshIcons();
}
async function fetchRemotePlayerInfo(baseUrl) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const r = await fetch(baseUrl + '/identity', { signal: ctrl.signal });
    if (r.ok) {
      const d = await r.json();
      const name = (typeof d.name === 'string' && d.name.trim()) ? d.name.trim() : baseUrl.replace(/^https?:\/\//i, '');
      return { name, version: formatAppVersion(d.fw, d.gui) };
    }
  } catch (_) {} finally { clearTimeout(timer); }
  return { name: baseUrl.replace(/^https?:\/\//i, ''), version: formatAppVersion() };
}
async function addSavedDevice() {
  const url = ($('dev-add-url').value || '').trim().replace(/\/+$/, '');
  if (!url || !isHttpUrl(url)) return showToast('Enter a valid http:// or https:// address.', true);
  const saveBtn = $('dev-save-btn');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Reading...'; }
  try {
    const info = await fetchRemotePlayerInfo(url);
    const ex = savedDevices.find(d => (d.url || '').replace(/\/+$/, '') === url);
    if (ex) { ex.name = info.name; if (info.version) ex.version = info.version; }
    else savedDevices.push({ name: info.name, url, version: info.version });
    $('dev-add-url').value = '';
    renderDeviceModal(); renderDiscoveredPeers(); saveDevicesToEsp();
    showToast('Saved "' + info.name + '" to your player list.');
  } finally {
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save'; }
  }
}

// --- Settings & Schedule PIN Lock + Unified Full-Screen Subpages ---
const isPinLocked = () => hasAdminPin && !pinUnlocked;
function updatePinUi() {
  show('pin-lock-bar', hasAdminPin && pinUnlocked);
  const st = $('cfg-pin-status');
  if (st) {
    st.textContent = hasAdminPin ? 'On' : 'Off';
    st.className = 'text-xs font-semibold shrink-0 ' + (hasAdminPin ? 'text-emerald-400' : 'text-zinc-400');
  }
  const inp = $('cfg-pin');
  if (inp && document.activeElement !== inp) inp.placeholder = hasAdminPin ? 'PIN active (enter new to change)' : 'Enter a 4 to 16 character PIN';
}

let activeSubPage = null, subPageReturn = null;
function openSubPage(elId, defaultBackLabel) {
  if (activeSubPage && activeSubPage !== elId) show(activeSubPage, false);
  subPageReturn = { tab: activeTab, settingsSub: activeSettingsPage, libraryMode, scrollTop: $('app-scroll') ? $('app-scroll').scrollTop : 0 };
  activeSubPage = elId;
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  show(elId, true);
  const backTxt = defaultBackLabel || (activeTab === 'play' ? 'Play' : activeTab === 'tracks'
    ? (libraryMode === 'audiobooks' ? 'Audio Books' : (libraryMode === 'radio' ? 'Radio' : 'Tracks'))
    : (activeTab === 'settings' ? ((activeSettingsPage && SETTINGS_TITLES[activeSettingsPage]) || 'Settings') : 'Back'));
  if ($(elId + '-back-lbl')) $(elId + '-back-lbl').textContent = backTxt;
  if ($('app-scroll')) $('app-scroll').scrollTop = 0;
  refreshIcons();
}
function closeSubPage(toTab) {
  if (!activeSubPage) return;
  show(activeSubPage, false);
  const prev = subPageReturn;
  activeSubPage = null; subPageReturn = null;
  if (toTab) switchTab(toTab, true);
  else if (prev) {
    if (prev.tab === 'settings' && prev.settingsSub) openSettingsSub(prev.settingsSub, true);
    else switchTab(prev.tab || 'play', true);
    if ($('app-scroll') && typeof prev.scrollTop === 'number') $('app-scroll').scrollTop = prev.scrollTop;
  } else switchTab(activeTab || 'play', true);
  refreshIcons();
}
function requirePin(action) {
  if (!isPinLocked()) return action();
  pendingPinAction = action;
  $('pin-unlock-input').value = '';
  show('pin-unlock-err', false);
  openSubPage('pin-modal', 'Play');
  setTimeout(() => $('pin-unlock-input').focus(), 40);
}
function closePinModal() { pendingPinAction = null; closeSubPage('play'); }
async function submitPinUnlock() {
  const entered = ($('pin-unlock-input').value || '').trim(), err = $('pin-unlock-err');
  if (!entered) { err.textContent = 'Enter your PIN.'; show(err, true); return; }
  const r = await apiSave('/verify_pin', { pin: entered }, { silent: true });
  if (!r.ok) { err.textContent = 'Incorrect PIN. Please try again.'; show(err, true); $('pin-unlock-input').select(); return; }
  pinUnlocked = true; updatePinUi();
  const fn = pendingPinAction; pendingPinAction = null;
  closeSubPage();
  if (fn) fn();
}
function lockPinSession() { pinUnlocked = false; updatePinUi(); switchTab('play'); showToast('Settings & Schedule locked.'); }

// --- Navigation ---
function switchTab(tab, bypassPin) {
  if (activeSubPage) { show(activeSubPage, false); activeSubPage = null; subPageReturn = null; }
  if (!bypassPin && (tab === 'schedule' || tab === 'settings') && isPinLocked()) return requirePin(() => switchTab(tab, true));
  if (activeTab === 'settings' && tab !== 'settings') {
    stopPeerDiscovery();
    if (window.onGamepadSubClosed) window.onGamepadSubClosed();
    if (window.onAsrSubClosed) window.onAsrSubClosed();
    if (window.onSystemHealthSubClosed) window.onSystemHealthSubClosed();
    if (window.onSystemLogsSubClosed) window.onSystemLogsSubClosed();
    if (window.onDisplaySubClosed) window.onDisplaySubClosed();
  }
  activeTab = tab;
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tab));
  document.querySelectorAll('.nav-mob').forEach(b => {
    const on = b.dataset.nav === tab;
    b.className = 'nav-mob flex flex-col items-center justify-center gap-1 text-[11px] font-semibold border-t-2 transition-colors ' +
      (on ? 'text-emerald-400 border-emerald-400 bg-emerald-500/5' : 'text-zinc-400 border-transparent hover:text-zinc-200');
  });
  if ($('app-scroll')) $('app-scroll').scrollTop = 0;
  if (tab === 'schedule') {
    show('sched-form-view', false); show('sched-list-view', true);
    editingSched = null; loadAlarms(); loadSchedules(); populateSchedMediaOptions();
    if (!libraryLoaded && !libraryInFlight) updateLibrary();
  } else if (tab === 'tracks') {
    if (!libraryLoaded && !libraryInFlight) updateLibrary();
    setLibraryMode(libraryMode);
  } else if (tab === 'settings') {
    ensureSettingsMenuMounted();
    if (!configLoaded) loadConfig();
    if (!bypassPin) closeSettingsSub(true);
    updatePinUi();
  }
}

function closeSettingsSub(forceAll) {
  if (activeSubPage) { show(activeSubPage, false); activeSubPage = null; subPageReturn = null; }
  stopPeerDiscovery();
  if (window.onGamepadSubClosed) window.onGamepadSubClosed();
  if ((forceAll || !ASR_SUBPAGES.has(parentSettingsPage)) && window.onAsrSubClosed) window.onAsrSubClosed();
  if (window.onSystemHealthSubClosed) window.onSystemHealthSubClosed();
  if (window.onSystemLogsSubClosed) window.onSystemLogsSubClosed();
  if (window.onDisplaySubClosed) window.onDisplaySubClosed();
  if (!forceAll && (parentSettingsPage === 'system' || parentSettingsPage === 'display' || parentSettingsPage === 'health' || parentSettingsPage === 'asr' || parentSettingsPage === 'asr-words' || parentSettingsPage === 'help')) {
    const backTarget = parentSettingsPage;
    parentSettingsPage = null;
    openSettingsSub(backTarget, false);
    return;
  }
  const returnToTab = (!forceAll && HELP_SUBPAGES.has(activeSettingsPage) && helpReturnTab && helpReturnTab !== 'settings') ? helpReturnTab : null;
  if (forceAll || HELP_SUBPAGES.has(activeSettingsPage)) helpReturnTab = null;
  parentSettingsPage = null;
  activeSettingsPage = null;
  if ($('settings-back-lbl')) $('settings-back-lbl').textContent = 'Settings';
  if (returnToTab) {
    show('settings-menu', true); show('settings-sub-bar', false);
    document.querySelectorAll('.sub-panel').forEach(p => p.classList.remove('active'));
    switchTab(returnToTab, true);
    return;
  }
  if (activeTab === 'settings') ensureSettingsMenuMounted();
  show('settings-menu', true); show('settings-sub-bar', false);
  document.querySelectorAll('.sub-panel').forEach(p => p.classList.remove('active'));
  if ($('app-scroll')) $('app-scroll').scrollTop = 0;
}

function triggerSystemRestartDialog() {
  if (window.openRestartConfirmModal) {
    window.openRestartConfirmModal();
  } else {
    ensureSubPanelShell('health');
    loadLazyModule('system-health', '/system-health.js', 'sub-health').then(() => {
      if (window.openRestartConfirmModal) window.openRestartConfirmModal();
    }).catch(() => showToast('Could not load restart utility.', true));
  }
}

function openGestureWireframeTest() {
  openSettingsSub('display-preview');
  loadLazyModule('display', '/display-preview.js', 'sub-display-preview').then(() => {
    if (window.onDisplaySubOpened) window.onDisplaySubOpened('display-preview');
    if (window.toggleTouchZonesOverlay) window.toggleTouchZonesOverlay(true);
    const vp = $('c2-viewport');
    if (vp && typeof vp.scrollIntoView === 'function') vp.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }).catch(() => {});
}
window.openGestureWireframeTest = openGestureWireframeTest;

function openSettingsSub(sub, nav) {
  if (activeSubPage) { show(activeSubPage, false); activeSubPage = null; subPageReturn = null; }
  const target = sub === 'manage' ? 'folders' : (sub === 'http' ? 'tuning' : (sub === 'advanced' ? 'tuning' : (sub === 'device' ? 'wifi' : sub)));
  if (nav !== false && !HELP_SUBPAGES.has(target) && isPinLocked()) return requirePin(() => openSettingsSub(target, true));
  if (activeSettingsPage === 'players' && target !== 'players') stopPeerDiscovery();
  if (activeSettingsPage === 'gamepad' && target !== 'gamepad' && window.onGamepadSubClosed) window.onGamepadSubClosed();
  if (ASR_SUBPAGES.has(activeSettingsPage) && !ASR_SUBPAGES.has(target) && window.onAsrSubClosed) window.onAsrSubClosed();
  if (activeSettingsPage === 'health' && target !== 'health' && window.onSystemHealthSubClosed) window.onSystemHealthSubClosed();
  if (activeSettingsPage === 'logs' && target !== 'logs' && window.onSystemLogsSubClosed) window.onSystemLogsSubClosed();
  if (DISPLAY_SUBPAGES.has(activeSettingsPage) && !DISPLAY_SUBPAGES.has(target) && window.onDisplaySubClosed) window.onDisplaySubClosed();

  if (activeSettingsPage === 'system' && target !== 'system') {
    parentSettingsPage = 'system';
  } else if (activeSettingsPage === 'health' && target === 'display-preview') {
    parentSettingsPage = 'health';
  } else if (activeSettingsPage === 'display' && DISPLAY_SUBPAGES.has(target) && target !== 'display') {
    parentSettingsPage = 'display';
  } else if (activeSettingsPage === 'asr-words' && target === 'asr-editor') {
    parentSettingsPage = 'asr-words';
  } else if (activeSettingsPage === 'asr' && ASR_SUBPAGES.has(target) && target !== 'asr') {
    parentSettingsPage = 'asr';
  } else if (activeSettingsPage === 'help' && HELP_SUBPAGES.has(target) && target !== 'help') {
    parentSettingsPage = 'help';
  } else if (target === 'system' || target === 'display' || target === 'asr' || target === 'help') {
    parentSettingsPage = null;
  } else if (DISPLAY_SUBPAGES.has(target) && target !== 'display' && !parentSettingsPage) {
    parentSettingsPage = 'display';
  } else if (ASR_SUBPAGES.has(target) && target !== 'asr' && !parentSettingsPage) {
    parentSettingsPage = 'asr';
  } else if (HELP_SUBPAGES.has(target) && target !== 'help' && !parentSettingsPage) {
    parentSettingsPage = 'help';
  }
  if (!HELP_SUBPAGES.has(target)) helpReturnTab = null;

  if (nav !== false && activeTab !== 'settings') switchTab('settings', true);
  if (!DISPLAY_SUBPAGES.has(target) && !ASR_SUBPAGES.has(target) && !HELP_SUBPAGES.has(target) && target !== 'gamepad' && target !== 'audio') ensureSettingsSubPage(target);
  activeSettingsPage = target;
  show('settings-menu', false); show('settings-sub-bar', true);
  if ($('settings-sub-title')) $('settings-sub-title').textContent = SETTINGS_TITLES[target] || 'Settings';
  if ($('settings-back-lbl')) {
    const tabBackLabel = helpReturnTab === 'play' ? 'Play' : (helpReturnTab === 'tracks' ? 'Library' : (helpReturnTab === 'schedule' ? 'Schedule' : 'Settings'));
    $('settings-back-lbl').textContent = parentSettingsPage === 'system'
      ? 'System'
      : (parentSettingsPage === 'display'
        ? 'Display'
        : (parentSettingsPage === 'health'
          ? 'Health'
          : (parentSettingsPage === 'asr'
            ? 'Voice Control'
            : (parentSettingsPage === 'asr-words'
              ? 'Voice Words'
              : (parentSettingsPage === 'help'
                ? 'Help'
                : (target === 'help' && helpReturnTab ? tabBackLabel : 'Settings'))))));
  }
  document.querySelectorAll('.sub-panel').forEach(p => p.classList.toggle('active', p.id === 'sub-' + target));
  if ($('app-scroll')) $('app-scroll').scrollTop = 0;

  if (target === 'folders' || target === 'playlists' || target === 'upload') {
    if ((target === 'folders' || target === 'upload') && !libraryLoaded && !libraryInFlight) updateLibrary();
    ensureMusicModule('sub-' + target).then(() => {
      if (window.mountMusicUi) window.mountMusicUi();
      if (window.syncMusicLibraryDropdowns) window.syncMusicLibraryDropdowns();
      if (target === 'upload' && window.syncUploadDestNote) window.syncUploadDestNote();
      else if (target === 'folders') {
        if (window.renderTracks) window.renderTracks();
        if (window.syncFolderActionButtons) window.syncFolderActionButtons();
        syncFolderCoverSlots();
      } else if (target === 'playlists' && window.renderManagePlaylists) window.renderManagePlaylists();
    }).catch(() => {});
  } else if (target === 'wifi' || target === 'ota' || target === 'advanced' || target === 'tuning' || target === 'backup') {
    ensureSystemToolsModule('sub-' + target).then(() => {
      if (window.onSystemToolsSubOpened) window.onSystemToolsSubOpened();
    }).catch(() => {});
  } else if (target === 'logs') {
    loadLazyModule('system-logs', '/system-logs.js', 'sub-logs')
      .then(() => { if (window.onSystemLogsSubOpened) window.onSystemLogsSubOpened(); })
      .catch(() => {});
  } else if (DISPLAY_SUBPAGES.has(target)) {
    if (!libraryLoaded && !libraryInFlight) updateLibrary();
    loadLazyModule('display', '/display-preview.js', 'sub-' + target)
      .then(() => { if (window.onDisplaySubOpened) window.onDisplaySubOpened(target); })
      .catch(() => {});
  } else if (target === 'health') {
    loadLazyModule('system-health', '/system-health.js', 'sub-health')
      .then(() => { if (window.onSystemHealthSubOpened) window.onSystemHealthSubOpened(); })
      .catch(() => {});
  } else if (target === 'gamepad') {
    loadLazyModule('gamepad', '/gamepad.js', 'sub-gamepad')
      .then(() => { if (window.onGamepadSubOpened) window.onGamepadSubOpened(); })
      .catch(() => {});
  } else if (target === 'audio' || ASR_SUBPAGES.has(target)) {
    loadLazyModule('core2-modules', '/core2-modules.js', 'sub-' + target)
      .then(() => {
        if (target === 'audio' && window.onAudioSubOpened) window.onAudioSubOpened();
        if (ASR_SUBPAGES.has(target) && window.onAsrSubOpened) window.onAsrSubOpened(target);
      })
      .catch(() => {});
  } else if (HELP_SUBPAGES.has(target)) {
    loadLazyModule('help-center', '/help-center.js', 'sub-' + target)
      .then(() => { if (window.onHelpSubOpened) window.onHelpSubOpened(target); })
      .catch(() => {});
  } else if (target === 'players') {
    updateApiBaseDisplay();
    if ($('dev-add-url')) $('dev-add-url').value = '';
    renderDiscoveredPeers(); renderDeviceModal(); refreshIcons();
    loadDevices(); fetchPeersFromPlayer(true);
  } else if (target === 'bt') renderBtPriorities();
  else if (target === 'pin') updatePinUi();
}

// --- Lazy On-Demand Settings Sub-Page Factories ---
function ensureSubPanelShell(id) {
  let el = $('sub-' + id);
  if (el) return el;
  const root = $('settings-subpages-root');
  if (!root) return null;
  el = Object.assign(mk('div', 'sub-panel space-y-3.5'), { id: 'sub-' + id });
  root.appendChild(el);
  return el;
}
function ensureSubPanelShells(ids) {
  ids.forEach(ensureSubPanelShell);
}

function ensureSettingsSubPage(target) {
  const panel = ensureSubPanelShell(target);
  if (!panel || mountedCoreSubs[target]) return;

  const card = mkCard, hdr = mkCardHeader;

  if (target === 'bt') {
    const btc1 = card('space-y-3.5');
    const btTop = mk('div', 'flex items-center justify-between gap-2');
    btTop.append(hdr('Preferred Speakers', 'Tried in order when playing music and 1 minute before alarms.'),
      mkBtn({ cls: 'btn btn-sm min-h-[38px] shrink-0', icon: 'refresh-cw', icCls: 'w-3.5 h-3.5 text-emerald-500', label: 'Reconnect', onClick: () => cmd('/bt_reconnect') }));
    const btAddRow = mk('div', 'flex items-center gap-2');
    const btIn = Object.assign(mk('input', 'inp flex-1 min-w-0'), { type: 'text', id: 'new-spk-name', placeholder: 'Add speaker name manually' });
    btAddRow.append(btIn, mkBtn({ cls: 'btn btn-p shrink-0', icon: 'plus', label: 'Add', onClick: addManualSpeaker }));
    btc1.append(btTop, Object.assign(mk('div', 'divide-y divide-line border-t border-b border-line'), { id: 'bt-prio-list' }), btAddRow);

    const btc2 = card('space-y-3');
    const btScanTop = mk('div', 'flex items-center justify-between gap-2');
    btScanTop.append(hdr('Nearby Speakers', 'Searches for nearby speakers in pairing mode (~6 seconds).'),
      mkBtn({ id: 'btn-bt-scan', cls: 'btn btn-sm min-h-[38px] shrink-0', icon: 'search', icCls: 'w-3.5 h-3.5 text-emerald-500', label: 'Scan', onClick: scanBtDevices }));
    btc2.append(btScanTop, Object.assign(mk('div', 'text-xs text-zinc-400', 'Put your speaker in pairing mode before scanning.'), { id: 'bt-scan-status' }),
      Object.assign(mk('div', 'divide-y divide-line'), { id: 'bt-scan-results' }));
    panel.append(btc1, btc2);
    mountedCoreSubs[target] = true;
    renderBtPriorities();
    refreshIcons();
  } else if (target === 'name') {
    const nc = card();
    nc.appendChild(hdr('Player Name', 'Shown at the top of the app and browser tab. Updates immediately without restarting.'));
    mountFormFields(nc, [{ id: 'cfg-app-name', label: 'Display Name', maxLength: 32, placeholder: 'e.g. Matius MP3', onEnter: saveAppNameLive }]);
    nc.appendChild(mkBtn({ cls: 'btn btn-p w-full min-h-[46px] text-sm', icon: 'check', label: 'Save', onClick: saveAppNameLive }));
    panel.appendChild(nc);
    mountedCoreSubs[target] = true;
    const curName = (typeof configData.application_name === 'string' && configData.application_name.trim()) || ($('app-name') && $('app-name').textContent) || 'ATOM MP3';
    if ($('cfg-app-name')) $('cfg-app-name').value = curName;
    refreshIcons();
  } else if (target === 'startup') {
    const sc = card('space-y-4');
    sc.appendChild(hdr('Startup & Alarm Defaults', 'Control how the player behaves when it turns on and when alarms start.'));
    const sFields = mk('div', 'space-y-3.5');
    mountFormFields(sFields, [
      { type: 'range', id: 'cfg-vol', valId: 'cfg-vol-val', label: 'Startup Volume', min: 0, max: 100, step: 10, value: snapVol(configData.default_volume ?? 80), ticks: true, ariaLabel: 'Startup volume percentage in steps of 10', onInput: () => syncVolReadout('cfg-vol', 'cfg-vol-val') },
      { type: 'number', id: 'cfg-fade', label: 'Alarm Fade-In (seconds)', min: 0, max: 300, cls: 'inp font-mono tabular-nums' },
      { type: 'checkbox', id: 'cfg-boot', label: 'Auto-play music when powered on', cls: 'pt-1 text-xs text-zinc-200', cbCls: '' }
    ]);
    const sFoot = mk('div', 'pt-3 border-t border-line space-y-2');
    sFoot.append(mkBtn({ cls: 'btn btn-p w-full min-h-[46px] text-sm', icon: 'save', label: 'Save', onClick: () => saveConfig('startup-save-msg') }),
      Object.assign(mk('div', 'text-xs text-zinc-400 min-h-[16px]'), { id: 'startup-save-msg' }));
    sc.append(sFields, sFoot);
    panel.appendChild(sc);
    mountedCoreSubs[target] = true;
    if ($('cfg-fade')) $('cfg-fade').value = configData.alarm_fade_sec ?? 30;
    if ($('cfg-vol')) { $('cfg-vol').value = String(snapVol(configData.default_volume ?? 80)); syncVolReadout('cfg-vol', 'cfg-vol-val'); }
    if ($('cfg-boot')) $('cfg-boot').checked = !!configData.play_on_boot;
    mountVolTicks();
    refreshIcons();
  } else if (target === 'pin') {
    const pinc = card();
    const pinTop = mk('div', 'flex items-center justify-between gap-2');
    pinTop.append(hdr('Settings & Schedule PIN', 'Optional PIN to lock Schedule and Settings while keeping Play and Tracks open.'),
      Object.assign(mk('span', 'text-xs font-semibold text-zinc-400 shrink-0', 'Off'), { id: 'cfg-pin-status' }));
    pinc.appendChild(pinTop);
    mountFormFields(pinc, [{ type: 'password', inputMode: 'numeric', id: 'cfg-pin', maxLength: 16, label: 'PIN (4 to 16 characters)', placeholder: 'Enter a new PIN', cls: 'inp font-mono', onEnter: savePinLive }]);
    const pinBtns = mk('div', 'grid grid-cols-2 gap-2');
    pinBtns.append(mkBtn({ cls: 'btn btn-p min-h-[44px]', label: 'Save', onClick: savePinLive }),
      mkBtn({ cls: 'btn btn-d min-h-[44px]', label: 'Remove PIN', onClick: clearPinLive }));
    pinc.appendChild(pinBtns);
    panel.appendChild(pinc);
    mountedCoreSubs[target] = true;
    updatePinUi();
    refreshIcons();
  } else if (target === 'players') {
    const p1 = card('space-y-3');
    const p1Top = mk('div', 'flex items-center justify-between gap-2');
    const p1Info = mk('div', 'min-w-0');
    const p1H = mk('h3', 'text-sm font-bold text-white flex items-center gap-2');
    p1H.append(ic('radar', 'w-4 h-4 text-emerald-500 shrink-0'), mk('span', '', 'Nearby Players'));
    p1Info.append(p1H, Object.assign(mk('p', 'text-xs font-mono text-emerald-400 truncate mt-0.5', 'This player'), { id: 'dev-modal-active' }));
    const findBtn = mkBtn({ id: 'dev-discover-btn', cls: 'btn btn-sm min-h-[38px] px-3 text-emerald-400 shrink-0', icon: 'search', icCls: 'w-3.5 h-3.5', label: 'Find Players', onClick: triggerPeerDiscovery });
    findBtn.querySelector('span').id = 'dev-discover-lbl';
    p1Top.append(p1Info, findBtn);
    p1.append(p1Top, Object.assign(mk('div', 'hidden text-xs text-zinc-400 leading-relaxed'), { id: 'dev-discover-status' }),
      Object.assign(mk('div', 'rounded-xl bg-canvas/70 border border-line divide-y divide-line overflow-hidden'), { id: 'dev-peers-list' }));

    const p2 = Object.assign(card('space-y-2.5 hidden'), { id: 'dev-saved-wrap' });
    p2.append(mk('h3', 'text-sm font-bold text-white', 'Saved Players'),
      Object.assign(mk('div', 'rounded-xl bg-canvas/70 border border-line divide-y divide-line overflow-hidden'), { id: 'dev-modal-list' }));

    const p3 = card('space-y-3');
    p3.appendChild(hdr('Manual Connection', 'Enter a player address to connect or save it.'));
    mountFormFields(p3, [{ id: 'dev-add-url', placeholder: 'http://192.168.0.68 or http://matius.local', cls: 'inp font-mono text-xs', onEnter: connectCustomDevice }]);
    const p3Btns = mk('div', 'grid grid-cols-2 gap-2');
    p3Btns.append(mkBtn({ cls: 'btn btn-p min-h-[44px]', label: 'Connect', onClick: connectCustomDevice }),
      mkBtn({ id: 'dev-save-btn', cls: 'btn min-h-[44px]', label: 'Save', onClick: addSavedDevice }));
    p3.append(p3Btns, mkBtn({ cls: 'btn btn-sm w-full min-h-[40px] text-zinc-300', label: 'Use Current Player', onClick: () => { resetApiBaseOverride(); switchTab('play', true); } }));
    panel.append(p1, p2, p3);
    mountedCoreSubs[target] = true;
    updateApiBaseDisplay();
    refreshIcons();
  } else if (target === 'system') {
    const sysHead = card('space-y-1.5');
    sysHead.appendChild(hdr('System Management', 'Configure network connectivity, inspect diagnostic logs, install firmware, tune wireless performance, and manage backups.'));
    panel.appendChild(sysHead);

    renderMenuGroups(panel, [
      {
        heading: 'System Settings',
        items: [
          { sub: 'wifi', icon: 'wifi', title: 'Network & Connectivity', subText: 'Interface priority, Wi-Fi credentials & IP address' },
          { sub: 'pin', icon: 'lock', title: 'Security PIN', subText: 'Protect Settings & Schedule tabs' },
          { sub: 'backup', icon: 'hard-drive', title: 'Backup & Restore', subText: 'Export or restore schedules, playlists & tuning' }
        ]
      },
      {
        heading: 'Advanced',
        items: [
          { sub: 'tuning', icon: 'sliders-horizontal', title: 'Connection Tuning', subText: 'Poll rate & live telemetry' },
          { sub: 'ota', icon: 'download', title: 'Software Update', subText: 'Web application & ESP32 firmware updates' },
          { sub: 'logs', icon: 'file-text', title: 'System Logs', subText: 'View SD card diagnostic logs & set log levels' }
        ]
      },
      {
        heading: null,
        items: [
          {
            icon: 'rotate-cw',
            badgeCls: 'bg-red-500/15 border border-red-500/30 text-red-400',
            title: 'Restart Player',
            subText: 'Full-screen safety confirmation & reconnect tracker',
            onClick: () => triggerSystemRestartDialog()
          }
        ]
      }
    ]);
    mountedCoreSubs[target] = true;
    refreshIcons();
  }
}

// --- Core Full-Screen Subpages (Secondary modals self-mount from lazy modules) ---
function mountSubPages() {
  const root = $('subpages-root');
  if (!root || $('pin-modal')) return;
  const page = id => Object.assign(mk('section', 'hidden space-y-3.5'), { id });

  // Stream Compatibility Help
  const pStr = page('stream-help-modal');
  pStr.appendChild(mountSubPageHeader({ id: 'stream-help-modal', backLabel: 'Back', titleElId: 'stream-help-title', titleTextId: 'stream-help-title-txt', title: 'Listen on This Phone', icon: 'headphones', iconCls: 'text-sky-400', onBack: closeStreamHelpModal }));
  const strc = mkCard('space-y-4');
  const strBtns = mk('div', 'space-y-2.5 pt-2 border-t border-line');
  strBtns.append(
    mkBtn({ id: 'stream-help-phone-btn', cls: 'btn w-full min-h-[46px] bg-sky-500 hover:bg-sky-400 border-transparent text-zinc-950 font-bold', icon: 'headphones', label: 'Play on This Phone Instead', onClick: triggerStreamHelpPhone }),
    mkBtn({ cls: 'btn w-full min-h-[42px] text-xs text-zinc-300', label: 'Close', onClick: closeStreamHelpModal })
  );
  strc.append(Object.assign(mk('p', 'text-xs text-zinc-300 leading-relaxed'), { id: 'stream-help-body' }), strBtns);
  pStr.appendChild(strc);

  // Install PWA Modal
  const pInst = page('install-modal');
  pInst.appendChild(mountSubPageHeader({ id: 'install-modal', backLabel: 'Settings', title: 'Add to Home Screen', icon: 'smartphone', onBack: closeInstallModal }));
  const instc = mkCard('space-y-4');
  instc.append(mk('p', 'text-xs text-zinc-300 leading-relaxed', 'Pin this player to your phone\'s home screen so it opens full-screen without browser toolbars.'),
    Object.assign(mk('div', 'p-3.5 rounded-xl bg-canvas border border-line text-xs text-zinc-200 space-y-2 leading-relaxed'), { id: 'install-steps' }),
    mkBtn({ cls: 'btn btn-p w-full min-h-[44px]', label: 'Got It', onClick: closeInstallModal }));
  pInst.appendChild(instc);

  // PIN Unlock Modal
  const pPin = page('pin-modal');
  pPin.appendChild(mountSubPageHeader({ id: 'pin-modal', backLabel: 'Play', title: 'Enter PIN', icon: 'lock', onBack: closePinModal }));
  const pinmc = mkCard('space-y-4');
  pinmc.appendChild(mk('p', 'text-xs text-zinc-400', 'Schedule and Settings are protected by a device PIN.'));
  mountFormFields(pinmc, [{ type: 'password', inputMode: 'numeric', id: 'pin-unlock-input', maxLength: 16, placeholder: 'Enter PIN', cls: 'inp font-mono text-center text-base tracking-widest', onEnter: submitPinUnlock }]);
  pinmc.append(Object.assign(mk('div', 'hidden text-xs text-red-400 text-center'), { id: 'pin-unlock-err' }), mkActionsFoot('Unlock', submitPinUnlock, closePinModal));
  pPin.appendChild(pinmc);

  root.append(pStr, pInst, pPin);
}

// --- Day Buttons, Polling, Volume & Commands ---
function syncDayButtons(scope) {
  document.querySelectorAll((scope || '#day-picker') + ' .day-btn').forEach(b => {
    const on = b.classList.contains('sel');
    b.className = 'day-btn min-h-[40px] rounded-xl font-semibold text-xs ' +
      (on ? 'sel bg-emerald-500 text-zinc-950' : 'bg-elevated border border-line text-zinc-400 hover:text-zinc-200');
  });
}

function updatePollBadge() {
  const txt = statusPollSec <= 0 ? 'Manual' : (httpPauseHiddenTab && document.hidden ? 'Paused' : statusPollSec + 's');
  if ($('mobile-poll')) $('mobile-poll').textContent = 'Poll ' + txt;
  if ($('mobile-api')) $('mobile-api').textContent = apiBaseOverride ? apiBaseOverride.replace(/^https?:\/\//i, '') : 'Local';
}
function scheduleNextStatusPoll() {
  if (statusPollTimer) { clearTimeout(statusPollTimer); statusPollTimer = null; }
  updatePollBadge();
  if (statusPollSec <= 0 || (httpPauseHiddenTab && document.hidden)) return;
  statusPollTimer = setTimeout(() => updateStatus(false), statusPollSec * 1000);
}
document.addEventListener('visibilitychange', () => {
  if (!httpPauseHiddenTab || statusPollSec <= 0) return updatePollBadge();
  if (document.hidden) { if (statusPollTimer) { clearTimeout(statusPollTimer); statusPollTimer = null; } updatePollBadge(); }
  else updateStatus(true);
});

const snapVol = v => Math.max(0, Math.min(100, Math.round((parseInt(v, 10) || 0) / 10) * 10));
function sendVolume(v) {
  const c = snapVol(v);
  if (volTimer) { clearTimeout(volTimer); volTimer = null; }
  if (lastSentVol === c) return;
  lastSentVol = c;
  cmd('/vol?v=' + c);
}
function setVolumeImmediate(v) {
  const c = snapVol(v);
  if ($('v')) $('v').textContent = c;
  if ($('vol-slider')) $('vol-slider').value = c;
  lastSentVol = null;
  sendVolume(c);
}
function stepVolume(delta) {
  setVolumeImmediate(snapVol($('vol-slider') ? $('vol-slider').value : 80) + delta);
}
function bindVolumeSlider() {
  const volSlider = $('vol-slider');
  if (!volSlider) return;
  volSlider.addEventListener('pointerdown', () => { draggingVol = true; });
  volSlider.addEventListener('pointerup', () => { draggingVol = false; });
  volSlider.addEventListener('input', () => {
    const v = snapVol(volSlider.value);
    volSlider.value = v; if ($('v')) $('v').textContent = v;
    if (volTimer) clearTimeout(volTimer);
    volTimer = setTimeout(() => sendVolume(v), 300);
  });
  volSlider.addEventListener('change', () => {
    draggingVol = false;
    const v = snapVol(volSlider.value);
    volSlider.value = v; if ($('v')) $('v').textContent = v;
    sendVolume(v);
  });
}

async function applyCmdStatus(res) {
  applyStatus(await res.json());
  scheduleNextStatusPoll();
}
function cmd(url) {
  return fetch(apiUrl(url)).then(r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    markHardwareOnline();
    return applyCmdStatus(r);
  }).catch(() => markHardwareOffline('Command failed (no response)', true));
}
async function cmdLib(url) {
  try { await fetch(apiUrl(url)); await updateLibrary(); await updateStatus(true); }
  catch (_) { showToast('Library request failed.', true); }
}
async function manualRefresh() {
  await updateStatus(true);
  if (activeTab === 'tracks' || activeTab === 'settings') {
    await updateLibrary();
    if (window.loadPlaylists) await window.loadPlaylists();
    if (window.loadAudiobooks) await window.loadAudiobooks();
    if (window.loadFeeds) await window.loadFeeds();
  } else if (activeTab === 'schedule') {
    await loadAlarms(); await loadSchedules();
  }
}

// --- Adaptive Main Play Screen Controls ---
function handleMainPrev() {
  if (activeMediaType === 'radio' && radioStations.length > 1) {
    const idx = radioStations.findIndex(s => s.id === activeMediaId);
    const prev = radioStations[((idx <= 0 ? radioStations.length : idx) - 1) % radioStations.length];
    if (prev) return playStationOnSpeaker(prev);
  }
  cmd('/prev');
}
function handleMainNext() {
  if (activeMediaType === 'radio' && radioStations.length > 1) {
    const idx = radioStations.findIndex(s => s.id === activeMediaId);
    const next = radioStations[(idx + 1) % radioStations.length];
    if (next) return playStationOnSpeaker(next);
  }
  cmd('/next');
}
const seekMain = deltaSec => cmd('/seek?delta=' + encodeURIComponent(String(deltaSec)));
const seekMainTo = sec => cmd('/seek?sec=' + encodeURIComponent(String(Math.max(0, Math.floor(sec || 0)))));
function bindMainSeekSlider() {
  const s = $('np-seek');
  if (!s) return;
  s.addEventListener('pointerdown', () => { seekingMain = true; });
  s.addEventListener('pointerup', () => { seekingMain = false; });
  s.addEventListener('input', () => { if (activeDurSec > 0 && $('np-pos')) $('np-pos').textContent = fmtAudioTime((parseInt(s.value, 10) / 1000) * activeDurSec); });
  s.addEventListener('change', () => { seekingMain = false; if (activeDurSec > 0) seekMainTo((parseInt(s.value, 10) / 1000) * activeDurSec); });
}

// --- Library Mode Switcher & Lazy Media Wrappers ---
function folderDisplayName(folder) { const f = folder || '/'; return f === '/' ? 'Root Music' : f.replace(/^\/+/, ''); }

function loadFeedsDataOnly() {
  return apiGet('/feeds', null).then(d => {
    if (d && typeof d === 'object') {
      radioStations = Array.isArray(d.stations) ? d.stations : [];
      podcasts = Array.isArray(d.podcasts) ? d.podcasts : [];
    }
    populateSchedMediaOptions();
  });
}

function setLibraryMode(m) {
  libraryMode = m;
  syncSegTabs('.lm-tab', 'lm', m, 'lm-tab min-h-[42px] rounded-lg text-xs font-semibold whitespace-nowrap');
  show('lib-music-view', m === 'music'); show('lib-books-view', m === 'audiobooks'); show('lib-radio-view', m === 'radio');
  const inp = $('track-search');
  if (inp) inp.placeholder = m === 'audiobooks' ? 'Search audio books or chapters...' : (m === 'radio' ? 'Search radio stations or podcasts...' : 'Search tracks or playlists...');
  if (m === 'music') {
    if (window.renderBrowseFolders) {
      window.renderBrowseFolders(); window.renderBrowseTracks(); window.renderBrowsePlaylists();
    } else {
      if ($('browse-list') && !$('browse-list').childElementCount) $('browse-list').innerHTML = '<div class="p-6 text-center text-xs text-zinc-400">Loading music library...</div>';
      ensureMusicModule().then(() => {
        if (libraryMode === 'music' && window.renderBrowseFolders) { window.renderBrowseFolders(); window.renderBrowseTracks(); window.renderBrowsePlaylists(); }
      }).catch(() => {});
    }
  } else if (m === 'audiobooks') {
    if (window.renderAudiobooks) window.renderAudiobooks();
    else {
      if ($('books-list') && !$('books-list').childElementCount) $('books-list').innerHTML = '<div class="card p-6 text-center text-xs text-zinc-400">Loading audio books...</div>';
      ensureAudiobooksModule().then(() => { if (libraryMode === 'audiobooks' && window.renderAudiobooks) window.renderAudiobooks(); }).catch(() => {});
    }
  } else if (m === 'radio') {
    if (window.renderRadioStations) { window.renderRadioStations(); window.renderStarterStations(); window.renderPodcasts(); }
    else {
      if ($('stations-list') && !$('stations-list').childElementCount) $('stations-list').innerHTML = '<div class="p-6 text-center text-xs text-zinc-400">Loading radio & podcasts...</div>';
      ensureRadioModule().then(() => {
        if (libraryMode === 'radio' && window.renderRadioStations) { window.renderRadioStations(); window.renderStarterStations(); window.renderPodcasts(); }
      }).catch(() => {});
    }
  }
}
function setTracksView(v) {
  tracksView = v;
  syncSegTabs('.tv-tab', 'tv', v, 'tv-tab min-h-[38px] rounded-lg text-xs font-semibold');
  show('tracks-folders-view', v === 'folders'); show('tracks-playlists-view', v === 'playlists');
  if (v === 'playlists') {
    if (window.renderBrowsePlaylists) window.renderBrowsePlaylists();
    else ensureMusicModule().then(() => { if (tracksView === 'playlists' && window.renderBrowsePlaylists) window.renderBrowsePlaylists(); }).catch(() => {});
  }
}
function setRadioView(v) {
  radioView = v;
  syncSegTabs('.rv-tab', 'rv', v, 'rv-tab min-h-[38px] rounded-lg text-xs font-semibold');
  show('radio-stations-view', v === 'stations'); show('radio-podcasts-view', v === 'podcasts');
  if ($('radio-add-label')) $('radio-add-label').textContent = v === 'podcasts' ? 'Podcast' : 'Station';
  if (window.renderRadioStations) {
    if (v === 'stations') { window.renderRadioStations(); window.renderStarterStations(); }
    else if (window.renderPodcasts) window.renderPodcasts();
  } else if (libraryMode === 'radio') {
    ensureRadioModule().catch(() => {});
  }
}
function openBookModal(editId) {
  ensureAudiobooksModule().then(() => { if (window.openBookModalImpl) window.openBookModalImpl(editId); }).catch(() => {});
}
function openStationModal(editId) {
  ensureRadioModule().then(() => { if (window.openStationModalImpl) window.openStationModalImpl(editId); }).catch(() => {});
}
function openPodcastModal() {
  ensureRadioModule().then(() => { if (window.openPodcastModalImpl) window.openPodcastModalImpl(); }).catch(() => {});
}
function toggleStarterStations() {
  ensureRadioModule().then(() => { if (window.toggleStarterStationsImpl) window.toggleStarterStationsImpl(); }).catch(() => {});
}
function toggleStarterPodcasts() {
  ensureRadioModule().then(() => { if (window.toggleStarterPodcastsImpl) window.toggleStarterPodcastsImpl(); }).catch(() => {});
}
function openRadioAddAction() { if (radioView === 'podcasts') openPodcastModal(); else openStationModal(); }
function playBookOnSpeaker(book, chIdx) {
  const self = playBookOnSpeaker;
  return ensureAudiobooksModule().then(() => {
    if (typeof window.playBookOnSpeaker === 'function' && window.playBookOnSpeaker !== self) return window.playBookOnSpeaker(book, chIdx);
  }).catch(() => {});
}
function playStationOnSpeaker(st) {
  const self = playStationOnSpeaker;
  return ensureRadioModule().then(() => {
    if (typeof window.playStationOnSpeaker === 'function' && window.playStationOnSpeaker !== self) return window.playStationOnSpeaker(st);
  }).catch(() => {});
}
function onTrackSearch(val) {
  trackSearchQuery = (val || '').trim();
  show('track-search-clear', !!trackSearchQuery);
  if (window.renderBrowseTracks) window.renderBrowseTracks();
  if (window.renderBrowsePlaylists) window.renderBrowsePlaylists();
  if (libraryMode === 'audiobooks' && window.renderAudiobooks) window.renderAudiobooks();
  if (libraryMode === 'radio') {
    if (window.renderRadioStations) window.renderRadioStations();
    if (window.renderPodcasts) window.renderPodcasts();
  }
}
function clearTrackSearch() { if ($('track-search')) $('track-search').value = ''; onTrackSearch(''); }

// --- Local Phone Progressive Audio Player ---
function fmtAudioTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--';
  const s = Math.floor(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h > 0 ? (h + ':' + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0')) : (String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0'));
}
const currentLocalItem = () => (localQueueIdx >= 0 && localQueueIdx < localQueue.length) ? localQueue[localQueueIdx] : null;
function isLocalTrack(folder, track) { const cur = currentLocalItem(); return !!(cur && cur.kind === 'music' && (cur.folder || '/') === (folder || '/') && cur.track === track); }
function isLocalSrc(src) { const cur = currentLocalItem(); return !!(cur && cur.src && cur.src === src); }
function flushLocalBookmark(force) {
  const a = $('local-audio'), cur = currentLocalItem();
  if (!a || !cur || (cur.kind !== 'audiobook' && cur.kind !== 'podcast')) return;
  const now = Date.now();
  if (!force && now - lastBookmarkSaveTs < 20000) return;
  lastBookmarkSaveTs = now;
  const pos = Math.max(0, Math.floor(a.currentTime || 0));
  const dur = Number.isFinite(a.duration) && a.duration > 0 ? Math.floor(a.duration) : 0;
  if (cur.kind === 'audiobook' && cur.bookId && window.saveBookBookmark) window.saveBookBookmark(cur.bookId, cur.chapterIdx || 0, pos, dur, false);
  else if (cur.kind === 'podcast' && cur.podId && cur.epGuid && window.savePodcastBookmark) window.savePodcastBookmark(cur.podId, cur.epGuid, pos);
}
function syncLocalPlayerUi(stateText) {
  const a = $('local-audio'), box = $('local-player'), cur = currentLocalItem();
  if (!box) return;
  if (!cur) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const isSpoken = cur.kind === 'audiobook' || cur.kind === 'podcast', isLive = cur.kind === 'radio';
  $('lp-title').textContent = cur.title || cur.track || '--';
  $('lp-folder').textContent = cur.subtitle || cur.folder || (isLive ? 'Live Radio' : '/');
  const playing = a && !a.paused && !a.ended;
  $('lp-state').textContent = stateText || (playing ? (isLive ? 'Live · Phone' : 'This Phone') : 'Paused (Phone)');
  const lpArt = cur.artwork || (cur.folder ? getFolderCoverUrl(cur.folder) : '');
  const lpAuto = generateTitleCoverDataUrl(cur.title || cur.track || folderDisplayName(cur.folder), cur.kind || 'music', cur.subtitle || '');
  applyCoverSlot($('lp-cover-img'), $('lp-cover-fb'), lpArt, cur.kind === 'music' ? (cur.folder || '/') : '', null, lpAuto);
  const pb = $('lp-play'); pb.innerHTML = ''; pb.appendChild(ic(playing ? 'pause' : 'play', 'w-4 h-4'));
  const prevB = $('lp-prev'), nextB = $('lp-next'), spdB = $('lp-speed');
  if (spdB) { show(spdB, isSpoken); spdB.textContent = localSpeed + 'x'; }
  if (prevB) { prevB.innerHTML = ''; prevB.appendChild(ic(isSpoken ? 'rotate-ccw' : 'skip-back', 'w-3.5 h-3.5')); prevB.title = isSpoken ? 'Back 15s' : (isLive ? 'Previous station' : 'Previous track'); prevB.disabled = isSpoken ? false : (localQueue.length <= 1 && (!a || a.currentTime < 3)); }
  if (nextB) { nextB.innerHTML = ''; nextB.appendChild(ic(isSpoken ? 'rotate-cw' : 'skip-forward', 'w-3.5 h-3.5')); nextB.title = isSpoken ? 'Forward 30s' : (isLive ? 'Next station' : 'Next track'); nextB.disabled = isSpoken ? false : (localQueue.length <= 1); }
  show('lp-seek-row', !isLive); show('lp-live-row', isLive);
  show('lp-info', cur.kind === 'podcast');
  if (cur.kind === 'podcast' && cur.description) {
    show('np-podcast-notes', true);
    if ($('np-podcast-desc-text')) $('np-podcast-desc-text').textContent = cur.description;
  } else if (activeMediaType !== 'podcast') {
    show('np-podcast-notes', false);
  }
  const vb = $('lp-vol-btn'); vb.innerHTML = '';
  vb.appendChild(ic((localMuted || localVol <= 0) ? 'volume-x' : 'volume-2', 'w-3.5 h-3.5 ' + ((localMuted || localVol <= 0) ? 'text-zinc-500' : 'text-sky-400')));
  $('lp-mute-btn').textContent = localMuted ? 'Unmute' : 'Mute';
  $('lp-vol-val').textContent = localMuted ? '0%' : Math.round(localVol * 100) + '%';
  refreshIcons();
  if (libraryMode === 'music') {
    if (window.renderBrowseTracks) window.renderBrowseTracks();
    if (tracksView === 'playlists' && window.renderBrowsePlaylists) window.renderBrowsePlaylists();
  } else if (libraryMode === 'audiobooks' && window.renderAudiobooks) window.renderAudiobooks();
  else if (libraryMode === 'radio') {
    if (radioView === 'stations' && window.renderRadioStations) window.renderRadioStations();
    else if (window.renderPodcasts) window.renderPodcasts();
  }
}
function updateMediaSession(item) {
  if (!('mediaSession' in navigator) || !item) return;
  try {
    const rawArt = item.artwork || (item.folder ? getFolderCoverUrl(item.folder) : '');
    const artUrl = rawArt || generateTitleCoverDataUrl(item.title || item.track || 'Audio', item.kind || 'music', item.subtitle || '');
    const meta = { title: item.title || item.track || 'Audio', artist: $('app-name') ? $('app-name').textContent : 'ATOM MP3', album: item.subtitle || item.folder || '/' };
    if (artUrl) meta.artwork = [{ src: artUrl, sizes: '240x240', type: 'image/jpeg' }];
    navigator.mediaSession.metadata = new MediaMetadata(meta);
    navigator.mediaSession.setActionHandler('play', () => localTogglePlay(true));
    navigator.mediaSession.setActionHandler('pause', () => localTogglePlay(false));
    navigator.mediaSession.setActionHandler('previoustrack', () => localPrevOrBack());
    navigator.mediaSession.setActionHandler('nexttrack', () => localNextOrFwd());
  } catch (_) {}
}
function loadAndPlayLocalAt(idx) {
  const a = $('local-audio');
  if (!a || !localQueue.length) return;
  flushLocalBookmark(true);
  localQueueIdx = ((idx % localQueue.length) + localQueue.length) % localQueue.length;
  const item = localQueue[localQueueIdx];
  const streamUrl = item.src || apiUrl('/stream?f=' + encodeURIComponent(item.folder || '/') + '&t=' + encodeURIComponent(item.track));
  localPendingSeek = item.startSec || 0;
  $('lp-cur').textContent = fmtAudioTime(localPendingSeek);
  $('lp-dur').textContent = '--:--'; $('lp-seek').value = 0;
  if (item.kind === 'radio' || item.kind === 'podcast' || isHttpUrl(item.src)) a.removeAttribute('crossorigin');
  else a.setAttribute('crossorigin', 'anonymous');
  a.src = streamUrl; a.volume = localVol; a.muted = localMuted;
  a.playbackRate = (item.kind === 'audiobook' || item.kind === 'podcast') ? localSpeed : 1;
  syncLocalPlayerUi(item.kind === 'radio' ? 'Tuning...' : 'Loading...');
  updateMediaSession(item);
  const p = a.play();
  if (p && typeof p.catch === 'function') p.catch(() => syncLocalPlayerUi('Paused (Phone)'));
}
function playLocalMediaQueue(items, startIdx) {
  if (!Array.isArray(items) || !items.length) return;
  const idx = Math.max(0, Math.min(items.length - 1, startIdx || 0));
  const target = items[idx];
  if (target.src && isLocalSrc(target.src)) return localTogglePlay();
  if (target.kind === 'music' && isLocalTrack(target.folder, target.track)) return localTogglePlay();
  localQueue = items.map(it => Object.assign({ kind: 'music', folder: '/', track: '', title: it.title || it.track || '' }, it));
  loadAndPlayLocalAt(idx);
}
function playLocalQueue(items, startIdx) {
  if (!Array.isArray(items) || !items.length) return;
  playLocalMediaQueue(items.map(it => ({ kind: 'music', folder: it.folder || '/', track: it.track, title: it.track, subtitle: it.folder || '/' })), startIdx);
}
function localTogglePlay(forcePlay) {
  const a = $('local-audio');
  if (!a || !currentLocalItem()) return;
  const wantPlay = typeof forcePlay === 'boolean' ? forcePlay : a.paused;
  if (wantPlay) { const p = a.play(); if (p && typeof p.catch === 'function') p.catch(() => showToast('Tap Play again to start phone audio.', true)); }
  else { flushLocalBookmark(true); a.pause(); }
}
function localSkip(deltaSec) {
  const a = $('local-audio');
  if (!a || !currentLocalItem()) return;
  const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : Infinity;
  a.currentTime = Math.max(0, Math.min(dur, (a.currentTime || 0) + deltaSec));
  flushLocalBookmark(true);
}
function localPrevOrBack() { const cur = currentLocalItem(); if (!cur) return; if (cur.kind === 'audiobook' || cur.kind === 'podcast') return localSkip(-15); localPrev(); }
function localNextOrFwd() { const cur = currentLocalItem(); if (!cur) return; if (cur.kind === 'audiobook' || cur.kind === 'podcast') return localSkip(30); localNext(); }
function cycleLocalSpeed() {
  const cur = currentLocalItem(); if (!cur) return;
  localSpeed = LOCAL_SPEEDS[(LOCAL_SPEEDS.indexOf(localSpeed) + 1) % LOCAL_SPEEDS.length];
  const a = $('local-audio');
  if (a && (cur.kind === 'audiobook' || cur.kind === 'podcast')) a.playbackRate = localSpeed;
  syncLocalPlayerUi(); showToast('Phone playback speed: ' + localSpeed + 'x');
}
function localPrev() {
  const a = $('local-audio'); if (!a || !localQueue.length) return;
  const cur = currentLocalItem();
  if (cur && cur.kind !== 'radio' && a.currentTime > 3) { a.currentTime = 0; return; }
  loadAndPlayLocalAt(localQueueIdx - 1);
}
function localNext() { if (localQueue.length) loadAndPlayLocalAt(localQueueIdx + 1); }
function toggleLocalVolBar() { $('lp-vol-row').classList.toggle('hidden'); }
function toggleLocalMute() {
  const a = $('local-audio'); localMuted = !localMuted;
  if (!localMuted && localVol <= 0) { localVol = 0.8; if ($('lp-vol')) $('lp-vol').value = 80; if (a) a.volume = localVol; }
  if (a) a.muted = localMuted;
  syncLocalPlayerUi();
}
function closeLocalPlayer(silent) {
  flushLocalBookmark(true);
  const a = $('local-audio'); localQueueIdx = -1; localQueue = []; localPendingSeek = 0;
  if (a) { a.pause(); a.removeAttribute('src'); a.load(); }
  show('lp-vol-row', false); show('local-player', false);
  if (!silent) {
    if (window.renderBrowseTracks) window.renderBrowseTracks();
    if (tracksView === 'playlists' && window.renderBrowsePlaylists) window.renderBrowsePlaylists();
    if (libraryMode === 'audiobooks' && window.renderAudiobooks) window.renderAudiobooks();
    if (libraryMode === 'radio') {
      if (window.renderRadioStations) window.renderRadioStations();
      if (window.renderPodcasts) window.renderPodcasts();
    }
  }
}
function bindLocalAudioEvents() {
  const a = $('local-audio'), seek = $('lp-seek'), vol = $('lp-vol');
  if (!a) return;
  a.addEventListener('loadstart', () => { const cur = currentLocalItem(); if (cur) syncLocalPlayerUi(cur.kind === 'radio' ? 'Tuning...' : 'Loading...'); });
  a.addEventListener('waiting', () => { if (currentLocalItem()) syncLocalPlayerUi('Buffering...'); });
  a.addEventListener('playing', () => { const cur = currentLocalItem(); if (cur) syncLocalPlayerUi(cur.kind === 'radio' ? 'Live · Phone' : 'This Phone'); });
  a.addEventListener('pause', () => { if (currentLocalItem()) { flushLocalBookmark(true); syncLocalPlayerUi('Paused (Phone)'); } });
  a.addEventListener('loadedmetadata', () => {
    $('lp-dur').textContent = fmtAudioTime(a.duration);
    if (localPendingSeek > 0 && Number.isFinite(a.duration) && a.duration > 2) {
      a.currentTime = Math.min(localPendingSeek, Math.max(0, a.duration - 2)); localPendingSeek = 0;
    }
  });
  a.addEventListener('durationchange', () => { $('lp-dur').textContent = fmtAudioTime(a.duration); });
  a.addEventListener('timeupdate', () => {
    if (localSeeking) return;
    const cur = currentLocalItem();
    if (!cur || cur.kind === 'radio') return;
    $('lp-cur').textContent = fmtAudioTime(a.currentTime);
    if (Number.isFinite(a.duration) && a.duration > 0) seek.value = Math.round((a.currentTime / a.duration) * 1000);
    flushLocalBookmark(false);
  });
  a.addEventListener('ended', () => {
    const cur = currentLocalItem(); if (!cur) return;
    if (cur.kind === 'audiobook' && cur.bookId) {
      const isLast = localQueueIdx >= localQueue.length - 1;
      if (window.saveBookBookmark) window.saveBookBookmark(cur.bookId, isLast ? cur.chapterIdx : (cur.chapterIdx + 1), 0, 0, isLast);
      if (!isLast) return loadAndPlayLocalAt(localQueueIdx + 1);
      syncLocalPlayerUi('Finished'); return showToast('Finished audio book!');
    }
    if (cur.kind === 'podcast' && cur.podId && cur.epGuid && window.savePodcastBookmark) window.savePodcastBookmark(cur.podId, cur.epGuid, 0);
    if (localQueue.length > 1 && cur.kind !== 'podcast') loadAndPlayLocalAt(localQueueIdx + 1);
    else syncLocalPlayerUi('Finished');
  });
  a.addEventListener('error', () => {
    const cur = currentLocalItem(); if (!cur) return;
    syncLocalPlayerUi('Audio unavailable');
    showToast(cur.kind === 'radio' ? 'Could not tune that radio stream on your phone. The station may be offline.' : 'Could not play this audio on your phone. Please check the link or Wi-Fi.', true);
  });
  seek.addEventListener('pointerdown', () => { localSeeking = true; });
  seek.addEventListener('pointerup', () => { localSeeking = false; });
  seek.addEventListener('input', () => { if (Number.isFinite(a.duration) && a.duration > 0) $('lp-cur').textContent = fmtAudioTime((parseInt(seek.value, 10) / 1000) * a.duration); });
  seek.addEventListener('change', () => { localSeeking = false; if (Number.isFinite(a.duration) && a.duration > 0) { a.currentTime = (parseInt(seek.value, 10) / 1000) * a.duration; flushLocalBookmark(true); } });
  vol.addEventListener('input', () => {
    localVol = Math.max(0, Math.min(1, (parseInt(vol.value, 10) || 0) / 100));
    localMuted = localVol === 0; a.volume = localVol; a.muted = localMuted;
    $('lp-vol-val').textContent = Math.round(localVol * 100) + '%';
    $('lp-mute-btn').textContent = localMuted ? 'Unmute' : 'Mute';
    const vb = $('lp-vol-btn');
    if (vb) { vb.innerHTML = ''; vb.appendChild(ic(localMuted ? 'volume-x' : 'volume-2', 'w-3.5 h-3.5 ' + (localMuted ? 'text-zinc-500' : 'text-sky-400'))); refreshIcons(); }
  });
}

// --- Lightweight Cover Art Display Engine (ID3 extractor, resizer & editor lazy-loaded via /cover-editor.js) ---
const autoCoverCache = {};
const AUTO_COVER_PALETTES = [
  ['#064e3b', '#0d9488', '#6ee7b7'], ['#78350f', '#d97706', '#fde68a'],
  ['#1e3a8a', '#2563eb', '#93c5fd'], ['#7c2d12', '#ea580c', '#fdba74'],
  ['#312e81', '#4f46e5', '#c7d2fe'], ['#14532d', '#16a34a', '#86efac'],
  ['#1e293b', '#475569', '#cbd5e1'], ['#581c1c', '#b45309', '#fcd34d'],
  ['#164e63', '#0284c7', '#7dd3fc'], ['#881337', '#be123c', '#fda4af']
];
function hashCoverSeed(str) {
  let h = 2166136261;
  const s = String(str || 'audio');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function generateTitleCoverDataUrl(title, kind, subtitle) {
  const cleanTitle = (String(title || '').replace(/\.mp3$/i, '').replace(/[_-]+/g, ' ').trim()) || 'Music';
  const cleanKind = String(kind || 'music').toLowerCase(), cleanSub = String(subtitle || '').trim();
  const cacheKey = cleanKind + '|' + cleanTitle + '|' + cleanSub;
  if (autoCoverCache[cacheKey]) return autoCoverCache[cacheKey];
  try {
    const size = 240, c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d'), h = hashCoverSeed(cleanKind + ':' + cleanTitle.toLowerCase());
    const [c1, c2, acc] = AUTO_COVER_PALETTES[h % AUTO_COVER_PALETTES.length];
    const variant = (h >>> 4) % 4;
    const bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, c1); bg.addColorStop(1, c2);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size);
    const rad = ctx.createRadialGradient(size * 0.82, size * 0.16, 10, size * 0.78, size * 0.2, size * 0.85);
    rad.addColorStop(0, 'rgba(255,255,255,0.20)'); rad.addColorStop(0.55, 'rgba(255,255,255,0.03)'); rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad; ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.5;
    if (variant === 0) {
      for (let r = 34; r <= 122; r += 22) { ctx.beginPath(); ctx.arc(size * 0.86, size * 0.22, r, 0, Math.PI * 2); ctx.stroke(); }
    } else if (variant === 1) {
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(size * 0.2, size * 0.18, 42 + i * 26, 0, Math.PI * 2); ctx.stroke(); }
    } else if (variant === 2) {
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath(); ctx.arc(size * 0.78, size * 0.28, 66, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(size * 0.78, size * 0.28, 22, 0, Math.PI * 2); ctx.stroke();
    } else {
      for (let y = 26; y <= 116; y += 18) { ctx.beginPath(); ctx.moveTo(size * 0.45, y); ctx.lineTo(size - 18, y); ctx.stroke(); }
    }
    ctx.restore();
    const scrim = ctx.createLinearGradient(0, size * 0.35, 0, size);
    scrim.addColorStop(0, 'rgba(0,0,0,0)'); scrim.addColorStop(0.55, 'rgba(0,0,0,0.34)'); scrim.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = scrim; ctx.fillRect(0, 0, size, size);
    const kindMap = { music: 'MUSIC', folder: 'MUSIC', audiobook: 'AUDIO BOOK', radio: 'LIVE RADIO', playlist: 'PLAYLIST', podcast: 'PODCAST' };
    ctx.fillStyle = acc; ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; ctx.textBaseline = 'top';
    ctx.fillText(kindMap[cleanKind] || 'AUDIO', 18, 18);
    ctx.globalAlpha = 0.65; ctx.fillRect(18, 36, 26, 2.5); ctx.globalAlpha = 1;
    const words = cleanTitle.split(/\s+/).filter(Boolean);
    const initials = words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : cleanTitle.slice(0, 2).toUpperCase();
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.font = '800 54px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'right'; ctx.fillText(initials, size - 16, 12);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const maxW = size - 36, lines = []; let curLine = '';
    for (const w of words) {
      const test = curLine ? (curLine + ' ' + w) : w;
      if (ctx.measureText(test).width <= maxW) curLine = test;
      else { if (curLine) lines.push(curLine); curLine = w; if (lines.length === 2) break; }
    }
    if (curLine && lines.length < 2) lines.push(curLine);
    if (!lines.length) lines.push(cleanTitle.slice(0, 14));
    const trimLine = txt => { let out = txt; while (out.length > 3 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1); return out === txt ? out : (out + '…'); };
    const finalLines = lines.map(l => ctx.measureText(l).width > maxW ? trimLine(l) : l);
    const baseY = cleanSub ? (size - 38) : (size - 22);
    finalLines.forEach((line, idx) => ctx.fillText(line, 18, baseY - (finalLines.length - 1 - idx) * 26));
    if (cleanSub) {
      ctx.fillStyle = 'rgba(255,255,255,0.78)'; ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      let subDraw = cleanSub; while (subDraw.length > 4 && ctx.measureText(subDraw + '…').width > maxW) subDraw = subDraw.slice(0, -1);
      ctx.fillText(subDraw !== cleanSub ? (subDraw + '…') : subDraw, 18, size - 16);
    }
    const outUrl = c.toDataURL('image/jpeg', 0.86);
    autoCoverCache[cacheKey] = outUrl;
    return outUrl;
  } catch (_) { return ''; }
}

const isCoverVal = u => typeof u === 'string' && /^(https?:\/\/|data:image\/)/i.test(u.trim());
function getFolderCoverUrl(folder) {
  const f = folder || '/';
  if (folderCoverLocalDataUrl[f]) return folderCoverLocalDataUrl[f];
  if (folderCoverUrlMap[f]) return folderCoverUrlMap[f];
  if (folderCoverMissing[f]) return '';
  return apiUrl('/cover?f=' + encodeURIComponent(f) + (folderCoverRev[f] ? ('&v=' + folderCoverRev[f]) : ''));
}
function getBookCoverUrl(b) {
  if (!b) return '';
  if (isCoverVal(b.coverUrl)) return b.coverUrl.trim();
  return b.source === 'folder' ? getFolderCoverUrl(b.folder || '/') : '';
}
const getStationCoverUrl = st => (st && isCoverVal(st.coverUrl)) ? st.coverUrl.trim() : '';
function getPlaylistCoverUrl(pl) {
  if (!pl) return '';
  if (isCoverVal(pl.coverUrl)) return pl.coverUrl.trim();
  return (Array.isArray(pl.items) && pl.items.length && pl.items[0].folder) ? getFolderCoverUrl(pl.items[0].folder) : '';
}
function getActiveSpeakerCoverInfo() {
  const f = loadedFolder || '/';
  const trackTitle = ($('np-title') && $('np-title').textContent && $('np-title').textContent !== '--') ? $('np-title').textContent : '';
  if (activeMediaType === 'audiobook') {
    const b = audiobooks.find(x => x.id === activeMediaId) || audiobooks.find(x => x.source === 'folder' && x.folder === f);
    const title = b ? b.title : (trackTitle || folderDisplayName(f));
    return { url: b ? getBookCoverUrl(b) : getFolderCoverUrl(f), autoUrl: generateTitleCoverDataUrl(title, 'audiobook', b && b.author ? b.author : ''), folderKey: (b && b.source === 'folder') ? (b.folder || '/') : (!b ? f : '') };
  }
  if (activeMediaType === 'podcast') {
    const p = podcasts.find(x => x.id === activeMediaId);
    const activeEp = window.getActivePodcastEpisode && window.getActivePodcastEpisode();
    const epArt = activeEp && activeEp.ep && activeEp.ep.artwork;
    const epTitle = (activeEp && activeEp.ep && activeEp.ep.title) || (p ? p.title : (trackTitle || 'Podcast'));
    return { url: epArt || (p && p.artwork) || '', autoUrl: generateTitleCoverDataUrl(epTitle, 'podcast', p ? p.title : ''), folderKey: '' };
  }
  if (activeMediaType === 'radio') {
    const st = radioStations.find(x => x.id === activeMediaId);
    return { url: st ? getStationCoverUrl(st) : '', autoUrl: generateTitleCoverDataUrl(st ? st.name : (trackTitle || 'Live Radio'), 'radio', st ? (st.category || 'Live Radio') : 'Live Radio'), folderKey: '' };
  }
  const fLabel = folderDisplayName(f);
  return { url: getFolderCoverUrl(f), autoUrl: generateTitleCoverDataUrl(fLabel === 'Root Music' && trackTitle ? trackTitle : fLabel, 'music', fLabel), folderKey: f };
}
function setCoverLoading(imgEl, isLoading) {
  if (!imgEl || !imgEl.parentElement) return;
  const parent = imgEl.parentElement;
  if (!parent.classList.contains('relative') && !parent.classList.contains('absolute') && !parent.classList.contains('fixed')) parent.classList.add('relative');
  let loader = parent.querySelector('.cover-loader');
  if (loader && loader.parentElement !== parent) loader = null;
  if (isLoading) {
    if (!loader) {
      loader = mk('div', 'cover-loader cover-pulse-layer opacity-0 pointer-events-none');
      loader.setAttribute('aria-hidden', 'true');
      loader.appendChild(mk('div', 'cover-shimmer-layer'));
      const w = parent.clientWidth || parent.offsetWidth || 100;
      const spCls = w < 44 ? 'w-3 h-3 border-[1.5px]' : (w < 80 ? 'w-4 h-4 border-2' : (w < 160 ? 'w-6 h-6 border-2' : 'w-8 h-8 border-[2.5px]'));
      loader.appendChild(mk('div', 'cover-spinner-ring ' + spCls));
      parent.appendChild(loader);
    }
    void loader.offsetWidth;
    loader.classList.remove('opacity-0', 'pointer-events-none'); loader.classList.add('opacity-100');
  } else if (loader) {
    loader.classList.remove('opacity-100'); loader.classList.add('opacity-0', 'pointer-events-none');
    setTimeout(() => { if (loader && loader.classList.contains('opacity-0')) loader.remove(); }, 240);
  }
}
function applyCoverSlot(imgEl, fbEl, url, folderKey, onDone, autoFallbackUrl) {
  if (!imgEl) return;
  const showAutoOrFallback = () => {
    setCoverLoading(imgEl, false);
    let fallback = autoFallbackUrl;
    if (!fallback) {
      const altText = (imgEl.alt || '').replace(/\s+(cover|artwork|preview).*$/i, '').trim();
      fallback = generateTitleCoverDataUrl(folderKey ? folderDisplayName(folderKey) : (altText || 'Music'), 'music', folderKey ? (folderKey === '/' ? 'Main Library' : 'Folder') : 'No Cover Art');
    }
    if (fallback) {
      imgEl.dataset.coverUrl = fallback; imgEl.onload = null; imgEl.onerror = null;
      imgEl.src = fallback; imgEl.classList.remove('hidden'); imgEl.style.opacity = '1';
      if (fbEl) fbEl.classList.add('hidden');
    } else {
      imgEl.classList.add('hidden'); imgEl.removeAttribute('src'); imgEl.dataset.coverUrl = '';
      if (fbEl) fbEl.classList.remove('hidden');
    }
    if (onDone) onDone(false);
  };
  if (!url) return showAutoOrFallback();
  if (imgEl.dataset.coverUrl === url && imgEl.complete && imgEl.naturalWidth > 0) {
    setCoverLoading(imgEl, false); imgEl.classList.remove('hidden'); imgEl.style.opacity = '1';
    if (fbEl) fbEl.classList.add('hidden'); if (onDone) onDone(true); return;
  }
  imgEl.dataset.coverUrl = url; imgEl.classList.add('cover-img-transition');
  const isDataUrl = String(url).startsWith('data:');
  if (!isDataUrl) {
    setCoverLoading(imgEl, true);
    imgEl.style.opacity = (!imgEl.classList.contains('hidden') && imgEl.naturalWidth > 0) ? '0.35' : '0';
  }
  imgEl.onload = () => {
    if (imgEl.dataset.coverUrl !== url) return;
    setCoverLoading(imgEl, false); imgEl.classList.remove('hidden'); imgEl.style.opacity = '1';
    if (fbEl) fbEl.classList.add('hidden'); if (onDone) onDone(true);
  };
  imgEl.onerror = () => {
    if (imgEl.dataset.coverUrl !== url) return;
    setCoverLoading(imgEl, false);
    if (folderKey && !isDataUrl && !folderCoverUrlMap[folderKey]) folderCoverMissing[folderKey] = true;
    showAutoOrFallback();
  };
  imgEl.src = url;
}
function syncFolderCoverSlots() {
  const f = loadedFolder || '/', fUrl = getFolderCoverUrl(f), lbl = folderDisplayName(f);
  const autoUrl = generateTitleCoverDataUrl(lbl, 'music', f === '/' ? 'Main Library' : 'Folder');
  applyCoverSlot($('browse-cover-img'), $('browse-cover-fb'), fUrl, f, null, autoUrl);
  applyCoverSlot($('folder-cover-img'), $('folder-cover-fb'), fUrl, f, hasImg => {
    show('btn-rm-folder-cover', !!hasImg);
    if ($('folder-cover-note')) $('folder-cover-note').textContent = hasImg ? ('Custom square cover saved for ' + f) : 'Using auto-generated cover · Tap Set Cover to customize';
  }, autoUrl);
}
function refreshAllCoverSlots() {
  syncFolderCoverSlots();
  const spk = getActiveSpeakerCoverInfo();
  applyCoverSlot($('np-cover-img'), $('np-icon'), spk.url, spk.folderKey, null, spk.autoUrl);
  if (window.renderCore2Preview && DISPLAY_SUBPAGES.has(activeSettingsPage)) window.renderCore2Preview();
  const curLoc = currentLocalItem();
  if (curLoc) {
    const lpArt = curLoc.artwork || (curLoc.folder ? getFolderCoverUrl(curLoc.folder) : '');
    const lpAuto = generateTitleCoverDataUrl(curLoc.title || curLoc.track || folderDisplayName(curLoc.folder), curLoc.kind || 'music', curLoc.subtitle || '');
    applyCoverSlot($('lp-cover-img'), $('lp-cover-fb'), lpArt, curLoc.kind === 'music' ? (curLoc.folder || '/') : '', null, lpAuto);
  }
  if (window.renderBrowseFolders) window.renderBrowseFolders();
  if (tracksView === 'playlists' && window.renderBrowsePlaylists) window.renderBrowsePlaylists();
  if (activeSettingsPage === 'playlists' && window.renderManagePlaylists) window.renderManagePlaylists();
  if (libraryMode === 'audiobooks' && window.renderAudiobooks) window.renderAudiobooks();
  if (libraryMode === 'radio') {
    if (radioView === 'stations' && window.renderRadioStations) window.renderRadioStations();
    else if (window.renderPodcasts) window.renderPodcasts();
  }
}

// Lazy Cover Editor Entry Points
function openActiveCoverEditor() {
  const f = loadedFolder || '/';
  if (activeMediaType === 'audiobook') {
    const b = audiobooks.find(x => x.id === activeMediaId) || audiobooks.find(x => x.source === 'folder' && x.folder === f);
    if (b) return openCoverEditor({ kind: 'audiobook', id: b.id, folder: b.folder || '', title: b.title });
  }
  if (activeMediaType === 'radio') { const st = radioStations.find(x => x.id === activeMediaId); if (st) return openCoverEditor({ kind: 'radio', id: st.id, title: st.name }); }
  if (activeMediaType === 'podcast') { const p = podcasts.find(x => x.id === activeMediaId); if (p) return openCoverEditor({ kind: 'podcast', id: p.id, title: p.title }); }
  openCoverEditor({ kind: 'folder', folder: f, title: folderDisplayName(f) });
}
function openCoverEditor(target) {
  ensureCoverEditorModule().then(() => { if (window.showCoverEditorModal) window.showCoverEditorModal(target); }).catch(() => {});
}
function handleFolderCoverPick(files) {
  ensureCoverEditorModule().then(() => { if (window.handleFolderCoverPickImpl) window.handleFolderCoverPickImpl(files); }).catch(() => {});
}
function removeFolderCover(targetFolder) {
  ensureCoverEditorModule().then(() => { if (window.removeFolderCoverImpl) window.removeFolderCoverImpl(targetFolder); }).catch(() => {});
}

// --- Lazy Module Bridges (Display Preview, BLE Gamepad, Audio Output & CI1302 ASR) ---
function syncDisplayConfig(c) {
  const cfg = c || {};
  const validStyles = ['album_art', 'cassette', 'vu_meter', 'large_clock'];
  const validThemes = ['emerald', 'cyan', 'amber', 'mono', 'cyberpunk'];
  const validClocks = ['digital', 'analog', 'retro'];
  const validNavs = ['bottom', 'side_right', 'side_left', 'buttons_only'];
  const parsedTimeout = parseInt(cfg.display_timeout_sec, 10);
  const parsedSaver = parseInt(cfg.display_screensaver_min, 10);

  displayCfg = {
    display_brightness: Math.max(10, Math.min(100, parseInt(cfg.display_brightness ?? displayCfg.display_brightness, 10) || 80)),
    display_timeout_sec: Number.isFinite(parsedTimeout) ? Math.max(0, Math.min(3600, parsedTimeout)) : displayCfg.display_timeout_sec,
    display_rotation: parseInt(cfg.display_rotation, 10) === 180 ? 180 : 0,
    display_show_cover: cfg.display_show_cover !== undefined ? !!cfg.display_show_cover : displayCfg.display_show_cover,
    display_clock_standby: cfg.display_clock_standby !== undefined ? !!cfg.display_clock_standby : displayCfg.display_clock_standby,
    display_touch_mode: cfg.display_touch_mode === 'buttons' ? 'buttons' : 'both',
    display_visual_style: validStyles.includes(cfg.display_visual_style) ? cfg.display_visual_style : (displayCfg.display_visual_style || 'album_art'),
    display_theme: validThemes.includes(cfg.display_theme) ? cfg.display_theme : (displayCfg.display_theme || 'emerald'),
    display_clock_face: validClocks.includes(cfg.display_clock_face) ? cfg.display_clock_face : (displayCfg.display_clock_face || 'digital'),
    display_screensaver_min: Number.isFinite(parsedSaver) ? Math.max(0, Math.min(1440, parsedSaver)) : (displayCfg.display_screensaver_min ?? 5),
    display_nav_layout: validNavs.includes(cfg.display_nav_layout) ? cfg.display_nav_layout : (cfg.display_touch_mode === 'buttons' ? 'buttons_only' : (displayCfg.display_nav_layout || 'bottom')),
    display_touch_profile: cfg.display_touch_profile || displayCfg.display_touch_profile || 'studio',
    display_touch_map: Object.assign({}, TOUCH_DEFAULT_MAP, displayCfg.display_touch_map || {}, (cfg.display_touch_map && typeof cfg.display_touch_map === 'object') ? cfg.display_touch_map : {})
  };
  if (window.applyDisplayConfigToUi) window.applyDisplayConfigToUi(displayCfg);
}
function syncGamepadConfig(c) {
  if (!c) return;
  if (c.ble_gamepad_en !== undefined) gamepadCfg.ble_gamepad_en = !!c.ble_gamepad_en;
  if (c.ble_gamepad_mac !== undefined) gamepadCfg.ble_gamepad_mac = String(c.ble_gamepad_mac || '').trim();
  if (c.ble_gamepad_map && typeof c.ble_gamepad_map === 'object') gamepadCfg.ble_gamepad_map = Object.assign({}, GAMEPAD_DEFAULT_MAP, c.ble_gamepad_map);
  if (window.applyGamepadConfigToUi) window.applyGamepadConfigToUi(gamepadCfg);
}
function getDisplayConfigPayload() {
  return window.readDisplayConfigFields ? window.readDisplayConfigFields() : Object.assign({}, displayCfg, { display_touch_map: Object.assign({}, displayCfg.display_touch_map) });
}
function getGamepadConfigPayload() { return window.readGamepadConfigFields ? window.readGamepadConfigFields() : Object.assign({}, gamepadCfg, { ble_gamepad_map: Object.assign({}, gamepadCfg.ble_gamepad_map) }); }
function syncAudioConfig(c) {
  if (!c) return;
  const validOut = ['auto', 'bt_a2dp', 'es8388', 'i2s'];
  const validLed = ['status', 'vu', 'off'];
  if (validOut.includes(c.audio_output)) { audioCfg.audio_output = c.audio_output; audioStatus.output = c.audio_output; }
  if (c.bt_a2dp_en !== undefined) { audioCfg.bt_a2dp_en = !!c.bt_a2dp_en; audioStatus.bt_a2dp_en = !!c.bt_a2dp_en; }
  if (validLed.includes(c.led_mode)) { audioCfg.led_mode = c.led_mode; audioStatus.led_mode = c.led_mode; }
  if (c.led_brightness !== undefined) {
    const b = Math.max(0, Math.min(100, parseInt(c.led_brightness, 10) || 0));
    audioCfg.led_brightness = b; audioStatus.led_brightness = b;
  }
  if (window.applyAudioConfigToUi) window.applyAudioConfigToUi(audioCfg);
}
function syncAsrConfig(c) {
  if (!c) return;
  if (c.asr_enabled !== undefined) { asrCfg.asr_enabled = !!c.asr_enabled; asrStatus.enabled = !!c.asr_enabled; }
  if (c.asr_map && typeof c.asr_map === 'object') asrCfg.asr_map = Object.assign({}, c.asr_map);
  if (window.applyAsrConfigToUi) window.applyAsrConfigToUi(asrCfg);
}
function getAudioConfigPayload() {
  return window.readAudioConfigFields ? window.readAudioConfigFields() : Object.assign({}, audioCfg);
}
function getAsrConfigPayload() {
  return window.readAsrConfigFields ? window.readAsrConfigFields() : Object.assign({}, asrCfg, { asr_map: Object.assign({}, asrCfg.asr_map) });
}

function setOutputIcon(wrapId, iconName, cls) {
  const wrap = $(wrapId);
  if (!wrap) return;
  wrap.className = 'shrink-0 flex items-center ' + cls;
  if (wrap.dataset.ic !== iconName) {
    wrap.dataset.ic = iconName;
    wrap.innerHTML = '';
    wrap.appendChild(ic(iconName, 'w-3.5 h-3.5'));
    refreshIcons(wrap);
  }
}

function syncAudioOutputUi(d) {
  const snap = d || lastStatusSnap || STATUS_DEFAULTS;
  const out = audioStatus.output || 'bt_a2dp';
  syncSegTabs('.ao-tab', 'ao', out, 'ao-tab min-h-[38px] rounded-lg text-[11px] font-semibold whitespace-nowrap flex items-center justify-center gap-1');
  let iconName = 'bluetooth', lbl = 'BT Offline', cls = 'text-red-400', playDetail = 'Bluetooth Disconnected';
  if (out === 'es8388') {
    iconName = 'headphones';
    lbl = audioStatus.hp_inserted ? '3.5mm Plugged' : '3.5mm Audio';
    cls = audioStatus.es8388_detected ? 'text-emerald-400' : 'text-sky-400';
    playDetail = audioStatus.hp_inserted ? 'ES8388 3.5mm Jack plugged in' : (audioStatus.es8388_detected ? 'ES8388 3.5mm Output active' : '3.5mm Output selected');
  } else if (out === 'i2s') {
    iconName = 'speaker';
    lbl = 'Core2 Speaker';
    cls = 'text-emerald-400';
    playDetail = 'Built-in I2S Speaker active';
  } else if (out === 'auto') {
    if (snap.bt_connected) {
      iconName = 'bluetooth'; lbl = snap.bt_speaker || 'Auto · BT'; cls = 'text-emerald-400';
      playDetail = 'Auto → ' + (snap.bt_speaker || 'Bluetooth') + ' · Connected';
    } else if (audioStatus.hp_inserted) {
      iconName = 'headphones'; lbl = 'Auto · 3.5mm'; cls = 'text-emerald-400';
      playDetail = 'Auto → 3.5mm Headphone Jack';
    } else {
      iconName = 'sparkles'; lbl = 'Auto · Speaker'; cls = 'text-emerald-400';
      playDetail = 'Auto → Core2 Local Audio';
    }
  } else {
    if (!audioStatus.bt_a2dp_en) { lbl = 'BT Off'; cls = 'text-zinc-400'; playDetail = 'Bluetooth A2DP Radio Disabled'; }
    else if (snap.bt_connected) { lbl = snap.bt_speaker || 'Connected'; cls = 'text-emerald-400'; playDetail = lbl + ' · Connected'; }
    else if (snap.bt_connecting) { lbl = 'Connecting...'; cls = 'text-amber-400'; playDetail = 'Connecting Bluetooth...'; }
    else if (snap.bt_scanning) { lbl = 'Scanning...'; cls = 'text-amber-400'; playDetail = 'Scanning Bluetooth...'; }
    else { lbl = 'BT Offline'; cls = 'text-red-400'; playDetail = 'Bluetooth Disconnected'; }
  }
  lastBtMenuText = lbl;
  if ($('play-bt-status')) { $('play-bt-status').textContent = playDetail; $('play-bt-status').className = 'font-medium truncate ' + cls; }
  setOutputIcon('play-out-icon', iconName, cls);
  if (hwOffline) {
    iconName = 'wifi-off'; lbl = 'Offline'; cls = 'text-red-400';
  }
  if ($('hdr-bt-text')) { $('hdr-bt-text').textContent = lbl; $('hdr-bt-text').className = 'text-xs font-semibold truncate max-w-[96px] ' + cls; }
  setOutputIcon('hdr-bt-icon', iconName, cls);

  const muteBtn = $('btn-mute');
  if (muteBtn) {
    muteBtn.textContent = audioStatus.muted ? 'Muted' : 'Mute';
    muteBtn.className = 'btn btn-sm min-h-[30px] px-2 text-[11px] font-semibold ' + (audioStatus.muted ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'text-zinc-300');
  }

  const asrOn = !!(asrStatus.enabled || asrCfg.asr_enabled);
  show('play-asr-link', asrOn);
  if ($('play-asr-lbl')) $('play-asr-lbl').textContent = asrStatus.ready ? 'Voice' : 'Voice';
  if (activeSettingsPage === 'audio' && window.updateAudioStatusCard) window.updateAudioStatusCard();
  if (activeSettingsPage === 'asr' && window.updateAsrStatusCard) window.updateAsrStatusCard();
}

async function setAudioOutput(mode) {
  if (!['auto', 'bt_a2dp', 'es8388', 'i2s'].includes(mode)) return;
  audioStatus.output = mode;
  audioCfg.audio_output = mode;
  syncAudioOutputUi();
  const labels = { auto: 'Auto', bt_a2dp: 'Bluetooth A2DP', es8388: '3.5mm Audio (ES8388)', i2s: 'Core2 Speaker (I2S)' };
  const r = await apiSave('/config?noreboot=1', { audio_output: mode }, { silent: true });
  if (r.ok) {
    configData.audio_output = mode;
    showToast('Audio output: ' + labels[mode]);
    updateStatus(true);
  } else {
    showToast('Could not switch audio output on player.', true);
  }
}

// --- Stream URL Compatibility & Remote Playback (Core2 supports native HTTP & HTTPS) ---
const isHttpsUrl = url => /^https:\/\//i.test((url || '').trim());
function resolveSpeakerStreamUrl(url) {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  return '';
}
function openStreamHelpModal(title, body, phoneAction) {
  pendingStreamFallback = phoneAction || null;
  if ($('stream-help-title-txt')) $('stream-help-title-txt').textContent = title || 'Listen on This Phone';
  if ($('stream-help-body')) $('stream-help-body').textContent = body || '';
  show('stream-help-phone-btn', !!phoneAction);
  openSubPage('stream-help-modal', 'Back');
}
const closeStreamHelpModal = () => { pendingStreamFallback = null; closeSubPage(); };
function triggerStreamHelpPhone() { const fn = pendingStreamFallback; closeStreamHelpModal(); if (fn) fn(); }
async function playRemoteUrlOnSpeaker(opts) {
  const rawUrl = (opts.url || '').trim();
  if (!rawUrl) return showToast('Missing stream link.', true);
  const speakerUrl = resolveSpeakerStreamUrl(rawUrl);
  if (!speakerUrl) {
    return openStreamHelpModal('Invalid Stream Link',
      'Enter a direct http:// or https:// MP3 stream link, or play it locally on this phone.',
      opts.onPhoneFallback);
  }
  const q = '/play_url?u=' + encodeURIComponent(speakerUrl) + '&type=' + encodeURIComponent(opts.type || 'radio') +
    '&id=' + encodeURIComponent(opts.id || '') + '&title=' + encodeURIComponent(opts.title || '') +
    (opts.sec > 0 ? '&sec=' + encodeURIComponent(String(Math.floor(opts.sec))) : '');
  try {
    const r = await fetch(apiUrl(q));
    if (r.ok) {
      await applyCmdStatus(r);
      showToast('Streaming "' + (opts.title || 'audio') + '" on player.');
    } else {
      showToast('Could not start stream (' + r.status + ').', true);
    }
  } catch (_) { showToast('Could not reach the player to start stream.', true); }
}

// --- Bluetooth Speakers ---
function renderBtPriorities() {
  const el = $('bt-prio-list'); if (!el) return;
  el.innerHTML = '';
  const list = configData.bt_speakers || [];
  if (!list.length) { el.appendChild(mk('div', 'py-5 text-center text-xs text-zinc-400', 'No fallback speakers configured. Add or scan one below.')); return; }
  list.forEach((spk, i) => {
    const row = mk('div', 'py-2.5 flex flex-wrap items-center justify-between gap-2');
    const left = mk('div', 'min-w-0 flex items-center gap-2');
    left.append(mk('span', 'font-mono text-xs text-zinc-500 tabular-nums', '#' + (i + 1)), mk('span', 'text-sm font-semibold text-white truncate', spk));
    if (spk === configData.bt_speaker) left.appendChild(mk('span', 'text-xs font-semibold text-emerald-400', '· Active'));
    const act = mk('div', 'flex items-center gap-1.5 shrink-0');
    act.append(
      mkBtn({ cls: 'btn ic-btn', icon: 'chevron-up', disabled: i === 0, onClick: () => moveBtSpeaker(i, -1) }),
      mkBtn({ cls: 'btn ic-btn', icon: 'chevron-down', disabled: i === list.length - 1, onClick: () => moveBtSpeaker(i, 1) }),
      mkBtn({ cls: 'btn btn-sm', label: 'Connect', onClick: () => connectBtSpeaker(spk) }),
      mkBtn({ cls: 'btn btn-d ic-btn', icon: 'trash-2', onClick: () => { configData.bt_speakers.splice(i, 1); saveBtListOnly(); } }));
    row.append(left, act); el.appendChild(row);
  });
  refreshIcons();
}
function addManualSpeaker() {
  const inp = $('new-spk-name'), name = inp.value.trim(); if (!name) return;
  if (!configData.bt_speakers) configData.bt_speakers = [];
  if (!configData.bt_speakers.includes(name)) configData.bt_speakers.push(name);
  inp.value = ''; saveBtListOnly();
}
function moveBtSpeaker(i, dir) {
  const j = i + dir; if (!configData.bt_speakers || j < 0 || j >= configData.bt_speakers.length) return;
  [configData.bt_speakers[i], configData.bt_speakers[j]] = [configData.bt_speakers[j], configData.bt_speakers[i]];
  saveBtListOnly();
}
function connectBtSpeaker(name) {
  fetch(apiUrl('/bt_connect?name=' + encodeURIComponent(name))).then(() => {
    showToast('Connecting to ' + name + '...'); updateStatus(true);
    if (statusPollSec > 0) { setTimeout(() => updateStatus(false), 2500); setTimeout(() => updateStatus(false), 6000); }
  }).catch(() => showToast('Bluetooth connect request failed.', true));
}
async function saveBtListOnly() { renderBtPriorities(); await apiSave('/bt_speakers', { bt_speakers: configData.bt_speakers }, { errPrefix: 'Could not save speaker list', netErr: 'Could not save speaker list.' }); }
function renderBtScanResults(devs) {
  const el = $('bt-scan-results'); el.innerHTML = '';
  if (!devs || !devs.length) { el.appendChild(mk('div', 'py-3 text-xs text-zinc-400', 'No discoverable Classic BT devices found.')); return; }
  devs.forEach(d => {
    const row = mk('div', 'py-2.5 flex items-center justify-between gap-2'), info = mk('div', 'min-w-0');
    info.append(mk('div', 'text-sm font-semibold text-white truncate', d.name || 'Unknown Device'), mk('div', 'font-mono text-[11px] text-zinc-400 tabular-nums', typeof d.rssi === 'number' ? d.rssi + ' dBm' : ''));
    row.append(info, mkBtn({ cls: 'btn btn-sm text-emerald-400 shrink-0', label: '+ Add', onClick: () => {
      const clean = (d.name || '').replace(' (Connected)', ''); if (!clean) return;
      if (!configData.bt_speakers) configData.bt_speakers = [];
      if (!configData.bt_speakers.includes(clean)) { configData.bt_speakers.push(clean); saveBtListOnly(); showToast('Added ' + clean + '.'); }
    }}));
    el.appendChild(row);
  });
}
function scanBtDevices() {
  if (btScanPollTimer) { clearTimeout(btScanPollTimer); btScanPollTimer = null; }
  const st = $('bt-scan-status'), btn = $('btn-bt-scan');
  btn.disabled = true; st.textContent = 'Inquiring nearby Classic Bluetooth devices (~6.5s)...'; $('bt-scan-results').innerHTML = '';
  fetch(apiUrl('/bt_scan_start')).then(r => r.json()).then(() => {
    let polls = 0;
    const pollOnce = () => {
      polls++;
      fetch(apiUrl('/bt_scan_results')).then(r => r.json()).then(data => {
        const devs = data.devices || [];
        if (!data.scanning || polls >= 10) { btn.disabled = false; st.textContent = 'Found ' + devs.length + ' device(s).'; renderBtScanResults(devs); }
        else { st.textContent = 'Scanning... (' + devs.length + ' found)'; if (devs.length) renderBtScanResults(devs); btScanPollTimer = setTimeout(pollOnce, btScanPollMs); }
      }).catch(() => { btn.disabled = false; st.textContent = 'Scan poll failed.'; });
    };
    btScanPollTimer = setTimeout(pollOnce, Math.min(800, btScanPollMs));
  }).catch(() => { btn.disabled = false; st.textContent = 'Failed to start Bluetooth scan.'; });
}

// --- Schedule Events & Alarms (Play, Fade Vol, Stop, Quiet) ---
function loadSchedules() {
  return apiGet('/schedules', null).then(d => {
    if (d && typeof d === 'object') extraRules = Array.isArray(d.rules) ? d.rules : [];
    renderAlarms();
  });
}
async function syncSchedulesEndpoint() { await apiSave('/schedules', { rules: extraRules }, { errPrefix: 'Could not save schedule', netErr: 'Could not reach the player to save schedule.' }); }
function parseMin(hhmm) { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) : -1; }
function isQuietNow(clockText) {
  const quietRules = extraRules.filter(r => r && r.type === 'quiet' && r.enabled);
  if (!quietRules.length) return false;
  let mins = -1, day = new Date().getDay();
  const m = /(Sun|Mon|Tue|Wed|Thu|Fri|Sat)?\s*(\d{1,2}):(\d{2})/.exec(clockText || '');
  if (m) { if (m[1]) day = DAYS.indexOf(m[1]); mins = parseInt(m[2], 10) * 60 + parseInt(m[3], 10); }
  else { const now = new Date(); day = now.getDay(); mins = now.getHours() * 60 + now.getMinutes(); }
  if (mins < 0) return false;
  for (const r of quietRules) {
    const s = parseMin(r.time), e = parseMin(r.endTime), days = Array.isArray(r.days) ? r.days : [];
    if (s < 0 || e < 0 || s === e || !days.length) continue;
    if (s < e) { if (days.includes(day) && mins >= s && mins < e) return { active: true, rule: r, start: r.time, end: r.endTime }; }
    else {
      if (mins >= s && days.includes(day)) return { active: true, rule: r, start: r.time, end: r.endTime };
      if (mins < e && days.includes((day + 6) % 7)) return { active: true, rule: r, start: r.time, end: r.endTime };
    }
  }
  return false;
}
function updateQuietBanner() {
  const q = isQuietNow(lastClockText), active = !!q;
  show('quiet-banner', active);
  if (active && $('quiet-banner-text')) $('quiet-banner-text').textContent = 'Quiet Window active (' + q.start + ' – ' + q.end + ') · Playback suppressed';
  if (active && lastStatusSnap) {
    if (lastStatusSnap.alarming) fetch(apiUrl('/cancel_alarm')).catch(() => {});
    else if (lastStatusSnap.playing) fetch(apiUrl('/toggle')).catch(() => {});
  }
}
function populateSchedMediaOptions() {
  populateSelect('al-book', audiobooks, { preserve: true, emptyLabel: 'No audio books added yet', getValue: b => b.id, getLabel: b => b.title });
  populateSelect('al-station', radioStations, { preserve: true, emptyLabel: 'No radio stations added yet', getValue: s => s.id, getLabel: s => s.name });
}
function onSchedSrcTypeChange() {
  const st = ($('al-src-type') && $('al-src-type').value) || 'folder';
  show('al-target-folder', st === 'folder'); show('al-target-book', st === 'audiobook'); show('al-target-station', st === 'radio');
  if (st === 'radio' && !radioStations.length) loadFeedsDataOnly();
  else if (st === 'audiobook' && !moduleReady.audiobooks) ensureAudiobooksModule().catch(() => {});
}
function setSchedType(t, keepValues) {
  schedType = t;
  syncSegTabs('.st-btn', 'st', t, 'st-btn min-h-[38px] rounded-lg text-xs font-semibold');
  const isQuiet = t === 'quiet', isStop = t === 'stop', isFade = t === 'fade', isPlay = t === 'play';
  show('al-standard-time-wrap', !isQuiet); show('al-quiet-wrap', isQuiet); show('al-vol-wrap', !isStop && !isQuiet);
  show('al-folder-wrap', isPlay); show('al-target-wrap', isPlay); show('al-fade-wrap', isFade);
  if ($('al-days-label')) $('al-days-label').textContent = isQuiet ? 'Active Days' : 'Repeat Days';
  if (isPlay) { populateSchedMediaOptions(); onSchedSrcTypeChange(); }
  if (!keepValues && !editingSched) {
    if (isFade) { $('al-time').value = '20:50'; $('al-vol').value = '40'; $('al-fade-min').value = '10'; }
    else if (isStop) $('al-time').value = '21:00';
    else if (isQuiet) { $('al-quiet-start').value = '22:00'; $('al-quiet-end').value = '07:00'; }
    else { $('al-time').value = '07:00'; $('al-vol').value = '80'; }
  }
  syncVolReadout('al-vol', 'al-vol-val');
}
function openAddSchedule() {
  cancelEditSchedule();
  if ($('sched-form-title')) $('sched-form-title').textContent = 'Add Schedule Event';
  if ($('sched-submit-label')) $('sched-submit-label').textContent = 'Add to Schedule';
  document.querySelectorAll('#day-picker .day-btn').forEach(b => b.classList.remove('sel'));
  syncDayButtons('#day-picker');
  show('sched-list-view', false); show('sched-form-view', true);
  if ($('app-scroll')) $('app-scroll').scrollTop = 0;
  refreshIcons();
}
function closeSchedForm() { cancelEditSchedule(); show('sched-form-view', false); show('sched-list-view', true); renderAlarms(); refreshIcons(); }
function startEditSchedule(item) {
  const a = item.data;
  editingSched = { kind: item.kind, idx: item.idx, key: item.key, id: a.id || null, enabled: !!a.enabled };
  setSchedType(item.kind, true);
  if (item.kind === 'quiet') { if ($('al-quiet-start')) $('al-quiet-start').value = a.time || '22:00'; if ($('al-quiet-end')) $('al-quiet-end').value = a.endTime || '07:00'; }
  else $('al-time').value = a.time || '07:00';
  if (item.kind !== 'stop' && item.kind !== 'quiet') { $('al-vol').value = String(snapVol(a.vol ?? (item.kind === 'fade' ? 40 : 80))); syncVolReadout('al-vol', 'al-vol-val'); }
  if (item.kind === 'play') {
    populateSchedMediaOptions();
    const st = a.source_type || 'folder';
    if ($('al-src-type')) $('al-src-type').value = st;
    onSchedSrcTypeChange();
    if (st === 'audiobook' && $('al-book') && a.target_id) $('al-book').value = a.target_id;
    else if (st === 'radio' && $('al-station') && a.target_id) $('al-station').value = a.target_id;
    else if ($('al-folder')) $('al-folder').value = a.folder || '/';
  }
  if (item.kind === 'fade') $('al-fade-min').value = String(a.fadeMin || 10);
  const dList = Array.isArray(a.days) ? a.days : [];
  document.querySelectorAll('#day-picker .day-btn').forEach(b => b.classList.toggle('sel', dList.includes(parseInt(b.dataset.d, 10))));
  syncDayButtons('#day-picker');
  if ($('sched-form-title')) $('sched-form-title').textContent = 'Edit Schedule Event';
  if ($('sched-submit-label')) $('sched-submit-label').textContent = 'Save';
  show('sched-list-view', false); show('sched-form-view', true);
  if ($('app-scroll')) $('app-scroll').scrollTop = 0;
  refreshIcons();
}
function cancelEditSchedule() {
  editingSched = null;
  if ($('sched-form-title')) $('sched-form-title').textContent = 'Add Schedule Event';
  if ($('sched-submit-label')) $('sched-submit-label').textContent = 'Add to Schedule';
  if ($('al-src-type')) $('al-src-type').value = 'folder';
  if ($('al-quiet-start')) $('al-quiet-start').value = '22:00';
  if ($('al-quiet-end')) $('al-quiet-end').value = '07:00';
  document.querySelectorAll('#day-picker .day-btn').forEach(b => b.classList.remove('sel'));
  syncDayButtons('#day-picker'); setSchedType('play');
}
function loadAlarms() { return apiGet('/alarms', []).then(d => { alarms = Array.isArray(d) ? d : []; renderAlarms(); }); }
function renderAlarms() {
  const el = $('alarm-list'); if (!el) return;
  const combined = [...alarms.map((a, idx) => ({ kind: 'play', idx, key: 'p-' + idx, data: a })), ...extraRules.map((r, idx) => ({ kind: r.type, idx, key: 'r-' + r.id, data: r }))]
    .sort((a, b) => (a.data.time || '').localeCompare(b.data.time || ''));
  const onCnt = combined.filter(x => x.data.enabled).length;
  if ($('alarm-count-label')) $('alarm-count-label').textContent = combined.length + ' total · ' + onCnt + ' on';
  el.innerHTML = '';
  if (!combined.length) {
    updateQuietBanner();
    return;
  }
  combined.forEach(item => {
    const a = item.data, isEd = editingSched && editingSched.key === item.key;
    const row = mk('div', 'px-4 py-3.5 flex items-center justify-between gap-2.5 transition-colors ' + (isEd ? 'bg-emerald-500/10' : ''));
    const left = mk('button', 'min-w-0 flex-1 text-left'); left.type = 'button'; left.title = 'Tap to edit this event'; left.onclick = () => startEditSchedule(item);
    let summary = '', typeCol = 'text-emerald-400', displayTime = a.time || '--:--', iconName = 'bell';
    if (item.kind === 'play') {
      iconName = 'play';
      if (a.source_type === 'audiobook') summary = 'Audio Book: ' + (a.target_label || a.folder || 'Book') + ' · ' + a.vol + '%';
      else if (a.source_type === 'radio') summary = 'Radio: ' + (a.target_label || 'Station') + ' · ' + a.vol + '%';
      else summary = 'Play ' + (a.folder || '/') + ' · ' + a.vol + '%';
    } else if (item.kind === 'fade') { iconName = 'trending-down'; summary = 'Fade to ' + a.vol + '% (' + (a.fadeMin || 10) + 'm)'; typeCol = 'text-amber-400'; }
    else if (item.kind === 'stop') { iconName = 'square'; summary = 'Stop playback'; typeCol = 'text-red-400'; }
    else if (item.kind === 'quiet') { iconName = 'moon'; displayTime = (a.time || '22:00') + ' – ' + (a.endTime || '07:00'); summary = 'Quiet Window'; typeCol = 'text-indigo-400'; }
    const top = mk('div', 'flex items-baseline gap-2 flex-wrap');
    const timeSpan = mk('span', 'font-mono text-base sm:text-lg font-bold tabular-nums flex items-center gap-1.5 ' + (a.enabled ? (item.kind === 'quiet' ? 'text-indigo-200' : 'text-white') : 'text-zinc-500'));
    timeSpan.append(ic(iconName, 'w-3.5 h-3.5 ' + (a.enabled ? typeCol : 'text-zinc-500')), document.createTextNode(displayTime));
    top.append(timeSpan, mk('span', 'text-xs font-medium ' + (a.enabled ? typeCol : 'text-zinc-500'), summary));
    const dList = (a.days && a.days.length) ? a.days : [];
    const dayText = dList.length === 7 ? 'Every day' : (dList.length ? dList.map(d => DAYS[d]).join(', ') : 'No active days (inactive)');
    left.append(top, mk('div', 'text-xs mt-0.5 ' + (dList.length ? 'text-zinc-400' : 'text-zinc-500 italic'), dayText));
    const right = mk('div', 'flex items-center gap-1.5 shrink-0');
    right.append(
      mkBtn({ cls: 'btn btn-sm min-h-[38px] min-w-[48px] ' + (a.enabled ? (item.kind === 'quiet' ? 'bg-indigo-600 hover:bg-indigo-500 text-white font-semibold' : 'btn-p') : 'text-zinc-400'), label: a.enabled ? 'ON' : 'OFF', onClick: () => {
        a.enabled = !a.enabled;
        if (item.kind === 'play') saveAlarms();
        else { const r = extraRules.find(x => x.id === a.id); if (r) r.enabled = a.enabled; syncSchedulesEndpoint(); renderAlarms(); }
      }}),
      mkBtn({ cls: 'btn ic-btn ' + (isEd ? 'border-emerald-500 text-emerald-400' : ''), icon: 'pencil', icCls: 'w-3.5 h-3.5', title: 'Edit', ariaLabel: 'Edit event ' + displayTime, onClick: () => startEditSchedule(item) }),
      mkDelConfirmBtn({ scope: 'alarm', key: item.key, label: 'Delete event ' + displayTime, iconSize: 'w-4 h-4', cfmCls: 'btn btn-sm min-h-[38px] bg-red-600 border-transparent text-white', onRender: renderAlarms, onConfirm: () => {
        if (editingSched && editingSched.key === item.key) closeSchedForm();
        if (item.kind === 'play') { alarms.splice(item.idx, 1); saveAlarms(); }
        else { const rIdx = extraRules.findIndex(x => x.id === a.id); extraRules.splice(rIdx >= 0 ? rIdx : item.idx, 1); syncSchedulesEndpoint(); renderAlarms(); }
      }}));
    row.append(left, right); el.appendChild(row);
  });
  refreshIcons(); updateQuietBanner();
}
function buildPlayAlarmPayload(time, vol, days, enabled) {
  const srcType = ($('al-src-type') && $('al-src-type').value) || 'folder';
  if (srcType === 'audiobook') {
    const b = audiobooks.find(x => x.id === ($('al-book') ? $('al-book').value : ''));
    if (!b) { showToast('Add an audio book first in Library → Audio Books.', true); return null; }
    return { time, folder: b.source === 'folder' ? (b.folder || '/') : '/', vol, days, enabled, source_type: 'audiobook', target_id: b.id, target_label: b.title };
  }
  if (srcType === 'radio') {
    const s = radioStations.find(x => x.id === ($('al-station') ? $('al-station').value : ''));
    if (!s) { showToast('Add a radio station first in Library → Radio.', true); return null; }
    return { time, folder: '/', vol, days, enabled, source_type: 'radio', target_id: s.id, target_label: s.name, stream_url: resolveSpeakerStreamUrl(s.url) || s.url };
  }
  return { time, folder: $('al-folder').value || '/', vol, days, enabled };
}
function addScheduleEvent() {
  const isQuiet = schedType === 'quiet';
  const time = isQuiet ? ($('al-quiet-start').value || '') : ($('al-time').value || '');
  const endTime = isQuiet ? ($('al-quiet-end').value || '') : '';
  if (!time) return showToast('Select a valid time.', true);
  if (isQuiet && (!endTime || time === endTime)) return showToast('Quiet window requires different start and end times.', true);
  const days = getSelectedDays('#day-picker'), vol = snapVol(parseInt($('al-vol').value, 10));
  const fadeMin = Math.max(1, Math.min(120, parseInt($('al-fade-min').value, 10) || 10));
  const buildExtra = (id, enabled) => schedType === 'quiet' ? { id, type: 'quiet', time, endTime, days, enabled } : (schedType === 'fade' ? { id, type: 'fade', time, vol, fadeMin, days, enabled } : { id, type: 'stop', time, days, enabled });
  if (editingSched) {
    const wasPlay = editingSched.kind === 'play', isPlay = schedType === 'play', keepEn = editingSched.enabled, keepId = editingSched.id || String(Date.now());
    if (wasPlay && isPlay) { const rec = buildPlayAlarmPayload(time, vol, days, keepEn); if (!rec) return; alarms[editingSched.idx] = rec; saveAlarms(); }
    else if (!wasPlay && !isPlay) { const rIdx = extraRules.findIndex(x => x.id === keepId); extraRules[rIdx >= 0 ? rIdx : editingSched.idx] = buildExtra(keepId, keepEn); syncSchedulesEndpoint(); renderAlarms(); }
    else if (wasPlay && !isPlay) { alarms.splice(editingSched.idx, 1); extraRules.push(buildExtra(keepId, keepEn)); saveAlarms(); syncSchedulesEndpoint(); renderAlarms(); }
    else { const rec = buildPlayAlarmPayload(time, vol, days, keepEn); if (!rec) return; const rIdx = extraRules.findIndex(x => x.id === keepId); extraRules.splice(rIdx >= 0 ? rIdx : editingSched.idx, 1); alarms.push(rec); syncSchedulesEndpoint(); saveAlarms(); }
    closeSchedForm(); return showToast('Schedule event updated.');
  }
  if (schedType === 'play') { const rec = buildPlayAlarmPayload(time, vol, days, true); if (!rec) return; alarms.push(rec); saveAlarms(); closeSchedForm(); showToast('Play schedule saved for ' + time + '.'); }
  else { extraRules.push(buildExtra(String(Date.now()), true)); syncSchedulesEndpoint(); closeSchedForm(); showToast(schedType === 'quiet' ? ('Quiet window (' + time + ' – ' + endTime + ') saved.') : (schedType === 'fade' ? ('Volume fade (' + time + ' → ' + vol + '%) saved.') : ('Stop schedule saved for ' + time + '.'))); }
}
async function saveAlarms() { await apiSave('/alarms', alarms, { errPrefix: 'Failed to save schedule', netErr: 'Failed to save schedule to device.' }); renderAlarms(); }

// --- Core Config (Wi-Fi, Tuning, Backup, Diagnostics & OTA live in lazy /system-tools.js) ---
async function saveAppNameLive() {
  const clean = ($('cfg-app-name').value || '').trim() || 'ATOM MP3';
  $('cfg-app-name').value = clean; applyAppName(clean); configData.application_name = clean;
  const r = await apiSave('/config?noreboot=1', { application_name: clean }, { errPrefix: 'Could not rename player', netErr: 'Could not reach the player to save its name.' });
  if (r.ok) showToast('Player renamed to "' + clean + '".');
}
async function savePinLive() {
  const pin = ($('cfg-pin').value || '').trim();
  if (!pin) return clearPinLive();
  if (!/^\S{4,16}$/.test(pin)) return showToast('Enter a 4 to 16 character PIN (no spaces).', true);
  const r = await apiSave('/config?noreboot=1', { admin_pin: pin }, { errPrefix: 'Could not save PIN', netErr: 'Could not reach the player to save the PIN.' });
  if (r.ok) { hasAdminPin = true; pinUnlocked = true; $('cfg-pin').value = ''; updatePinUi(); showToast('Security PIN saved.'); }
}
async function clearPinLive() {
  const r = await apiSave('/config?noreboot=1', { admin_pin: '' }, { errPrefix: 'Could not remove PIN', netErr: 'Could not reach the player to remove the PIN.' });
  if (r.ok) { hasAdminPin = false; pinUnlocked = false; $('cfg-pin').value = ''; updatePinUi(); showToast('Security PIN removed.'); }
}
function loadConfig() {
  return apiGet('/config', null).then(c => {
    if (!c) return;
    configData = c; configLoaded = true;
    applyAppName((typeof c.application_name === 'string' && c.application_name.trim()) ? c.application_name : 'ATOM MP3');
    hasAdminPin = !!c.has_admin_pin;
    if ($('cfg-pin')) $('cfg-pin').value = '';
    updatePinUi();
    if ($('cfg-fade')) $('cfg-fade').value = c.alarm_fade_sec ?? 30;
    if ($('cfg-vol')) { $('cfg-vol').value = String(snapVol(c.default_volume ?? 80)); syncVolReadout('cfg-vol', 'cfg-vol-val'); }
    if ($('cfg-boot')) $('cfg-boot').checked = !!c.play_on_boot;
    statusPollSec = c.status_poll_sec !== undefined ? parseInt(c.status_poll_sec, 10) : 5;
    httpInlineCmdStatus = c.http_inline_cmd_status !== undefined ? !!c.http_inline_cmd_status : true;
    httpPauseHiddenTab = c.http_pause_hidden_tab !== undefined ? !!c.http_pause_hidden_tab : true;
    httpSuppressProbes = c.http_suppress_probes !== undefined ? !!c.http_suppress_probes : true;
    btScanPollMs = parseInt(c.bt_scan_poll_ms, 10) || 2000;
    folderCoverUrlMap = (c.folder_covers && typeof c.folder_covers === 'object') ? Object.assign({}, c.folder_covers) : {};
    syncDisplayConfig(c); syncGamepadConfig(c); syncAudioConfig(c); syncAsrConfig(c);
    if (window.syncSystemToolsUi) window.syncSystemToolsUi(c);
    if ($('bt-prio-list')) renderBtPriorities();
    if ($('dev-modal-active')) updateApiBaseDisplay();
    syncAudioOutputUi();
    refreshAllCoverSlots(); scheduleNextStatusPoll();
  });
}
function readHttpConfigFields() {
  if (window.readHttpConfigFieldsImpl) return window.readHttpConfigFieldsImpl();
  return Object.assign({
    status_poll_sec: statusPollSec,
    http_sparse_status: configData.http_sparse_status !== undefined ? !!configData.http_sparse_status : true,
    http_inline_cmd_status: httpInlineCmdStatus,
    http_etag_cache: configData.http_etag_cache !== undefined ? !!configData.http_etag_cache : true,
    http_pause_hidden_tab: httpPauseHiddenTab,
    http_suppress_probes: httpSuppressProbes,
    bt_scan_poll_ms: btScanPollMs,
    bt_coex_mode: configData.bt_coex_mode || 'balanced',
    folder_covers: folderCoverUrlMap
  }, getDisplayConfigPayload(), getGamepadConfigPayload(), getAudioConfigPayload(), getAsrConfigPayload());
}
async function saveConfig(msgId) {
  if (!configLoaded) return showToast('Player settings are still loading. Please try again in a moment.', true);
  const msg = $(msgId || 'wifi-save-msg');
  const appNameEl = $('cfg-app-name');
  const appName = (appNameEl ? appNameEl.value : (configData.application_name || ($('app-name') && $('app-name').textContent) || 'ATOM MP3')).trim() || 'ATOM MP3';
  applyAppName(appName);
  const pinInput = $('cfg-pin') ? ($('cfg-pin').value || '').trim() : '';
  const wifiFields = window.readWifiFieldsImpl ? window.readWifiFieldsImpl() : {
    network_priority: configData.network_priority || 'ethernet_first',
    eth_disable_wifi: configData.eth_disable_wifi !== undefined ? !!configData.eth_disable_wifi : false,
    eth_dhcp_enabled: configData.eth_dhcp_enabled !== undefined ? !!configData.eth_dhcp_enabled : true,
    eth_static_ip: configData.eth_static_ip || '192.168.0.69',
    eth_subnet: configData.eth_subnet || '255.255.255.0',
    eth_gateway: configData.eth_gateway || '192.168.0.1',
    eth_dns_server: configData.eth_dns_server || '192.168.0.1',
    wifi_ssid: configData.wifi_ssid || '', wifi_password: '',
    dhcp_enabled: !!configData.dhcp_enabled,
    static_ip: configData.static_ip || '192.168.0.68',
    subnet: configData.subnet || '255.255.255.0',
    gateway: configData.gateway || '192.168.0.1',
    dns_server: configData.dns_server || '192.168.0.1',
    ntp_server: configData.ntp_server || '192.168.0.1',
    mdns_enabled: !!configData.mdns_enabled,
    mdns_name: configData.mdns_name || 'mp3',
    timezone: configData.timezone || 'NZST-12NZDT,M9.5.0,M4.1.0/3'
  };
  const fadeVal = $('cfg-fade') ? (parseInt($('cfg-fade').value, 10) || 0) : (configData.alarm_fade_sec ?? 30);
  const volVal = $('cfg-vol') ? parseInt($('cfg-vol').value, 10) : snapVol(configData.default_volume ?? 80);
  const bootVal = $('cfg-boot') ? $('cfg-boot').checked : !!configData.play_on_boot;
  const payload = Object.assign({
    application_name: appName,
    bt_speaker: configData.bt_speaker || '', bt_speakers: configData.bt_speakers || [],
    alarm_fade_sec: fadeVal,
    default_volume: volVal, play_on_boot: bootVal
  }, wifiFields, pinInput ? { admin_pin: pinInput } : {}, readHttpConfigFields());
  setStatusMsg(msg, 'Saving settings...');
  const r = await apiSave('/config', payload, { silent: true });
  if (r.ok) { Object.assign(configData, payload); setStatusMsg(msg, 'Settings saved. The player is restarting...', 'ok'); showToast('Settings saved! The player is restarting...'); }
  else setStatusMsg(msg, r.res ? ('Could not save settings: ' + (await r.res.text())) : 'Could not reach the player to save settings.', 'err');
}

// --- Library, Status & On-Demand Serialized Boot ---
function updateLibrary() {
  if (libraryInFlight) return Promise.resolve();
  libraryInFlight = true;
  return apiGet('/library', null).then(d => {
    if (!d) return;
    libraryLoaded = true;
    const used = d.usedKB ?? 0, total = d.totalKB ?? 0, txt = used + ' / ' + total + ' KB';
    lastStorageUsedKB = d.usedKB !== undefined ? used : null;
    lastStorageTotalKB = d.totalKB !== undefined ? total : null;
    lastStorageText = txt;
    if ($('storage')) $('storage').textContent = txt;
    if ($('mobile-storage')) $('mobile-storage').textContent = txt;
    const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
    lastStoragePctNum = pct;
    lastStoragePct = pct + '% used';
    if ($('storage-pct')) $('storage-pct').textContent = pct + '%';
    if ($('storage-bar')) $('storage-bar').style.width = pct + '%';
    allFolders = (Array.isArray(d.folders) && d.folders.length) ? d.folders : ['/'];
    loadedFolder = d.folder || '/'; currentTracks = d.tracks || []; delFolderConfirm = false;
    populateSelect('al-folder', allFolders, { getValue: f => f, getLabel: f => f, selected: loadedFolder });
    if (window.syncMusicLibraryDropdowns) window.syncMusicLibraryDropdowns();
    if (window.syncUploadDestNote) window.syncUploadDestNote();
    if (window.syncFolderActionButtons) window.syncFolderActionButtons();
    if (window.renderBrowseFolders) window.renderBrowseFolders();
    if (window.renderBrowseTracks) window.renderBrowseTracks();
    if (window.renderTracks) window.renderTracks();
    syncFolderCoverSlots();
    if (window.renderCore2Preview && DISPLAY_SUBPAGES.has(activeSettingsPage)) window.renderCore2Preview();
    if (lastStatusSnap && !lastStatusSnap.track && currentTracks.length && currentIdx >= 0 && currentIdx < currentTracks.length) {
      const t = currentTracks[currentIdx];
      if ($('np-title')) $('np-title').textContent = t;
      if ($('hdr-track')) $('hdr-track').textContent = t;
    }
  }).finally(() => { libraryInFlight = false; });
}
function syncPlayButtons(mode) {
  if (mode === lastPlayMode) return;
  lastPlayMode = mode;
  const m = $('btn-play'), h = $('hdr-play-btn');
  m.innerHTML = ''; h.innerHTML = '';
  const cfg = {
    alarm: ['bg-red-500 hover:bg-red-600 text-white border-transparent', 'bell-off', 'Stop Alarm', 'bell-off'],
    playing: ['btn-p', 'pause', 'Pause', 'pause'],
    pending: ['bg-amber-500 hover:bg-amber-600 text-zinc-950 border-transparent', 'bluetooth', 'Cancel BT', 'x'],
    paused: ['btn-p', 'play', 'Play', 'play']
  }[mode] || ['btn-p', 'play', 'Play', 'play'];
  m.className = 'btn col-span-2 min-h-[50px] text-sm font-bold ' + cfg[0];
  m.append(ic(cfg[1], 'w-5 h-5'), mk('span', '', cfg[2]));
  h.className = 'btn w-9 h-9 min-h-[36px] p-0 rounded-lg shrink-0 ' + cfg[0];
  h.appendChild(ic(cfg[3], 'w-4 h-4'));
  refreshIcons(m);
  refreshIcons(h);
}
function applyStatus(raw) {
  const d = Object.assign({}, STATUS_DEFAULTS, raw || {});
  lastStatusSnap = d;
  if (d.has_display !== undefined) hasHwDisplay = !!d.has_display;
  if (d.display_w) hwDisplayW = parseInt(d.display_w, 10) || 320;
  if (d.display_h) hwDisplayH = parseInt(d.display_h, 10) || 240;
  if (d.battery_pct !== undefined && d.battery_pct !== null) hwBatteryPct = parseInt(d.battery_pct, 10);
  if (d.application_name && d.application_name !== $('app-name').textContent) applyAppName(d.application_name);
  const pPoll = statusPollSec, pPause = httpPauseHiddenTab;
  if (d.status_poll_sec !== undefined) statusPollSec = parseInt(d.status_poll_sec, 10);
  if (d.http_inline_cmd_status !== undefined) httpInlineCmdStatus = !!d.http_inline_cmd_status;
  if (d.http_pause_hidden_tab !== undefined) httpPauseHiddenTab = !!d.http_pause_hidden_tab;
  if (d.http_suppress_probes !== undefined) httpSuppressProbes = !!d.http_suppress_probes;
  if (d.bt_scan_poll_ms !== undefined) btScanPollMs = parseInt(d.bt_scan_poll_ms, 10) || 2000;
  if (statusPollSec !== pPoll || httpPauseHiddenTab !== pPause) updatePollBadge();
  if (d.gamepad_connected !== undefined) {
    gamepadStatus.connected = !!d.gamepad_connected;
    if (d.gamepad_name) gamepadStatus.name = d.gamepad_name;
    if (d.gamepad_mac) gamepadStatus.mac = d.gamepad_mac;
    if (d.gamepad_battery !== undefined) gamepadStatus.battery = d.gamepad_battery;
    if (activeSettingsPage === 'gamepad' && window.updateGamepadStatusCard) window.updateGamepadStatusCard();
  }
  if (d.audio_output) { audioStatus.output = d.audio_output; audioCfg.audio_output = d.audio_output; }
  if (d.bt_a2dp_en !== undefined) { audioStatus.bt_a2dp_en = !!d.bt_a2dp_en; audioCfg.bt_a2dp_en = !!d.bt_a2dp_en; }
  if (d.es8388_detected !== undefined) audioStatus.es8388_detected = !!d.es8388_detected;
  if (d.hp_inserted !== undefined) audioStatus.hp_inserted = !!d.hp_inserted;
  if (d.muted !== undefined) audioStatus.muted = !!d.muted;
  if (d.led_mode) { audioStatus.led_mode = d.led_mode; audioCfg.led_mode = d.led_mode; }
  if (d.led_brightness !== undefined) {
    const lb = Math.max(0, Math.min(100, parseInt(d.led_brightness, 10) || 0));
    audioStatus.led_brightness = lb; audioCfg.led_brightness = lb;
  }
  if (d.asr_enabled !== undefined) { asrStatus.enabled = !!d.asr_enabled; asrCfg.asr_enabled = !!d.asr_enabled; }
  if (d.asr_ready !== undefined) asrStatus.ready = !!d.asr_ready;
  if (d.asr_last_cmd !== undefined && Number.isFinite(Number(d.asr_last_cmd))) {
    const cmdId = parseInt(d.asr_last_cmd, 10);
    if (cmdId >= 0 && (cmdId !== asrStatus.last_cmd_id || (d.asr_last_action && d.asr_last_action !== asrStatus.last_action))) {
      const hadPrev = asrStatus.last_cmd_id >= 0;
      asrStatus.last_cmd_id = cmdId;
      asrStatus.last_cmd_hex = '0x' + cmdId.toString(16).toUpperCase().padStart(2, '0');
      asrStatus.last_action = d.asr_last_action || '';
      if (hadPrev && asrStatus.last_action && asrStatus.last_action !== 'none') {
        const actPair = CORE2_UNIFIED_ACTIONS.find(([v]) => v === asrStatus.last_action);
        showToast('Voice ' + asrStatus.last_cmd_hex + ' → ' + (actPair ? actPair[1] : asrStatus.last_action));
      }
    }
  }
  const prevIdx = currentIdx; currentIdx = d.index;
  if (d.folder && libraryLoaded && d.folder !== loadedFolder) updateLibrary();
  else if (!d.track && !libraryLoaded && !libraryInFlight) updateLibrary();
  const folderBook = audiobooks.find(b => b.source === 'folder' && b.folder === (d.folder || '/'));
  activeMediaType = (d.media_type && d.media_type !== 'music') ? d.media_type : (folderBook ? 'audiobook' : 'music');
  if (activeMediaType === 'audiobook' && !moduleReady.audiobooks) ensureAudiobooksModule().catch(() => {});
  activeMediaId = d.media_id || (folderBook ? folderBook.id : '');
  activeStreamTitle = d.stream_title || '';
  activePosSec = Number(d.pos_sec) || 0; activeDurSec = Number(d.dur_sec) || 0;
  if (activeMediaType === 'audiobook' && activeMediaId && (d.playing || activePosSec > 0) && window.flushSpeakerBookBookmark) window.flushSpeakerBookBookmark(false);
  lastClockText = d.time || '--:--';
  $('clock').textContent = lastClockText;
  show('alarm-banner', !!d.alarming); updateQuietBanner();
  const st = $('np-state'), hst = $('hdr-play-state');
  const isLocalOutput = audioStatus.output === 'es8388' || audioStatus.output === 'i2s' || audioStatus.output === 'auto';
  let mode = 'paused', stTxt = 'Paused', stCol = 'text-zinc-400';
  if (d.alarming) { stTxt = 'Alarm Ringing'; stCol = 'text-red-400'; mode = 'alarm'; }
  else if ((d.bt_connected || isLocalOutput) && d.playing) { stTxt = activeMediaType === 'radio' ? 'Live' : 'Playing'; stCol = 'text-emerald-400'; mode = 'playing'; }
  else if (!isLocalOutput && !d.bt_connected && d.bt_pending_play) { stTxt = 'Connecting BT...'; stCol = 'text-amber-400'; mode = 'pending'; }
  st.textContent = stTxt; st.className = 'font-semibold ' + stCol;
  hst.textContent = d.alarming ? 'Alarm' : stTxt; hst.className = 'text-xs font-bold shrink-0 whitespace-nowrap ' + stCol;
  const modeLabels = { music: 'Music', audiobook: 'Audio Book', radio: 'Live Radio', podcast: 'Podcast' };
  const modeIcons = { music: ['music', 'text-emerald-500'], audiobook: ['book-open', 'text-amber-400'], radio: ['radio', 'text-emerald-400'], podcast: ['podcast', 'text-emerald-400'] };
  if ($('np-mode')) $('np-mode').textContent = modeLabels[activeMediaType] || 'Music';
  const showFolder = activeMediaType === 'music' || (activeMediaType === 'audiobook' && !!folderBook);
  show('np-folder-sep', showFolder); show('np-folder', showFolder);
  if ($('np-folder')) $('np-folder').textContent = d.folder || '/';
  const icBox = $('np-icon');
  if (icBox && icBox.dataset.mode !== activeMediaType) {
    const [icName, icCol] = modeIcons[activeMediaType] || modeIcons.music;
    icBox.dataset.mode = activeMediaType; icBox.innerHTML = ''; icBox.appendChild(ic(icName, 'w-5 h-5 ' + icCol)); refreshIcons(icBox);
  }
  const isSpoken = activeMediaType === 'audiobook' || activeMediaType === 'podcast', isRadio = activeMediaType === 'radio';
  show('play-music-row', !isSpoken && !isRadio); show('play-book-row', isSpoken);
  if ($('btn-prev')) $('btn-prev').setAttribute('aria-label', isRadio ? 'Previous station' : 'Previous track');
  if ($('btn-next')) $('btn-next').setAttribute('aria-label', isRadio ? 'Next station' : 'Next track');
  const showProg = isSpoken && activeDurSec > 0;
  show('np-progress-wrap', showProg);
  if (showProg && !seekingMain) {
    $('np-pos').textContent = fmtAudioTime(activePosSec); $('np-dur').textContent = fmtAudioTime(activeDurSec);
    $('np-seek').value = Math.min(1000, Math.round((activePosSec / activeDurSec) * 1000));
  }
  if ($('np-bookmark-note')) $('np-bookmark-note').textContent = isSpoken && activePosSec > 0 ? 'Bookmark synced' : '';
  syncPlayButtons(mode);
  let title = d.track || ((currentTracks && d.index >= 0 && d.index < currentTracks.length) ? currentTracks[d.index] : (libraryLoaded ? (currentTracks.length ? '' : 'Folder Empty') : ''));
  $('np-title').textContent = title || '--';
  $('hdr-track').textContent = (activeStreamTitle && isRadio) ? (title + ' · ' + activeStreamTitle) : (title || '--');
  const subText = activeStreamTitle || (folderBook ? (folderBook.title + ' · Chapter ' + ((d.index || 0) + 1)) : '');
  if ($('np-subtitle')) { $('np-subtitle').textContent = subText; show('np-subtitle', !!subText); }
  if (!draggingVol) { const sv = snapVol(d.vol); $('v').textContent = sv; $('vol-slider').value = sv; lastSentVol = sv; }
  syncAudioOutputUi(d);
  show('upload-banner', !!d.uploading);
  if (d.last_warning) { $('warn-text').textContent = d.last_warning; show('warn-banner', true); } else show('warn-banner', false);
  $('sleep-status').textContent = d.sleepSec > 0 ? Math.ceil(d.sleepSec / 60) + ' min left' : 'Off';
  $('btn-shuf').className = 'btn ' + (d.shuffle ? 'btn-p' : '');
  $('btn-loop').className = 'btn ' + (d.loop ? 'btn-p' : '');
  if (activeMediaType === 'podcast') {
    const activeEp = window.getActivePodcastEpisode && window.getActivePodcastEpisode();
    if (activeEp && activeEp.ep && activeEp.ep.description) {
      show('np-podcast-notes', true);
      if ($('np-podcast-desc-text')) $('np-podcast-desc-text').textContent = activeEp.ep.description;
    } else if (!currentLocalItem() || currentLocalItem().kind !== 'podcast') {
      show('np-podcast-notes', false);
    }
  } else if (!currentLocalItem() || currentLocalItem().kind !== 'podcast') {
    show('np-podcast-notes', false);
  }
  const spkCov = getActiveSpeakerCoverInfo();
  applyCoverSlot($('np-cover-img'), $('np-icon'), spkCov.url, spkCov.folderKey, null, spkCov.autoUrl);
  if (window.renderCore2Preview && DISPLAY_SUBPAGES.has(activeSettingsPage)) window.renderCore2Preview();
  if (activeSettingsPage === 'wifi' && window.refreshNetworkStatusBadges) window.refreshNetworkStatusBadges();
  if (prevIdx !== currentIdx && window.renderBrowseTracks) window.renderBrowseTracks();
  if ($('list')) {
    document.querySelectorAll('#list > div').forEach((row, i) => {
      const act = i === currentIdx;
      row.classList.toggle('bg-emerald-500/10', act);
      const spans = row.querySelectorAll('button span');
      if (spans.length >= 2) {
        spans[0].className = 'font-mono text-xs tabular-nums shrink-0 ' + (act ? 'text-emerald-400 font-bold' : 'text-zinc-500');
        spans[1].className = 'text-xs break-all line-clamp-2 ' + (act ? 'text-emerald-400 font-bold' : 'text-zinc-100 font-medium');
      }
    });
  }
}
function updateStatus(manual) {
  if (!manual && httpPauseHiddenTab && document.hidden) { updatePollBadge(); return Promise.resolve(); }
  if (statusInFlight && !manual) return Promise.resolve();
  statusInFlight = true;
  if (statusPollTimer) { clearTimeout(statusPollTimer); statusPollTimer = null; }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tid = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
  return fetch(apiUrl('/status'), ctrl ? { signal: ctrl.signal } : undefined)
    .then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(d => {
      if (!d || typeof d !== 'object') throw new Error('Invalid status response');
      markHardwareOnline();
      applyStatus(d);
    })
    .catch(err => {
      const reason = (err && err.name === 'AbortError') ? 'Request timed out (5s)' : ((err && err.message) || 'Network error');
      markHardwareOffline(reason, !!manual);
    })
    .finally(() => {
      if (tid) clearTimeout(tid);
      statusInFlight = false;
      scheduleNextStatusPoll();
    });
}

// Lean strictly serialized startup sequence (only /config + /status on boot; everything else loads on demand)
async function bootSequence() {
  await loadConfig();
  await updateStatus(true);
}

function initApp() {
  mountSubPages();
  mountDayPickers();
  mountVolTicks();
  bindVolumeSlider();
  bindMainSeekSlider();
  bindLocalAudioEvents();
  applyAppName('ATOM MP3');
  initPwaInstall();
  updatePollBadge();
  updatePinUi();
  setSchedType('play');
  syncSegTabs('.lm-tab', 'lm', 'music', 'lm-tab min-h-[42px] rounded-lg text-xs font-semibold whitespace-nowrap');
  syncSegTabs('.tv-tab', 'tv', 'folders', 'tv-tab min-h-[38px] rounded-lg text-xs font-semibold');
  syncSegTabs('.rv-tab', 'rv', 'stations', 'rv-tab min-h-[38px] rounded-lg text-xs font-semibold');
  syncAudioOutputUi();
  show('settings-sub-bar', false);
  switchTab('play', true);
  refreshAllCoverSlots();
  refreshIcons();
  bootSequence();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
else initApp();
