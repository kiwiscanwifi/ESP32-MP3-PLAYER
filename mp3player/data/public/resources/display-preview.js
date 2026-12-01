// Build: 261127
// Lazy Feature Module: M5Stack Core2 320x240 Built-In Screen Preview, Visual Styles, Themes, Navigation Layouts & Touch Gesture Manager
(function () {
  let mounted = false;
  let sharedPreviewCard = null;
  let currentDisplaySub = 'display';
  let previewShowcaseActive = true;
  let vuTimer = null;
  let vuLeftAngle = -35;
  let vuRightAngle = -38;
  let vuPeakLeft = false;
  let vuPeakRight = false;

  // Touch Testing & Gesture State
  let touchZonesVisible = false;
  let hudToastTimer = null;
  let isPointerDown = false;
  let pointerStart = null;
  let isScrubbingActive = false;
  let scrubKind = 'seek';
  let currentScrubPct = 0;
  let lastVisualStageKey = '';
  let lastNavKey = '';

  const CORE2_THEMES = {
    emerald: {
      id: 'emerald',
      label: 'Emerald Dark',
      bg: '#070a0f',
      card: '#0e141c',
      border: '#1e293b',
      topBar: '#0d131b',
      accent: '#10b981',
      accentHover: '#34d399',
      textAccent: 'text-emerald-400',
      primaryBtn: 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold',
      btnBg: '#161f2b',
      btnHover: '#202c3c',
      textMuted: '#94a3b8',
      glow: 'rgba(16, 185, 129, 0.25)',
      badgeCls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
    },
    cyan: {
      id: 'cyan',
      label: 'Oceanic Cyan',
      bg: '#050e17',
      card: '#0a1926',
      border: '#133047',
      topBar: '#081420',
      accent: '#06b6d4',
      accentHover: '#38bdf8',
      textAccent: 'text-cyan-400',
      primaryBtn: 'bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-bold',
      btnBg: '#0f2436',
      btnHover: '#173650',
      textMuted: '#7dd3fc',
      glow: 'rgba(6, 182, 212, 0.25)',
      badgeCls: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
    },
    amber: {
      id: 'amber',
      label: 'Amber Glow & Sepia',
      bg: '#120c06',
      card: '#1d130a',
      border: '#382512',
      topBar: '#180f08',
      accent: '#f59e0b',
      accentHover: '#fbbf24',
      textAccent: 'text-amber-400',
      primaryBtn: 'bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold',
      btnBg: '#27190d',
      btnHover: '#392514',
      textMuted: '#d97706',
      glow: 'rgba(245, 158, 11, 0.25)',
      badgeCls: 'bg-amber-500/15 border-amber-500/30 text-amber-300'
    },
    mono: {
      id: 'mono',
      label: 'Monochrome OLED',
      bg: '#000000',
      card: '#111113',
      border: '#27272a',
      topBar: '#09090b',
      accent: '#ffffff',
      accentHover: '#e4e4e7',
      textAccent: 'text-zinc-100',
      primaryBtn: 'bg-white hover:bg-zinc-200 text-zinc-950 font-bold',
      btnBg: '#18181b',
      btnHover: '#27272a',
      textMuted: '#a1a1aa',
      glow: 'rgba(255, 255, 255, 0.15)',
      badgeCls: 'bg-white/15 border-white/30 text-white'
    },
    cyberpunk: {
      id: 'cyberpunk',
      label: 'Cyberpunk Neon',
      bg: '#0b0615',
      card: '#160c28',
      border: '#361957',
      topBar: '#100720',
      accent: '#d946ef',
      accentHover: '#f472b6',
      textAccent: 'text-fuchsia-400',
      primaryBtn: 'bg-fuchsia-500 hover:bg-fuchsia-400 text-zinc-950 font-bold',
      btnBg: '#23123d',
      btnHover: '#331a57',
      textMuted: '#c084fc',
      glow: 'rgba(217, 70, 239, 0.3)',
      badgeCls: 'bg-fuchsia-500/15 border-fuchsia-500/30 text-fuchsia-300'
    }
  };

  const VISUAL_STYLES = [
    ['album_art', 'Classic Album Art & Progress'],
    ['cassette', 'Retro Cassette Player with Spinning Reels'],
    ['vu_meter', 'Stereo Analog VU Audio Level Meter'],
    ['large_clock', 'Large Digital Clock & Track Subtitle']
  ];

  const THEMES_OPTIONS = [
    ['emerald', 'Emerald Dark (Player Default)'],
    ['cyan', 'Oceanic Cyan & Sky Blue'],
    ['amber', 'Amber Glow & Warm Sepia'],
    ['mono', 'Monochrome OLED High-Contrast'],
    ['cyberpunk', 'Cyberpunk Neon & Purple']
  ];

  const NAV_LAYOUTS = [
    ['bottom', 'Bottom Touch Bar (5 Buttons)'],
    ['side_right', 'Side Thumb Bar — Right Hand (Handheld Grip)'],
    ['side_left', 'Side Thumb Bar — Left Hand'],
    ['buttons_only', 'Capacitive A / B / C Buttons Only (Full Stage)']
  ];

  const CORE2_TOUCH_ACTIONS = [
    { id: 'c2-prev', icon: 'skip-back', icCls: 'w-3.5 h-3.5', label: 'Screen previous', action: () => handleMainPrev() },
    { id: 'c2-voldn', icon: 'volume-1', icCls: 'w-3.5 h-3.5', label: 'Screen volume down', action: () => stepVolume(-10) },
    { id: 'c2-play', icon: 'play', icCls: 'w-4 h-4', label: 'Screen play or pause', primary: true, action: () => cmd('/toggle') },
    { id: 'c2-volup', icon: 'volume-2', icCls: 'w-3.5 h-3.5', label: 'Screen volume up', action: () => stepVolume(10) },
    { id: 'c2-next', icon: 'skip-forward', icCls: 'w-3.5 h-3.5', label: 'Screen next', action: () => handleMainNext() }
  ];

  const CORE2_CAP_BTNS = [
    { key: 'A', dotId: 'c2-dot-a', label: 'Prev / -15s', title: 'Button A: Capacitive touch button' },
    { key: 'B', dotId: 'c2-dot-b', label: 'Play / Pause', title: 'Button B: Capacitive touch button' },
    { key: 'C', dotId: 'c2-dot-c', label: 'Next / +30s', title: 'Button C: Capacitive touch button' }
  ];

  // --- Touch Gesture Profiles & Mappings ---
  const TOUCH_PRESETS = {
    studio: {
      id: 'studio',
      name: 'Gesture Studio',
      note: 'Recommended for music & daily listening: swipe top edge to cycle visuals, drag bottom edge to scrub tracks, tap 3 zones to control playback.',
      map: {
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
      }
    },
    spoken: {
      id: 'spoken',
      name: 'Spoken Word',
      note: 'Optimized for podcasts and audiobooks: 15s/30s jumps on tap and bezel buttons, bottom scrub timeline, top swipe cycles themes.',
      map: {
        swipe_top: 'cycle_theme',
        swipe_bottom: 'seek_scrub',
        tap_left: 'seek_back_15',
        tap_center: 'toggle',
        tap_right: 'seek_fwd_30',
        swipe_up: 'vol_up',
        swipe_down: 'vol_down',
        btn_a: 'seek_back_15',
        btn_b: 'toggle',
        btn_c: 'seek_fwd_30'
      }
    },
    bedside: {
      id: 'bedside',
      name: 'Bedside Nightstand',
      note: 'Nightstand mode: top swipe toggles clock standby, bottom scrubs volume, tap left/right steps volume, swipe down sets 15m sleep timer.',
      map: {
        swipe_top: 'toggle_standby',
        swipe_bottom: 'vol_scrub',
        tap_left: 'vol_down',
        tap_center: 'toggle',
        tap_right: 'vol_up',
        swipe_up: 'toggle_browse',
        swipe_down: 'sleep_timer',
        btn_a: 'vol_down',
        btn_b: 'toggle',
        btn_c: 'vol_up'
      }
    },
    locked: {
      id: 'locked',
      name: 'Buttons Only',
      note: 'Screen touch gestures disabled to prevent accidental touches. Capacitive A, B, and C bezel buttons remain fully active.',
      map: {
        swipe_top: 'none',
        swipe_bottom: 'none',
        tap_left: 'none',
        tap_center: 'none',
        tap_right: 'none',
        swipe_up: 'none',
        swipe_down: 'none',
        btn_a: 'prev_or_back',
        btn_b: 'toggle',
        btn_c: 'next_or_fwd'
      }
    }
  };

  const CORE2_ACTIONS = [
    ['cycle_visual', 'Cycle Visual Style (Art / Cassette / VU / Clock)', 'Cycle Style'],
    ['cycle_theme', 'Cycle Color Theme (Emerald / Cyan / Amber / etc.)', 'Cycle Theme'],
    ['seek_scrub', 'Seek Track Scrub (Drag along edge to position)', 'Seek Scrub'],
    ['vol_scrub', 'Volume Scrub (Drag along edge)', 'Vol Scrub'],
    ['prev_or_back', 'Smart Previous (Back 15s for spoken / Prev track)', 'Prev / -15s'],
    ['next_or_fwd', 'Smart Next (Forward 30s for spoken / Next track)', 'Next / +30s'],
    ['toggle', 'Play / Pause Toggle', 'Play / Pause'],
    ['seek_back_15', 'Jump Back 15s', 'Back 15s'],
    ['seek_fwd_30', 'Jump Forward 30s', 'Fwd 30s'],
    ['prev', 'Previous Track', 'Prev Track'],
    ['next', 'Next Track', 'Next Track'],
    ['stop', 'Stop Playback', 'Stop'],
    ['vol_up', 'Volume Up (+10%)', 'Vol +10%'],
    ['vol_down', 'Volume Down (-10%)', 'Vol -10%'],
    ['mute', 'Mute / Unmute Audio', 'Mute'],
    ['toggle_browse', 'Toggle Screen Library Browser', 'Browse'],
    ['toggle_standby', 'Toggle Clock Standby Screen', 'Standby'],
    ['sleep_timer', 'Toggle 15-Minute Sleep Timer', 'Sleep 15m'],
    ['folder_next', 'Next Folder', 'Next Folder'],
    ['folder_prev', 'Previous Folder', 'Prev Folder'],
    ['shuffle', 'Toggle Shuffle Mode', 'Shuffle'],
    ['loop', 'Toggle Repeat Loop', 'Repeat'],
    ['none', 'Disabled (No Action)', 'Disabled']
  ];

  const ACTION_SHORT_LABELS = Object.fromEntries(CORE2_ACTIONS.map(([k, , short]) => [k, short]));

  const CASSETTE_REEL_SVG = '<svg viewBox="0 0 36 36" class="w-full h-full text-zinc-300" fill="currentColor"><circle cx="18" cy="18" r="4"/><path d="M18 2 L18 10 M18 26 L18 34 M2 18 L10 18 M26 18 L34 18" stroke="currentColor" stroke-width="2.5"/><circle cx="18" cy="18" r="8" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

  const TOUCH_INPUT_DEFS = [
    { id: 'swipe_top', name: 'Top Edge Swipe (Horizontal)', group: 'Edge Swipes', note: 'Along top edge', defVal: 'cycle_visual' },
    { id: 'swipe_bottom', name: 'Bottom Edge Swipe / Scrub', group: 'Edge Swipes', note: 'Along bottom edge', defVal: 'seek_scrub' },
    { id: 'tap_left', name: 'Tap Left Third', group: 'Screen Tap Zones (Center Area)', note: 'Left area', defVal: 'prev_or_back' },
    { id: 'tap_center', name: 'Tap Center Third', group: 'Screen Tap Zones (Center Area)', note: 'Middle area', defVal: 'toggle' },
    { id: 'tap_right', name: 'Tap Right Third', group: 'Screen Tap Zones (Center Area)', note: 'Right area', defVal: 'next_or_fwd' },
    { id: 'swipe_up', name: 'Swipe Up (Vertical)', group: 'Vertical Swipes', note: 'Drag upward across screen', defVal: 'vol_up' },
    { id: 'swipe_down', name: 'Swipe Down (Vertical)', group: 'Vertical Swipes', note: 'Drag downward across screen', defVal: 'vol_down' },
    { id: 'btn_a', name: 'Button A (Left Red Dot)', group: 'Bezel Buttons', note: 'Left dot', defVal: 'prev_or_back' },
    { id: 'btn_b', name: 'Button B (Center Red Dot)', group: 'Bezel Buttons', note: 'Center dot', defVal: 'toggle' },
    { id: 'btn_c', name: 'Button C (Right Red Dot)', group: 'Bezel Buttons', note: 'Right dot', defVal: 'next_or_fwd' }
  ];

  const fmtSec = s => {
    if (window.fmtAudioTime) return window.fmtAudioTime(s);
    const m = Math.floor(Math.max(0, s || 0) / 60);
    const sec = Math.floor(Math.max(0, s || 0) % 60);
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  };

  function isLiveTestingEnabled() {
    const el = $('chk-touch-live-test');
    return el ? el.checked : true;
  }

  // --- Mounting UI ---
  function mountDisplaySubpage() {
    const root = $('sub-display');
    if (!root || mounted) return;
    mounted = true;
    root.innerHTML = '';

    // Card 1: 320x240 Live Screen Bezel & Dynamic Canvas
    const prevCard = mk('div', 'card p-4 space-y-3');
    const hdr = mk('div', 'flex items-center justify-between gap-2 flex-wrap');
    const hLeft = mk('div', 'min-w-0');
    hLeft.append(
      mk('h3', 'text-sm font-bold text-white', 'Built-In Screen Preview'),
      Object.assign(mk('p', 'text-xs text-zinc-400 mt-0.5', 'Live layout preview'), { id: 'disp-hw-status' })
    );
    const btnGrp = mk('div', 'flex items-center gap-1.5 shrink-0 flex-nowrap');

    const showcaseBtn = mk('button', 'btn btn-sm min-h-[36px] px-2.5 shrink-0 text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-1.5');
    showcaseBtn.type = 'button'; showcaseBtn.id = 'c2-showcase-btn'; showcaseBtn.title = 'Toggle between active visual showcase and idle standby';
    showcaseBtn.onclick = () => togglePreviewShowcase();
    showcaseBtn.append(ic('play', 'w-3.5 h-3.5 text-emerald-400 shrink-0'), Object.assign(mk('span', '', 'Live Showcase'), { id: 'c2-showcase-lbl' }));

    const testGesturesBtn = mk('button', 'btn btn-sm min-h-[36px] px-2.5 shrink-0 text-zinc-300 hover:text-white flex items-center gap-1.5 font-semibold');
    testGesturesBtn.type = 'button'; testGesturesBtn.id = 'c2-test-gestures-btn'; testGesturesBtn.title = 'Toggle wireframe overlay to test tap zones and swipe responsiveness';
    testGesturesBtn.onclick = () => toggleTouchZonesOverlay();
    testGesturesBtn.append(ic('crosshair', 'w-3.5 h-3.5 text-cyan-400 shrink-0'), Object.assign(mk('span', '', 'Test Gestures'), { id: 'c2-test-gestures-lbl' }));

    const viewBtn = mk('button', 'btn btn-sm min-h-[36px] px-2.5 shrink-0 text-zinc-300 hover:text-white flex items-center gap-1.5');
    viewBtn.type = 'button'; viewBtn.id = 'c2-view-btn'; viewBtn.onclick = () => toggleCore2View();
    viewBtn.append(ic('list', 'w-3.5 h-3.5 shrink-0'), Object.assign(mk('span', '', 'Browse'), { id: 'c2-view-lbl' }));

    btnGrp.append(showcaseBtn, testGesturesBtn, viewBtn);
    hdr.append(hLeft, btnGrp);

    const bezel = mk('div', 'rounded-[20px] bg-[#0a0d12] border border-zinc-700/80 p-2.5 shadow-2xl space-y-2');
    const vp = Object.assign(mk('div', 'relative w-full aspect-[4/3] rounded-xl overflow-hidden select-none transition-transform duration-200 border border-zinc-800 touch-none cursor-pointer'), { id: 'c2-viewport' });
    const bright = Object.assign(mk('div', 'w-full h-full flex flex-col transition-opacity duration-150'), { id: 'c2-bright-layer' });

    // Top Status Bar (24px)
    const topBar = Object.assign(mk('div', 'h-[24px] px-2.5 border-b flex items-center justify-between gap-1.5 text-[10px] shrink-0 font-sans transition-colors z-10'), { id: 'c2-topbar' });
    const tbLeft = mk('div', 'flex items-center gap-1.5 min-w-0');
    const menuBtn = mkBtn({ id: 'c2-menu-btn', cls: 'w-5 h-5 rounded flex items-center justify-center hover:opacity-80', icon: 'menu', icCls: 'w-3 h-3', ariaLabel: 'Toggle screen library', title: 'Browse Library', onClick: () => toggleCore2View() });
    tbLeft.append(menuBtn, Object.assign(mk('span', 'font-semibold truncate', 'Music'), { id: 'c2-mode' }));
    const tbRight = mk('div', 'flex items-center gap-2 font-mono tabular-nums shrink-0');
    tbRight.append(
      Object.assign(mk('span', '', '--:--'), { id: 'c2-clock' }),
      Object.assign(mk('span', '', 'BT'), { id: 'c2-bt' }),
      Object.assign(mk('span', '', '80%'), { id: 'c2-vol' }),
      Object.assign(mk('span', 'hidden', '100%'), { id: 'c2-bat' })
    );
    topBar.append(tbLeft, tbRight);

    // Main Content Stage & Control Layout Container
    const mainBody = Object.assign(mk('div', 'flex-1 min-h-0 flex overflow-hidden relative'), { id: 'c2-main-body' });

    // Left Side Thumb Bar (hidden by default unless side_left is selected)
    const sideLeftBar = Object.assign(mk('div', 'hidden w-[42px] border-r p-1 flex-col justify-between shrink-0 transition-colors z-10'), { id: 'c2-side-left' });

    // Center Stage (Hosts now-view or browse-view)
    const centerStage = Object.assign(mk('div', 'flex-1 min-w-0 flex flex-col relative overflow-hidden'), { id: 'c2-center-stage' });

    // Right Side Thumb Bar (hidden by default unless side_right is selected)
    const sideRightBar = Object.assign(mk('div', 'hidden w-[42px] border-l p-1 flex-col justify-between shrink-0 transition-colors z-10'), { id: 'c2-side-right' });

    mainBody.append(sideLeftBar, centerStage, sideRightBar);

    // Now Playing Stage
    const nowView = Object.assign(mk('div', 'flex-1 min-h-0 flex flex-col'), { id: 'c2-now-view' });

    // Standby Clock Overlay View
    const standby = Object.assign(mk('button', 'hidden flex-1 flex flex-col items-center justify-center gap-1.5 text-center px-4 w-full h-full'), { id: 'c2-standby-view', type: 'button' });
    standby.onclick = () => cmd('/toggle');
    standby.append(
      Object.assign(mk('span', 'font-mono text-4xl font-bold tracking-tight tabular-nums', '--:--'), { id: 'c2-standby-clock' }),
      Object.assign(mk('span', 'text-[11px] truncate max-w-full font-medium', 'Paused · Tap screen to play'), { id: 'c2-standby-sub' })
    );

    // Active Visual Canvas Container (Mounts one of the 4 visual styles)
    const visualHost = Object.assign(mk('div', 'flex-1 min-h-0 flex flex-col items-center justify-center relative overflow-hidden px-2 pt-1 pb-1'), { id: 'c2-visual-host' });

    // Bottom Touch Bar (46px)
    const touchBar = Object.assign(mk('div', 'h-[46px] px-2 pb-1.5 pt-1 border-t grid grid-cols-5 gap-1.5 shrink-0 transition-colors z-10'), { id: 'c2-touch-bar' });

    nowView.append(standby, visualHost, touchBar);

    // Library Browser View
    const browseView = Object.assign(mk('div', 'hidden flex-1 min-h-0 flex flex-col z-10'), { id: 'c2-browse-view' });
    const bTabs = mk('div', 'px-2 py-1.5 border-b border-zinc-800 flex items-center gap-1 shrink-0');
    [['folders', 'Folders'], ['books', 'Books'], ['radio', 'Radio']].forEach(([k, lbl]) => {
      const tb = mk('button', 'c2-btab flex-1 py-1 rounded text-[10px] font-semibold', lbl);
      tb.type = 'button'; tb.dataset.c2m = k; tb.onclick = () => setCore2BrowseTab(k);
      bTabs.appendChild(tb);
    });
    bTabs.appendChild(mkBtn({ cls: 'px-2 py-1 rounded bg-zinc-800 text-zinc-200 text-[10px] font-semibold', label: 'Back', onClick: () => toggleCore2View(false) }));
    browseView.append(bTabs, Object.assign(mk('div', 'flex-1 overflow-y-auto divide-y divide-zinc-800/80 text-left'), { id: 'c2-browse-list' }));

    centerStage.append(nowView, browseView);
    bright.append(topBar, mainBody);
    vp.appendChild(bright);

    // --- Overlay 1: Interactive 320x240 Semi-Transparent Wireframe Layer ---
    const zonesOverlay = Object.assign(mk('div', 'pointer-events-none absolute inset-0 z-20 flex flex-col hidden select-none transition-opacity duration-200 backdrop-blur-[1px]'), { id: 'c2-touch-zones' });
    zonesOverlay.innerHTML = `
      <!-- Top Wireframe Telemetry Header -->
      <div class="h-[20px] bg-black/85 px-2 flex items-center justify-between text-[8px] font-mono border-b border-cyan-500/40 text-cyan-300 shrink-0">
        <span class="flex items-center gap-1 font-bold tracking-wider"><i data-lucide="crosshair" class="w-2.5 h-2.5 text-cyan-400"></i> WIREFRAME</span>
        <span id="wf-telemetry" class="tabular-nums text-emerald-400 font-bold truncate">Ready · Tap or drag to test responsiveness</span>
      </div>
      <!-- Top Edge Swipe Region -->
      <div id="wf-zone-top" class="h-[23%] border-b-2 border-dashed border-cyan-400/80 bg-cyan-950/45 flex items-center justify-between px-2 text-[8.5px] font-mono text-cyan-300 font-bold transition-all duration-100">
        <span class="flex items-center gap-1">Top Edge Swipe</span>
        <span class="text-[7.5px] text-cyan-200/70 font-normal">◄── Horizontal Drag ──►</span>
        <span id="zone-top-lbl" class="px-1.5 py-0.5 rounded bg-black/80 border border-cyan-400/60 tabular-nums">Cycle Style</span>
      </div>
      <!-- Center Tap Area with 3 Responsive Hitboxes -->
      <div class="h-[53%] flex">
        <div id="wf-zone-left" class="w-[33.3%] border-r-2 border-dashed border-amber-400/80 bg-amber-950/40 flex flex-col items-center justify-center p-1 text-center text-[8.5px] font-mono text-amber-300 font-bold transition-all duration-100">
          <span class="flex items-center gap-0.5"><i data-lucide="target" class="w-2.5 h-2.5 text-amber-400"></i> Tap Left</span>
          <span class="text-[7px] text-amber-400/70 font-normal">Left Area</span>
          <span id="zone-left-lbl" class="px-1 py-0.5 rounded bg-black/80 border border-amber-400/60 text-[7.5px] mt-1 truncate max-w-full">Prev / -15s</span>
        </div>
        <div id="wf-zone-center" class="w-[33.4%] border-r-2 border-dashed border-emerald-400/80 bg-emerald-950/40 flex flex-col items-center justify-center p-1 text-center text-[8.5px] font-mono text-emerald-300 font-bold transition-all duration-100">
          <span class="flex items-center gap-0.5"><i data-lucide="target" class="w-2.5 h-2.5 text-emerald-400"></i> Tap Center</span>
          <span class="text-[7px] text-emerald-400/70 font-normal">Middle Area</span>
          <span id="zone-center-lbl" class="px-1 py-0.5 rounded bg-black/80 border border-emerald-400/60 text-[7.5px] mt-1 truncate max-w-full">Play / Pause</span>
          <span class="text-[6.5px] text-emerald-300/80 mt-0.5 font-mono">▲ Drag Up/Dn ▼</span>
        </div>
        <div id="wf-zone-right" class="w-[33.3%] bg-fuchsia-950/40 flex flex-col items-center justify-center p-1 text-center text-[8.5px] font-mono text-fuchsia-300 font-bold transition-all duration-100">
          <span class="flex items-center gap-0.5"><i data-lucide="target" class="w-2.5 h-2.5 text-fuchsia-400"></i> Tap Right</span>
          <span class="text-[7px] text-fuchsia-400/70 font-normal">Right Area</span>
          <span id="zone-right-lbl" class="px-1 py-0.5 rounded bg-black/80 border border-fuchsia-400/60 text-[7.5px] mt-1 truncate max-w-full">Next / +30s</span>
        </div>
      </div>
      <!-- Bottom Edge Scrub Region -->
      <div id="wf-zone-bottom" class="h-[24%] border-t-2 border-dashed border-rose-400/80 bg-rose-950/45 flex items-center justify-between px-2 text-[8.5px] font-mono text-rose-300 font-bold transition-all duration-100">
        <span class="flex items-center gap-1">Bottom Edge Scrub</span>
        <span class="text-[7.5px] text-rose-200/70 font-normal">◄── Drag / Scrub ──►</span>
        <span id="zone-bottom-lbl" class="px-1.5 py-0.5 rounded bg-black/80 border border-rose-400/60 tabular-nums">Seek Scrub</span>
      </div>
    `;
    vp.appendChild(zonesOverlay);

    // --- Overlay 2: On-Screen Floating HUD Pill for Instant Feedback ---
    const hudToast = Object.assign(mk('div', 'opacity-0 pointer-events-none absolute top-8 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-black/85 backdrop-blur-md border border-zinc-700/80 shadow-2xl flex items-center gap-1.5 text-[11px] font-semibold text-white transition-opacity duration-200 select-none'), { id: 'c2-hud-toast' });
    hudToast.innerHTML = '<i id="c2-hud-icon" data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-400"></i><span id="c2-hud-text">Gesture</span>';
    vp.appendChild(hudToast);

    // --- Overlay 3: Interactive Real-Time Scrub Bar HUD ---
    const scrubOverlay = Object.assign(mk('div', 'opacity-0 pointer-events-none absolute bottom-2 inset-x-2 z-30 p-2 rounded-xl bg-black/90 backdrop-blur-md border border-zinc-700/80 shadow-2xl space-y-1 transition-opacity duration-150 select-none'), { id: 'c2-scrub-overlay' });
    scrubOverlay.innerHTML = `
      <div class="flex items-center justify-between text-[10px] font-mono font-bold text-zinc-300">
        <span id="c2-scrub-label">Scrubbing...</span>
        <span id="c2-scrub-val" class="text-emerald-400">00:00</span>
      </div>
      <div class="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
        <div id="c2-scrub-fill" class="h-full bg-emerald-400 transition-all duration-75" style="width: 0%"></div>
      </div>
    `;
    vp.appendChild(scrubOverlay);

    // Capacitive A / B / C Buttons
    const capRow = mk('div', 'grid grid-cols-3 gap-2 pt-0.5 px-4');
    CORE2_CAP_BTNS.forEach(c => {
      const cb = mk('button', 'flex flex-col items-center gap-0.5 py-1 rounded-lg hover:bg-zinc-800/70 active:scale-95 transition-transform');
      cb.type = 'button'; cb.title = c.title; cb.onclick = () => handleCore2Button(c.key);
      const lbl = mk('span', 'text-[9px] text-zinc-400 font-medium truncate max-w-full', c.label);
      if (c.dotId) lbl.id = c.dotId;
      cb.append(mk('span', 'w-4 h-4 rounded-full border border-red-400/70 flex items-center justify-center text-[8px] font-mono text-zinc-400', c.key), lbl);
      capRow.appendChild(cb);
    });

    bezel.append(vp, capRow);

    // Telemetry & Live Player Control Toggle Strip
    const teleStrip = mk('div', 'p-2.5 rounded-xl bg-canvas border border-line flex flex-wrap items-center justify-between gap-2 text-xs');
    const tLeft = mk('div', 'flex items-center gap-2 min-w-0');
    tLeft.append(
      Object.assign(mk('span', 'w-2 h-2 rounded-full bg-emerald-400 shrink-0 transition-colors duration-150'), { id: 'c2-touch-dot' }),
      Object.assign(mk('span', 'font-medium text-zinc-300 truncate font-mono text-[11px]', 'Ready · Swipe or tap to test'), { id: 'c2-last-gesture-readout' })
    );
    const tRight = mk('label', 'flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer select-none shrink-0');
    const liveTestChk = Object.assign(document.createElement('input'), {
      type: 'checkbox',
      id: 'chk-touch-live-test',
      className: 'w-3.5 h-3.5 rounded border-zinc-700 text-emerald-500 focus:ring-0',
      checked: true
    });
    tRight.append(liveTestChk, mk('span', '', 'Control player while testing'));
    teleStrip.append(tLeft, tRight);

    prevCard.append(hdr, bezel, teleStrip, mk('p', 'text-[11px] text-zinc-400 leading-relaxed', 'Tip: Drag along the top edge to cycle visuals or themes; scrub along the bottom edge to seek tracks or adjust volume; tap left, center, or right zones for playback.'));
    sharedPreviewCard = prevCard;

    // --- 1. MAIN DISPLAY HUB (#sub-display): Pinned 320x240 Preview + System Management-style Navigation ---
    const hubBezelSlot = Object.assign(mk('div', ''), { id: 'disp-hub-bezel-slot' });
    hubBezelSlot.appendChild(sharedPreviewCard);

    const DISPLAY_HUB_ITEMS = [
      {
        sub: 'display-preview',
        icon: 'crosshair',
        badgeCls: 'bg-cyan-500/15 text-cyan-400',
        title: 'Screen Preview',
        subText: 'Interactive preview, hitboxes & latency'
      },
      {
        sub: 'display-touch',
        icon: 'hand',
        badgeCls: 'bg-emerald-500/15 text-emerald-400',
        title: 'Touch Screen',
        subText: 'Presets, edge swipes, tap zones & bezel buttons'
      },
      {
        sub: 'display-visuals',
        icon: 'palette',
        badgeCls: 'bg-fuchsia-500/15 text-fuchsia-400',
        title: 'Theme',
        subText: 'Visual styles, color themes & nav bar layout'
      },
      {
        sub: 'display-hardware',
        icon: 'sliders',
        badgeCls: 'bg-amber-500/15 text-amber-400',
        title: 'Screen Settings',
        subText: 'Brightness, auto-dim sleep, orientation & standby'
      }
    ];

    root.appendChild(hubBezelSlot);
    if (window.renderMenuGroups) {
      window.renderMenuGroups(root, [{ heading: 'Display & Screen Sections', items: DISPLAY_HUB_ITEMS }]);
    }

    // --- 2. SUB-PAGE 1: SCREEN PREVIEW & WIREFRAME TESTER (#sub-display-preview) ---
    const subPreview = $('sub-display-preview');
    if (subPreview) {
      subPreview.innerHTML = '';
      const previewBezelSlot = Object.assign(mk('div', ''), { id: 'disp-preview-bezel-slot' });

      const wfDiagCard = mk('div', 'card p-4 space-y-3.5');
      const wfHdr = mk('div', 'space-y-3');
      const wfHdrTxt = mk('div', 'space-y-1');
      const wfH3 = mk('h3', 'text-sm font-bold text-white flex items-center gap-1.5');
      wfH3.innerHTML = '<i data-lucide="crosshair" class="w-4 h-4 text-cyan-400"></i>Wireframe Reference';
      wfHdrTxt.append(
        wfH3,
        mk('p', 'text-xs text-zinc-400 leading-relaxed', 'Toggle the wireframe layer above to inspect touch latency and active gesture regions.')
      );
      const wfActions = mk('div', 'flex items-center gap-2 pt-0.5 flex-wrap');
      const wfToggleBtn = mkBtn({
        id: 'btn-preview-wireframe-toggle',
        cls: 'btn btn-sm min-h-[38px] text-cyan-300 bg-cyan-500/15 border border-cyan-400/50 hover:bg-cyan-500/25 font-semibold',
        icon: 'crosshair',
        icCls: 'w-3.5 h-3.5 text-cyan-400',
        label: 'Toggle Wireframe',
        onClick: () => toggleTouchZonesOverlay()
      });
      const editMapBtn = mkBtn({
        cls: 'btn btn-sm min-h-[38px] text-zinc-300 hover:text-white',
        icon: 'hand',
        icCls: 'w-3.5 h-3.5 text-emerald-400',
        label: 'Edit Mappings',
        onClick: () => openSettingsSub('display-touch')
      });
      wfActions.append(wfToggleBtn, editMapBtn);
      wfHdr.append(wfHdrTxt, wfActions);

      const zoneList = mk('div', 'divide-y divide-line border-t border-line pt-1');
      const zoneRows = [
        { id: 'swipe_top', label: 'Top Edge Swipe', region: 'Along top edge', dot: 'bg-cyan-400' },
        { id: 'tap_left', label: 'Tap Left Zone', region: 'Left area', dot: 'bg-amber-400' },
        { id: 'tap_center', label: 'Tap Center Zone', region: 'Middle area', dot: 'bg-emerald-400' },
        { id: 'tap_right', label: 'Tap Right Zone', region: 'Right area', dot: 'bg-fuchsia-400' },
        { id: 'swipe_up', label: 'Vertical Drag Up', region: 'Center swipe upward', dot: 'bg-emerald-400' },
        { id: 'swipe_down', label: 'Vertical Drag Down', region: 'Center swipe downward', dot: 'bg-emerald-400' },
        { id: 'swipe_bottom', label: 'Bottom Edge Scrub', region: 'Along bottom edge', dot: 'bg-rose-400' },
        { id: 'btn_a', label: 'Button A', region: 'Left red dot below screen', dot: 'bg-red-400' },
        { id: 'btn_b', label: 'Button B', region: 'Center red dot below screen', dot: 'bg-red-400' },
        { id: 'btn_c', label: 'Button C', region: 'Right red dot below screen', dot: 'bg-red-400' }
      ];
      zoneRows.forEach(zr => {
        const row = mk('div', 'py-2.5 flex items-center justify-between gap-3 text-xs');
        const left = mk('div', 'flex items-center gap-2.5 min-w-0');
        left.append(
          mk('span', 'w-2 h-2 rounded-full shrink-0 ' + zr.dot),
          mk('div', 'min-w-0')
        );
        left.lastChild.append(
          mk('div', 'font-semibold text-zinc-200 truncate', zr.label),
          mk('div', 'text-[11px] text-zinc-500 font-mono truncate', zr.region)
        );
        const val = Object.assign(mk('span', 'font-mono text-xs text-zinc-300 shrink-0 text-right', '--'), { id: 'wf-ref-' + zr.id });
        row.append(left, val);
        zoneList.appendChild(row);
      });

      wfDiagCard.append(wfHdr, zoneList);
      subPreview.append(previewBezelSlot, wfDiagCard);
    }

    // --- 3. SUB-PAGE 2: TOUCH GESTURES & CONTROLS (#sub-display-touch) ---
    const subTouch = $('sub-display-touch');
    if (subTouch) {
      subTouch.innerHTML = '';
      const touchCard = mk('div', 'card p-4 space-y-4');
      const tHdr = mk('div', 'space-y-3');
      const tHdrText = mk('div', 'space-y-1');
      const tH3 = mk('h3', 'text-sm font-bold text-white flex items-center gap-1.5');
      tH3.innerHTML = '<i data-lucide="hand" class="w-4 h-4 text-emerald-400"></i>Touch Screen';
      tHdrText.append(
        tH3,
        mk('p', 'text-xs text-zinc-400 leading-relaxed', 'Choose preset profiles or customize every touch zone and bezel button.')
      );

      const presetBtnRow = mk('div', 'flex items-center gap-1.5 flex-wrap pt-0.5');
      presetBtnRow.append(mk('span', 'text-[11px] text-zinc-400 font-semibold uppercase tracking-wider mr-1', 'Presets:'));

      [
        ['studio', 'Gesture Studio'],
        ['spoken', 'Spoken Word'],
        ['bedside', 'Bedside'],
        ['locked', 'Buttons Only']
      ].forEach(([pKey, pLabel]) => {
        const pb = mk('button', 'px-2.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg bg-elevated border border-line text-zinc-300 hover:text-white hover:border-emerald-500/50 transition-colors', pLabel);
        pb.type = 'button';
        pb.id = 'btn-preset-' + pKey;
        pb.onclick = () => applyTouchPreset(pKey);
        presetBtnRow.appendChild(pb);
      });

      const testWireframeBtn = mk('button', 'px-2.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg bg-cyan-500/15 border border-cyan-400/50 text-cyan-300 hover:bg-cyan-500/25 hover:text-white transition-colors flex items-center gap-1.5 shadow-sm');
      testWireframeBtn.type = 'button';
      testWireframeBtn.id = 'btn-test-gestures-wireframe';
      testWireframeBtn.title = 'Open Screen Preview';
      testWireframeBtn.onclick = () => openGestureWireframeTest();
      testWireframeBtn.append(ic('crosshair', 'w-3.5 h-3.5 text-cyan-400'), mk('span', '', 'Test Gestures'));
      presetBtnRow.appendChild(testWireframeBtn);

      tHdr.append(tHdrText, presetBtnRow);

      // Active Preset Description Box
      const presetNoteBox = mk('div', 'p-2.5 rounded-xl bg-canvas border border-line/80 flex items-start gap-2 text-xs text-zinc-300 leading-relaxed');
      presetNoteBox.append(
        ic('info', 'w-4 h-4 text-emerald-400 shrink-0 mt-0.5'),
        Object.assign(mk('div', 'min-w-0 font-sans', TOUCH_PRESETS.studio.note), { id: 'touch-preset-note' })
      );

      // Per-Gesture Customizer (Organized into 4 ergonomic groups - strictly single column)
      const gestureGroupsContainer = mk('div', 'space-y-4 pt-1');
      const groups = [
        { name: 'Edge Swipes (Horizontal)', defs: TOUCH_INPUT_DEFS.filter(d => d.group === 'Edge Swipes') },
        { name: 'Screen Tap Zones (Center Area)', defs: TOUCH_INPUT_DEFS.filter(d => d.group === 'Screen Tap Zones (Center Area)') },
        { name: 'Vertical Swipes (Drag Up / Down)', defs: TOUCH_INPUT_DEFS.filter(d => d.group === 'Vertical Swipes') },
        {
          name: 'Bezel Buttons',
          subtext: 'Capacitive touch button below glass',
          defs: TOUCH_INPUT_DEFS.filter(d => d.group === 'Bezel Buttons')
        }
      ];

      groups.forEach(grp => {
        const gBox = mk('div', 'p-3.5 rounded-xl bg-elevated/40 border border-line/70 space-y-3');
        const gHdr = mk('div', 'space-y-0.5');
        gHdr.append(mk('h4', 'text-xs font-bold text-zinc-300 uppercase tracking-wider', grp.name));
        if (grp.subtext) {
          gHdr.append(mk('p', 'text-xs text-zinc-400 font-normal', grp.subtext));
        }
        gBox.append(gHdr);
        const gCol = mk('div', 'space-y-3');

        grp.defs.forEach(d => {
          const itemBox = mk('div', 'space-y-1.5');
          const lblRow = mk('div', 'flex items-baseline justify-between gap-2 flex-wrap');
          lblRow.append(
            mk('label', 'text-xs font-semibold text-zinc-200', d.name),
            mk('span', 'text-[11px] text-zinc-400 font-mono truncate', d.note)
          );

          const sel = mk('select', 'inp text-xs min-h-[44px] w-full');
          sel.id = 'cfg-touch-' + d.id;
          sel.onchange = () => onGestureSettingChange(d.id);

          CORE2_ACTIONS.forEach(([actKey, actDesc]) => {
            const opt = document.createElement('option');
            opt.value = actKey;
            opt.textContent = actDesc;
            sel.appendChild(opt);
          });

          itemBox.append(lblRow, sel);
          gCol.appendChild(itemBox);
        });

        gBox.appendChild(gCol);
        gestureGroupsContainer.appendChild(gBox);
      });

      const touchFooter = mk('div', 'space-y-3 pt-2 border-t border-line');
      const saveTouchBtn = mkBtn({
        cls: 'btn btn-p w-full min-h-[46px] text-sm font-semibold',
        icon: 'check',
        icCls: 'w-4 h-4',
        label: 'Save',
        onClick: saveDisplayConfigLive
      });
      const touchMsg = Object.assign(mk('div', 'text-xs font-medium min-h-[16px] text-emerald-400 text-center'), { id: 'disp-save-msg-touch' });

      const subActions = mk('div', 'space-y-2');
      const resetBtn = mkBtn({
        cls: 'btn text-xs min-h-[40px] text-zinc-300 hover:text-white w-full justify-center',
        icon: 'rotate-ccw',
        icCls: 'w-3.5 h-3.5',
        label: 'Reset to Preset Defaults',
        onClick: () => {
          const curProfile = displayCfg.display_touch_profile || 'studio';
          applyTouchPreset(curProfile in TOUCH_PRESETS ? curProfile : 'studio');
          showToast('Reset gestures to default preset.');
        }
      });
      const previewLinkBtn = mkBtn({
        cls: 'btn text-xs min-h-[40px] text-cyan-300 hover:text-white border-cyan-500/30 w-full justify-center',
        icon: 'crosshair',
        icCls: 'w-3.5 h-3.5 text-cyan-400',
        label: 'Open Wireframe Tester',
        onClick: () => openGestureWireframeTest()
      });
      subActions.append(resetBtn, previewLinkBtn);
      touchFooter.append(saveTouchBtn, touchMsg, subActions);

      touchCard.append(tHdr, presetNoteBox, gestureGroupsContainer, touchFooter);
      subTouch.appendChild(touchCard);
    }

    // --- 4. SUB-PAGE 3: VISUAL THEMES & NAVIGATION LAYOUTS (#sub-display-visuals) ---
    const subVisuals = $('sub-display-visuals');
    if (subVisuals) {
      subVisuals.innerHTML = '';
      const visCard = mk('div', 'card p-4 space-y-4');
      const vHdr = mk('div', 'flex items-start justify-between gap-2 flex-wrap');
      const vHdrTxt = mk('div');
      const vH3 = mk('h3', 'text-sm font-bold text-white flex items-center gap-1.5');
      vH3.innerHTML = '<i data-lucide="palette" class="w-4 h-4 text-fuchsia-400"></i>Theme';
      vHdrTxt.append(
        vH3,
        mk('p', 'text-xs text-zinc-400 mt-0.5', 'Customize playback style, color palette, and navigation bar.')
      );
      const vPrevBtn = mkBtn({
        cls: 'btn btn-sm min-h-[36px] text-zinc-300 hover:text-white shrink-0',
        icon: 'monitor',
        icCls: 'w-3.5 h-3.5 text-emerald-400',
        label: 'Preview Screen',
        onClick: () => openSettingsSub('display-preview')
      });
      vHdr.append(vHdrTxt, vPrevBtn);

      const visForm = mk('div', 'space-y-3.5');
      mountFormFields(visForm, [
        {
          type: 'select',
          id: 'cfg-disp-style',
          label: 'Visual Style',
          options: VISUAL_STYLES,
          value: displayCfg.display_visual_style || 'album_art',
          onChange: onDisplaySettingInput
        },
        {
          type: 'select',
          id: 'cfg-disp-theme',
          label: 'Color Theme',
          options: THEMES_OPTIONS,
          value: displayCfg.display_theme || 'emerald',
          onChange: onDisplaySettingInput
        }
      ]);

      // Quick Color Theme Swatch Strip
      const swatchRow = mk('div', 'grid grid-cols-5 gap-2 pt-0.5');
      Object.values(CORE2_THEMES).forEach(th => {
        const sw = mk('button', 'p-2 rounded-xl border border-line bg-canvas hover:border-zinc-500 flex flex-col items-center gap-1.5 transition-colors min-h-[54px]');
        sw.type = 'button';
        sw.id = 'btn-theme-swatch-' + th.id;
        sw.onclick = () => {
          if ($('cfg-disp-theme')) $('cfg-disp-theme').value = th.id;
          onDisplaySettingInput();
        };
        const dot = mk('span', 'w-4 h-4 rounded-full border border-white/25 shrink-0');
        dot.style.backgroundColor = th.accent;
        const lbl = mk('span', 'text-[10px] font-semibold text-zinc-300 truncate max-w-full', th.id === 'cyberpunk' ? 'Neon' : th.label.split(' ')[0]);
        sw.append(dot, lbl);
        swatchRow.appendChild(sw);
      });
      visForm.appendChild(swatchRow);

      const navForm = mk('div', 'space-y-3.5 pt-1');
      mountFormFields(navForm, [
        {
          type: 'select',
          id: 'cfg-disp-nav',
          label: 'Navigation Bar Layout',
          options: NAV_LAYOUTS,
          value: displayCfg.display_nav_layout || (displayCfg.display_touch_mode === 'buttons' ? 'buttons_only' : 'bottom'),
          onChange: onDisplaySettingInput
        }
      ]);

      const saveVisBtn = mkBtn({
        cls: 'btn btn-p w-full min-h-[46px] text-sm',
        icon: 'check',
        icCls: 'w-4 h-4',
        label: 'Save',
        onClick: saveDisplayConfigLive
      });
      const visMsg = Object.assign(mk('div', 'text-xs font-medium min-h-[16px] text-emerald-400 text-center'), { id: 'disp-save-msg-visuals' });

      visCard.append(vHdr, visForm, navForm, saveVisBtn, visMsg);
      subVisuals.appendChild(visCard);
    }

    // --- 5. SUB-PAGE 4: HARDWARE & SCREEN SETTINGS (#sub-display-hardware) ---
    const subHardware = $('sub-display-hardware');
    if (subHardware) {
      subHardware.innerHTML = '';
      const hwCard = mk('div', 'card p-4 space-y-4');
      const hwHdr = mk('div');
      const hwH3 = mk('h3', 'text-sm font-bold text-white flex items-center gap-1.5');
      hwH3.innerHTML = '<i data-lucide="sliders" class="w-4 h-4 text-amber-400"></i>Screen Settings';
      hwHdr.append(
        hwH3,
        mk('p', 'text-xs text-zinc-400 mt-0.5', 'Configure brightness, sleep timeout, orientation, and standby.')
      );

      const hwForm = mk('div', 'space-y-3.5');
      mountFormFields(hwForm, [
        {
          type: 'range',
          id: 'cfg-disp-bright',
          valId: 'cfg-disp-bright-val',
          label: 'Screen Brightness',
          min: 10,
          max: 100,
          step: 10,
          value: displayCfg.display_brightness || 80,
          ariaLabel: 'Screen brightness percentage',
          onInput: onDisplaySettingInput
        },
        {
          type: 'grid',
          cols: 2,
          fields: [
            {
              type: 'select',
              id: 'cfg-disp-timeout',
              label: 'Auto-Dim Sleep',
              cls: 'inp text-xs min-h-[44px]',
              value: String(displayCfg.display_timeout_sec || 60),
              onChange: onDisplaySettingInput,
              options: [['0', 'Never'], ['30', '30 seconds'], ['60', '1 minute'], ['300', '5 minutes']]
            },
            {
              type: 'select',
              id: 'cfg-disp-rot',
              label: 'Orientation',
              cls: 'inp text-xs min-h-[44px]',
              value: String(displayCfg.display_rotation || 0),
              onChange: onDisplaySettingInput,
              options: [['0', 'Normal (0°)'], ['180', 'Flipped (180°)']]
            }
          ]
        },
        {
          type: 'checkboxRow',
          id: 'cfg-disp-cover',
          label: 'Show cover artwork on screen',
          checked: displayCfg.display_show_cover !== undefined ? !!displayCfg.display_show_cover : true,
          onChange: onDisplaySettingInput
        },
        {
          type: 'checkboxRow',
          id: 'cfg-disp-standby',
          label: 'Show clock standby screen when paused',
          checked: displayCfg.display_clock_standby !== undefined ? !!displayCfg.display_clock_standby : true,
          borderTop: true,
          onChange: onDisplaySettingInput
        }
      ]);

      const saveHwBtn = mkBtn({
        cls: 'btn btn-p w-full min-h-[46px] text-sm',
        icon: 'check',
        icCls: 'w-4 h-4',
        label: 'Save',
        onClick: saveDisplayConfigLive
      });
      const hwMsg = Object.assign(mk('div', 'text-xs font-medium min-h-[16px] text-emerald-400 text-center'), { id: 'disp-save-msg-hardware' });

      hwCard.append(hwHdr, hwForm, saveHwBtn, hwMsg);
      subHardware.appendChild(hwCard);
    }

    initViewportGestureEngine();
    applyDisplayConfigToUi(displayCfg);
    [root, subPreview, subTouch, subVisuals, subHardware].forEach(el => { if (el) refreshIcons(el); });
    startVuSimulation();
  }

  function updateVuNeedlesInPlace(theme, isPlaying) {
    const chs = [
      ['l', isPlaying ? vuLeftAngle : -40, isPlaying && vuPeakLeft],
      ['r', isPlaying ? vuRightAngle : -40, isPlaying && vuPeakRight]
    ];
    for (const [k, ang, peak] of chs) {
      const g = $('c2-vu-g-' + k), ln = $('c2-vu-l-' + k), p = $('c2-vu-p-' + k);
      if (g) g.setAttribute('transform', 'rotate(' + ang + ' 60 58)');
      if (ln) ln.setAttribute('stroke', ang > 5 ? '#ef4444' : theme.accent);
      if (p) p.className = 'w-2 h-2 rounded-full ' + (peak ? 'bg-red-500 shadow-[0_0_8px_#ef4444]' : 'bg-zinc-800');
    }
  }

  // --- Dynamic Visual Renderers ---
  function renderVisualHostContent(theme, style, data, isPlaying) {
    const host = $('c2-visual-host');
    if (!host) return;

    const isSpoken = activeMediaType === 'audiobook' || activeMediaType === 'podcast';
    const isRadio = activeMediaType === 'radio';
    const title = ($('np-title') && $('np-title').textContent) || data.track || '--';
    const subText = ($('np-subtitle') && !$('np-subtitle').classList.contains('hidden') && $('np-subtitle').textContent)
      || (isRadio ? 'Live Radio' : (data.folder || '/'));

    if (style === 'cassette') {
      const key = ['cassette', theme.id, isPlaying ? 1 : 0, title, subText].join('|');
      if (lastVisualStageKey === key && host.firstElementChild) return;
      lastVisualStageKey = key;
      host.innerHTML = '';

      const cBox = mk('div', 'w-full h-full flex flex-col items-center justify-center p-1 relative');
      const tape = mk('div', 'w-[94%] max-w-[270px] aspect-[16/10] rounded-xl border border-zinc-700/80 shadow-lg relative p-1.5 flex flex-col justify-between overflow-hidden');
      tape.style.backgroundColor = theme.card;
      tape.style.borderColor = theme.border;

      const tHdr = mk('div', 'h-4 px-2 rounded-t flex items-center justify-between text-[8px] font-mono font-bold tracking-wider');
      tHdr.style.backgroundColor = theme.btnBg;
      tHdr.style.color = theme.accent;
      tHdr.append(
        mk('span', '', 'ATOM C-90 HI-FI'),
        mk('span', 'px-1 rounded bg-black/40 text-white', 'SIDE A'),
        mk('span', '', 'NR-B [STEREO]')
      );

      const winWrap = mk('div', 'h-[48px] mx-1 my-0.5 rounded-lg border border-black/60 bg-black/70 flex items-center justify-around px-3 relative overflow-hidden');
      const makeReel = () => {
        const r = mk('div', 'w-9 h-9 rounded-full border-2 border-zinc-400/70 flex items-center justify-center relative bg-zinc-900 shadow-inner' + (isPlaying ? ' animate-spin' : ''));
        r.style.animationDuration = '2.4s';
        r.innerHTML = CASSETTE_REEL_SVG;
        return r;
      };
      const bridge = mk('div', 'flex flex-col items-center justify-center gap-0.5');
      bridge.append(
        mk('span', 'font-mono text-[9px] font-bold text-amber-300 px-1.5 py-0.5 rounded bg-black border border-zinc-800 tabular-nums', isPlaying ? '03:42' : '00:00'),
        mk('div', 'w-6 h-1 rounded-full bg-zinc-500')
      );
      winWrap.append(makeReel(), bridge, makeReel());

      const tLbl = mk('div', 'p-1.5 rounded-b bg-[#e8e4da] text-zinc-900 border-t border-zinc-400/60 leading-tight');
      tLbl.append(
        mk('div', 'font-mono text-[11px] font-bold truncate text-center tracking-tight', title),
        mk('div', 'font-mono text-[9px] text-zinc-600 truncate text-center', subText)
      );

      tape.append(tHdr, winWrap, tLbl);
      cBox.appendChild(tape);
      host.appendChild(cBox);

    } else if (style === 'vu_meter') {
      const key = ['vu_meter', theme.id, title, subText].join('|');
      if (lastVisualStageKey === key && $('c2-vu-g-l')) {
        updateVuNeedlesInPlace(theme, isPlaying);
        return;
      }
      lastVisualStageKey = key;
      host.innerHTML = '';

      const vuBox = mk('div', 'w-full h-full flex flex-col justify-between p-1');
      const metersRow = mk('div', 'grid grid-cols-2 gap-2 flex-1 items-center');

      const makeMeter = (chKey, chLabel, needleAngle, peakLit) => {
        const m = mk('div', 'h-[86px] rounded-xl border p-1 flex flex-col justify-between relative overflow-hidden shadow-inner');
        m.style.backgroundColor = theme.card;
        m.style.borderColor = theme.border;

        const mHead = mk('div', 'flex items-center justify-between px-1 text-[8px] font-mono font-bold tracking-wider');
        mHead.style.color = theme.textMuted;
        const peakDot = Object.assign(mk('span', 'w-2 h-2 rounded-full ' + (peakLit ? 'bg-red-500 shadow-[0_0_8px_#ef4444]' : 'bg-zinc-800')), { id: 'c2-vu-p-' + chKey });
        mHead.append(mk('span', '', chLabel), peakDot);

        const scaleWrap = mk('div', 'relative flex-1 flex items-end justify-center overflow-hidden');
        scaleWrap.innerHTML = `
          <svg viewBox="0 0 120 60" class="w-full h-full select-none">
            <path d="M 15 50 A 55 55 0 0 1 105 50" fill="none" stroke="${theme.border}" stroke-width="2"/>
            <path d="M 85 50 A 55 55 0 0 1 105 50" fill="none" stroke="#ef4444" stroke-width="2.5"/>
            <text x="14" y="44" font-size="7" fill="${theme.textMuted}" font-family="monospace">-20</text>
            <text x="35" y="26" font-size="7" fill="${theme.textMuted}" font-family="monospace">-10</text>
            <text x="60" y="20" font-size="7" fill="${theme.textMuted}" font-family="monospace">-3</text>
            <text x="84" y="26" font-size="7" fill="#ef4444" font-family="monospace">0</text>
            <text x="102" y="44" font-size="7" fill="#ef4444" font-family="monospace">+3</text>
            <text x="56" y="52" font-size="8" font-weight="bold" fill="${theme.accent}" font-family="monospace">VU</text>
            <g id="c2-vu-g-${chKey}" transform="rotate(${needleAngle} 60 58)">
              <line id="c2-vu-l-${chKey}" x1="60" y1="58" x2="60" y2="12" stroke="${needleAngle > 5 ? '#ef4444' : theme.accent}" stroke-width="1.8" stroke-linecap="round"/>
              <circle cx="60" cy="58" r="4.5" fill="#3f3f46"/>
            </g>
          </svg>
        `;

        m.append(mHead, scaleWrap);
        return m;
      };

      metersRow.append(
        makeMeter('l', 'CH 1 · LEFT', isPlaying ? vuLeftAngle : -40, isPlaying && vuPeakLeft),
        makeMeter('r', 'CH 2 · RIGHT', isPlaying ? vuRightAngle : -40, isPlaying && vuPeakRight)
      );

      const vuFoot = mk('div', 'text-center pt-1 min-w-0 leading-tight');
      vuFoot.append(
        mk('div', 'text-xs font-bold truncate text-white', title),
        mk('div', 'text-[10px] truncate', subText)
      );
      vuFoot.lastChild.style.color = theme.textMuted;

      vuBox.append(metersRow, vuFoot);
      host.appendChild(vuBox);

    } else if (style === 'large_clock') {
      const now = new Date();
      const timeStr = data.time || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const secStr = ':' + String(now.getSeconds()).padStart(2, '0');
      const dStr = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
      const key = 'large_clock|' + theme.id;

      if (lastVisualStageKey === key && $('c2-clk-time')) {
        $('c2-clk-time').textContent = timeStr;
        if ($('c2-clk-sec')) $('c2-clk-sec').textContent = secStr;
        if ($('c2-clk-date')) $('c2-clk-date').textContent = dStr;
        if ($('c2-clk-title')) $('c2-clk-title').textContent = title;
        if ($('c2-clk-sub')) $('c2-clk-sub').textContent = subText;
        if ($('c2-clk-state')) {
          $('c2-clk-state').textContent = isPlaying ? 'PLAYING' : 'PAUSED';
          $('c2-clk-state').style.color = isPlaying ? theme.accent : theme.textMuted;
        }
        return;
      }
      lastVisualStageKey = key;
      host.innerHTML = '';

      const clkBox = mk('div', 'w-full h-full flex flex-col items-center justify-center p-2 text-center gap-1.5');
      const clkRow = mk('div', 'flex items-baseline justify-center font-mono font-bold tracking-tight');
      clkRow.append(
        Object.assign(mk('span', 'text-4xl text-white tabular-nums', timeStr), { id: 'c2-clk-time' }),
        Object.assign(mk('span', 'text-lg text-zinc-400 tabular-nums ml-1', secStr), { id: 'c2-clk-sec' })
      );

      const dateEl = Object.assign(mk('div', 'text-[11px] font-semibold tracking-wider uppercase', dStr), { id: 'c2-clk-date' });
      dateEl.style.color = theme.accent;

      const trackCard = mk('div', 'w-full max-w-[260px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left mt-1');
      trackCard.style.backgroundColor = theme.card;
      trackCard.style.borderColor = theme.border;

      const tcLeft = mk('div', 'min-w-0');
      tcLeft.append(
        Object.assign(mk('div', 'text-xs font-bold text-white truncate', title), { id: 'c2-clk-title' }),
        Object.assign(mk('div', 'text-[10px] truncate text-zinc-400', subText), { id: 'c2-clk-sub' })
      );
      const tcRight = Object.assign(mk('span', 'text-[10px] font-mono font-bold shrink-0', isPlaying ? 'PLAYING' : 'PAUSED'), { id: 'c2-clk-state' });
      tcRight.style.color = isPlaying ? theme.accent : theme.textMuted;
      trackCard.append(tcLeft, tcRight);

      clkBox.append(clkRow, dateEl, trackCard);
      host.appendChild(clkBox);

    } else {
      const spkCov = getActiveSpeakerCoverInfo();
      const showCover = displayCfg.display_show_cover !== false;
      const showProg = isSpoken && activeDurSec > 0;
      const key = ['album_art', theme.id, title, subText, showCover ? 1 : 0, spkCov.url || '', spkCov.folderKey || ''].join('|');

      if (lastVisualStageKey === key && $('c2-prog-wrap')) {
        show('c2-prog-wrap', showProg);
        if (showProg && $('c2-prog-fill')) $('c2-prog-fill').style.width = Math.min(100, Math.round((activePosSec / activeDurSec) * 100)) + '%';
        return;
      }
      lastVisualStageKey = key;
      host.innerHTML = '';

      const covWrap = Object.assign(mk('div', 'w-[44%] max-w-[114px] aspect-square rounded-xl relative overflow-hidden shrink-0 shadow-lg border'), { id: 'c2-cover-wrap' });
      covWrap.style.backgroundColor = theme.card;
      covWrap.style.borderColor = theme.border;

      const covImg = Object.assign(document.createElement('img'), { id: 'c2-cover-img', alt: 'Screen cover art', referrerPolicy: 'no-referrer', className: 'hidden w-full h-full object-cover cover-img-transition' });
      const covFb = Object.assign(mk('div', 'w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950'), { id: 'c2-cover-fb' });
      covFb.style.color = theme.accent;
      covFb.appendChild(ic('music', 'w-8 h-8'));
      covWrap.append(covImg, covFb);

      const progWrap = Object.assign(mk('div', 'hidden w-[82%] h-1 rounded-full bg-zinc-800 overflow-hidden shrink-0 my-0.5'), { id: 'c2-prog-wrap' });
      const progFill = Object.assign(mk('div', 'h-full transition-all duration-300'), { id: 'c2-prog-fill' });
      progFill.style.backgroundColor = theme.accent;
      progFill.style.width = '0%';
      progWrap.appendChild(progFill);

      const titleBox = mk('div', 'w-full text-center min-w-0 leading-tight px-2');
      const t1 = Object.assign(mk('div', 'text-xs font-bold text-white truncate', title), { id: 'c2-title' });
      const t2 = Object.assign(mk('div', 'text-[10px] truncate mt-0.5', subText), { id: 'c2-sub' });
      t2.style.color = theme.textMuted;
      titleBox.append(t1, t2);

      host.append(covWrap, progWrap, titleBox);
      show(covWrap, showCover);
      applyCoverSlot(covImg, covFb, showCover ? spkCov.url : '', spkCov.folderKey, null, showCover ? spkCov.autoUrl : '');
      show(progWrap, showProg);
      if (showProg) progFill.style.width = Math.min(100, Math.round((activePosSec / activeDurSec) * 100)) + '%';
      refreshIcons(host);
    }
  }

  // --- Dynamic Navigation Touch Bar Renderers ---
  function renderNavigationControls(theme, layout, isPlaying) {
    const bottomBar = $('c2-touch-bar');
    const sideLeft = $('c2-side-left');
    const sideRight = $('c2-side-right');
    if (!bottomBar || !sideLeft || !sideRight) return;

    const isSpoken = activeMediaType === 'audiobook' || activeMediaType === 'podcast';
    const navKey = [theme.id, layout, isPlaying ? 1 : 0, isSpoken ? 1 : 0].join('|');
    if (navKey === lastNavKey) return;
    lastNavKey = navKey;

    bottomBar.innerHTML = '';
    sideLeft.innerHTML = '';
    sideRight.innerHTML = '';

    const activeBar = layout === 'side_right' ? sideRight : (layout === 'side_left' ? sideLeft : (layout === 'buttons_only' ? null : bottomBar));
    show(bottomBar, activeBar === bottomBar);
    show(sideLeft, activeBar === sideLeft);
    show(sideRight, activeBar === sideRight);
    if (!activeBar) return;

    const sizeCls = activeBar === bottomBar ? ' h-full' : ' w-full h-[34px]';
    activeBar.style.borderColor = theme.border;
    activeBar.style.backgroundColor = theme.topBar;
    CORE2_TOUCH_ACTIONS.forEach(b => {
      let iconName = b.icon;
      if (b.id === 'c2-play') iconName = isPlaying ? 'pause' : 'play';
      else if (b.id === 'c2-prev' && isSpoken) iconName = 'rotate-ccw';
      else if (b.id === 'c2-next' && isSpoken) iconName = 'rotate-cw';

      const btn = mk('button', 'rounded-lg flex items-center justify-center transition-all active:scale-95 ' +
        (b.primary ? theme.primaryBtn : 'text-zinc-200 hover:text-white') + sizeCls);
      btn.type = 'button';
      btn.id = b.id;
      btn.setAttribute('aria-label', b.label);
      btn.onclick = (e) => { e.stopPropagation(); b.action(); };
      if (!b.primary) btn.style.backgroundColor = theme.btnBg;
      btn.appendChild(ic(iconName, b.icCls || 'w-3.5 h-3.5'));
      activeBar.appendChild(btn);
    });
    refreshIcons(activeBar);
  }

  // --- Live VU Needle Oscillation Timer (In-Place SVG Transforms) ---
  function startVuSimulation() {
    if (vuTimer) clearInterval(vuTimer);
    vuTimer = setInterval(() => {
      if (document.hidden || !DISPLAY_SUBPAGES.has(activeSettingsPage)) return;
      if (displayCfg.display_visual_style !== 'vu_meter') return;
      const d = lastStatusSnap || STATUS_DEFAULTS;
      if (!d.playing && !previewShowcaseActive) return;

      const now = Date.now();
      vuLeftAngle = Math.max(-42, Math.min(18, -28 + Math.sin(now / 190) * 18 + Math.random() * 8));
      vuRightAngle = Math.max(-42, Math.min(18, -30 + Math.cos(now / 210) * 17 + Math.random() * 8));
      vuPeakLeft = vuLeftAngle > 2;
      vuPeakRight = vuRightAngle > 2;

      const theme = CORE2_THEMES[displayCfg.display_theme] || CORE2_THEMES.emerald;
      if ($('c2-vu-g-l')) updateVuNeedlesInPlace(theme, true);
      else renderVisualHostContent(theme, 'vu_meter', d, true);
    }, 120);
  }

  function stopVuSimulation() {
    if (vuTimer) { clearInterval(vuTimer); vuTimer = null; }
  }

  function getViewportPointerPos(vp, e) {
    const rect = vp.getBoundingClientRect();
    let relX = (e.clientX - rect.left) / (rect.width || 1);
    let relY = (e.clientY - rect.top) / (rect.height || 1);
    if (displayCfg.display_rotation === 180) { relX = 1 - relX; relY = 1 - relY; }
    relX = Math.max(0, Math.min(1, relX));
    relY = Math.max(0, Math.min(1, relY));
    const zone = relY <= 0.24 ? 'top' : (relY >= 0.74 ? 'bottom' : 'center');
    const hitZone = zone !== 'center' ? zone : (relX < 0.333 ? 'left' : (relX > 0.666 ? 'right' : 'center'));
    return { rect, relX, relY, zone, hitZone, pixelX: Math.round(relX * 320), pixelY: Math.round(relY * 240) };
  }

  // --- Interactive Gesture Recognizer on 320x240 Viewport ---
  function initViewportGestureEngine() {
    const vp = $('c2-viewport');
    if (!vp) return;

    vp.onpointerdown = (e) => {
      if (e.target.closest('#c2-topbar, #c2-side-left, #c2-side-right, #c2-browse-view')) return;
      if (displayCfg.display_nav_layout === 'bottom' && e.target.closest('#c2-touch-bar button')) return;

      isPointerDown = true;
      try { vp.setPointerCapture(e.pointerId); } catch (_) {}

      const p = getViewportPointerPos(vp, e);
      pointerStart = { x: e.clientX, y: e.clientY, relX: p.relX, relY: p.relY, time: Date.now(), zone: p.zone };

      spawnTouchRipple(vp, e.clientX - p.rect.left, e.clientY - p.rect.top);
      highlightWireframeZone(p.hitZone);
      updateWireframeTelemetry(p.pixelX, p.pixelY, p.hitZone.toUpperCase(), 0);

      const map = displayCfg.display_touch_map || TOUCH_DEFAULT_MAP;
      if (p.zone === 'bottom' && (map.swipe_bottom === 'seek_scrub' || map.swipe_bottom === 'vol_scrub')) {
        isScrubbingActive = true;
        scrubKind = map.swipe_bottom === 'vol_scrub' ? 'vol' : 'seek';
        currentScrubPct = Math.round(p.relX * 100);
        updateScrubHud(scrubKind, currentScrubPct);
      }
    };

    vp.onpointermove = (e) => {
      if (!isPointerDown || !pointerStart) return;
      const p = getViewportPointerPos(vp, e);
      highlightWireframeZone(p.hitZone);
      updateWireframeTelemetry(p.pixelX, p.pixelY, p.hitZone.toUpperCase(), Math.max(1, Math.round(Date.now() - pointerStart.time)));

      if (isScrubbingActive) {
        currentScrubPct = Math.round(p.relX * 100);
        updateScrubHud(scrubKind, currentScrubPct);
      }
    };

    const handlePointerEnd = (e) => {
      if (!isPointerDown || !pointerStart) return;
      isPointerDown = false;
      setTimeout(clearWireframeHighlight, 280);
      const start = pointerStart;
      pointerStart = null;

      let dx = e.clientX - start.x;
      let dy = e.clientY - start.y;
      if (displayCfg.display_rotation === 180) {
        dx = -dx;
        dy = -dy;
      }

      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const dist = Math.hypot(dx, dy);
      const map = displayCfg.display_touch_map || TOUCH_DEFAULT_MAP;

      if (isScrubbingActive) {
        isScrubbingActive = false;
        hideScrubHud();
        executeCore2Action(map.swipe_bottom, { scrubPct: currentScrubPct, gesture: 'Bottom Scrub (' + currentScrubPct + '%)' });
        return;
      }

      // 1. Taps (small displacement < 18px)
      if (dist < 18) {
        if (start.zone === 'top') {
          const dir = start.relX < 0.5 ? -1 : 1;
          executeCore2Action(map.swipe_top, { dir, gesture: 'Top Tap' });
        } else if (start.zone === 'bottom') {
          executeCore2Action(map.swipe_bottom, { scrubPct: Math.round(start.relX * 100), gesture: 'Bottom Tap' });
        } else {
          // Center Area Tap Thirds
          if (start.relX < 0.333) {
            executeCore2Action(map.tap_left, { gesture: 'Tap Left Third' });
          } else if (start.relX > 0.666) {
            executeCore2Action(map.tap_right, { gesture: 'Tap Right Third' });
          } else {
            executeCore2Action(map.tap_center, { gesture: 'Tap Center Third' });
          }
        }
        return;
      }

      // 2. Directional Swipes
      if (absX >= 26 && absX >= absY) {
        // Horizontal Swipes
        const dir = dx > 0 ? 1 : -1;
        const dirLabel = dx > 0 ? 'Right ➔' : 'Left ⬅';
        if (start.zone === 'top') {
          executeCore2Action(map.swipe_top, { dir, gesture: 'Top Swipe ' + dirLabel });
        } else if (start.zone === 'bottom') {
          executeCore2Action(map.swipe_bottom, { dir, scrubPct: Math.round(start.relX * 100), gesture: 'Bottom Swipe ' + dirLabel });
        } else {
          // Middle Horizontal Swipes
          if (dx > 0) executeCore2Action(map.tap_right, { gesture: 'Swipe Right' });
          else executeCore2Action(map.tap_left, { gesture: 'Swipe Left' });
        }
      } else if (absY >= 26) {
        // Vertical Swipes
        if (dy < 0) {
          executeCore2Action(map.swipe_up, { gesture: 'Swipe Up ⬆' });
        } else {
          executeCore2Action(map.swipe_down, { gesture: 'Swipe Down ⬇' });
        }
      }
    };

    vp.onpointerup = handlePointerEnd;
    vp.onpointercancel = handlePointerEnd;
  }

  // --- Visual Ripple & On-Screen HUD Indicators ---
  function spawnTouchRipple(parent, x, y) {
    if (!parent) return;
    const r = document.createElement('span');
    r.className = 'pointer-events-none absolute w-8 h-8 -ml-4 -mt-4 rounded-full bg-emerald-400/40 z-30 transition-all duration-300 ease-out transform scale-50 opacity-100';
    r.style.left = x + 'px';
    r.style.top = y + 'px';
    parent.appendChild(r);
    requestAnimationFrame(() => {
      r.style.transform = 'scale(2.4)';
      r.style.opacity = '0';
    });
    setTimeout(() => { if (r.parentNode) r.remove(); }, 320);
  }

  function showScreenHud(iconName, text) {
    const toast = $('c2-hud-toast');
    const txt = $('c2-hud-text');
    const ico = $('c2-hud-icon');
    if (!toast || !txt) return;

    if (hudToastTimer) { clearTimeout(hudToastTimer); hudToastTimer = null; }

    txt.textContent = text || '';
    if (ico && iconName) {
      const fresh = ic(iconName, 'w-3.5 h-3.5 text-emerald-400');
      fresh.id = 'c2-hud-icon';
      ico.replaceWith(fresh);
      refreshIcons(toast);
    }
    toast.classList.remove('opacity-0');
    toast.classList.add('opacity-100');

    hudToastTimer = setTimeout(() => {
      toast.classList.remove('opacity-100');
      toast.classList.add('opacity-0');
    }, 1400);
  }

  function updateScrubHud(kind, pct) {
    const over = $('c2-scrub-overlay');
    const lbl = $('c2-scrub-label');
    const val = $('c2-scrub-val');
    const fill = $('c2-scrub-fill');
    if (!over || !lbl || !val || !fill) return;

    over.classList.remove('opacity-0');
    over.classList.add('opacity-100');

    const cleanPct = Math.max(0, Math.min(100, pct));
    fill.style.width = cleanPct + '%';

    if (kind === 'vol') {
      lbl.textContent = 'Volume Slider';
      val.textContent = cleanPct + '%';
    } else {
      const totalDur = activeDurSec > 0 ? activeDurSec : 240;
      const targetSec = Math.round((cleanPct / 100) * totalDur);
      lbl.textContent = 'Track Timeline Scrub';
      val.textContent = fmtSec(targetSec) + ' / ' + fmtSec(totalDur) + ' (' + cleanPct + '%)';
    }
  }

  function hideScrubHud() {
    const over = $('c2-scrub-overlay');
    if (!over) return;
    over.classList.remove('opacity-100');
    over.classList.add('opacity-0');
  }

  function updateLastGestureTelemetry(gesture, action) {
    const readout = $('c2-last-gesture-readout');
    const dot = $('c2-touch-dot');
    if (!readout) return;

    const actionLabel = ACTION_SHORT_LABELS[action] || action;
    readout.textContent = gesture + ' ➔ ' + actionLabel + (action === 'none' ? ' (Disabled)' : '');

    if (dot) {
      dot.className = 'w-2 h-2 rounded-full bg-cyan-400 shrink-0';
      setTimeout(() => { if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0'; }, 300);
    }
  }

  const SIMPLE_CORE2_ACTIONS = {
    seek_back_15: ['rotate-ccw', 'Jump Back 15s', () => seekMain(-15)],
    seek_fwd_30: ['rotate-cw', 'Jump Forward 30s', () => seekMain(30)],
    prev: ['skip-back', 'Previous Track', () => handleMainPrev()],
    next: ['skip-forward', 'Next Track', () => handleMainNext()],
    folder_next: ['folder', 'Next Folder', () => cmd('/folder_next')],
    folder_prev: ['folder', 'Previous Folder', () => cmd('/folder_prev')],
    shuffle: ['shuffle', 'Shuffle', () => cmd('/shuffle')],
    loop: ['repeat', 'Repeat Loop', () => cmd('/loop')]
  };

  // --- Master Action Dispatcher for Core2 Touches & Buttons ---
  function executeCore2Action(actionId, ctx) {
    const action = actionId || 'none';
    const gesture = (ctx && ctx.gesture) || 'Touch Action';
    const isLive = isLiveTestingEnabled();

    updateLastGestureTelemetry(gesture, action);

    if (action === 'none') {
      showScreenHud('slash', 'Action Disabled');
      return;
    }

    const simple = SIMPLE_CORE2_ACTIONS[action];
    if (simple) {
      if (isLive) simple[2]();
      showScreenHud(simple[0], simple[1]);
      return;
    }

    const shortLabel = ACTION_SHORT_LABELS[action] || action;

    switch (action) {
      case 'cycle_visual': {
        const styles = ['album_art', 'cassette', 'vu_meter', 'large_clock'];
        const dir = (ctx && ctx.dir === -1) ? -1 : 1;
        const nextStyle = styles[(Math.max(0, styles.indexOf(displayCfg.display_visual_style)) + dir + styles.length) % styles.length];
        displayCfg.display_visual_style = nextStyle;
        if ($('cfg-disp-style')) $('cfg-disp-style').value = nextStyle;
        previewShowcaseActive = true;
        renderCore2Preview();
        showScreenHud('sparkles', (VISUAL_STYLES.find(s => s[0] === nextStyle) || [])[1] || nextStyle);
        break;
      }
      case 'cycle_theme': {
        const themes = ['emerald', 'cyan', 'amber', 'mono', 'cyberpunk'];
        const dir = (ctx && ctx.dir === -1) ? -1 : 1;
        const nextTheme = themes[(Math.max(0, themes.indexOf(displayCfg.display_theme)) + dir + themes.length) % themes.length];
        displayCfg.display_theme = nextTheme;
        if ($('cfg-disp-theme')) $('cfg-disp-theme').value = nextTheme;
        renderCore2Preview();
        showScreenHud('palette', (CORE2_THEMES[nextTheme] || {}).label || nextTheme);
        break;
      }
      case 'seek_scrub': {
        const pct = (ctx && typeof ctx.scrubPct === 'number') ? ctx.scrubPct : 50;
        const totalDur = activeDurSec > 0 ? activeDurSec : 240;
        const targetSec = Math.round((pct / 100) * totalDur);
        if (isLive && activeDurSec > 0) {
          if (window.seekMainTo) window.seekMainTo(targetSec);
          else if (window.seekMain) seekMain(targetSec - activePosSec);
        } else {
          activePosSec = targetSec;
          renderCore2Preview();
        }
        showScreenHud('fast-forward', 'Seek: ' + fmtSec(targetSec) + ' (' + pct + '%)');
        break;
      }
      case 'vol_scrub': {
        const pct = (ctx && typeof ctx.scrubPct === 'number') ? ctx.scrubPct : 80;
        if (isLive) {
          if (window.setVolumeImmediate) window.setVolumeImmediate(pct);
          else cmd('/vol?v=' + pct);
        } else {
          if (lastStatusSnap) lastStatusSnap.vol = pct;
          renderCore2Preview();
        }
        showScreenHud('volume-2', 'Volume ' + pct + '%');
        break;
      }
      case 'prev_or_back':
      case 'next_or_fwd': {
        const isSpoken = activeMediaType === 'audiobook' || activeMediaType === 'podcast';
        const resolved = action === 'prev_or_back' ? (isSpoken ? 'seek_back_15' : 'prev') : (isSpoken ? 'seek_fwd_30' : 'next');
        const entry = SIMPLE_CORE2_ACTIONS[resolved];
        if (isLive) entry[2]();
        showScreenHud(entry[0], entry[1]);
        break;
      }
      case 'toggle': {
        if (isLive) cmd('/toggle');
        previewShowcaseActive = !previewShowcaseActive;
        renderCore2Preview();
        showScreenHud(previewShowcaseActive ? 'play' : 'pause', previewShowcaseActive ? 'Playing' : 'Paused');
        break;
      }
      case 'stop': {
        if (isLive) cmd('/stop');
        previewShowcaseActive = false;
        renderCore2Preview();
        showScreenHud('square', 'Stop');
        break;
      }
      case 'vol_up':
      case 'vol_down': {
        const delta = action === 'vol_up' ? 10 : -10;
        if (isLive) stepVolume(delta);
        else {
          if (lastStatusSnap) lastStatusSnap.vol = Math.max(0, Math.min(100, (lastStatusSnap.vol || 80) + delta));
          renderCore2Preview();
        }
        const curV = (lastStatusSnap && lastStatusSnap.vol) || 80;
        showScreenHud(delta > 0 ? 'volume-2' : 'volume-1', 'Volume ' + curV + '% (' + (delta > 0 ? '+10%' : '-10%') + ')');
        break;
      }
      case 'mute': {
        if (isLive) {
          if (window.setVolumeImmediate) window.setVolumeImmediate(0);
          else cmd('/vol?v=0');
        }
        showScreenHud('volume-x', 'Mute Audio');
        break;
      }
      case 'toggle_browse': {
        toggleCore2View();
        showScreenHud('list', core2BrowseOpen ? 'Library Browser' : 'Now Playing');
        break;
      }
      case 'toggle_standby': {
        togglePreviewShowcase();
        showScreenHud('clock', previewShowcaseActive ? 'Active Showcase' : 'Standby Clock');
        break;
      }
      case 'sleep_timer': {
        const curSleep = lastStatusSnap && lastStatusSnap.sleepSec > 0;
        if (isLive) cmd('/sleep?sec=' + (curSleep ? 0 : 900));
        showScreenHud('moon', curSleep ? 'Sleep Timer Off' : 'Sleep 15 Min');
        break;
      }
      default: {
        showScreenHud('zap', shortLabel);
        break;
      }
    }
  }

  function handleCore2Button(btn) {
    const map = displayCfg.display_touch_map || TOUCH_DEFAULT_MAP;
    const key = 'btn_' + String(btn || '').toLowerCase();
    const action = map[key] || (btn === 'A' ? 'prev_or_back' : (btn === 'C' ? 'next_or_fwd' : 'toggle'));
    executeCore2Action(action, { gesture: 'Bezel Button ' + btn });
  }

  function highlightWireframeZone(zoneId) {
    if (!touchZonesVisible) return;
    const zoneMap = {
      top: 'wf-zone-top',
      bottom: 'wf-zone-bottom',
      left: 'wf-zone-left',
      center: 'wf-zone-center',
      right: 'wf-zone-right'
    };
    Object.values(zoneMap).forEach(id => {
      const el = $(id);
      if (el) el.classList.remove('brightness-150', 'ring-2', 'ring-white', 'ring-inset');
    });
    const targetId = zoneMap[zoneId];
    const targetEl = targetId ? $(targetId) : null;
    if (targetEl) {
      targetEl.classList.add('brightness-150', 'ring-2', 'ring-white', 'ring-inset');
    }
  }

  function clearWireframeHighlight() {
    ['wf-zone-top', 'wf-zone-bottom', 'wf-zone-left', 'wf-zone-center', 'wf-zone-right'].forEach(id => {
      const el = $(id);
      if (el) el.classList.remove('brightness-150', 'ring-2', 'ring-white', 'ring-inset');
    });
  }

  function updateWireframeTelemetry(pixelX, pixelY, zoneName, latencyMs) {
    const tel = $('wf-telemetry');
    if (!tel) return;
    tel.textContent = `Hit: ${zoneName} · ${latencyMs}ms response`;
  }

  function toggleTouchZonesOverlay(force) {
    touchZonesVisible = typeof force === 'boolean' ? force : !touchZonesVisible;
    const over = $('c2-touch-zones');
    const lbl = $('c2-test-gestures-lbl');
    const btn = $('c2-test-gestures-btn');
    const wfBtn = $('btn-test-gestures-wireframe');

    if (over) over.classList.toggle('hidden', !touchZonesVisible);
    if (lbl) lbl.textContent = 'Test Gestures';
    if (btn) {
      btn.className = touchZonesVisible
        ? 'btn btn-sm min-h-[36px] px-2.5 shrink-0 text-cyan-200 bg-cyan-500/25 border border-cyan-400 font-bold shadow-[0_0_12px_rgba(6,182,212,0.35)] ring-1 ring-cyan-400/50 flex items-center gap-1.5'
        : 'btn btn-sm min-h-[36px] px-2.5 shrink-0 text-zinc-300 hover:text-white flex items-center gap-1.5 font-semibold';
    }
    if (wfBtn) {
      wfBtn.className = touchZonesVisible
        ? 'px-2.5 py-1.5 min-h-[36px] text-xs font-bold rounded-lg bg-cyan-500/25 border border-cyan-400 text-cyan-200 shadow-sm flex items-center gap-1.5 ring-1 ring-cyan-400/50'
        : 'px-2.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg bg-cyan-500/15 border border-cyan-400/50 text-cyan-300 hover:bg-cyan-500/25 hover:text-white transition-colors flex items-center gap-1.5 shadow-sm';
    }
    const prevToggle = $('btn-preview-wireframe-toggle');
    if (prevToggle) {
      prevToggle.className = touchZonesVisible
        ? 'btn btn-sm min-h-[38px] text-cyan-200 bg-cyan-500/25 border border-cyan-400 font-bold shadow-[0_0_10px_rgba(6,182,212,0.3)] ring-1 ring-cyan-400/50'
        : 'btn btn-sm min-h-[38px] text-cyan-300 bg-cyan-500/15 border border-cyan-400/50 hover:bg-cyan-500/25 font-semibold';
    }

    if (touchZonesVisible) {
      updateTouchZonesLabels();
      showScreenHud('crosshair', 'Wireframe Active');
    }
  }

  function updateTouchZonesLabels() {
    const map = displayCfg.display_touch_map || TOUCH_DEFAULT_MAP;
    const setLbl = (id, act) => {
      const el = $(id);
      if (el) el.textContent = ACTION_SHORT_LABELS[act] || act || 'Off';
    };
    setLbl('zone-top-lbl', map.swipe_top);
    setLbl('zone-left-lbl', map.tap_left);
    setLbl('zone-center-lbl', map.tap_center);
    setLbl('zone-right-lbl', map.tap_right);
    setLbl('zone-bottom-lbl', map.swipe_bottom);

    // Sync Screen Preview & Wireframe Reference Table
    TOUCH_INPUT_DEFS.forEach(d => {
      setLbl('wf-ref-' + d.id, map[d.id] || d.defVal);
    });
  }

  function updateBezelDotLabels() {
    const map = displayCfg.display_touch_map || TOUCH_DEFAULT_MAP;
    const setDot = (id, act) => {
      const el = $(id);
      if (el) el.textContent = ACTION_SHORT_LABELS[act] || act || 'Dot';
    };
    setDot('c2-dot-a', map.btn_a);
    setDot('c2-dot-b', map.btn_b);
    setDot('c2-dot-c', map.btn_c);
  }

  function applyTouchPreset(presetKey) {
    const p = TOUCH_PRESETS[presetKey];
    if (!p) return;

    displayCfg.display_touch_profile = p.id;
    displayCfg.display_touch_map = Object.assign({}, p.map);

    TOUCH_INPUT_DEFS.forEach(d => {
      const sel = $('cfg-touch-' + d.id);
      if (sel) sel.value = displayCfg.display_touch_map[d.id] || d.defVal;
    });

    syncPresetButtonHighlights(p.id);
    if ($('touch-preset-note')) $('touch-preset-note').textContent = p.note;

    updateTouchZonesLabels();
    updateBezelDotLabels();
    updateLastGestureTelemetry('Loaded Preset', p.name);
    renderCore2Preview();
  }

  function onGestureSettingChange(inputId) {
    const map = {};
    TOUCH_INPUT_DEFS.forEach(d => {
      const sel = $('cfg-touch-' + d.id);
      map[d.id] = sel ? sel.value : (displayCfg.display_touch_map[d.id] || d.defVal);
    });
    displayCfg.display_touch_map = map;

    // Detect if current map matches any known preset
    let matchedProfile = 'custom';
    for (const [pKey, pObj] of Object.entries(TOUCH_PRESETS)) {
      const isMatch = Object.keys(pObj.map).every(k => pObj.map[k] === map[k]);
      if (isMatch) {
        matchedProfile = pKey;
        break;
      }
    }

    displayCfg.display_touch_profile = matchedProfile;
    syncPresetButtonHighlights(matchedProfile);

    if ($('touch-preset-note')) {
      $('touch-preset-note').textContent = matchedProfile in TOUCH_PRESETS
        ? TOUCH_PRESETS[matchedProfile].note
        : 'Custom gesture configuration: customized touch zones and bezel button actions.';
    }

    updateTouchZonesLabels();
    updateBezelDotLabels();

    const changedDef = TOUCH_INPUT_DEFS.find(d => d.id === inputId);
    const changedName = changedDef ? changedDef.name : inputId;
    const act = map[inputId] || 'none';
    updateLastGestureTelemetry('Updated ' + changedName, ACTION_SHORT_LABELS[act] || act);
  }

  function syncPresetButtonHighlights(activeProfile) {
    ['studio', 'spoken', 'bedside', 'locked'].forEach(k => {
      const btn = $('btn-preset-' + k);
      if (!btn) return;
      if (k === activeProfile) {
        btn.className = 'px-2.5 py-1.5 min-h-[36px] text-xs font-bold rounded-lg bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 transition-colors shadow-sm';
      } else {
        btn.className = 'px-2.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg bg-elevated border border-line text-zinc-400 hover:text-white hover:border-emerald-500/40 transition-colors';
      }
    });
  }

  function syncThemeSwatchHighlights(activeTheme) {
    Object.keys(CORE2_THEMES).forEach(k => {
      const sw = $('btn-theme-swatch-' + k);
      if (!sw) return;
      if (k === activeTheme) {
        sw.className = 'p-2 rounded-xl border border-emerald-400 bg-emerald-500/10 flex flex-col items-center gap-1.5 transition-colors min-h-[54px] shadow-sm';
      } else {
        sw.className = 'p-2 rounded-xl border border-line bg-canvas hover:border-zinc-500 flex flex-col items-center gap-1.5 transition-colors min-h-[54px]';
      }
    });
  }

  // --- Reading & Syncing Form Fields ---
  function readDisplayConfigFields() {
    if (!mounted) {
      return Object.assign({}, displayCfg, {
        display_touch_map: Object.assign({}, displayCfg.display_touch_map || TOUCH_DEFAULT_MAP)
      });
    }

    const navVal = $('cfg-disp-nav') ? $('cfg-disp-nav').value : (displayCfg.display_nav_layout || 'bottom');
    const touchMap = {};
    TOUCH_INPUT_DEFS.forEach(d => {
      const sel = $('cfg-touch-' + d.id);
      touchMap[d.id] = sel ? sel.value : (displayCfg.display_touch_map[d.id] || d.defVal);
    });

    return {
      display_brightness: parseInt(($('cfg-disp-bright') && $('cfg-disp-bright').value) || '80', 10) || 80,
      display_timeout_sec: parseInt(($('cfg-disp-timeout') && $('cfg-disp-timeout').value) || '60', 10) || 0,
      display_rotation: parseInt(($('cfg-disp-rot') && $('cfg-disp-rot').value) || '0', 10) === 180 ? 180 : 0,
      display_show_cover: $('cfg-disp-cover') ? $('cfg-disp-cover').checked : true,
      display_clock_standby: $('cfg-disp-standby') ? $('cfg-disp-standby').checked : true,
      display_visual_style: ($('cfg-disp-style') && $('cfg-disp-style').value) || displayCfg.display_visual_style || 'album_art',
      display_theme: ($('cfg-disp-theme') && $('cfg-disp-theme').value) || displayCfg.display_theme || 'emerald',
      display_nav_layout: navVal,
      display_touch_mode: navVal === 'buttons_only' ? 'buttons' : 'both',
      display_touch_profile: displayCfg.display_touch_profile || 'studio',
      display_touch_map: touchMap
    };
  }

  function applyDisplayConfigToUi(c) {
    const cfg = c || {};
    const validStyles = ['album_art', 'cassette', 'vu_meter', 'large_clock'];
    const validThemes = ['emerald', 'cyan', 'amber', 'mono', 'cyberpunk'];
    const validNavs = ['bottom', 'side_right', 'side_left', 'buttons_only'];

    displayCfg = {
      display_brightness: Math.max(10, Math.min(100, parseInt(cfg.display_brightness ?? displayCfg.display_brightness, 10) || 80)),
      display_timeout_sec: [0, 30, 60, 300].includes(parseInt(cfg.display_timeout_sec, 10)) ? parseInt(cfg.display_timeout_sec, 10) : displayCfg.display_timeout_sec,
      display_rotation: parseInt(cfg.display_rotation, 10) === 180 ? 180 : 0,
      display_show_cover: cfg.display_show_cover !== undefined ? !!cfg.display_show_cover : displayCfg.display_show_cover,
      display_clock_standby: cfg.display_clock_standby !== undefined ? !!cfg.display_clock_standby : displayCfg.display_clock_standby,
      display_visual_style: validStyles.includes(cfg.display_visual_style) ? cfg.display_visual_style : (displayCfg.display_visual_style || 'album_art'),
      display_theme: validThemes.includes(cfg.display_theme) ? cfg.display_theme : (displayCfg.display_theme || 'emerald'),
      display_nav_layout: validNavs.includes(cfg.display_nav_layout) ? cfg.display_nav_layout : (cfg.display_touch_mode === 'buttons' ? 'buttons_only' : (displayCfg.display_nav_layout || 'bottom')),
      display_touch_mode: (cfg.display_nav_layout === 'buttons_only' || cfg.display_touch_mode === 'buttons') ? 'buttons' : 'both',
      display_touch_profile: cfg.display_touch_profile || displayCfg.display_touch_profile || 'studio',
      display_touch_map: Object.assign({}, TOUCH_DEFAULT_MAP, displayCfg.display_touch_map || {}, (cfg.display_touch_map && typeof cfg.display_touch_map === 'object') ? cfg.display_touch_map : {})
    };

    if ($('cfg-disp-style')) $('cfg-disp-style').value = displayCfg.display_visual_style;
    if ($('cfg-disp-theme')) $('cfg-disp-theme').value = displayCfg.display_theme;
    if ($('cfg-disp-nav')) $('cfg-disp-nav').value = displayCfg.display_nav_layout;
    if ($('cfg-disp-bright')) $('cfg-disp-bright').value = String(displayCfg.display_brightness);
    if ($('cfg-disp-bright-val')) $('cfg-disp-bright-val').textContent = String(displayCfg.display_brightness);
    if ($('cfg-disp-timeout')) $('cfg-disp-timeout').value = String(displayCfg.display_timeout_sec);
    if ($('cfg-disp-rot')) $('cfg-disp-rot').value = String(displayCfg.display_rotation);
    if ($('cfg-disp-cover')) $('cfg-disp-cover').checked = displayCfg.display_show_cover;
    if ($('cfg-disp-standby')) $('cfg-disp-standby').checked = displayCfg.display_clock_standby;

    TOUCH_INPUT_DEFS.forEach(d => {
      const sel = $('cfg-touch-' + d.id);
      if (sel) sel.value = displayCfg.display_touch_map[d.id] || d.defVal;
    });

    syncPresetButtonHighlights(displayCfg.display_touch_profile);
    syncThemeSwatchHighlights(displayCfg.display_theme);
    if ($('touch-preset-note')) {
      const p = TOUCH_PRESETS[displayCfg.display_touch_profile];
      $('touch-preset-note').textContent = p ? p.note : 'Custom touch gestures and capacitive bezel controls.';
    }

    updateTouchZonesLabels();
    updateBezelDotLabels();
    renderCore2Preview();
  }

  function onDisplaySettingInput() {
    previewShowcaseActive = true;
    core2BrowseOpen = false;
    displayCfg = readDisplayConfigFields();
    if ($('cfg-disp-bright-val')) $('cfg-disp-bright-val').textContent = String(displayCfg.display_brightness);
    syncThemeSwatchHighlights(displayCfg.display_theme);
    renderCore2Preview();
  }

  function setAllDisplaySaveMsgs(msg, kind) {
    ['disp-save-msg', 'disp-save-msg-touch', 'disp-save-msg-visuals', 'disp-save-msg-hardware'].forEach(id => {
      if ($(id)) setStatusMsg(id, msg, kind);
    });
  }

  async function saveDisplayConfigLive() {
    displayCfg = readDisplayConfigFields();
    setAllDisplaySaveMsgs('Saving display & touch settings to player...');
    const res = await apiSave('/config?noreboot=1', displayCfg, { silent: true });
    if (res.ok) {
      Object.assign(configData, displayCfg);
      renderCore2Preview();
      const styleName = (VISUAL_STYLES.find(s => s[0] === displayCfg.display_visual_style) || [])[1] || 'Display';
      setAllDisplaySaveMsgs(hasHwDisplay ? ('Applied ' + styleName + ', touch gestures & theme to screen.') : 'Saved. Applies live on players with a display.', 'ok');
      showToast('Screen & touch settings saved.');
    } else {
      setAllDisplaySaveMsgs(res.status ? ('Could not save (' + res.status + ').') : 'Could not reach the player.', 'err');
    }
  }

  function toggleCore2View(forceOpen) {
    core2BrowseOpen = typeof forceOpen === 'boolean' ? forceOpen : !core2BrowseOpen;
    renderCore2Preview();
  }

  function togglePreviewShowcase(forceActive) {
    previewShowcaseActive = typeof forceActive === 'boolean' ? forceActive : !previewShowcaseActive;
    if (previewShowcaseActive) core2BrowseOpen = false;
    renderCore2Preview();
  }

  function setCore2BrowseTab(tab) {
    core2BrowseTab = ['folders', 'books', 'radio'].includes(tab) ? tab : 'folders';
    renderCore2BrowseList();
  }

  function renderCore2BrowseList() {
    syncSegTabs('.c2-btab', 'c2m', core2BrowseTab, 'c2-btab flex-1 py-1 rounded text-[10px] font-semibold', 'bg-emerald-500 text-zinc-950', 'bg-zinc-900 text-zinc-400 hover:text-white');
    const list = $('c2-browse-list');
    if (!list) return;
    list.innerHTML = '';

    const addRows = (items, emptyMsg, rowSpec) => {
      if (!items.length) { list.appendChild(mk('div', 'p-4 text-center text-[11px] text-zinc-500', emptyMsg)); return; }
      items.forEach(item => {
        const s = rowSpec(item);
        const btn = mk('button', 'w-full px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] hover:bg-zinc-800/70 ' + (s.rowCls || 'text-zinc-200'));
        btn.type = 'button';
        btn.append(mk('span', 'truncate ' + (s.titleCls || 'font-semibold'), s.title), mk('span', 'text-[10px] shrink-0 ' + (s.badgeCls || 'text-zinc-400'), s.badge));
        btn.onclick = () => { s.onClick(); toggleCore2View(false); };
        list.appendChild(btn);
      });
    };

    if (core2BrowseTab === 'folders') {
      addRows(allFolders, 'No folders.', f => {
        const on = f === loadedFolder;
        return {
          title: f === '/' ? '/ (Root)' : f,
          titleCls: 'font-mono',
          rowCls: on ? 'font-bold bg-emerald-500/10' : 'text-zinc-200',
          badge: on ? 'Active' : 'Open',
          onClick: () => cmdLib('/folder?f=' + encodeURIComponent(f))
        };
      });
    } else if (core2BrowseTab === 'books') {
      addRows(audiobooks, 'No audio books added yet.', b => ({ title: b.title, badge: 'Play', badgeCls: 'text-amber-400', onClick: () => playBookOnSpeaker(b) }));
    } else {
      addRows(radioStations, 'No saved radio stations yet.', st => ({ title: st.name, badge: 'Tune', badgeCls: 'text-emerald-400', onClick: () => playStationOnSpeaker(st) }));
    }
  }

  // --- Master 320x240 Screen Renderer ---
  function renderCore2Preview() {
    const vp = $('c2-viewport');
    if (!vp) return;
    const d = lastStatusSnap || STATUS_DEFAULTS;
    const theme = CORE2_THEMES[displayCfg.display_theme] || CORE2_THEMES.emerald;
    const style = displayCfg.display_visual_style || 'album_art';
    const layout = displayCfg.display_nav_layout || 'bottom';
    const isPlaying = previewShowcaseActive || !!d.playing;

    // Apply Screen Theme Colors to Viewport Bezel
    vp.style.backgroundColor = theme.bg;
    vp.style.borderColor = theme.border;
    vp.style.transform = displayCfg.display_rotation === 180 ? 'rotate(180deg)' : '';

    if ($('disp-hw-status')) {
      const modeText = previewShowcaseActive ? 'Live style showcase' : 'Device standby view';
      $('disp-hw-status').textContent = hasHwDisplay
        ? ('Built-in screen connected · ' + theme.label + ' · ' + modeText)
        : ('Live preview · ' + theme.label + ' · ' + modeText);
    }

    if ($('c2-showcase-lbl')) $('c2-showcase-lbl').textContent = previewShowcaseActive ? 'Live Showcase' : 'Standby View';
    if ($('c2-showcase-btn')) {
      $('c2-showcase-btn').className = previewShowcaseActive
        ? 'btn btn-sm min-h-[36px] shrink-0 text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 font-semibold'
        : 'btn btn-sm min-h-[36px] shrink-0 text-zinc-400';
    }

    if ($('c2-bright-layer')) {
      $('c2-bright-layer').style.opacity = String(0.28 + (displayCfg.display_brightness / 100) * 0.72);
    }

    // Top Status Bar
    const topBar = $('c2-topbar');
    if (topBar) {
      topBar.style.backgroundColor = theme.topBar;
      topBar.style.borderColor = theme.border;
      topBar.style.color = theme.textMuted;
    }

    const modeLabels = { music: 'Music', audiobook: 'Audio Book', radio: 'Radio', podcast: 'Podcast' };
    if ($('c2-mode')) $('c2-mode').textContent = modeLabels[activeMediaType] || 'Music';
    if ($('c2-menu-btn')) $('c2-menu-btn').style.color = theme.accent;
    if ($('c2-clock')) $('c2-clock').textContent = d.time || '--:--';
    if ($('c2-vol')) $('c2-vol').textContent = snapVol(d.vol) + '%';
    if ($('c2-bt')) {
      $('c2-bt').textContent = d.bt_connected ? 'BT' : 'No BT';
      $('c2-bt').style.color = d.bt_connected ? theme.accent : '#f59e0b';
    }
    const showBat = hwBatteryPct >= 0;
    show('c2-bat', showBat);
    if (showBat && $('c2-bat')) {
      $('c2-bat').textContent = hwBatteryPct + '%';
      $('c2-bat').style.color = theme.accent;
    }

    // View Switching: Now Playing vs Library Browser
    show('c2-now-view', !core2BrowseOpen);
    show('c2-browse-view', core2BrowseOpen);
    if ($('c2-view-lbl')) $('c2-view-lbl').textContent = core2BrowseOpen ? 'Now Playing' : 'Browse';

    if (core2BrowseOpen) {
      renderCore2BrowseList();
    } else {
      const showStandby = !previewShowcaseActive && !isPlaying && !d.alarming && displayCfg.display_clock_standby;
      show('c2-standby-view', showStandby);
      show('c2-visual-host', !showStandby);

      if (showStandby) {
        if ($('c2-standby-clock')) $('c2-standby-clock').textContent = d.time || '--:--';
        const title = ($('np-title') && $('np-title').textContent) || '--';
        if ($('c2-standby-sub')) {
          $('c2-standby-sub').textContent = title !== '--' ? ('Paused · ' + title) : 'Paused · Tap screen to play';
          $('c2-standby-sub').style.color = theme.textMuted;
        }
      } else {
        renderVisualHostContent(theme, style, d, isPlaying);
      }

      renderNavigationControls(theme, layout, isPlaying);
    }

    updateTouchZonesLabels();
    updateBezelDotLabels();
  }

  function onDisplaySubOpened(subKey) {
    currentDisplaySub = subKey || 'display';
    previewShowcaseActive = true;
    mountDisplaySubpage();

    // Seamlessly place the live 320x240 interactive screen bezel in the active slot (Hub top or Screen Preview sub-page)
    if (sharedPreviewCard) {
      const targetSlot = currentDisplaySub === 'display-preview'
        ? $('disp-preview-bezel-slot')
        : $('disp-hub-bezel-slot');
      if (targetSlot && sharedPreviewCard.parentElement !== targetSlot) {
        targetSlot.appendChild(sharedPreviewCard);
      }
    }

    applyDisplayConfigToUi(displayCfg);
    startVuSimulation();
  }

  function onDisplaySubClosed() {
    stopVuSimulation();
    hideScrubHud();
  }

  Object.assign(window, {
    mountDisplaySubpage,
    readDisplayConfigFields,
    applyDisplayConfigToUi,
    onDisplaySettingInput,
    saveDisplayConfigLive,
    toggleCore2View,
    togglePreviewShowcase,
    toggleTouchZonesOverlay,
    applyTouchPreset,
    onGestureSettingChange,
    executeCore2Action,
    setCore2BrowseTab,
    handleCore2Button,
    renderCore2BrowseList,
    renderCore2Preview,
    onDisplaySubOpened,
    onDisplaySubClosed
  });
})();
