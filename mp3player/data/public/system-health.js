// Build: 261127
// Lazy Feature Module: System Health Dashboard (Player Vitals, Multi-Volume Storage, Performance & Guarded Restart)
(function () {
  let mounted = false;
  let modalMounted = false;
  let liveEnabled = false;
  let liveTimer = null;
  let healthInFlight = false;
  let rawJsonOpen = false;
  let lastSnapshot = null;
  let lastUpdatedAt = null;
  let playerReachable = false;
  let restartInProgress = false;
  let reconnectTimer = null;
  let reconnectTickTimer = null;
  let reconnectStartTs = 0;

  const LIVE_INTERVAL_MS = 3000;
  const RECONNECT_INITIAL_DELAY_MS = 3500;
  const RECONNECT_POLL_MS = 2000;
  const RECONNECT_TIMEOUT_MS = 45000;

  // --- Safe JSON Fetch Helper ---
  async function fetchJsonSafe(path, init) {
    try {
      const res = await fetch(apiUrl(path), init);
      if (!res || !res.ok) return { ok: false, status: res ? res.status : 0, data: null };
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const text = await res.text();
      const trimmed = (text || '').trim();
      if (!trimmed || trimmed.startsWith('<')) return { ok: false, status: res.status, data: null };
      if (ct && !ct.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
        return { ok: false, status: res.status, data: null };
      }
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object') return { ok: false, status: res.status, data: null };
      return { ok: true, status: res.status, data: parsed };
    } catch (_) {
      return { ok: false, status: 0, data: null };
    }
  }

  // --- Formatting & Threshold Helpers ---
  const isFiniteNum = v => typeof v === 'number' && Number.isFinite(v);
  function toNum(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function formatUptime(sec) {
    if (!isFiniteNum(sec) || sec < 0) return '--';
    const total = Math.floor(sec);
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = n => String(n).padStart(2, '0');
    if (d > 0) return d + 'd ' + pad(h) + 'h ' + pad(m) + 'm';
    if (h > 0) return h + 'h ' + pad(m) + 'm ' + pad(s) + 's';
    return m + 'm ' + pad(s) + 's';
  }

  function classifyRssi(rssi, wifiMode) {
    const mode = String(wifiMode || '').toLowerCase();
    if (rssi === null && (mode === 'ap' || mode === 'softap')) {
      return { value: 'Hotspot', label: 'Direct Mode', cls: 'text-emerald-400', bars: 4, barCls: 'bg-emerald-400' };
    }
    if (rssi === null || rssi === 0) {
      return { value: '--', label: 'Unavailable', cls: 'text-zinc-400', bars: 0, barCls: 'bg-zinc-600' };
    }
    const v = Math.round(rssi) + ' dBm';
    if (rssi >= -55) return { value: v, label: 'Excellent', cls: 'text-emerald-400', bars: 4, barCls: 'bg-emerald-400' };
    if (rssi >= -67) return { value: v, label: 'Good', cls: 'text-emerald-400', bars: 3, barCls: 'bg-emerald-400' };
    if (rssi >= -78) return { value: v, label: 'Fair', cls: 'text-amber-400', bars: 2, barCls: 'bg-amber-400' };
    return { value: v, label: 'Weak', cls: 'text-red-400', bars: 1, barCls: 'bg-red-400' };
  }

  function classifyTemp(tempC) {
    if (tempC === null) return { value: '--', label: 'Unavailable', cls: 'text-zinc-400' };
    const v = tempC.toFixed(1) + ' °C';
    if (tempC < 65) return { value: v, label: 'Normal', cls: 'text-emerald-400' };
    if (tempC < 80) return { value: v, label: 'Warm', cls: 'text-amber-400' };
    return { value: v, label: 'Hot', cls: 'text-red-400' };
  }

  function classifyStoragePct(pct) {
    if (!isFiniteNum(pct)) return { label: 'Unavailable', cls: 'text-zinc-400', barCls: 'bg-zinc-600' };
    if (pct < 75) return { label: 'Plenty Free', cls: 'text-emerald-400', barCls: 'bg-emerald-500' };
    if (pct < 90) return { label: 'Getting Full', cls: 'text-amber-400', barCls: 'bg-amber-500' };
    return { label: 'Almost Full', cls: 'text-red-400', barCls: 'bg-red-500' };
  }

  // --- Canonical v2 Multi-Volume Storage (data.storage[]) ---
  const VOL_META = {
    internal: { label: 'Built-in Storage', icon: 'hard-drive', fs: 'Internal' },
    sd: { label: 'SD Card', icon: 'memory-stick', fs: '' },
    external: { label: 'External Drive', icon: 'usb', fs: '' }
  };

  function extractStorageVolumes(d) {
    const arr = d && Array.isArray(d.storage) ? d.storage : [];
    const volumes = arr.filter(v => v && typeof v === 'object').map((v, idx) => {
      const type = (v.type === 'internal' || v.type === 'sd' || v.type === 'external') ? v.type : 'local';
      const meta = VOL_META[type] || { label: 'Extra Storage ' + (idx + 1), icon: 'database', fs: '' };
      const usedBytes = toNum(v.used_bytes);
      const totalBytes = toNum(v.total_bytes);
      const freeBytes = toNum(v.free_bytes) ?? (usedBytes !== null && totalBytes !== null ? Math.max(0, totalBytes - usedBytes) : null);
      const mountedFlag = v.mounted !== undefined ? !!v.mounted : (totalBytes !== null && totalBytes > 0);
      const pct = (mountedFlag && totalBytes > 0 && usedBytes !== null)
        ? Math.min(100, Math.max(0, (usedBytes / totalBytes) * 100))
        : null;
      return {
        id: String(v.id || type || ('vol_' + idx)),
        label: String(v.label || meta.label),
        type,
        icon: meta.icon,
        mounted: mountedFlag,
        fsTag: String(v.fs || meta.fs),
        cardType: String(v.card_type || ''),
        usedBytes,
        totalBytes,
        freeBytes,
        pct
      };
    });
    if (!volumes.some(v => v.type === 'internal')) {
      volumes.unshift({
        id: 'internal', label: 'Built-in Storage', type: 'internal', icon: 'hard-drive',
        mounted: true, fsTag: 'Internal', cardType: '', usedBytes: null, totalBytes: null, freeBytes: null, pct: null
      });
    }
    volumes.sort((a, b) => (a.type === 'internal' ? 0 : 1) - (b.type === 'internal' ? 0 : 1));
    return volumes;
  }

  // --- UI Mounting ---
  function mountSystemHealthUi() {
    const host = $('sub-health');
    if (!host || mounted) return;
    mounted = true;
    host.innerHTML = '';

    // 1. Top Status & Refresh Controls
    const ctrlCard = mk('div', 'card p-4 space-y-3');
    const ctrlHead = mk('div', 'flex items-start justify-between gap-2');
    const ctrlTitleWrap = mk('div', 'min-w-0');
    const ctrlTitle = mk('h3', 'text-sm font-bold text-white flex items-center gap-2');
    ctrlTitle.append(ic('activity', 'w-4 h-4 text-emerald-500 shrink-0'), mk('span', '', 'Player Health'));
    const ctrlMeta = Object.assign(mk('p', 'text-xs text-zinc-400 mt-0.5 font-mono tabular-nums', 'Checking player status…'), { id: 'sh-updated-lbl' });
    ctrlTitleWrap.append(ctrlTitle, ctrlMeta);
    ctrlHead.appendChild(ctrlTitleWrap);

    const ctrlBtns = mk('div', 'grid grid-cols-2 gap-2');
    const btnRefresh = mkBtn({
      id: 'sh-btn-refresh',
      cls: 'btn min-h-[44px] text-xs font-semibold',
      icon: 'refresh-cw',
      icCls: 'w-4 h-4 text-emerald-500',
      label: 'Refresh Now',
      onClick: () => refreshSystemHealth(true)
    });
    const btnLive = mkBtn({
      id: 'sh-btn-live',
      cls: 'btn min-h-[44px] text-xs font-semibold',
      icon: 'play',
      icCls: 'w-4 h-4 text-zinc-400',
      label: 'Live: Paused',
      onClick: toggleSystemHealthLive
    });
    ctrlBtns.append(btnRefresh, btnLive);
    ctrlCard.append(ctrlHead, ctrlBtns);

    // 2. Core Hardware Vitals (2x2 single-elevation cards)
    const vitalsGrid = mk('div', 'grid grid-cols-2 gap-2.5');
    const makeVitalCard = (idPrefix, iconName, titleText) => {
      const c = mk('div', 'card p-3.5 space-y-2');
      const top = mk('div', 'flex items-center justify-between gap-1.5');
      const lbl = mk('span', 'text-[11px] font-semibold text-zinc-400 truncate', titleText);
      top.append(lbl, ic(iconName, 'w-4 h-4 text-emerald-500 shrink-0'));
      const val = Object.assign(mk('div', 'text-lg font-bold font-mono tabular-nums text-white leading-tight truncate', '--'), { id: idPrefix + '-val' });
      const subRow = Object.assign(mk('div', 'flex items-center gap-1.5 text-[11px] text-zinc-400 min-h-[16px]'), { id: idPrefix + '-sub' });
      c.append(top, val, subRow);
      return c;
    };

    const wifiCard = makeVitalCard('sh-wifi', 'wifi', 'Wi-Fi Signal');
    const storCard = makeVitalCard('sh-stor', 'hard-drive', 'Storage');
    const tempCard = makeVitalCard('sh-temp', 'thermometer', 'Temperature');
    const upCard = makeVitalCard('sh-up', 'clock', 'Running Time');
    vitalsGrid.append(wifiCard, storCard, tempCard, upCard);

    // 3. Storage Space Breakdown (Built-in + SD Card / External)
    const volCard = mk('div', 'card overflow-hidden');
    const volHead = mk('div', 'px-4 py-3.5 border-b border-line flex items-center justify-between gap-2');
    const volTitleWrap = mk('div', 'min-w-0');
    const volH = mk('h3', 'text-sm font-bold text-white flex items-center gap-2');
    volH.append(ic('hard-drive', 'w-4 h-4 text-emerald-500 shrink-0'), mk('span', '', 'Storage Space'));
    volTitleWrap.append(volH, mk('p', 'text-xs text-zinc-400 mt-0.5', 'Built-in memory and any SD card or external storage.'));
    const volCount = Object.assign(mk('span', 'text-xs font-mono tabular-nums text-zinc-400 shrink-0', ''), { id: 'sh-vol-count' });
    volHead.append(volTitleWrap, volCount);
    const volList = Object.assign(mk('div', 'divide-y divide-line'), { id: 'sh-vol-list' });
    const volFoot = Object.assign(mk('div', 'hidden px-4 py-2.5 border-t border-line text-[11px] text-zinc-500 leading-relaxed'), { id: 'sh-vol-foot' });
    volCard.append(volHead, volList, volFoot);

    // 4. Consolidated Performance & Audio Details (Moved from Settings -> Advanced)
    const diagCard = mk('div', 'card p-4 space-y-3');
    const diagHead = mk('div', 'space-y-0.5');
    const diagH = mk('h3', 'text-sm font-bold text-white flex items-center gap-2');
    diagH.append(ic('cpu', 'w-4 h-4 text-emerald-500 shrink-0'), mk('span', '', 'Performance & Audio'));
    diagHead.append(diagH, mk('p', 'text-xs text-zinc-400', 'Memory, playback smoothness, and network activity.'));

    const diagGrid = Object.assign(mk('div', 'grid grid-cols-2 gap-x-3 gap-y-2.5 pt-2 border-t border-line font-mono tabular-nums'), { id: 'sh-diag-grid' });

    // Collapsible Technical Details (JSON) — hidden automatically whenever no live payload exists
    const rawToggleWrap = Object.assign(mk('div', 'hidden pt-2 border-t border-line space-y-2'), { id: 'sh-raw-wrap' });
    const rawBtn = mk('button', 'w-full min-h-[40px] flex items-center justify-between gap-2 text-xs font-semibold text-zinc-300 hover:text-white');
    rawBtn.type = 'button';
    rawBtn.id = 'sh-raw-toggle';
    const rawBtnLbl = mk('span', '', 'Technical Details (JSON)');
    const rawBtnIcon = Object.assign(mk('span', 'text-zinc-400'), { id: 'sh-raw-chevron' });
    rawBtnIcon.appendChild(ic('chevron-down', 'w-4 h-4'));
    rawBtn.append(rawBtnLbl, rawBtnIcon);
    rawBtn.onclick = () => {
      rawJsonOpen = !rawJsonOpen;
      const pre = $('sh-raw-pre');
      if (pre && rawJsonOpen && lastSnapshot) pre.textContent = JSON.stringify(lastSnapshot, null, 2);
      show('sh-raw-pre', rawJsonOpen);
      const ch = $('sh-raw-chevron');
      if (ch) { ch.innerHTML = ''; ch.appendChild(ic(rawJsonOpen ? 'chevron-up' : 'chevron-down', 'w-4 h-4')); refreshIcons(ch); }
    };
    const rawPre = Object.assign(mk('pre', 'hidden p-3 rounded-xl bg-canvas border border-line font-mono text-[11px] text-zinc-300 overflow-auto max-h-56 whitespace-pre-wrap break-words'), { id: 'sh-raw-pre' });
    rawToggleWrap.append(rawBtn, rawPre);
    diagCard.append(diagHead, diagGrid, rawToggleWrap);

    // 5. Touchscreen & Gesture Diagnostics
    const touchDiagCard = mk('div', 'card p-4 space-y-3');
    const tdHead = mk('div', 'flex items-center justify-between gap-2 flex-wrap');
    const tdTitleWrap = mk('div', 'min-w-0');
    const tdH = mk('h3', 'text-sm font-bold text-white flex items-center gap-2');
    tdH.append(ic('crosshair', 'w-4 h-4 text-emerald-400 shrink-0'), mk('span', '', 'Touchscreen & Gesture Diagnostics'));
    tdTitleWrap.append(tdH, mk('p', 'text-xs text-zinc-400 mt-0.5', 'Test touch responsiveness, verify tap zones, and inspect edge swipe regions.'));
    const tdBtn = mkBtn({
      cls: 'btn btn-sm min-h-[38px] text-xs font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 shrink-0 flex items-center gap-1.5',
      icon: 'layout-grid',
      icCls: 'w-3.5 h-3.5',
      label: 'Test Gestures Wireframe',
      onClick: () => window.openGestureWireframeTest()
    });
    tdHead.append(tdTitleWrap, tdBtn);

    const tdInfo = mk('div', 'p-3 rounded-xl bg-canvas border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs');
    tdInfo.innerHTML = `
      <div class="flex items-center gap-2 text-zinc-300 min-w-0">
        <span class="w-2 h-2 rounded-full bg-emerald-400 shrink-0 animate-pulse"></span>
        <span class="truncate">Capacitive Screen Wireframe · Interactive Hitboxes · Edge &amp; Center Gesture Testing</span>
      </div>
      <span class="text-[11px] font-mono text-zinc-400 shrink-0">Live Hitbox &amp; Latency Verification</span>
    `;
    touchDiagCard.append(tdHead, tdInfo);

    host.append(ctrlCard, vitalsGrid, volCard, diagCard, touchDiagCard);
    mountRestartModal();
    syncLiveButtonUi();
    refreshIcons(host);
  }

  function mountRestartModal() {
    if (modalMounted || $('restart-modal')) { modalMounted = true; return; }
    const root = $('subpages-root');
    if (!root) return;
    modalMounted = true;

    const page = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'restart-modal' });
    page.appendChild(mountSubPageHeader({
      id: 'restart-modal',
      backLabel: 'System Health',
      title: 'Restart Player',
      icon: 'alert-triangle',
      iconCls: 'text-red-400',
      onBack: closeRestartConfirmModal
    }));

    // View A: Full-screen Confirmation Guard
    const confirmCard = Object.assign(mk('div', 'card p-5 space-y-4'), { id: 'restart-confirm-view' });
    const warnTop = mk('div', 'flex items-start gap-3');
    const warnBadge = mk('div', 'w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0 text-red-400');
    warnBadge.appendChild(ic('power', 'w-5 h-5'));
    const warnCopy = mk('div', 'min-w-0 space-y-1');
    warnCopy.append(
      mk('h3', 'text-base font-bold text-white', 'Restart this player now?'),
      mk('p', 'text-xs text-zinc-300 leading-relaxed', 'The player will restart right away and reconnect automatically once it finishes starting up.')
    );
    warnTop.append(warnBadge, warnCopy);

    const impactList = mk('div', 'divide-y divide-line border-t border-b border-line text-xs text-zinc-300');
    [
      'Any music, Bluetooth speaker playback, or active alarms will stop right away.',
      'This screen will disconnect for about 10–15 seconds while the player restarts.',
      'Your music, playlists, schedules, and saved settings stay completely safe.'
    ].forEach(line => {
      const row = mk('div', 'py-2.5 flex items-start gap-2');
      row.append(ic('info', 'w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5'), mk('span', 'leading-relaxed', line));
      impactList.appendChild(row);
    });

    const confirmBtns = mk('div', 'space-y-2.5 pt-1');
    confirmBtns.append(
      mkBtn({
        id: 'restart-confirm-btn',
        cls: 'btn w-full min-h-[48px] bg-red-500 hover:bg-red-600 text-white border-transparent text-sm font-bold',
        icon: 'power',
        icCls: 'w-4 h-4',
        label: 'Restart Now',
        onClick: confirmSystemRestart
      }),
      mkBtn({
        id: 'restart-cancel-btn',
        cls: 'btn w-full min-h-[48px] text-sm font-semibold text-zinc-200',
        label: 'Keep Running',
        onClick: closeRestartConfirmModal
      })
    );
    confirmCard.append(warnTop, impactList, confirmBtns);

    // View B: Rebooting & Live Reconnect Tracker
    const progCard = Object.assign(mk('div', 'hidden card p-5 space-y-4'), { id: 'restart-progress-view' });
    const progTop = mk('div', 'flex items-start gap-3');
    const progBadge = Object.assign(mk('div', 'w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-400'), { id: 'restart-prog-badge' });
    progBadge.appendChild(ic('rotate-cw', 'w-5 h-5'));
    const progCopy = mk('div', 'min-w-0 space-y-1');
    progCopy.append(
      Object.assign(mk('h3', 'text-base font-bold text-white', 'Restarting Player…'), { id: 'restart-prog-title' }),
      Object.assign(mk('p', 'text-xs text-zinc-300 leading-relaxed', 'Asking the player to restart…'), { id: 'restart-prog-desc' })
    );
    progTop.append(progBadge, progCopy);

    const progBarWrap = mk('div', 'space-y-1.5');
    const progBarTrack = mk('div', 'h-2 w-full rounded-full bg-elevated overflow-hidden');
    const progBarFill = Object.assign(mk('div', 'h-full bg-emerald-500 transition-all duration-300'), { id: 'restart-prog-bar' });
    progBarFill.style.width = '12%';
    progBarTrack.appendChild(progBarFill);
    const progElapsed = Object.assign(mk('div', 'flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400'), { id: 'restart-prog-meta' });
    progElapsed.append(
      Object.assign(mk('span', '', 'Elapsed: 0s'), { id: 'restart-prog-elapsed' }),
      Object.assign(mk('span', '', 'Reconnecting…'), { id: 'restart-prog-state' })
    );
    progBarWrap.append(progBarTrack, progElapsed);

    const progActions = Object.assign(mk('div', 'hidden space-y-2 pt-2 border-t border-line'), { id: 'restart-prog-actions' });
    progActions.append(
      mkBtn({
        cls: 'btn btn-p w-full min-h-[46px] text-sm font-semibold',
        icon: 'refresh-cw',
        label: 'Check Connection Now',
        onClick: checkPlayerOnlineOnce
      }),
      mkBtn({
        cls: 'btn w-full min-h-[44px] text-sm text-zinc-300',
        label: 'Back to System Health',
        onClick: forceCloseRestartModal
      })
    );
    progCard.append(progTop, progBarWrap, progActions);

    page.append(confirmCard, progCard);
    root.appendChild(page);
  }

  // --- Rendering Telemetry ---
  function renderSignalBars(container, bars, barCls) {
    const meter = mk('span', 'inline-flex items-end gap-0.5 shrink-0');
    meter.setAttribute('aria-hidden', 'true');
    const heights = [4, 7, 10, 13];
    heights.forEach((h, i) => {
      const b = document.createElement('span');
      b.className = 'w-1 rounded-sm ' + (i < bars ? barCls : 'bg-elevated');
      b.style.height = h + 'px';
      b.style.display = 'inline-block';
      meter.appendChild(b);
    });
    container.appendChild(meter);
  }

  function setVitalTile(prefix, value, active, fillSub) {
    const valEl = $(prefix + '-val'), subEl = $(prefix + '-sub');
    if (valEl) {
      valEl.textContent = value;
      valEl.className = 'text-lg font-bold font-mono tabular-nums leading-tight truncate ' + (active ? 'text-white' : 'text-zinc-400');
    }
    if (subEl) { subEl.innerHTML = ''; fillSub(subEl); }
  }

  function renderTelemetry(d, hasLivePayload) {
    const data = (d && typeof d === 'object') ? d : {};
    const hasJsonData = !!hasLivePayload && Object.keys(data).length > 0;
    if (hasJsonData) lastSnapshot = data;

    const volumes = extractStorageVolumes(data);
    const internalVol = volumes.find(v => v.type === 'internal') || volumes[0];
    const externalMountedCount = volumes.filter(v => v.type !== 'internal' && v.mounted).length;

    const wifiInfo = classifyRssi(toNum(data.wifi_rssi), data.wifi_mode);
    setVitalTile('sh-wifi', wifiInfo.value, wifiInfo.bars > 0, sub => {
      if (wifiInfo.bars > 0) renderSignalBars(sub, wifiInfo.bars, wifiInfo.barCls);
      sub.appendChild(mk('span', 'font-semibold truncate ' + wifiInfo.cls, wifiInfo.label));
    });

    const primaryPct = internalVol && internalVol.pct !== null ? internalVol.pct : null;
    const storClass = classifyStoragePct(primaryPct);
    setVitalTile('sh-stor', primaryPct !== null ? (Math.round(primaryPct * 10) / 10 + '%') : '--', primaryPct !== null, sub => {
      sub.append(
        mk('span', 'font-semibold shrink-0 ' + storClass.cls, primaryPct !== null ? storClass.label : 'Unavailable'),
        mk('span', 'text-zinc-400 truncate', externalMountedCount > 0 ? ('· +' + externalMountedCount + ' Extra') : '· Built-in')
      );
    });

    const tempVal = toNum(data.cpu_temp_c);
    const tempInfo = classifyTemp(tempVal);
    setVitalTile('sh-temp', tempInfo.value, tempVal !== null, sub => {
      sub.appendChild(mk('span', 'font-semibold truncate ' + tempInfo.cls, tempInfo.label));
    });

    const upSec = toNum(data.uptime_sec);
    setVitalTile('sh-up', upSec !== null ? formatUptime(upSec) : '--', upSec !== null, sub => {
      sub.appendChild(mk('span', 'text-zinc-400 truncate', upSec !== null ? 'Since last restart' : 'Unavailable'));
    });

    renderStorageVolumes(volumes);
    renderDiagnosticsGrid(data);

    const rawWrap = $('sh-raw-wrap'), pre = $('sh-raw-pre');
    const jsonSource = hasJsonData ? data : lastSnapshot;
    const hasDisplayableJson = !!(jsonSource && typeof jsonSource === 'object' && Object.keys(jsonSource).length > 0);
    if (rawWrap) show(rawWrap, hasDisplayableJson);
    if (pre) {
      if (!hasDisplayableJson) {
        pre.textContent = '';
        rawJsonOpen = false;
        show(pre, false);
      } else if (rawJsonOpen) {
        pre.textContent = JSON.stringify(jsonSource, null, 2);
      }
    }

    if (hasJsonData) lastUpdatedAt = new Date();
    updateTimestampLabel();
    refreshIcons($('sh-vol-list'));
  }

  function renderStorageVolumes(volumes) {
    const list = $('sh-vol-list'), countEl = $('sh-vol-count'), foot = $('sh-vol-foot');
    if (!list) return;
    list.innerHTML = '';
    if (countEl) countEl.textContent = volumes.length + (volumes.length === 1 ? ' drive' : ' drives');

    volumes.forEach(vol => {
      const row = mk('div', 'px-4 py-3.5 space-y-2');
      const top = mk('div', 'flex items-center justify-between gap-2');
      const left = mk('div', 'flex items-center gap-2.5 min-w-0');
      const icBox = mk('div', 'w-8 h-8 rounded-lg bg-elevated flex items-center justify-center shrink-0 ' + (vol.mounted ? 'text-emerald-400' : 'text-zinc-500'));
      icBox.appendChild(ic(vol.icon, 'w-4 h-4'));
      const titleBox = mk('div', 'min-w-0');
      titleBox.appendChild(mk('div', 'text-xs font-semibold text-white truncate', vol.label));
      const metaParts = [];
      if (vol.cardType) metaParts.push(vol.cardType);
      if (vol.fsTag) metaParts.push(vol.fsTag);
      metaParts.push(vol.mounted ? (vol.totalBytes ? 'Ready' : 'Waiting') : (vol.type === 'sd' ? 'No Card Inserted' : 'Not Connected'));
      titleBox.appendChild(mk('div', 'text-[11px] text-zinc-400 truncate', metaParts.join(' · ')));
      left.append(icBox, titleBox);

      const right = mk('div', 'text-right shrink-0');
      if (!vol.mounted) {
        right.appendChild(mk('div', 'text-xs font-semibold text-amber-400', vol.type === 'sd' ? 'No Card' : 'Offline'));
      } else if (vol.pct !== null) {
        const clsInfo = classifyStoragePct(vol.pct);
        right.append(
          mk('div', 'text-xs font-bold font-mono tabular-nums text-white', (Math.round(vol.pct * 10) / 10) + '%'),
          mk('div', 'text-[10px] font-semibold ' + clsInfo.cls, clsInfo.label)
        );
      } else {
        right.appendChild(mk('div', 'text-xs font-mono text-zinc-400', '--'));
      }
      top.append(left, right);
      row.appendChild(top);

      if (vol.mounted && vol.totalBytes !== null && vol.totalBytes > 0) {
        const clsInfo = classifyStoragePct(vol.pct);
        const barTrack = mk('div', 'h-1.5 w-full rounded-full bg-elevated overflow-hidden');
        const barFill = mk('div', 'h-full transition-all duration-300 ' + clsInfo.barCls);
        barFill.style.width = Math.min(100, Math.max(0, vol.pct || 0)) + '%';
        barTrack.appendChild(barFill);

        const capRow = mk('div', 'flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-400');
        capRow.append(
          mk('span', 'truncate', formatBytes(vol.usedBytes) + ' / ' + formatBytes(vol.totalBytes) + ' used'),
          mk('span', 'shrink-0 text-zinc-300', formatBytes(vol.freeBytes) + ' free')
        );
        row.append(barTrack, capRow);
      } else if (!vol.mounted) {
        row.appendChild(mk('div', 'text-[11px] text-zinc-500', vol.type === 'sd' ? 'Insert a microSD card and tap Refresh Now to see available space.' : 'External storage is set up on this player but not connected right now.'));
      }

      list.appendChild(row);
    });

    const hasExternal = volumes.some(v => v.type !== 'internal');
    if (foot) {
      if (!hasExternal) {
        foot.textContent = 'Using built-in storage · SD cards or external drives appear here automatically when connected.';
        show(foot, true);
      } else {
        show(foot, false);
      }
    }
  }

  function renderDiagnosticsGrid(d) {
    const grid = $('sh-diag-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const underruns = toNum(d.pcm_underruns);
    const stackMin = toNum(d.audioStackMin);
    const btGap = toNum(d.bt_cb_max_gap_ms);
    const freeHeap = toNum(d.freeHeap);
    const maxAlloc = toNum(d.maxAlloc);
    const txBytes = toNum(d.http_tx_bytes);

    const rows = [
      { k: 'Software Version', v: 'v' + formatAppVersion(d.fw, d.gui), cls: 'text-emerald-400' },
      { k: 'Available Memory', v: freeHeap !== null ? formatBytes(freeHeap) : '--' },
      { k: 'Largest Free Block', v: maxAlloc !== null ? formatBytes(maxAlloc) : '--' },
      { k: 'Audio Safety Margin', v: stackMin !== null ? formatBytes(stackMin) : '--', cls: stackMin !== null && stackMin < 1024 ? 'text-amber-400' : '' },
      { k: 'Audio Glitches', v: underruns !== null ? (underruns === 0 ? 'None' : String(underruns)) : '--', cls: underruns !== null ? (underruns === 0 ? 'text-emerald-400' : 'text-amber-400') : '' },
      { k: 'Audio Buffer Low', v: d.ring_min_avail !== undefined ? (d.ring_min_avail + ' / ' + (d.pcm_ring_size || 12288)) : '--' },
      { k: 'Bluetooth Peak Delay', v: btGap !== null ? (btGap + ' ms') : '--', cls: btGap !== null && btGap > 80 ? 'text-amber-400' : '' },
      { k: 'App Requests', v: d.http_reqs !== undefined ? String(d.http_reqs) : '--' },
      { k: 'Data Transferred', v: txBytes !== null ? formatBytes(txBytes) : '--' }
    ];
    if (d.ip) rows.push({ k: 'Network Address', v: String(d.ip) });
    if (d.wifi_ssid) rows.push({ k: 'Wi-Fi Network', v: String(d.wifi_ssid) });

    rows.forEach(item => {
      const cell = mk('div', 'py-1.5 border-b border-line/60 min-w-0');
      cell.append(
        mk('div', 'text-[10px] font-sans text-zinc-400 truncate', item.k),
        mk('div', 'text-xs font-semibold mt-0.5 truncate ' + (item.cls || 'text-zinc-100'), item.v)
      );
      grid.appendChild(cell);
    });
  }

  // --- Fetching & Paused-by-Default Live Polling ---
  function updateTimestampLabel() {
    const el = $('sh-updated-lbl');
    if (!el) return;
    const liveStr = liveEnabled ? 'Live every 3s' : 'Auto-refresh paused';
    if (playerReachable && lastUpdatedAt) {
      const tStr = lastUpdatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      el.textContent = 'Updated ' + tStr + ' · ' + liveStr;
    } else if (lastUpdatedAt) {
      const tStr = lastUpdatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      el.textContent = 'Last seen ' + tStr + ' · ' + liveStr;
    } else {
      el.textContent = 'Player offline · ' + liveStr;
    }
  }

  function syncLiveButtonUi() {
    const btn = $('sh-btn-live');
    if (!btn) return;
    btn.innerHTML = '';
    if (liveEnabled) {
      btn.className = 'btn min-h-[44px] text-xs font-semibold bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
      btn.append(ic('pause', 'w-4 h-4 text-emerald-400'), mk('span', '', 'Live: 3s'));
    } else {
      btn.className = 'btn min-h-[44px] text-xs font-semibold';
      btn.append(ic('play', 'w-4 h-4 text-zinc-400'), mk('span', '', 'Live: Paused'));
    }
    updateTimestampLabel();
    refreshIcons(btn);
  }

  function stopLivePolling() {
    liveEnabled = false;
    if (liveTimer) { clearTimeout(liveTimer); liveTimer = null; }
    syncLiveButtonUi();
  }

  function scheduleNextLiveTick() {
    if (liveTimer) { clearTimeout(liveTimer); liveTimer = null; }
    if (!liveEnabled || document.hidden || activeSettingsPage !== 'health' || restartInProgress) return;
    liveTimer = setTimeout(() => {
      if (!liveEnabled || document.hidden || activeSettingsPage !== 'health' || restartInProgress) return;
      refreshSystemHealth(false);
    }, LIVE_INTERVAL_MS);
  }

  function toggleSystemHealthLive() {
    if (liveEnabled) {
      stopLivePolling();
    } else {
      liveEnabled = true;
      syncLiveButtonUi();
      refreshSystemHealth(false);
    }
  }

  async function refreshSystemHealth(isManual) {
    if (healthInFlight) return;
    healthInFlight = true;
    const btn = $('sh-btn-refresh');
    if (btn && isManual) btn.disabled = true;
    try {
      const res = await fetchJsonSafe('/status?all', { cache: 'no-store' });
      if (res.ok && res.data) {
        playerReachable = true;
        if (typeof applyStatus === 'function') applyStatus(res.data);
        renderTelemetry(res.data, true);
      } else {
        playerReachable = false;
        renderTelemetry(lastSnapshot || lastStatusSnap || {}, false);
      }
    } catch (_) {
      playerReachable = false;
      renderTelemetry(lastSnapshot || lastStatusSnap || {}, false);
    } finally {
      healthInFlight = false;
      if (btn) btn.disabled = false;
      scheduleNextLiveTick();
    }
  }

  // --- Full-Screen Force System Restart & Reconnect Flow ---
  function clearReconnectTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (reconnectTickTimer) { clearInterval(reconnectTickTimer); reconnectTickTimer = null; }
  }

  function openRestartConfirmModal() {
    mountRestartModal();
    stopLivePolling();
    restartInProgress = false;
    clearReconnectTimers();
    show('restart-confirm-view', true);
    show('restart-progress-view', false);
    show('restart-prog-actions', false);
    openSubPage('restart-modal', 'System Health');
  }

  function closeRestartConfirmModal() {
    if (restartInProgress) return;
    clearReconnectTimers();
    closeSubPage();
  }

  function forceCloseRestartModal() {
    restartInProgress = false;
    clearReconnectTimers();
    closeSubPage();
    if (activeSettingsPage === 'health') refreshSystemHealth(true);
  }

  const RESTART_TONES = {
    ok: { bar: 'bg-emerald-500', badge: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400', icon: 'check-circle' },
    err: { bar: 'bg-red-500', badge: 'bg-red-500/15 border-red-500/30 text-red-400', icon: 'alert-triangle' },
    warn: { bar: 'bg-amber-500', badge: 'bg-amber-500/15 border-amber-500/30 text-amber-400', icon: 'rotate-cw' }
  };

  function setRestartProgress(title, desc, pct, stateTxt, tone) {
    const t = RESTART_TONES[tone] || RESTART_TONES.warn;
    if ($('restart-prog-title')) $('restart-prog-title').textContent = title;
    if ($('restart-prog-desc')) $('restart-prog-desc').textContent = desc;
    if ($('restart-prog-bar')) {
      $('restart-prog-bar').style.width = Math.min(100, Math.max(5, pct)) + '%';
      $('restart-prog-bar').className = 'h-full transition-all duration-300 ' + t.bar;
    }
    if ($('restart-prog-state')) $('restart-prog-state').textContent = stateTxt || '';
    const badge = $('restart-prog-badge');
    if (badge) {
      badge.innerHTML = '';
      badge.className = 'w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ' + t.badge;
      badge.appendChild(ic(t.icon, 'w-5 h-5'));
      refreshIcons(badge);
    }
  }

  async function confirmSystemRestart() {
    if (restartInProgress) return;
    restartInProgress = true;
    stopLivePolling();
    clearReconnectTimers();
    show('restart-confirm-view', false);
    show('restart-progress-view', true);
    show('restart-prog-actions', false);
    reconnectStartTs = Date.now();
    if ($('restart-prog-elapsed')) $('restart-prog-elapsed').textContent = 'Elapsed: 0s';
    setRestartProgress('Restarting Player…', 'Asking the player to restart…', 15, 'Sending request', 'warn');

    try {
      const r = await fetch(apiUrl('/reboot'), { method: 'POST' });
      if (!r.ok) {
        restartInProgress = false;
        setRestartProgress('Could Not Restart', 'The player did not accept the restart request. Please try again or power-cycle it manually.', 100, 'Unavailable', 'err');
        show('restart-prog-actions', true);
        return;
      }
    } catch (_) {
      // Connection drop right after requesting restart is normal when the player reboots immediately
    }

    setRestartProgress('Restarting Player…', 'Waiting for the player to power back up and rejoin Wi-Fi…', 30, 'Reconnecting', 'warn');
    reconnectTickTimer = setInterval(() => {
      const sec = Math.floor((Date.now() - reconnectStartTs) / 1000);
      if ($('restart-prog-elapsed')) $('restart-prog-elapsed').textContent = 'Elapsed: ' + sec + 's';
      const pct = Math.min(92, 30 + Math.round((sec / (RECONNECT_TIMEOUT_MS / 1000)) * 62));
      if ($('restart-prog-bar')) $('restart-prog-bar').style.width = pct + '%';
    }, 1000);

    reconnectTimer = setTimeout(pollReconnectLoop, RECONNECT_INITIAL_DELAY_MS);
  }

  async function checkPlayerOnlineOnce() {
    const res = await fetchJsonSafe('/status?all', { cache: 'no-store' });
    if (!res.ok || !res.data) return false;
    clearReconnectTimers();
    restartInProgress = false;
    playerReachable = true;
    if (typeof applyStatus === 'function') applyStatus(res.data);
    setRestartProgress('Player Back Online', 'Reconnected successfully. Returning to System Health…', 100, 'Connected', 'ok');
    showToast('Player restarted and reconnected!');
    setTimeout(() => {
      closeSubPage();
      renderTelemetry(res.data, true);
    }, 900);
    return true;
  }

  async function pollReconnectLoop() {
    if (!restartInProgress) return;
    const online = await checkPlayerOnlineOnce();
    if (online || !restartInProgress) return;
    const elapsed = Date.now() - reconnectStartTs;
    if (elapsed >= RECONNECT_TIMEOUT_MS) {
      clearReconnectTimers();
      restartInProgress = false;
      setRestartProgress(
        'Still Waiting for Player',
        'The player did not reconnect within 45 seconds. Check that your phone and player are on the same Wi-Fi, then tap Check Connection Now.',
        100,
        'Timed out',
        'err'
      );
      show('restart-prog-actions', true);
      return;
    }
    reconnectTimer = setTimeout(pollReconnectLoop, RECONNECT_POLL_MS);
  }

  // --- Sub-Page Lifecycle Hooks ---
  function onSystemHealthSubOpened() {
    mountSystemHealthUi();
    // Always start paused on open per user preference
    stopLivePolling();
    if (lastSnapshot) renderTelemetry(lastSnapshot, true);
    else renderTelemetry(lastStatusSnap || {}, false);
    refreshSystemHealth(true);
  }

  function onSystemHealthSubClosed() {
    stopLivePolling();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && liveEnabled) {
      stopLivePolling();
    }
  });

  Object.assign(window, {
    mountSystemHealthUi,
    onSystemHealthSubOpened,
    onSystemHealthSubClosed,
    refreshSystemHealth,
    toggleSystemHealthLive,
    openRestartConfirmModal,
    closeRestartConfirmModal,
    confirmSystemRestart
  });
})();
