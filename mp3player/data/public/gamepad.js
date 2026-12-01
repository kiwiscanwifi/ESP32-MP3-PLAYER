// Build: 261127
// Lazy Feature Module: Bluetooth Low Energy Gamepad Remote & Visual Tester
(function () {
  let mounted = false;
  let gamepadPollTimer = null;
  let gamepadWebLoopActive = false;
  let prevWebGpButtons = {};

  const GAMEPAD_PRESETS = {
    standard: {
      btn_a: 'toggle', btn_b: 'stop', btn_x: 'folder_next', btn_y: 'folder_prev',
      dpad_up: 'vol_up', dpad_down: 'vol_down', dpad_left: 'prev', dpad_right: 'next',
      btn_l1: 'prev', btn_r1: 'next', btn_start: 'toggle', btn_select: 'mute'
    },
    dpad: {
      btn_a: 'toggle', btn_b: 'mute', btn_x: 'none', btn_y: 'none',
      dpad_up: 'vol_up', dpad_down: 'vol_down', dpad_left: 'prev', dpad_right: 'next',
      btn_l1: 'none', btn_r1: 'none', btn_start: 'toggle', btn_select: 'none'
    },
    remote: {
      btn_a: 'toggle', btn_b: 'next', btn_x: 'vol_up', btn_y: 'vol_down',
      dpad_up: 'vol_up', dpad_down: 'vol_down', dpad_left: 'prev', dpad_right: 'next',
      btn_l1: 'prev', btn_r1: 'next', btn_start: 'stop', btn_select: 'mute'
    }
  };

  const GAMEPAD_ACTIONS = [
    ['toggle', 'Play / Pause'], ['next', 'Next Track'], ['prev', 'Previous Track'],
    ['vol_up', 'Volume Up (+5%)'], ['vol_down', 'Volume Down (-5%)'],
    ['folder_next', 'Next Folder'], ['folder_prev', 'Previous Folder'],
    ['mute', 'Mute / Unmute'], ['stop', 'Stop Playback'], ['none', 'Do Nothing (Off)']
  ];

  const GAMEPAD_BUTTON_DEFS = [
    { id: 'btn_a', name: 'A Button (Bottom)', group: 'Main Buttons', color: 'text-emerald-400' },
    { id: 'btn_b', name: 'B Button (Right)', group: 'Main Buttons', color: 'text-red-400' },
    { id: 'btn_x', name: 'X Button (Left)', group: 'Main Buttons', color: 'text-pink-400' },
    { id: 'btn_y', name: 'Y Button (Top)', group: 'Main Buttons', color: 'text-sky-400' },
    { id: 'dpad_up', name: 'Up Arrow', group: 'Arrow Buttons (D-Pad)', color: 'text-zinc-300' },
    { id: 'dpad_down', name: 'Down Arrow', group: 'Arrow Buttons (D-Pad)', color: 'text-zinc-300' },
    { id: 'dpad_left', name: 'Left Arrow', group: 'Arrow Buttons (D-Pad)', color: 'text-zinc-300' },
    { id: 'dpad_right', name: 'Right Arrow', group: 'Arrow Buttons (D-Pad)', color: 'text-zinc-300' },
    { id: 'btn_l1', name: 'Left Bumper (L1)', group: 'Top Bumpers & Menu', color: 'text-zinc-300' },
    { id: 'btn_r1', name: 'Right Bumper (R1)', group: 'Top Bumpers & Menu', color: 'text-zinc-300' },
    { id: 'btn_start', name: 'Start / Menu', group: 'Top Bumpers & Menu', color: 'text-zinc-300' },
    { id: 'btn_select', name: 'Select / Back', group: 'Top Bumpers & Menu', color: 'text-zinc-300' }
  ];

  const WEB_GAMEPAD_MAP = {
    0: 'btn_a', 1: 'btn_b', 2: 'btn_x', 3: 'btn_y', 4: 'btn_l1', 5: 'btn_r1',
    8: 'btn_select', 9: 'btn_start', 12: 'dpad_up', 13: 'dpad_down', 14: 'dpad_left', 15: 'dpad_right'
  };

  const GAMEPAD_SVG = `<svg id="svg-gamepad" viewBox="0 0 540 310" class="w-full max-w-[380px] h-auto drop-shadow-lg" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="gp-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1b212c"/><stop offset="100%" stop-color="#11151c"/></linearGradient></defs>
    <path id="svg-btn-btn_l1" onclick="onVisualGamepadBtnClick('btn_l1')" class="gp-key" fill="#232934" stroke="#2f394a" stroke-width="2" d="M100,52 C100,32 150,22 190,22 L190,44 C150,44 110,48 100,52 Z"/>
    <text x="145" y="38" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle" pointer-events="none">L1 · Prev</text>
    <path id="svg-btn-btn_r1" onclick="onVisualGamepadBtnClick('btn_r1')" class="gp-key" fill="#232934" stroke="#2f394a" stroke-width="2" d="M440,52 C440,32 390,22 350,22 L350,44 C390,44 430,48 440,52 Z"/>
    <text x="395" y="38" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle" pointer-events="none">R1 · Next</text>
    <path d="M150,45 C200,45 230,55 270,55 C310,55 340,45 390,45 C460,45 515,100 515,190 C515,260 460,295 410,295 C370,295 340,240 310,240 L230,240 C200,240 170,295 130,295 C80,295 25,260 25,190 C25,100 80,45 150,45 Z" fill="url(#gp-grad)" stroke="#263142" stroke-width="3"/>
    <path d="M45,210 C55,250 85,280 120,285" fill="none" stroke="#232934" stroke-width="4" stroke-linecap="round"/>
    <path d="M495,210 C485,250 455,280 420,285" fill="none" stroke="#232934" stroke-width="4" stroke-linecap="round"/>
    <circle cx="270" cy="115" r="14" fill="#0b0d11" stroke="#232934" stroke-width="2"/>
    <circle id="svg-gamepad-led" cx="270" cy="115" r="5" fill="#71717a" class="transition-all duration-300"/>
    <g id="svg-btn-btn_select" onclick="onVisualGamepadBtnClick('btn_select')" class="gp-key" cursor="pointer"><rect x="210" y="150" width="38" height="16" rx="8" fill="#232934" stroke="#2f394a" stroke-width="1.5"/><text x="229" y="162" fill="#94a3b8" font-size="9" font-weight="700" text-anchor="middle" pointer-events="none">SELECT</text></g>
    <g id="svg-btn-btn_start" onclick="onVisualGamepadBtnClick('btn_start')" class="gp-key" cursor="pointer"><rect x="292" y="150" width="38" height="16" rx="8" fill="#232934" stroke="#2f394a" stroke-width="1.5"/><text x="311" y="162" fill="#94a3b8" font-size="9" font-weight="700" text-anchor="middle" pointer-events="none">START</text></g>
    <g transform="translate(135, 165)">
      <circle cx="0" cy="0" r="55" fill="#0f131a" stroke="#1d232e" stroke-width="2"/>
      <rect x="-14" y="-45" width="28" height="90" rx="6" fill="#1b212c"/><rect x="-45" y="-14" width="90" height="28" rx="6" fill="#1b212c"/>
      <path id="svg-btn-dpad_up" onclick="onVisualGamepadBtnClick('dpad_up')" class="gp-key" d="M-13,-14 L13,-14 L13,-42 C13,-45 10,-48 6,-48 L-6,-48 C-10,-48 -13,-45 -13,-42 Z" fill="#252d3d" stroke="#333d52" stroke-width="1.5"/><polygon points="0,-40 -6,-28 6,-28" fill="#94a3b8" pointer-events="none"/>
      <path id="svg-btn-dpad_down" onclick="onVisualGamepadBtnClick('dpad_down')" class="gp-key" d="M-13,14 L13,14 L13,42 C13,45 10,48 6,48 L-6,48 C-10,48 -13,45 -13,42 Z" fill="#252d3d" stroke="#333d52" stroke-width="1.5"/><polygon points="0,40 -6,28 6,28" fill="#94a3b8" pointer-events="none"/>
      <path id="svg-btn-dpad_left" onclick="onVisualGamepadBtnClick('dpad_left')" class="gp-key" d="M-14,-13 L-14,13 L-42,13 C-45,13 -48,10 -48,6 L-48,-6 C-48,-10 -45,-13 -42,-13 Z" fill="#252d3d" stroke="#333d52" stroke-width="1.5"/><polygon points="-40,0 -28,-6 -28,6" fill="#94a3b8" pointer-events="none"/>
      <path id="svg-btn-dpad_right" onclick="onVisualGamepadBtnClick('dpad_right')" class="gp-key" d="M14,-13 L14,13 L42,13 C45,13 48,10 48,6 L48,-6 C48,-10 45,-13 42,-13 Z" fill="#252d3d" stroke="#333d52" stroke-width="1.5"/><polygon points="40,0 28,-6 28,6" fill="#94a3b8" pointer-events="none"/>
      <circle cx="0" cy="0" r="10" fill="#1b212c"/>
    </g>
    <g transform="translate(405, 165)">
      <circle cx="0" cy="0" r="55" fill="#0f131a" stroke="#1d232e" stroke-width="2"/>
      <g id="svg-btn-btn_y" onclick="onVisualGamepadBtnClick('btn_y')" class="gp-key"><circle cx="0" cy="-32" r="16" fill="#252d3d" stroke="#38bdf8" stroke-width="2"/><text x="0" y="-27" fill="#38bdf8" font-size="14" font-weight="700" text-anchor="middle" pointer-events="none">Y</text></g>
      <g id="svg-btn-btn_x" onclick="onVisualGamepadBtnClick('btn_x')" class="gp-key"><circle cx="-32" cy="0" r="16" fill="#252d3d" stroke="#ec4899" stroke-width="2"/><text x="-32" y="5" fill="#ec4899" font-size="14" font-weight="700" text-anchor="middle" pointer-events="none">X</text></g>
      <g id="svg-btn-btn_b" onclick="onVisualGamepadBtnClick('btn_b')" class="gp-key"><circle cx="32" cy="0" r="16" fill="#252d3d" stroke="#ef4444" stroke-width="2"/><text x="32" y="5" fill="#ef4444" font-size="14" font-weight="700" text-anchor="middle" pointer-events="none">B</text></g>
      <g id="svg-btn-btn_a" onclick="onVisualGamepadBtnClick('btn_a')" class="gp-key"><circle cx="0" cy="32" r="16" fill="#252d3d" stroke="#10b981" stroke-width="2"/><text x="0" y="37" fill="#10b981" font-size="14" font-weight="700" text-anchor="middle" pointer-events="none">A</text></g>
    </g>
  </svg>`;

  function mountGamepadSubpage() {
    const root = $('sub-gamepad');
    if (!root || mounted) return;
    mounted = true;
    root.innerHTML = `
      <div class="card p-4 space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h3 class="text-sm font-bold text-white flex items-center gap-1.5"><i data-lucide="gamepad-2" class="w-4 h-4 text-emerald-400"></i>Bluetooth Remote Control</h3>
              <span id="gamepad-mem-badge" class="px-2 py-0.5 text-[10px] font-semibold rounded-md bg-zinc-800 text-zinc-400 border border-line">Off</span>
            </div>
            <p class="text-xs text-zinc-400 mt-1 leading-relaxed">Control playback and volume with a wireless game controller or handheld clicker without needing your phone.</p>
          </div>
          <label class="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5" title="Turn wireless remote on or off">
            <input type="checkbox" id="cfg-gamepad-en" onchange="toggleGamepadEnabled(this.checked)" class="sr-only peer">
            <div class="w-11 h-6 bg-elevated peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
          </label>
        </div>
        <div class="text-[11px] text-zinc-500 border-t border-line/70 pt-2 flex items-center justify-between">
          <span>Player battery &amp; memory</span>
          <span id="gamepad-stack-status" class="font-medium text-zinc-500">Zero impact when turned off</span>
        </div>
      </div>

      <div id="gamepad-off-notice" class="card p-5 text-center space-y-3">
        <div class="w-12 h-12 rounded-2xl bg-elevated/80 border border-line flex items-center justify-center mx-auto text-zinc-500"><i data-lucide="power-off" class="w-6 h-6"></i></div>
        <div>
          <h4 class="text-sm font-bold text-white">Remote Control is Turned Off</h4>
          <p class="text-xs text-zinc-400 mt-1 max-w-xs mx-auto">Turn on the switch above to connect your wireless controller and choose what each button does.</p>
        </div>
        <button type="button" onclick="enableGamepadFromNotice()" class="btn btn-sm btn-p mx-auto"><i data-lucide="power" class="w-3.5 h-3.5"></i>Turn On Remote</button>
      </div>

      <div id="gamepad-active-section" class="space-y-3.5 hidden">
        <div class="card p-4 space-y-3.5">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-white flex items-center gap-1.5"><i data-lucide="radio" class="w-4 h-4 text-emerald-400"></i>Connect Controller</h3>
              <p class="text-xs text-zinc-400 mt-0.5">Connect any standard wireless Bluetooth controller.</p>
            </div>
            <span id="gamepad-conn-badge" class="px-2 py-0.5 text-xs font-semibold rounded-md bg-zinc-800 text-zinc-400 border border-line">Not Connected</span>
          </div>
          <div id="gamepad-conn-info" class="p-3 rounded-xl bg-canvas border border-line flex items-center justify-between gap-3 text-xs">
            <div class="flex items-center gap-2.5 min-w-0">
              <span id="gamepad-conn-icon" class="w-8 h-8 rounded-lg bg-elevated flex items-center justify-center text-zinc-400 shrink-0"><i data-lucide="gamepad" class="w-4 h-4"></i></span>
              <div class="min-w-0">
                <span id="gamepad-conn-title" class="block font-semibold text-white truncate">No Controller Connected</span>
                <span id="gamepad-conn-sub" class="block text-[11px] text-zinc-400 truncate">Turn on your controller's pairing mode and tap Search</span>
              </div>
            </div>
            <div id="gamepad-battery-box" class="hidden items-center gap-1 font-mono text-zinc-300 shrink-0">
              <i data-lucide="battery" class="w-3.5 h-3.5 text-emerald-400"></i><span id="gamepad-battery-val">90%</span>
            </div>
          </div>
          <div class="space-y-2">
            <label for="cfg-gamepad-mac" class="block text-xs font-medium text-zinc-400">Controller ID or Address (Optional)</label>
            <div class="flex items-center gap-2">
              <input type="text" id="cfg-gamepad-mac" placeholder="Leave blank to connect automatically, or enter ID" class="inp text-xs flex-1 min-w-0">
              <button type="button" id="btn-gamepad-scan" onclick="scanBleGamepad()" class="btn btn-sm min-h-[44px] shrink-0"><i data-lucide="search" class="w-4 h-4 text-emerald-400"></i><span>Search</span></button>
              <button type="button" id="btn-gamepad-forget" onclick="forgetBleGamepad()" class="btn btn-sm min-h-[44px] text-zinc-400 shrink-0" title="Disconnect controller"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
            </div>
          </div>
        </div>

        <div class="card p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-white flex items-center gap-1.5"><i data-lucide="activity" class="w-4 h-4 text-emerald-400"></i>Test Buttons</h3>
              <p class="text-xs text-zinc-400 mt-0.5">Tap on-screen buttons or press your controller to test.</p>
            </div>
            <label class="flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer">
              <input type="checkbox" id="chk-gamepad-live-test" checked class="w-3.5 h-3.5"><span>Control player while testing</span>
            </label>
          </div>
          <div class="relative bg-canvas border border-line rounded-2xl p-3 flex flex-col items-center justify-center select-none overflow-hidden">
            ${GAMEPAD_SVG}
            <div class="w-full mt-2 pt-2 border-t border-line/70 flex items-center justify-between text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <span id="gamepad-test-pulse" class="w-2 h-2 rounded-full bg-zinc-600 shrink-0"></span>
                <span id="gamepad-test-readout" class="font-medium text-zinc-300 truncate">Ready · Press any button to test</span>
              </div>
              <span class="text-[10px] text-zinc-500 font-medium shrink-0">Live Display</span>
            </div>
          </div>
        </div>

        <div class="card p-4 space-y-3.5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-white flex items-center gap-1.5"><i data-lucide="sliders" class="w-4 h-4 text-emerald-400"></i>Button Controls</h3>
              <p class="text-xs text-zinc-400 mt-0.5">Choose what happens when you press each button.</p>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-[11px] text-zinc-500">Quick setups:</span>
              <button type="button" onclick="applyGamepadPreset('standard')" class="px-2 py-1 text-xs font-semibold rounded-lg bg-elevated border border-line text-zinc-300 hover:text-white hover:border-emerald-500/50 transition-colors">Music Remote</button>
              <button type="button" onclick="applyGamepadPreset('dpad')" class="px-2 py-1 text-xs font-semibold rounded-lg bg-elevated border border-line text-zinc-300 hover:text-white hover:border-emerald-500/50 transition-colors">Simple Arrows</button>
              <button type="button" onclick="applyGamepadPreset('remote')" class="px-2 py-1 text-xs font-semibold rounded-lg bg-elevated border border-line text-zinc-300 hover:text-white hover:border-emerald-500/50 transition-colors">Handheld</button>
            </div>
          </div>
          <div id="gamepad-map-grid" class="space-y-2.5"></div>
        </div>

        <div class="space-y-2">
          <button type="button" onclick="saveGamepadConfigLive()" class="btn btn-p w-full min-h-[46px] text-sm"><i data-lucide="check" class="w-4 h-4"></i>Save</button>
          <div id="gamepad-save-msg" class="text-xs font-medium text-center min-h-[16px]"></div>
        </div>
      </div>`;
    refreshIcons(root);
  }

  function readGamepadConfigFields() {
    if (!mounted) return Object.assign({}, gamepadCfg, { ble_gamepad_map: Object.assign({}, gamepadCfg.ble_gamepad_map) });
    const map = {};
    GAMEPAD_BUTTON_DEFS.forEach(d => {
      const sel = $('map-sel-' + d.id);
      map[d.id] = sel ? sel.value : (gamepadCfg.ble_gamepad_map[d.id] || 'none');
    });
    return {
      ble_gamepad_en: $('cfg-gamepad-en') ? $('cfg-gamepad-en').checked : gamepadCfg.ble_gamepad_en,
      ble_gamepad_mac: ($('cfg-gamepad-mac') ? $('cfg-gamepad-mac').value : '').trim(),
      ble_gamepad_map: map
    };
  }

  function applyGamepadConfigToUi(c) {
    if (c) {
      if (c.ble_gamepad_en !== undefined) gamepadCfg.ble_gamepad_en = !!c.ble_gamepad_en;
      if (c.ble_gamepad_mac !== undefined) gamepadCfg.ble_gamepad_mac = String(c.ble_gamepad_mac || '').trim();
      if (c.ble_gamepad_map && typeof c.ble_gamepad_map === 'object') {
        gamepadCfg.ble_gamepad_map = Object.assign({}, GAMEPAD_DEFAULT_MAP, c.ble_gamepad_map);
      }
    }
    if ($('cfg-gamepad-en')) $('cfg-gamepad-en').checked = gamepadCfg.ble_gamepad_en;
    if ($('cfg-gamepad-mac')) $('cfg-gamepad-mac').value = gamepadCfg.ble_gamepad_mac;
    updateGamepadSectionVisibility(gamepadCfg.ble_gamepad_en);
    renderGamepadMappingRows();
    updateGamepadStatusCard();
  }

  function updateGamepadSectionVisibility(en) {
    show('gamepad-active-section', !!en);
    show('gamepad-off-notice', !en);
    const memBadge = $('gamepad-mem-badge');
    if (memBadge) {
      memBadge.className = 'px-2 py-0.5 text-[10px] font-semibold rounded-md border ' +
        (en ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-zinc-800 text-zinc-400 border-line');
      memBadge.textContent = en ? 'On' : 'Off';
    }
    const stackStatus = $('gamepad-stack-status');
    if (stackStatus) {
      stackStatus.textContent = en ? 'Ready for controller connections' : 'Zero impact when turned off';
      stackStatus.className = 'font-medium ' + (en ? 'text-emerald-400' : 'text-zinc-500');
    }
  }

  function toggleGamepadEnabled(en) {
    gamepadCfg.ble_gamepad_en = !!en;
    updateGamepadSectionVisibility(en);
    if (en) { startGamepadWebLoop(); pollGamepadStatus(); }
    else stopGamepadWebLoop();
  }

  function enableGamepadFromNotice() {
    const chk = $('cfg-gamepad-en');
    if (chk) { chk.checked = true; toggleGamepadEnabled(true); }
  }

  function renderGamepadMappingRows() {
    const grid = $('gamepad-map-grid');
    if (!grid) return;
    grid.innerHTML = '';
    let curGroup = '';
    GAMEPAD_BUTTON_DEFS.forEach(def => {
      if (def.group !== curGroup) {
        curGroup = def.group;
        grid.appendChild(mk('div', 'text-[11px] font-bold text-zinc-400 uppercase tracking-wider pt-2 border-t border-line/60 first:border-0 first:pt-0', curGroup));
      }
      const row = mk('div', 'flex items-center justify-between gap-2 p-2 rounded-xl bg-canvas border border-line');
      const leftWrap = mk('div', 'flex items-center gap-2 min-w-0 flex-1');
      leftWrap.append(
        mk('span', 'font-mono text-xs font-bold shrink-0 ' + def.color, def.id.toUpperCase().replace('BTN_', '')),
        mk('span', 'text-xs text-zinc-200 truncate', def.name)
      );
      const sel = mk('select', 'inp text-xs py-1.5 h-9 flex-1 max-w-[190px] min-w-0');
      sel.id = 'map-sel-' + def.id;
      populateSelect(sel, GAMEPAD_ACTIONS, { selected: gamepadCfg.ble_gamepad_map[def.id] || 'none' });
      sel.onchange = () => { gamepadCfg.ble_gamepad_map[def.id] = sel.value; };
      const testBtn = mkBtn({ cls: 'btn btn-sm h-9 px-2.5 text-xs shrink-0', label: 'Test', onClick: () => testGamepadButtonPress(def.id) });
      row.append(leftWrap, sel, testBtn);
      grid.appendChild(row);
    });
  }

  function applyGamepadPreset(name) {
    const preset = GAMEPAD_PRESETS[name];
    if (!preset) return;
    gamepadCfg.ble_gamepad_map = Object.assign({}, preset);
    renderGamepadMappingRows();
    const titles = { standard: 'Music Remote', dpad: 'Simple Arrows', remote: 'Handheld' };
    showToast('Switched to ' + (titles[name] || name) + ' setup.');
  }

  function executeGamepadAction(act) {
    const map = {
      toggle: () => cmd('/toggle'), next: () => handleMainNext(), prev: () => handleMainPrev(),
      vol_up: () => stepVolume(5), vol_down: () => stepVolume(-5),
      folder_next: () => stepFolder(1), folder_prev: () => stepFolder(-1),
      mute: () => cmd('/mute'), stop: () => cmd('/stop')
    };
    if (map[act]) map[act]();
  }

  function stepFolder(delta) {
    if (!allFolders || !allFolders.length) return;
    const idx = allFolders.indexOf(loadedFolder || '/');
    const nextFolder = allFolders[(idx + delta + allFolders.length) % allFolders.length] || '/';
    cmdLib('/folder?f=' + encodeURIComponent(nextFolder));
  }

  function highlightVisualGamepadButton(btnId) {
    const el = $('svg-btn-' + btnId);
    if (!el) return;
    el.classList.add('active');
    setTimeout(() => el.classList.remove('active'), 220);
  }

  function testGamepadButtonPress(btnId) {
    highlightVisualGamepadButton(btnId);
    const assigned = (gamepadCfg.ble_gamepad_map && gamepadCfg.ble_gamepad_map[btnId]) || 'none';
    const actPair = GAMEPAD_ACTIONS.find(([v]) => v === assigned);
    const def = GAMEPAD_BUTTON_DEFS.find(d => d.id === btnId);
    const readout = $('gamepad-test-readout');
    if (readout) {
      readout.textContent = (def ? def.name : btnId.toUpperCase()) + ' → ' + (actPair ? actPair[1] : assigned);
      readout.className = 'font-medium text-emerald-400 font-semibold truncate';
    }
    const pulse = $('gamepad-test-pulse');
    if (pulse) {
      pulse.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_8px_#10b981]';
      setTimeout(() => { if (pulse) pulse.className = 'w-2 h-2 rounded-full bg-zinc-600 shrink-0'; }, 350);
    }
    const liveCheck = $('chk-gamepad-live-test');
    if (liveCheck && liveCheck.checked) executeGamepadAction(assigned);
  }

  const onVisualGamepadBtnClick = btnId => testGamepadButtonPress(btnId);

  function updateGamepadStatusCard() {
    const badge = $('gamepad-conn-badge'), title = $('gamepad-conn-title'), sub = $('gamepad-conn-sub'),
      icon = $('gamepad-conn-icon'), batBox = $('gamepad-battery-box'), batVal = $('gamepad-battery-val'),
      led = $('svg-gamepad-led');
    const applyState = (bTxt, bCls, tTxt, sTxt, iCls, ledCol, bat) => {
      if (badge) { badge.textContent = bTxt; badge.className = 'px-2 py-0.5 text-xs font-semibold rounded-md border ' + bCls; }
      if (title) title.textContent = tTxt;
      if (sub) sub.textContent = sTxt;
      if (icon) icon.className = 'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ' + iCls;
      if (batBox) {
        const showB = bat >= 0;
        batBox.classList.toggle('hidden', !showB);
        batBox.classList.toggle('flex', showB);
        if (showB && batVal) batVal.textContent = bat + '%';
      }
      if (led) led.setAttribute('fill', ledCol);
    };
    if (!gamepadCfg.ble_gamepad_en) {
      applyState('Off', 'bg-zinc-800 text-zinc-500 border-line', 'Remote Control is Off', 'Turn on the switch above to connect', 'bg-elevated text-zinc-500', '#52525b', -1);
    } else if (gamepadStatus.connected) {
      applyState('Connected', 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30', gamepadStatus.name || 'Wireless Controller', 'Connected & ready to control music', 'bg-emerald-500/10 text-emerald-400', '#10b981', gamepadStatus.battery);
    } else if (gamepadStatus.scanning) {
      applyState('Searching...', 'bg-amber-500/20 text-amber-400 border-amber-500/30 animate-pulse', 'Searching for Nearby Controllers...', 'Put your controller in pairing mode', 'bg-amber-500/10 text-amber-400', '#f59e0b', -1);
    } else {
      applyState('Not Connected', 'bg-zinc-800 text-zinc-400 border-line', gamepadCfg.ble_gamepad_mac ? ('Saved: ' + gamepadCfg.ble_gamepad_mac) : 'No Controller Connected', 'Turn on your controller and tap Search to connect', 'bg-elevated text-zinc-400', '#71717a', -1);
    }
  }

  async function pollGamepadStatus() {
    if (!gamepadCfg.ble_gamepad_en) return;
    const d = await apiGet('/gamepad/status', null);
    if (!d) return;
    gamepadStatus.connected = !!d.connected;
    gamepadStatus.name = d.name || '';
    gamepadStatus.mac = d.mac || '';
    gamepadStatus.battery = d.battery_pct !== undefined ? d.battery_pct : -1;
    gamepadStatus.scanning = !!d.scanning;
    if (d.last_button && d.last_button !== gamepadStatus.last_btn) {
      gamepadStatus.last_btn = d.last_button;
      highlightVisualGamepadButton(d.last_button);
      const def = GAMEPAD_BUTTON_DEFS.find(item => item.id === d.last_button);
      if ($('gamepad-test-readout')) $('gamepad-test-readout').textContent = 'Controller pressed: ' + (def ? def.name : d.last_button);
    }
    updateGamepadStatusCard();
  }

  async function scanBleGamepad() {
    const btn = $('btn-gamepad-scan');
    if (btn) btn.disabled = true;
    gamepadStatus.scanning = true;
    updateGamepadStatusCard();
    const res = await apiSave('/gamepad/scan', {}, { silent: true });
    showToast(res.ok ? 'Searching for nearby controllers (~5s)...' : 'Search started. Put your controller in pairing mode.');
    setTimeout(() => {
      gamepadStatus.scanning = false;
      if (btn) btn.disabled = false;
      pollGamepadStatus();
    }, 5000);
  }

  async function forgetBleGamepad() {
    if ($('cfg-gamepad-mac')) $('cfg-gamepad-mac').value = '';
    gamepadCfg.ble_gamepad_mac = '';
    gamepadStatus.connected = false;
    gamepadStatus.mac = '';
    gamepadStatus.name = '';
    updateGamepadStatusCard();
    await apiSave('/gamepad/forget', {}, { silent: true });
    showToast('Controller disconnected.');
  }

  async function saveGamepadConfigLive() {
    const f = readGamepadConfigFields();
    setStatusMsg('gamepad-save-msg', 'Saving controller settings...');
    const res = await apiSave('/config?noreboot=1', f, { silent: true });
    if (res.ok) {
      Object.assign(configData, f);
      gamepadCfg = f;
      setStatusMsg('gamepad-save-msg', 'Saved! Your controller is ready.', 'ok');
      showToast('Controller settings saved.');
    } else {
      setStatusMsg('gamepad-save-msg', res.status ? ('Could not save (' + res.status + ').') : 'Could not reach player.', 'err');
      showToast(res.status ? 'Could not save controller settings.' : 'Request failed.', true);
    }
  }

  function startGamepadWebLoop() {
    if (gamepadWebLoopActive) return;
    gamepadWebLoopActive = true;
    requestAnimationFrame(gamepadWebLoop);
  }

  function stopGamepadWebLoop() { gamepadWebLoopActive = false; }

  function gamepadWebLoop() {
    if (!gamepadWebLoopActive || activeSettingsPage !== 'gamepad') {
      gamepadWebLoopActive = false;
      return;
    }
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad) continue;
        for (let b = 0; b < pad.buttons.length; b++) {
          const btn = pad.buttons[b];
          const pressed = typeof btn === 'object' ? btn.pressed : btn > 0.5;
          const mappedId = WEB_GAMEPAD_MAP[b];
          if (mappedId) {
            if (pressed && !prevWebGpButtons[mappedId]) testGamepadButtonPress(mappedId);
            prevWebGpButtons[mappedId] = pressed;
          }
        }
      }
    }
    requestAnimationFrame(gamepadWebLoop);
  }

  function onGamepadSubOpened() {
    mountGamepadSubpage();
    applyGamepadConfigToUi(gamepadCfg);
    if (gamepadCfg.ble_gamepad_en) {
      startGamepadWebLoop();
      pollGamepadStatus();
      if (gamepadPollTimer) clearInterval(gamepadPollTimer);
      gamepadPollTimer = setInterval(pollGamepadStatus, 3000);
    }
  }

  function onGamepadSubClosed() {
    stopGamepadWebLoop();
    if (gamepadPollTimer) { clearInterval(gamepadPollTimer); gamepadPollTimer = null; }
  }

  Object.assign(window, {
    mountGamepadSubpage, readGamepadConfigFields, applyGamepadConfigToUi,
    updateGamepadSectionVisibility, toggleGamepadEnabled, enableGamepadFromNotice,
    renderGamepadMappingRows, applyGamepadPreset, executeGamepadAction, stepFolder,
    testGamepadButtonPress, onVisualGamepadBtnClick, highlightVisualGamepadButton,
    updateGamepadStatusCard, pollGamepadStatus, scanBleGamepad, forgetBleGamepad,
    saveGamepadConfigLive, startGamepadWebLoop, stopGamepadWebLoop, gamepadWebLoop,
    onGamepadSubOpened, onGamepadSubClosed
  });
})();
