// Build: 261127
// Lazy Feature Module: System Logs (SD-Card Diagnostic Viewer, Category Filtering & Log Level Controls)
(function () {
  let mounted = false;
  let activeCategory = '';
  let rawLogLines = [];
  let currentLogText = '';
  let logTailCount = 200;
  let autoScroll = true;
  let textFilter = '';
  let logsInFlight = false;
  let lastLogMetadata = { sizeBytes: 0, count: 0, sdMounted: null, loadedAt: null };
  let clearConfirmPending = false;

  const CATEGORIES = [
    { id: 'hardware', label: 'Hardware', icon: 'cpu' },
    { id: 'startup', label: 'Startup', icon: 'power' },
    { id: 'playback', label: 'Playback', icon: 'music' },
    { id: 'system', label: 'System', icon: 'settings' }
  ];

  const LOG_LEVELS = [
    { value: 'none', label: 'None (Disabled)' },
    { value: 'warn', label: 'Warnings & Errors' },
    { value: 'info', label: 'Normal Info' },
    { value: 'debug', label: 'Verbose Debug' }
  ];

  // --- Canonical JSON Log Fetch (GET /logs?cat=...&tail=...) ---
  async function fetchLogsSafe(cat, tail) {
    try {
      const url = apiUrl('/logs?cat=' + encodeURIComponent(cat || 'all') + '&tail=' + (tail || 200));
      const res = await fetch(url, { cache: 'no-store' });
      if (!res || !res.ok) return { ok: false, lines: [], rawText: '', sdMounted: null, sizeBytes: 0 };
      const data = await res.json();
      const lines = Array.isArray(data && data.lines) ? data.lines : [];
      return {
        ok: true,
        lines,
        rawText: lines.join('\n'),
        sdMounted: data && data.sd_mounted !== undefined ? !!data.sd_mounted : null,
        sizeBytes: (data && data.size_bytes) || 0
      };
    } catch (_) {
      return { ok: false, lines: [], rawText: '', sdMounted: null, sizeBytes: 0 };
    }
  }

  function isSdStorageMounted() {
    if (lastLogMetadata.sdMounted !== null) return lastLogMetadata.sdMounted;
    const storage = window.lastStatusSnap && window.lastStatusSnap.storage;
    if (Array.isArray(storage)) {
      const sd = storage.find(v => v && v.type === 'sd');
      if (sd) return !!sd.mounted;
    }
    return null;
  }

  // --- UI Mounting ---
  function mountSystemLogsUi() {
    const host = $('sub-logs');
    if (!host || mounted) return;
    mounted = true;
    host.innerHTML = '';

    // 1. SD Card Prerequisite Callout Banner
    const sdBanner = Object.assign(mk('div', 'hidden card p-3.5 border-amber-500/30 bg-amber-500/10 space-y-1'), { id: 'slog-sd-banner' });
    const sdHead = mk('div', 'flex items-center gap-2 text-xs font-bold text-amber-300');
    sdHead.append(ic('alert-triangle', 'w-4 h-4 shrink-0 text-amber-400'), mk('span', '', 'SD Card Required for Persistent Logs'));
    const sdCopy = mk('p', 'text-xs text-amber-200/90 leading-relaxed', 'Diagnostic logs are stored on a microSD card. Insert a formatted FAT32 microSD card into the player to save startup, hardware, playback, and network activity.');
    sdBanner.append(sdHead, sdCopy);

    // 2. Viewer Card (Header, Category Filter, Search, Monospace Viewport, Actions)
    const viewCard = mk('div', 'card p-4 space-y-3');

    // Header & Auto-scroll toggle
    const vHead = mk('div', 'flex items-center justify-between gap-2');
    const vTitleWrap = mk('div', 'min-w-0');
    const vTitle = mk('h3', 'text-sm font-bold text-white flex items-center gap-2');
    vTitle.append(ic('file-text', 'w-4 h-4 text-emerald-500 shrink-0'), mk('span', '', 'ESP32 Diagnostic Logs'));
    const vMeta = Object.assign(mk('p', 'text-xs text-zinc-400 mt-0.5 font-mono tabular-nums', 'Loading logs...'), { id: 'slog-meta-lbl' });
    vTitleWrap.append(vTitle, vMeta);

    const vAutoLabel = mk('label', 'flex items-center gap-1.5 cursor-pointer text-xs text-zinc-300 shrink-0 select-none');
    const vAutoCb = Object.assign(mk('input', 'w-4 h-4 accent-emerald-500 rounded'), { type: 'checkbox', id: 'slog-autoscroll-cb', checked: autoScroll });
    vAutoCb.onchange = () => { autoScroll = vAutoCb.checked; if (autoScroll) scrollLogToBottom(); };
    vAutoLabel.append(vAutoCb, mk('span', '', 'Auto-scroll'));
    vHead.append(vTitleWrap, vAutoLabel);

    // Category Selector (Segmented buttons)
    const catBarWrap = mk('div', 'space-y-1.5');
    const catBar = mk('div', 'grid grid-cols-4 gap-1 p-1 bg-canvas rounded-xl border border-line');
    CATEGORIES.forEach(cat => {
      const btn = mk('button', 'py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1');
      btn.type = 'button';
      btn.id = 'slog-cat-' + cat.id;
      btn.dataset.cat = cat.id;
      btn.append(ic(cat.icon, 'w-3 h-3 shrink-0'), mk('span', 'truncate', cat.label));
      btn.onclick = () => selectLogCategory(cat.id);
      catBar.appendChild(btn);
    });
    catBarWrap.appendChild(catBar);

    // Search / Filter Input
    const searchRow = mk('div', 'relative flex items-center');
    const searchIcon = Object.assign(mk('span', 'absolute left-3 text-zinc-400 pointer-events-none flex items-center'), {});
    searchIcon.appendChild(ic('search', 'w-3.5 h-3.5'));
    const searchInput = Object.assign(mk('input', 'inp pl-8 pr-8 py-2 text-xs font-mono w-full'), {
      type: 'text',
      id: 'slog-filter-in',
      placeholder: 'Filter logs by text, tag, or error code...'
    });
    searchInput.oninput = () => {
      textFilter = (searchInput.value || '').trim().toLowerCase();
      renderLogViewport();
    };
    const clearSearchBtn = mk('button', 'absolute right-2.5 text-zinc-400 hover:text-white p-1 hidden');
    clearSearchBtn.type = 'button';
    clearSearchBtn.id = 'slog-filter-clear';
    clearSearchBtn.appendChild(ic('x', 'w-3.5 h-3.5'));
    clearSearchBtn.onclick = () => {
      searchInput.value = '';
      textFilter = '';
      show('slog-filter-clear', false);
      renderLogViewport();
      searchInput.focus();
    };
    searchRow.append(searchIcon, searchInput, clearSearchBtn);

    // Monospace Log Viewport
    const vpWrap = mk('div', 'relative rounded-xl border border-line bg-canvas/90 overflow-hidden');
    const vp = Object.assign(mk('div', 'p-3.5 font-mono text-xs leading-relaxed text-zinc-300 overflow-y-auto max-h-[380px] min-h-[180px] space-y-0.5 select-text'), { id: 'slog-viewport' });
    vp.onscroll = () => {
      const nearBottom = (vp.scrollHeight - vp.scrollTop - vp.clientHeight) < 25;
      if (autoScroll !== nearBottom && !nearBottom) {
        autoScroll = false;
        if ($('slog-autoscroll-cb')) $('slog-autoscroll-cb').checked = false;
      }
    };
    vpWrap.appendChild(vp);

    // Viewer Action Buttons: Refresh, Copy, Download, Clear Logs
    const actRow = mk('div', 'grid grid-cols-2 sm:grid-cols-4 gap-2');
    const btnRefresh = mkBtn({
      id: 'slog-btn-refresh',
      cls: 'btn min-h-[42px] text-xs font-semibold',
      icon: 'refresh-cw',
      icCls: 'w-3.5 h-3.5 text-emerald-500',
      label: 'Refresh',
      onClick: () => refreshSystemLogs(true)
    });
    const btnCopy = mkBtn({
      id: 'slog-btn-copy',
      cls: 'btn min-h-[42px] text-xs font-semibold',
      icon: 'copy',
      icCls: 'w-3.5 h-3.5 text-emerald-500',
      label: 'Copy Logs',
      onClick: copyLogsToClipboard
    });
    const btnDownload = mkBtn({
      id: 'slog-btn-download',
      cls: 'btn min-h-[42px] text-xs font-semibold',
      icon: 'download',
      icCls: 'w-3.5 h-3.5 text-emerald-500',
      label: 'Download .txt',
      onClick: downloadLogsFile
    });
    const btnClear = mkBtn({
      id: 'slog-btn-clear',
      cls: 'btn btn-d min-h-[42px] text-xs font-semibold',
      icon: 'trash-2',
      icCls: 'w-3.5 h-3.5 text-red-400',
      label: 'Clear Logs',
      onClick: promptClearLogs
    });
    actRow.append(btnRefresh, btnCopy, btnDownload, btnClear);

    // Inline Confirmation Strip for Clear Logs (prevents accidental deletion)
    const clearCfmStrip = Object.assign(mk('div', 'hidden p-3 rounded-xl bg-red-950/60 border border-red-500/40 space-y-2'), { id: 'slog-clear-confirm' });
    const cfmText = mk('p', 'text-xs text-red-200 leading-relaxed', 'Are you sure you want to delete these logs from the SD card? This cannot be undone.');
    const cfmBtnRow = mk('div', 'grid grid-cols-2 gap-2');
    cfmBtnRow.append(
      mkBtn({
        cls: 'btn min-h-[38px] bg-red-600 hover:bg-red-500 text-white border-transparent text-xs font-bold',
        icon: 'trash-2',
        label: 'Yes, Clear Now',
        onClick: executeClearLogs
      }),
      mkBtn({
        cls: 'btn min-h-[38px] text-xs font-medium text-zinc-300',
        label: 'Cancel',
        onClick: cancelClearLogs
      })
    );
    clearCfmStrip.append(cfmText, cfmBtnRow);

    viewCard.append(vHead, catBarWrap, searchRow, vpWrap, actRow, clearCfmStrip);

    // 3. Configuration Card: Enable Logging & Set Per-Category Levels
    const cfgCard = mk('div', 'card p-4 space-y-3.5');
    const cfgHead = mk('div', 'space-y-0.5');
    const cfgH = mk('h3', 'text-sm font-bold text-white flex items-center gap-2');
    cfgH.append(ic('sliders-horizontal', 'w-4 h-4 text-emerald-500 shrink-0'), mk('span', '', 'Logging Configuration'));
    cfgHead.append(cfgH, mk('p', 'text-xs text-zinc-400 leading-relaxed', 'Enable diagnostic recording to the SD card and customize detail levels per module.'));

    // Master Logging Switch & Storage Location info
    const masterWrap = mk('div', 'p-3 rounded-xl bg-canvas border border-line space-y-2');
    const masterTop = mk('label', 'flex items-center justify-between gap-3 cursor-pointer');
    const masterInfo = mk('div', 'min-w-0');
    masterInfo.append(
      mk('div', 'text-xs font-bold text-white', 'Enable SD Card Logging'),
      mk('div', 'text-[11px] text-zinc-400', 'Writes diagnostic events to /sd/logs/ on card')
    );
    const masterCb = Object.assign(mk('input', 'w-5 h-5 accent-emerald-500 rounded shrink-0'), { type: 'checkbox', id: 'cfg-log-en', checked: true });
    masterCb.onchange = updateLogConfigFieldsState;
    masterTop.append(masterInfo, masterCb);

    const storageRow = mk('div', 'flex items-center justify-between gap-2 pt-2 border-t border-line text-xs');
    storageRow.append(
      mk('span', 'text-zinc-400', 'Storage Destination'),
      Object.assign(mk('span', 'font-mono text-zinc-200 font-medium', 'MicroSD Card (/sd/logs)'), { id: 'slog-storage-target' })
    );
    masterWrap.append(masterTop, storageRow);

    // 4 Category Level Dropdowns
    const lvlGrid = mk('div', 'space-y-3');
    const lvlLabelCls = 'block text-xs font-bold text-white mb-1.5';
    mountFormFields(lvlGrid, [
      {
        type: 'select',
        id: 'cfg-log-lvl-hw',
        label: 'Hardware & Bus Events',
        labelCls: lvlLabelCls,
        note: 'Wi-Fi radio connection, Bluetooth controller, SD card bus, and I2S DAC status.',
        options: LOG_LEVELS.map(l => [l.value, l.label]),
        value: 'info'
      },
      {
        type: 'select',
        id: 'cfg-log-lvl-startup',
        label: 'Startup & Boot Sequence',
        labelCls: lvlLabelCls,
        note: 'Filesystem mount, memory initialization, network acquisition, and initial volume configuration.',
        options: LOG_LEVELS.map(l => [l.value, l.label]),
        value: 'info'
      },
      {
        type: 'select',
        id: 'cfg-log-lvl-play',
        label: 'Playback & Audio Stream',
        labelCls: lvlLabelCls,
        note: 'MP3 decoder state, ring buffer levels, Bluetooth packet streaming, and track transitions.',
        options: LOG_LEVELS.map(l => [l.value, l.label]),
        value: 'warn'
      },
      {
        type: 'select',
        id: 'cfg-log-lvl-sys',
        label: 'System & Network Services',
        labelCls: lvlLabelCls,
        note: 'HTTP API requests, mDNS advertisement, NTP clock synchronization, and memory allocator warnings.',
        options: LOG_LEVELS.map(l => [l.value, l.label]),
        value: 'warn'
      }
    ]);

    // Footer with Save Button and Status Message
    const cfgFoot = mk('div', 'pt-2 border-t border-line space-y-2');
    cfgFoot.append(
      mkBtn({
        id: 'slog-btn-save-cfg',
        cls: 'btn btn-p w-full min-h-[46px] text-sm font-semibold',
        icon: 'save',
        label: 'Save',
        onClick: saveLoggingConfigLive
      }),
      Object.assign(mk('div', 'text-xs font-medium min-h-[16px] text-emerald-400'), { id: 'slog-cfg-msg' })
    );

    cfgCard.append(cfgHead, masterWrap, lvlGrid, cfgFoot);

    host.append(sdBanner, viewCard, cfgCard);
    syncCategoryTabsUi();
    syncLogConfigFromSettings(window.configData);
    refreshIcons(host);
  }

  // --- Category Tabs UI Sync ---
  function syncCategoryTabsUi() {
    CATEGORIES.forEach(c => {
      const btn = $('slog-cat-' + c.id);
      if (!btn) return;
      const isSel = c.id === activeCategory;
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.className = 'py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 ' +
        (isSel ? 'bg-emerald-500 text-zinc-950 shadow-sm' : 'text-zinc-400 hover:text-zinc-100 hover:bg-elevated');
    });
  }

  function selectLogCategory(catId) {
    activeCategory = activeCategory === catId ? '' : catId;
    cancelClearLogs();
    syncCategoryTabsUi();
    refreshSystemLogs(false);
  }

  // --- Viewport Rendering with Syntax Highlighting ---
  function renderLogViewport() {
    const vp = $('slog-viewport');
    if (!vp) return;
    vp.innerHTML = '';

    const filter = textFilter;
    const filterInput = $('slog-filter-in');
    if (filterInput) {
      show('slog-filter-clear', !!filterInput.value);
    }

    let filtered = rawLogLines;
    if (filter) {
      filtered = rawLogLines.filter(line => line.toLowerCase().includes(filter));
    }

    if (!filtered.length) {
      const emptyBox = mk('div', 'py-10 text-center space-y-2 text-zinc-400');
      if (rawLogLines.length > 0 && filter) {
        emptyBox.append(
          mk('div', 'text-xs font-semibold text-zinc-300', 'No log lines match "' + filter + '"'),
          mk('div', 'text-[11px] text-zinc-500', 'Try another search keyword or clear the search filter.')
        );
      } else {
        const sdMounted = isSdStorageMounted();
        emptyBox.append(
          mk('div', 'text-xs font-semibold text-zinc-300', 'No diagnostic logs recorded for this category yet'),
          mk('div', 'text-[11px] text-zinc-500 leading-relaxed', sdMounted === false
            ? 'microSD card is not detected. Insert a card and check that logging is enabled below.'
            : 'Logs will appear here as the player runs and events are written to the SD card.')
        );
      }
      vp.appendChild(emptyBox);
      updateLogMetaLabel(0, 0);
      return;
    }

    // Render formatted monospace lines
    const fragment = document.createDocumentFragment();
    filtered.forEach((line, idx) => {
      const row = mk('div', 'py-0.5 hover:bg-elevated/50 px-1 rounded transition-colors break-words');
      const upper = line.toUpperCase();

      let toneCls = 'text-zinc-300';
      if (upper.includes('[ERR') || upper.includes('ERROR') || upper.includes('FAIL')) {
        toneCls = 'text-red-400 font-semibold';
      } else if (upper.includes('[WARN') || upper.includes('WARNING')) {
        toneCls = 'text-amber-300';
      } else if (upper.includes('[INFO]')) {
        toneCls = 'text-emerald-400';
      } else if (upper.includes('[DBG') || upper.includes('DEBUG')) {
        toneCls = 'text-sky-300';
      }

      // If timestamp or tag exists at start e.g. [12:34:56][WIFI]
      const lineSpan = mk('span', toneCls, line);
      row.appendChild(lineSpan);
      fragment.appendChild(row);
    });
    vp.appendChild(fragment);

    updateLogMetaLabel(filtered.length, rawLogLines.length);

    if (autoScroll) {
      scrollLogToBottom();
    }
  }

  function scrollLogToBottom() {
    const vp = $('slog-viewport');
    if (vp) vp.scrollTop = vp.scrollHeight;
  }

  function updateLogMetaLabel(visibleCount, totalCount) {
    const el = $('slog-meta-lbl');
    if (!el) return;
    const catObj = CATEGORIES.find(c => c.id === activeCategory);
    const catLabel = catObj ? catObj.label : 'All';
    const sizeStr = lastLogMetadata.sizeBytes > 0 ? (' · ' + formatBytes(lastLogMetadata.sizeBytes)) : '';
    const filterStr = textFilter ? (' (filtered from ' + totalCount + ')') : '';
    const sdMounted = isSdStorageMounted();
    const sdStr = sdMounted === true ? ' · SD Card Ready' : (sdMounted === false ? ' · SD Card Not Detected' : '');

    el.textContent = 'Category: ' + catLabel + ' · ' + visibleCount + ' lines' + filterStr + sizeStr + sdStr;
  }

  // --- Fetching Logs from Player ---
  async function refreshSystemLogs(isManual) {
    if (logsInFlight) return;
    logsInFlight = true;
    const btn = $('slog-btn-refresh');
    if (btn && isManual) btn.disabled = true;

    try {
      const res = await fetchLogsSafe(activeCategory || 'all', logTailCount);
      const sdMounted = res.sdMounted !== null ? res.sdMounted : isSdStorageMounted();
      lastLogMetadata.sdMounted = sdMounted;
      lastLogMetadata.sizeBytes = res.sizeBytes || 0;
      lastLogMetadata.loadedAt = new Date();

      const banner = $('slog-sd-banner');
      if (banner) show(banner, sdMounted === false);

      if (res.ok) {
        rawLogLines = res.lines;
        currentLogText = res.rawText;
      } else {
        rawLogLines = [];
        currentLogText = '';
      }
      renderLogViewport();
    } finally {
      logsInFlight = false;
      if (btn) btn.disabled = false;
    }
  }

  // --- Copy, Download, and Clear Actions ---
  async function copyLogsToClipboard() {
    const textToCopy = currentLogText || rawLogLines.join('\n');
    if (!textToCopy) return showToast('No logs to copy.', true);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(textToCopy);
        showToast('Logs copied to clipboard!');
      } else {
        const ta = document.createElement('textarea');
        ta.value = textToCopy;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast('Logs copied to clipboard!');
      }
    } catch (_) {
      showToast('Could not copy logs to clipboard.', true);
    }
  }

  function downloadLogsFile() {
    const textToDownload = currentLogText || rawLogLines.join('\n');
    if (!textToDownload) return showToast('No logs available to download.', true);
    const filename = 'esp32-' + (activeCategory || 'all') + '-logs-' + new Date().toISOString().slice(0, 10) + '.txt';
    try {
      downloadTextFile(filename, textToDownload, 'text/plain;charset=utf-8');
      showToast('Downloaded ' + filename);
    } catch (_) {
      showToast('Could not download log file.', true);
    }
  }

  function promptClearLogs() {
    clearConfirmPending = true;
    show('slog-clear-confirm', true);
  }

  function cancelClearLogs() {
    clearConfirmPending = false;
    show('slog-clear-confirm', false);
  }

  function clearLocalLogView(msg) {
    rawLogLines = [];
    currentLogText = '';
    lastLogMetadata.sizeBytes = 0;
    renderLogViewport();
    showToast(msg);
  }

  async function executeClearLogs() {
    cancelClearLogs();
    const cat = activeCategory || 'all';
    showToast('Clearing ' + cat + ' logs...');
    try {
      const res = await fetch(apiUrl('/logs/clear?cat=' + encodeURIComponent(cat)), { method: 'POST' });
      clearLocalLogView(res && res.ok ? 'Logs cleared from SD card.' : 'Could not clear logs on player.');
    } catch (_) {
      clearLocalLogView('Could not reach player to clear logs.');
    }
  }

  // --- Configuration Sync & Save Live ---
  function syncLogConfigFromSettings(cfg) {
    if (!mounted) return;
    const c = cfg || {};
    const enabled = c.logging_enabled !== undefined ? !!c.logging_enabled : true;
    if ($('cfg-log-en')) $('cfg-log-en').checked = enabled;

    const levels = (c.log_levels && typeof c.log_levels === 'object') ? c.log_levels : {};
    if ($('cfg-log-lvl-hw')) $('cfg-log-lvl-hw').value = levels.hardware || 'info';
    if ($('cfg-log-lvl-startup')) $('cfg-log-lvl-startup').value = levels.startup || 'info';
    if ($('cfg-log-lvl-play')) $('cfg-log-lvl-play').value = levels.playback || 'warn';
    if ($('cfg-log-lvl-sys')) $('cfg-log-lvl-sys').value = levels.system || 'warn';

    updateLogConfigFieldsState();
  }

  function updateLogConfigFieldsState() {
    const en = $('cfg-log-en') && $('cfg-log-en').checked;
    ['cfg-log-lvl-hw', 'cfg-log-lvl-startup', 'cfg-log-lvl-play', 'cfg-log-lvl-sys'].forEach(id => {
      const el = $(id);
      if (el) {
        el.disabled = !en;
        el.style.opacity = en ? '1' : '0.45';
      }
    });
  }

  async function saveLoggingConfigLive() {
    const msg = $('slog-cfg-msg');
    const enabled = $('cfg-log-en') ? $('cfg-log-en').checked : true;
    const levels = {
      hardware: ($('cfg-log-lvl-hw') && $('cfg-log-lvl-hw').value) || 'info',
      startup: ($('cfg-log-lvl-startup') && $('cfg-log-lvl-startup').value) || 'info',
      playback: ($('cfg-log-lvl-play') && $('cfg-log-lvl-play').value) || 'warn',
      system: ($('cfg-log-lvl-sys') && $('cfg-log-lvl-sys').value) || 'warn'
    };

    const payload = {
      logging_enabled: enabled,
      logging_storage: 'sd',
      log_levels: levels
    };

    setStatusMsg(msg, 'Applying log settings live...');
    const r = await apiSave('/config?noreboot=1', payload, { silent: true });
    if (r.ok) {
      if (window.configData) {
        Object.assign(window.configData, payload);
      }
      setStatusMsg(msg, 'Log settings saved and applied live to SD card.', 'ok');
      showToast('Log settings saved.');
      refreshSystemLogs(false);
    } else {
      setStatusMsg(msg, r.res ? ('Could not save: ' + (await r.res.text())) : 'Failed to reach player.', 'err');
    }
  }

  // --- Subpage Lifecycle Hooks ---
  function onSystemLogsSubOpened() {
    mountSystemLogsUi();
    cancelClearLogs();
    syncLogConfigFromSettings(window.configData);
    refreshSystemLogs(true);
  }

  function onSystemLogsSubClosed() {
    cancelClearLogs();
    logsInFlight = false;
  }

  Object.assign(window, {
    mountSystemLogsUi,
    onSystemLogsSubOpened,
    onSystemLogsSubClosed,
    refreshSystemLogs,
    copyLogsToClipboard,
    downloadLogsFile,
    saveLoggingConfigLive
  });
})();
