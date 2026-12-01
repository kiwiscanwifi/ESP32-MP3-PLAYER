// Build: 261129
// Lazy Feature Module: M5Stack Core2 Audio Output (Auto / BT A2DP / ES8388 / I2S), Side SK6812 LEDs & CI1302 Offline Voice Control (ASR)
(function () {
  let audioMounted = false;
  let asrMounted = false;
  let asrWords = [];
  let asrLoaded = false;
  let asrPollTimer = null;
  let asrSearchQuery = '';
  let asrSendUartOnTest = false;
  let editingWordId = null;
  let editorReturnTarget = 'asr';
  let pendingEditorWord = null;

  const AUDIO_OUTPUT_MODES = [
    { id: 'auto', label: 'Auto', sub: 'BT if connected, else 3.5mm / Speaker', icon: 'sparkles' },
    { id: 'bt_a2dp', label: 'Bluetooth', sub: 'Classic BT A2DP Speaker', icon: 'bluetooth' },
    { id: 'es8388', label: '3.5mm Jack', sub: 'M5Stack Audio Module (ES8388)', icon: 'headphones' },
    { id: 'i2s', label: 'Speaker', sub: 'Core2 Built-In I2S Speaker', icon: 'speaker' }
  ];

  const LED_MODES = [
    ['status', 'Status Glow (Playback / BT / Alarm)'],
    ['vu', 'Audio VU Meter (Live Music Bars)'],
    ['off', 'Off (Dark Mode)']
  ];

  function toHexByte(id) {
    const n = Math.max(0, Math.min(255, parseInt(id, 10) || 0));
    return '0x' + n.toString(16).toUpperCase().padStart(2, '0');
  }

  function parseCommandId(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return NaN;
    if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    return NaN;
  }

  function getUnifiedActions() {
    if (Array.isArray(window.CORE2_UNIFIED_ACTIONS) && window.CORE2_UNIFIED_ACTIONS.length) {
      return window.CORE2_UNIFIED_ACTIONS;
    }
    return [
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
  }

  function actionLabel(act) {
    const hit = getUnifiedActions().find(([k]) => k === act);
    return hit ? hit[1] : (act || 'No Action');
  }

  // ===========================================================================
  // PART 1: AUDIO OUTPUT & CORE2 AWS SIDE RGB LEDs (#sub-audio)
  // ===========================================================================
  function mountAudioSubpage() {
    const root = $('sub-audio');
    if (!root || audioMounted) return;
    audioMounted = true;
    root.innerHTML = '';

    // Card 1: Live Audio Output Selector & Hardware Status
    const c1 = mkCard('space-y-3.5');
    const c1Top = mk('div', 'flex items-start justify-between gap-2');
    c1Top.append(
      mkCardHeader('Audio Output Routing', 'Switch where audio plays in real time without restarting.', 'headphones'),
      Object.assign(mk('span', 'px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-elevated text-zinc-300 border-line shrink-0', 'Active'), { id: 'audio-active-badge' })
    );

    const modeGrid = mk('div', 'grid grid-cols-2 gap-2');
    modeGrid.id = 'audio-mode-grid';
    AUDIO_OUTPUT_MODES.forEach(m => {
      const btn = mk('button', 'audio-mode-card p-3 rounded-xl border text-left transition-colors space-y-1 bg-canvas border-line hover:border-zinc-500');
      btn.type = 'button';
      btn.dataset.aom = m.id;
      btn.onclick = () => selectAudioOutputMode(m.id);
      const top = mk('div', 'flex items-center gap-2');
      top.append(ic(m.icon, 'w-4 h-4 text-emerald-400 shrink-0'), mk('span', 'text-xs font-bold text-white truncate', m.label));
      btn.append(top, mk('div', 'text-[11px] text-zinc-400 leading-snug', m.sub));
      modeGrid.appendChild(btn);
    });

    const hwBox = mk('div', 'rounded-xl bg-canvas border border-line divide-y divide-line text-xs');
    const addHwRow = (label, id, defVal) => {
      const row = mk('div', 'px-3 py-2 flex items-center justify-between gap-2');
      row.append(
        mk('span', 'text-zinc-400', label),
        Object.assign(mk('span', 'font-mono font-semibold text-zinc-200 truncate text-right', defVal), { id })
      );
      hwBox.appendChild(row);
    };
    addHwRow('ES8388 Audio Module', 'audio-hw-es8388', 'Checking...');
    addHwRow('3.5mm Headphone Jack', 'audio-hw-jack', 'Checking...');
    addHwRow('Bluetooth A2DP', 'audio-hw-bt', 'Checking...');
    addHwRow('Audio Mute State', 'audio-hw-mute', 'Unmuted');

    const quickRow = mk('div', 'grid grid-cols-2 gap-2');
    quickRow.append(
      mkBtn({ id: 'audio-btn-mute', cls: 'btn min-h-[42px] text-xs font-semibold', icon: 'volume-x', icCls: 'w-4 h-4 text-emerald-400', label: 'Toggle Mute', onClick: () => cmd('/mute') }),
      mkBtn({ cls: 'btn min-h-[42px] text-xs font-semibold', icon: 'bluetooth', icCls: 'w-4 h-4 text-sky-400', label: 'BT Speakers', onClick: () => openSettingsSub('bt') })
    );

    c1.append(c1Top, modeGrid, hwBox, quickRow);

    // Card 2: Core2 AWS 10× Side SK6812 RGB LEDs (Live)
    const c2 = mkCard('space-y-3.5');
    c2.appendChild(mkCardHeader('Side RGB LED Bars (SK6812)', 'Control the 10 built-in Core2 AWS side LEDs. Applies live without restarting.', 'sparkles'));
    const ledForm = mk('div', 'space-y-3');
    mountFormFields(ledForm, [
      {
        type: 'select',
        id: 'cfg-led-mode',
        label: 'LED Mode',
        options: LED_MODES,
        value: audioCfg.led_mode || 'status'
      },
      {
        type: 'range',
        id: 'cfg-led-bright',
        valId: 'cfg-led-bright-val',
        label: 'LED Brightness',
        min: 0,
        max: 100,
        step: 5,
        value: audioCfg.led_brightness !== undefined ? audioCfg.led_brightness : 40,
        ariaLabel: 'Side LED brightness percentage',
        onInput: () => {
          if ($('cfg-led-bright') && $('cfg-led-bright-val')) {
            $('cfg-led-bright-val').textContent = $('cfg-led-bright').value;
          }
        }
      }
    ]);
    const c2Foot = mk('div', 'pt-2 border-t border-line space-y-2');
    c2Foot.append(
      mkBtn({ cls: 'btn btn-p w-full min-h-[46px] text-sm font-semibold', icon: 'check', label: 'Save', onClick: saveAudioLiveConfig }),
      Object.assign(mk('div', 'text-xs font-medium text-center min-h-[16px]', ''), { id: 'audio-live-msg' })
    );
    c2.append(ledForm, c2Foot);

    // Card 3: Classic Bluetooth A2DP Radio (Requires Reboot)
    const c3 = mkCard('space-y-3');
    c3.appendChild(mkCardHeader('Classic Bluetooth Radio (A2DP)', 'Turn off Classic Bluetooth when using 3.5mm or built-in speaker only to free extra memory for HTTPS streaming and BLE remote.', 'radio'));
    const btWrap = mk('div', 'p-3 rounded-xl bg-canvas border border-line');
    const btLbl = mk('label', 'flex items-center justify-between gap-3 cursor-pointer');
    const btInfo = mk('div', 'min-w-0');
    btInfo.append(
      mk('div', 'text-xs font-bold text-white', 'Enable Classic Bluetooth A2DP'),
      mk('div', 'text-[11px] text-zinc-400 mt-0.5', 'Changing the Bluetooth radio mode restarts the player.')
    );
    const btCb = Object.assign(mk('input', 'w-5 h-5 accent-emerald-500 rounded shrink-0'), {
      type: 'checkbox',
      id: 'cfg-bt-a2dp-en',
      checked: audioCfg.bt_a2dp_en !== undefined ? !!audioCfg.bt_a2dp_en : true
    });
    btLbl.append(btInfo, btCb);
    btWrap.appendChild(btLbl);

    const c3Foot = mk('div', 'space-y-2');
    c3Foot.append(
      mkBtn({ cls: 'btn w-full min-h-[44px] text-xs font-semibold', icon: 'rotate-cw', icCls: 'w-4 h-4 text-amber-400', label: 'Save', onClick: saveBtA2dpRadioConfig }),
      Object.assign(mk('div', 'text-xs font-medium text-center min-h-[16px]', ''), { id: 'audio-bt-msg' })
    );
    c3.append(btWrap, c3Foot);

    root.append(c1, c2, c3);
    applyAudioConfigToUi(audioCfg);
    updateAudioStatusCard();
    refreshIcons(root);
  }

  async function selectAudioOutputMode(mode) {
    await setAudioOutput(mode);
    updateAudioStatusCard();
  }

  function readAudioConfigFields() {
    if (!audioMounted) return Object.assign({}, audioCfg);
    return {
      audio_output: audioCfg.audio_output || audioStatus.output || 'bt_a2dp',
      bt_a2dp_en: $('cfg-bt-a2dp-en') ? $('cfg-bt-a2dp-en').checked : audioCfg.bt_a2dp_en,
      led_mode: ($('cfg-led-mode') && $('cfg-led-mode').value) || audioCfg.led_mode || 'status',
      led_brightness: Math.max(0, Math.min(100, parseInt(($('cfg-led-bright') && $('cfg-led-bright').value) || '40', 10) || 0))
    };
  }

  function applyAudioConfigToUi(c) {
    if (c) {
      if (c.audio_output) audioCfg.audio_output = c.audio_output;
      if (c.bt_a2dp_en !== undefined) audioCfg.bt_a2dp_en = !!c.bt_a2dp_en;
      if (c.led_mode) audioCfg.led_mode = c.led_mode;
      if (c.led_brightness !== undefined) audioCfg.led_brightness = Math.max(0, Math.min(100, parseInt(c.led_brightness, 10) || 0));
    }
    if ($('cfg-led-mode')) $('cfg-led-mode').value = audioCfg.led_mode || 'status';
    if ($('cfg-led-bright')) $('cfg-led-bright').value = String(audioCfg.led_brightness);
    if ($('cfg-led-bright-val')) $('cfg-led-bright-val').textContent = String(audioCfg.led_brightness);
    if ($('cfg-bt-a2dp-en')) $('cfg-bt-a2dp-en').checked = !!audioCfg.bt_a2dp_en;
    updateAudioStatusCard();
  }

  function updateAudioStatusCard() {
    if (!audioMounted) return;
    const out = audioStatus.output || audioCfg.audio_output || 'bt_a2dp';
    const snap = lastStatusSnap || {};
    document.querySelectorAll('.audio-mode-card').forEach(btn => {
      const on = btn.dataset.aom === out;
      btn.className = 'audio-mode-card p-3 rounded-xl border text-left transition-colors space-y-1 ' +
        (on ? 'bg-emerald-500/15 border-emerald-500/60 shadow-sm' : 'bg-canvas border-line hover:border-zinc-500');
    });
    const modeObj = AUDIO_OUTPUT_MODES.find(m => m.id === out) || AUDIO_OUTPUT_MODES[0];
    const badge = $('audio-active-badge');
    if (badge) {
      badge.textContent = modeObj.label;
      badge.className = 'px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-emerald-500/15 text-emerald-300 border-emerald-500/40 shrink-0';
    }
    const esEl = $('audio-hw-es8388');
    if (esEl) {
      esEl.textContent = audioStatus.es8388_detected ? 'Detected (I2C 0x10)' : 'Not Detected';
      esEl.className = 'font-mono font-semibold truncate text-right ' + (audioStatus.es8388_detected ? 'text-emerald-400' : 'text-zinc-500');
    }
    const jkEl = $('audio-hw-jack');
    if (jkEl) {
      jkEl.textContent = audioStatus.hp_inserted ? 'Plugged In' : 'Unplugged';
      jkEl.className = 'font-mono font-semibold truncate text-right ' + (audioStatus.hp_inserted ? 'text-emerald-400' : 'text-zinc-400');
    }
    const btEl = $('audio-hw-bt');
    if (btEl) {
      if (!audioStatus.bt_a2dp_en) {
        btEl.textContent = 'Radio Disabled';
        btEl.className = 'font-mono font-semibold truncate text-right text-zinc-500';
      } else if (snap.bt_connected) {
        btEl.textContent = snap.bt_speaker || 'Connected';
        btEl.className = 'font-mono font-semibold truncate text-right text-emerald-400';
      } else {
        btEl.textContent = snap.bt_connecting ? 'Connecting...' : 'Standby';
        btEl.className = 'font-mono font-semibold truncate text-right text-amber-400';
      }
    }
    const mEl = $('audio-hw-mute');
    if (mEl) {
      mEl.textContent = audioStatus.muted ? 'Muted' : 'Active';
      mEl.className = 'font-mono font-semibold truncate text-right ' + (audioStatus.muted ? 'text-amber-400' : 'text-emerald-400');
    }
  }

  async function saveAudioLiveConfig() {
    const f = readAudioConfigFields();
    const livePayload = {
      audio_output: f.audio_output,
      led_mode: f.led_mode,
      led_brightness: f.led_brightness
    };
    setStatusMsg('audio-live-msg', 'Applying audio & LED settings live...');
    const r = await apiSave('/config?noreboot=1', livePayload, { silent: true });
    if (r.ok) {
      Object.assign(configData, livePayload);
      Object.assign(audioCfg, livePayload);
      audioStatus.output = livePayload.audio_output;
      audioStatus.led_mode = livePayload.led_mode;
      audioStatus.led_brightness = livePayload.led_brightness;
      setStatusMsg('audio-live-msg', 'Saved & applied live.', 'ok');
      showToast('Audio & side LED settings applied.');
      updateStatus(true);
    } else {
      setStatusMsg('audio-live-msg', r.status ? ('Could not save (' + r.status + ').') : 'Could not reach player.', 'err');
    }
  }

  async function saveBtA2dpRadioConfig() {
    const nextEn = $('cfg-bt-a2dp-en') ? $('cfg-bt-a2dp-en').checked : true;
    const changed = nextEn !== !!configData.bt_a2dp_en;
    setStatusMsg('audio-bt-msg', changed ? 'Saving & restarting player...' : 'Saving...');
    const endpoint = changed ? '/config' : '/config?noreboot=1';
    const r = await apiSave(endpoint, { bt_a2dp_en: nextEn }, { silent: true });
    if (r.ok) {
      configData.bt_a2dp_en = nextEn;
      audioCfg.bt_a2dp_en = nextEn;
      audioStatus.bt_a2dp_en = nextEn;
      setStatusMsg('audio-bt-msg', changed ? 'Saved. Player is restarting to apply Bluetooth radio mode...' : 'Saved.', 'ok');
      showToast(changed ? 'Bluetooth radio mode saved — restarting player...' : 'Saved.');
      updateAudioStatusCard();
    } else {
      setStatusMsg('audio-bt-msg', r.status ? ('Could not save (' + r.status + ').') : 'Could not reach player.', 'err');
    }
  }

  function onAudioSubOpened() {
    mountAudioSubpage();
    applyAudioConfigToUi(audioCfg);
    updateAudioStatusCard();
    updateStatus(true);
  }

  // ===========================================================================
  // PART 2: M5STACK CI1302 OFFLINE VOICE CONTROL (ASR) HUB & SUBPAGES
  //   - #sub-asr        : Master Enable + Live CI1302 Status + Subpage Menu
  //   - #sub-asr-words  : Registered Voice Words (Search, Test, Inline Edit/Del)
  //   - #sub-asr-editor : Dedicated Add / Edit Wake Word or Command Form
  // ===========================================================================
  function mountAsrSubpage() {
    const hubRoot = $('sub-asr');
    const wordsRoot = $('sub-asr-words');
    const editorRoot = $('sub-asr-editor');
    if (!hubRoot || asrMounted) return;
    asrMounted = true;

    // -------------------------------------------------------------------------
    // SUBPAGE 1: ASR HUB (#sub-asr) — Master Enable, Live Status & Navigation
    // -------------------------------------------------------------------------
    hubRoot.innerHTML = '';
    const c1 = mkCard('space-y-3');
    const c1Top = mk('div', 'flex items-start justify-between gap-3');
    const c1Info = mk('div', 'min-w-0');
    const c1TitleRow = mk('div', 'flex items-center gap-2 flex-wrap');
    const c1H = mk('h3', 'text-sm font-bold text-white flex items-center gap-1.5');
    c1H.append(ic('mic', 'w-4 h-4 text-emerald-400 shrink-0'), mk('span', '', 'M5Stack ASR (CI1302)'));
    const readyBadge = Object.assign(mk('span', 'px-2 py-0.5 text-[10px] font-semibold rounded-md border bg-zinc-800 text-zinc-400 border-line', 'Checking'), { id: 'asr-ready-badge' });
    c1TitleRow.append(c1H, readyBadge);
    c1Info.append(c1TitleRow, mk('p', 'text-xs text-zinc-400 mt-1 leading-relaxed', 'Offline UART voice module on Port C. Assign wake words and voice command IDs to any player action.'));

    const swLbl = mk('label', 'relative inline-flex items-center cursor-pointer shrink-0 mt-0.5');
    swLbl.title = 'Enable or disable CI1302 offline voice recognition';
    const swIn = Object.assign(mk('input', 'sr-only peer'), { type: 'checkbox', id: 'cfg-asr-en', checked: !!asrCfg.asr_enabled });
    swIn.onchange = () => toggleAsrEnabledLive(swIn.checked);
    const swTrack = mk('div', "w-11 h-6 bg-elevated peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500");
    swLbl.append(swIn, swTrack);
    c1Top.append(c1Info, swLbl);

    const hwStrip = mk('div', 'p-3 rounded-xl bg-canvas border border-line space-y-2 text-xs');
    const hwTop = mk('div', 'flex items-center justify-between gap-2');
    hwTop.append(
      Object.assign(mk('span', 'font-mono text-[11px] text-zinc-400 truncate', 'Port C · RX 13 / TX 14 · 115200 baud'), { id: 'asr-uart-info' }),
      Object.assign(mk('span', 'font-mono text-[11px] text-emerald-400 font-semibold shrink-0 tabular-nums', '0 words'), { id: 'asr-word-count' })
    );
    const lastRow = mk('div', 'pt-2 border-t border-line/80 flex items-center justify-between gap-2');
    const lastLeft = mk('div', 'min-w-0 flex items-center gap-2');
    lastLeft.append(
      Object.assign(mk('span', 'w-2 h-2 rounded-full bg-zinc-600 shrink-0'), { id: 'asr-last-dot' }),
      Object.assign(mk('span', 'text-xs text-zinc-300 truncate', 'Last heard: waiting for voice command...'), { id: 'asr-last-readout' })
    );
    const refBtn = mkBtn({ id: 'asr-btn-refresh', cls: 'btn btn-sm min-h-[32px] px-2 text-xs shrink-0', icon: 'refresh-cw', icCls: 'w-3.5 h-3.5 text-emerald-400', title: 'Refresh ASR status & words', onClick: () => refreshAsrAll(true) });
    lastRow.append(lastLeft, refBtn);
    hwStrip.append(hwTop, lastRow);

    c1.append(c1Top, hwStrip);
    hubRoot.appendChild(c1);

    const hubMenu = mk('div', 'space-y-4');
    renderMenuGroups(hubMenu, [
      {
        heading: 'Voice Configuration',
        items: [
          { sub: 'asr-words', icon: 'list', title: 'Registered Voice Words', subText: 'Browse, filter, test & edit mapped commands', subId: 'asr-hub-words-sub' },
          { icon: 'plus-circle', title: 'Add / Edit Voice Word', subText: 'Register a wake word (0xFF) or CI1302 command ID', onClick: () => openNewAsrWordEditor('asr') }
        ]
      }
    ]);
    hubRoot.appendChild(hubMenu);

    // -------------------------------------------------------------------------
    // SUBPAGE 2: REGISTERED VOICE WORDS (#sub-asr-words)
    // -------------------------------------------------------------------------
    if (wordsRoot) {
      wordsRoot.innerHTML = '';
      const cWords = mkCard('space-y-3');
      const cWordsTop = mk('div', 'flex items-start justify-between gap-2');
      cWordsTop.append(
        mkCardHeader('Registered Voice Words', 'Change any action inline, test immediately, or tap Edit.', 'list'),
        mkBtn({ cls: 'btn btn-p btn-sm min-h-[36px] px-3 text-xs font-semibold shrink-0', icon: 'plus', icCls: 'w-3.5 h-3.5', label: 'Add Word', onClick: () => openNewAsrWordEditor('asr-words') })
      );

      const filterRow = mk('div', 'space-y-2');
      const searchWrap = mk('div', 'relative flex items-center');
      const sIc = mk('span', 'absolute left-3 text-zinc-400 pointer-events-none flex items-center');
      sIc.appendChild(ic('search', 'w-3.5 h-3.5'));
      const sIn = Object.assign(mk('input', 'inp pl-8 pr-8 py-2 text-xs w-full'), {
        type: 'search',
        id: 'asr-search-in',
        placeholder: 'Filter by phrase, hex ID, or action...'
      });
      sIn.oninput = () => { asrSearchQuery = (sIn.value || '').trim().toLowerCase(); renderAsrWordList(); };
      searchWrap.append(sIc, sIn);

      const metaBar = mk('div', 'flex items-center justify-between gap-2');
      const uartChkRow = mk('label', 'flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-canvas border border-line text-xs text-zinc-300 cursor-pointer flex-1 min-w-0');
      const uartTxt = mk('span', 'min-w-0 truncate', 'Also transmit 5-byte UART frame on Test');
      const uartCb = Object.assign(mk('input', 'w-4 h-4 accent-emerald-500 rounded shrink-0'), { type: 'checkbox', id: 'asr-test-uart-cb', checked: asrSendUartOnTest });
      uartCb.onchange = () => { asrSendUartOnTest = uartCb.checked; };
      uartChkRow.append(uartTxt, uartCb);
      const listCnt = Object.assign(mk('span', 'font-mono text-xs text-zinc-400 tabular-nums shrink-0 px-1', '0 words'), { id: 'asr-list-count' });
      metaBar.append(uartChkRow, listCnt);
      filterRow.append(searchWrap, metaBar);

      const wordList = Object.assign(mk('div', 'space-y-2'), { id: 'asr-words-list' });
      cWords.append(cWordsTop, filterRow, wordList);
      wordsRoot.appendChild(cWords);
    }

    // -------------------------------------------------------------------------
    // SUBPAGE 3: ADD / EDIT VOICE WORD (#sub-asr-editor)
    // -------------------------------------------------------------------------
    if (editorRoot) {
      editorRoot.innerHTML = '';
      const cEd = mkCard('space-y-3.5');
      cEd.id = 'asr-editor-card';
      const cEdHdr = mk('div', 'flex items-center justify-between gap-2');
      const cEdHWrap = mk('div', 'min-w-0');
      const cEdH = Object.assign(mk('h3', 'text-sm font-bold text-white flex items-center gap-1.5'), { id: 'asr-form-title' });
      cEdH.append(ic('plus-circle', 'w-4 h-4 text-emerald-400 shrink-0'), Object.assign(mk('span', '', 'Add Wake Word or Command'), { id: 'asr-form-title-txt' }));
      cEdHWrap.append(cEdH, mk('p', 'text-xs text-zinc-400 mt-0.5', 'Match the numeric or hex ID (0–255 / 0x00–0xFF) sent by your CI1302 voice model.'));
      const cancelEditBtn = mkBtn({ id: 'asr-cancel-edit', cls: 'hidden btn btn-sm min-h-[34px] text-zinc-400 hover:text-white shrink-0', label: 'Cancel', onClick: cancelAsrWordEditor });
      cEdHdr.append(cEdHWrap, cancelEditBtn);

      const kindBar = mk('div', 'grid grid-cols-2 gap-1 p-1 rounded-xl bg-canvas border border-line');
      const kindCmdBtn = mk('button', 'asr-kind-btn min-h-[36px] rounded-lg text-xs font-semibold transition-colors bg-emerald-500 text-zinc-950', 'Voice Command');
      kindCmdBtn.type = 'button'; kindCmdBtn.dataset.ak = 'cmd'; kindCmdBtn.onclick = () => setAsrFormKind('cmd');
      const kindWakeBtn = mk('button', 'asr-kind-btn min-h-[36px] rounded-lg text-xs font-semibold transition-colors text-zinc-400 hover:text-white', 'Wake Word');
      kindWakeBtn.type = 'button'; kindWakeBtn.dataset.ak = 'wake'; kindWakeBtn.onclick = () => setAsrFormKind('wake');
      kindBar.append(kindCmdBtn, kindWakeBtn);

      const formBody = mk('div', 'space-y-3');

      const idWrap = mk('div', 'space-y-1.5');
      const idLblRow = mk('div', 'flex items-center justify-between gap-2');
      const idLbl = mk('label', 'text-xs text-zinc-400', 'CI1302 Command ID (0–255 or 0x00–0xFF)');
      idLbl.htmlFor = 'asr-in-id';
      const hexPreview = Object.assign(mk('span', 'font-mono text-[11px] font-semibold text-emerald-400 tabular-nums', '0x01 · #1'), { id: 'asr-id-hex-preview' });
      idLblRow.append(idLbl, hexPreview);
      const idIn = Object.assign(mk('input', 'inp font-mono text-xs'), { type: 'text', id: 'asr-in-id', placeholder: 'e.g. 1 or 0xFF', value: '1' });
      idIn.oninput = syncAsrIdHexPreview;
      idWrap.append(idLblRow, idIn);

      const phrWrap = mk('div', 'space-y-1.5');
      const phrLbl = mk('label', 'block text-xs text-zinc-400', 'Spoken Word / Phrase (1–48 chars)');
      phrLbl.htmlFor = 'asr-in-phrase';
      const phrIn = Object.assign(mk('input', 'inp text-xs'), { type: 'text', id: 'asr-in-phrase', maxLength: 48, placeholder: 'e.g. Hi M5, play pause, volume up' });
      phrWrap.append(phrLbl, phrIn);

      const actWrap = mk('div', 'space-y-1.5');
      const actLbl = mk('label', 'block text-xs text-zinc-400', 'Player Action');
      actLbl.htmlFor = 'asr-in-action';
      const actSel = mk('select', 'inp text-xs min-h-[44px]');
      actSel.id = 'asr-in-action';
      populateSelect(actSel, getUnifiedActions(), { selected: 'toggle' });
      actWrap.append(actLbl, actSel);

      const enLbl = mk('label', 'flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer pt-0.5');
      const enCb = Object.assign(mk('input', 'w-4 h-4 accent-emerald-500 rounded'), { type: 'checkbox', id: 'asr-in-enabled', checked: true });
      enLbl.append(enCb, mk('span', '', 'Word enabled (triggers mapped action when spoken)'));

      formBody.append(idWrap, phrWrap, actWrap, enLbl);

      const formFoot = mk('div', 'pt-2 border-t border-line space-y-2');
      formFoot.append(
        mkBtn({ id: 'asr-save-word-btn', cls: 'btn btn-p w-full min-h-[46px] text-sm font-semibold', icon: 'check', label: 'Save', onClick: saveAsrWordFromForm }),
        Object.assign(mk('div', 'text-xs font-medium text-center min-h-[16px]', ''), { id: 'asr-form-msg' })
      );

      cEd.append(cEdHdr, kindBar, formBody, formFoot);
      editorRoot.appendChild(cEd);
    }

    syncAsrIdHexPreview();
    applyAsrConfigToUi(asrCfg);
    updateAsrStatusCard();
    renderAsrWordList();
    [hubRoot, wordsRoot, editorRoot].forEach(el => { if (el) refreshIcons(el); });
  }

  function setAsrFormKind(kind) {
    const isWake = kind === 'wake';
    document.querySelectorAll('.asr-kind-btn').forEach(b => {
      const on = b.dataset.ak === kind;
      b.className = 'asr-kind-btn min-h-[36px] rounded-lg text-xs font-semibold transition-colors ' +
        (on ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white');
    });
    if (editingWordId === null) {
      if (isWake) {
        if ($('asr-in-id')) $('asr-in-id').value = '0xFF';
        if ($('asr-in-phrase') && !$('asr-in-phrase').value.trim()) $('asr-in-phrase').placeholder = 'e.g. Hi M5 (Wake Word)';
        if ($('asr-in-action')) $('asr-in-action').value = 'none';
      } else {
        if ($('asr-in-id')) $('asr-in-id').value = String(suggestNextWordId());
        if ($('asr-in-phrase') && !$('asr-in-phrase').value.trim()) $('asr-in-phrase').placeholder = 'e.g. play pause, volume up';
        if ($('asr-in-action') && $('asr-in-action').value === 'none') $('asr-in-action').value = 'toggle';
      }
      syncAsrIdHexPreview();
    }
  }

  function suggestNextWordId() {
    const used = new Set(asrWords.map(w => w.id));
    for (let i = 1; i <= 254; i++) {
      if (!used.has(i)) return i;
    }
    return 1;
  }

  function syncAsrIdHexPreview() {
    const el = $('asr-id-hex-preview');
    const inp = $('asr-in-id');
    if (!el || !inp) return;
    const id = parseCommandId(inp.value);
    if (!Number.isInteger(id) || id < 0 || id > 255) {
      el.textContent = 'Enter 0–255 or 0x00–0xFF';
      el.className = 'font-mono text-[11px] font-semibold text-amber-400 tabular-nums';
    } else {
      el.textContent = toHexByte(id) + ' · #' + id;
      el.className = 'font-mono text-[11px] font-semibold text-emerald-400 tabular-nums';
    }
  }

  function resetAsrWordForm() {
    editingWordId = null;
    if ($('asr-form-title-txt')) $('asr-form-title-txt').textContent = 'Add Wake Word or Command';
    if (activeSettingsPage === 'asr-editor' && $('settings-sub-title')) $('settings-sub-title').textContent = 'Add Voice Word';
    show('asr-cancel-edit', editorReturnTarget === 'asr-words');
    if ($('asr-in-id')) { $('asr-in-id').value = String(suggestNextWordId()); $('asr-in-id').disabled = false; }
    if ($('asr-in-phrase')) $('asr-in-phrase').value = '';
    if ($('asr-in-action')) $('asr-in-action').value = 'toggle';
    if ($('asr-in-enabled')) $('asr-in-enabled').checked = true;
    setAsrFormKind('cmd');
    setStatusMsg('asr-form-msg', '');
    syncAsrIdHexPreview();
  }

  function populateEditorForWord(word) {
    if (!word) return;
    editingWordId = word.id;
    if ($('asr-form-title-txt')) $('asr-form-title-txt').textContent = 'Edit Voice Word (' + toHexByte(word.id) + ')';
    if ($('settings-sub-title')) $('settings-sub-title').textContent = 'Edit Voice Word';
    show('asr-cancel-edit', true);
    if ($('asr-in-id')) { $('asr-in-id').value = String(word.id); $('asr-in-id').disabled = true; }
    if ($('asr-in-phrase')) $('asr-in-phrase').value = word.phrase || '';
    if ($('asr-in-action')) $('asr-in-action').value = word.action || 'none';
    if ($('asr-in-enabled')) $('asr-in-enabled').checked = word.enabled !== false;
    setAsrFormKind(word.action === 'none' || /wake/i.test(word.phrase || '') ? 'wake' : 'cmd');
    setStatusMsg('asr-form-msg', '');
    syncAsrIdHexPreview();
    setTimeout(() => { if ($('asr-in-phrase')) $('asr-in-phrase').focus(); }, 40);
  }

  function openNewAsrWordEditor(returnTo) {
    pendingEditorWord = null;
    editorReturnTarget = returnTo || 'asr';
    openSettingsSub('asr-editor');
  }

  function startEditAsrWord(word) {
    if (!word) return;
    pendingEditorWord = Object.assign({}, word);
    editorReturnTarget = 'asr-words';
    openSettingsSub('asr-editor');
  }

  function cancelAsrWordEditor() {
    const cameFromList = editorReturnTarget === 'asr-words';
    resetAsrWordForm();
    if (cameFromList) closeSettingsSub();
  }

  async function saveAsrWordFromForm() {
    const wasEditing = editingWordId !== null;
    const idVal = wasEditing ? editingWordId : parseCommandId($('asr-in-id') ? $('asr-in-id').value : '');
    const phrase = ($('asr-in-phrase') ? $('asr-in-phrase').value : '').trim();
    const action = ($('asr-in-action') && $('asr-in-action').value) || 'none';
    const enabled = $('asr-in-enabled') ? $('asr-in-enabled').checked : true;

    if (!Number.isInteger(idVal) || idVal < 0 || idVal > 255) {
      setStatusMsg('asr-form-msg', 'Command ID must be between 0 and 255 (or 0x00–0xFF).', 'err');
      return;
    }
    if (!phrase || phrase.length > 48) {
      setStatusMsg('asr-form-msg', 'Enter a spoken phrase (1–48 characters).', 'err');
      return;
    }

    const entry = { id: idVal, phrase, action, enabled };
    setStatusMsg('asr-form-msg', 'Saving voice word...');
    const res = await apiSave('/asr/words', entry, { silent: true });
    if (res.ok) {
      upsertLocalWord(entry);
      showToast((wasEditing ? 'Updated "' : 'Saved "') + phrase + '" (' + toHexByte(idVal) + ').');
      await fetchAsrWords();
      await pollAsrStatus();
      if (editorReturnTarget === 'asr-words') {
        resetAsrWordForm();
        closeSettingsSub();
      } else {
        resetAsrWordForm();
        setStatusMsg('asr-form-msg', 'Saved "' + phrase + '" (' + toHexByte(idVal) + ') → ' + actionLabel(action) + '.', 'ok');
      }
    } else {
      let errMsg = res.status ? ('Save failed (' + res.status + ').') : 'Could not reach player.';
      if (res.res) {
        try {
          const j = await res.res.json();
          if (j && j.error) errMsg = j.error;
        } catch (_) {}
      }
      setStatusMsg('asr-form-msg', errMsg, 'err');
    }
  }

  function upsertLocalWord(entry) {
    const clean = {
      id: entry.id,
      hex: toHexByte(entry.id),
      phrase: entry.phrase,
      action: entry.action || 'none',
      enabled: entry.enabled !== false
    };
    const idx = asrWords.findIndex(w => w.id === clean.id);
    if (idx >= 0) asrWords[idx] = clean;
    else asrWords.push(clean);
    asrWords.sort((a, b) => a.id - b.id);
    if (!asrCfg.asr_map || typeof asrCfg.asr_map !== 'object') asrCfg.asr_map = {};
    asrCfg.asr_map[String(clean.id)] = clean.enabled ? clean.action : 'none';
    renderAsrWordList();
  }

  async function updateAsrWordInline(word, patch) {
    const updated = {
      id: word.id,
      phrase: patch.phrase !== undefined ? patch.phrase : word.phrase,
      action: patch.action !== undefined ? patch.action : word.action,
      enabled: patch.enabled !== undefined ? patch.enabled : word.enabled
    };
    const res = await apiSave('/asr/words', updated, { silent: true });
    if (res.ok) {
      upsertLocalWord(updated);
      showToast('Updated "' + updated.phrase + '" → ' + (updated.enabled ? actionLabel(updated.action) : 'Disabled'));
      pollAsrStatus();
    } else {
      showToast('Could not update voice word.', true);
      renderAsrWordList();
    }
  }

  async function deleteAsrWord(id) {
    let ok = false;
    try {
      const r = await fetch(apiUrl('/asr/words?id=' + encodeURIComponent(String(id))), { method: 'DELETE' });
      ok = !!(r && r.ok);
    } catch (_) {}
    if (!ok) {
      try {
        const r2 = await fetch(apiUrl('/asr/words/delete?id=' + encodeURIComponent(String(id))), { method: 'POST' });
        ok = !!(r2 && r2.ok);
      } catch (_) {}
    }
    if (ok) {
      asrWords = asrWords.filter(w => w.id !== id);
      if (asrCfg.asr_map) delete asrCfg.asr_map[String(id)];
      if (editingWordId === id) resetAsrWordForm();
      renderAsrWordList();
      pollAsrStatus();
      showToast('Deleted voice word ' + toHexByte(id) + '.');
    } else {
      showToast('Could not delete voice word on player.', true);
    }
  }

  async function testAsrWord(word) {
    const body = { id: word.id, send_uart: !!asrSendUartOnTest };
    const r = await apiSave('/asr/test', body, { silent: true });
    if (r.ok) {
      let data = null;
      try { data = await r.res.json(); } catch (_) {}
      const phr = (data && data.phrase) || word.phrase || toHexByte(word.id);
      const act = (data && data.action) || word.action || 'none';
      asrStatus.last_cmd_id = word.id;
      asrStatus.last_cmd_hex = toHexByte(word.id);
      asrStatus.last_phrase = phr;
      asrStatus.last_action = act;
      updateAsrStatusCard();
      showToast('Triggered "' + phr + '" → ' + actionLabel(act) + (asrSendUartOnTest ? ' (+UART)' : ''));
      updateStatus(true);
    } else {
      showToast('Could not trigger ASR test on player.', true);
    }
  }

  async function toggleAsrEnabledLive(en) {
    asrCfg.asr_enabled = !!en;
    asrStatus.enabled = !!en;
    updateAsrStatusCard();
    const r = await apiSave('/config?noreboot=1', { asr_enabled: !!en }, { silent: true });
    if (r.ok) {
      configData.asr_enabled = !!en;
      showToast(en ? 'Voice Control (ASR) enabled.' : 'Voice Control (ASR) disabled.');
      syncAudioOutputUi();
      pollAsrStatus();
    } else {
      showToast('Could not save ASR state to player.', true);
    }
  }

  function renderAsrWordList() {
    const list = $('asr-words-list');
    if (!list) return;
    list.innerHTML = '';

    const q = asrSearchQuery;
    const filtered = asrWords.filter(w => {
      if (!q) return true;
      return (w.phrase || '').toLowerCase().includes(q) ||
        toHexByte(w.id).toLowerCase().includes(q) ||
        String(w.id).includes(q) ||
        (w.action || '').toLowerCase().includes(q) ||
        actionLabel(w.action).toLowerCase().includes(q);
    });

    const totalCnt = asrLoaded ? asrWords.length : (asrStatus.word_count || asrWords.length || 0);
    if ($('asr-list-count')) {
      $('asr-list-count').textContent = filtered.length + (filtered.length === 1 ? ' word' : ' words');
    }
    if ($('asr-word-count')) {
      $('asr-word-count').textContent = totalCnt + (totalCnt === 1 ? ' word' : ' words');
    }
    if ($('asr-hub-words-sub')) {
      $('asr-hub-words-sub').textContent = totalCnt > 0
        ? (totalCnt + (totalCnt === 1 ? ' word registered' : ' words registered') + ' · Browse, test & edit')
        : 'Browse, filter, test & edit mapped commands';
    }

    if (!filtered.length) {
      const empty = mk('div', 'p-5 rounded-xl bg-canvas border border-line text-center space-y-2.5');
      empty.append(
        mk('div', 'text-xs font-semibold text-zinc-300', q ? ('No voice words match "' + q + '"') : 'No voice words registered yet'),
        mk('div', 'text-[11px] text-zinc-500', q ? 'Clear the search box to see all words.' : 'Add a wake word or command ID from your firmware voice model.')
      );
      if (!q) {
        const empActs = mk('div', 'flex items-center justify-center pt-1');
        empActs.append(
          mkBtn({ cls: 'btn btn-p btn-sm min-h-[36px] px-3 text-xs', icon: 'plus', icCls: 'w-3.5 h-3.5', label: 'Add Word', onClick: () => openNewAsrWordEditor('asr-words') })
        );
        empty.appendChild(empActs);
      }
      list.appendChild(empty);
      refreshIcons(list);
      return;
    }

    const actions = getUnifiedActions();
    filtered.forEach(w => {
      const isWake = w.action === 'none' || /wake/i.test(w.phrase || '');
      const card = mk('div', 'p-3 rounded-xl bg-canvas border border-line space-y-2.5 ' + (w.enabled === false ? 'opacity-60' : ''));

      const top = mk('div', 'flex items-center justify-between gap-2');
      const left = mk('div', 'flex items-center gap-2 min-w-0 flex-1');
      const idBadge = mk('span', 'px-1.5 py-0.5 rounded-md font-mono text-[11px] font-bold shrink-0 border ' +
        (isWake ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'),
        toHexByte(w.id));
      const phrWrap = mk('div', 'min-w-0');
      phrWrap.append(
        mk('div', 'text-xs font-bold text-white truncate', w.phrase || ('Command #' + w.id)),
        mk('div', 'text-[10px] font-mono text-zinc-500', 'ID #' + w.id + (isWake ? ' · Wake / Reference' : ''))
      );
      left.append(idBadge, phrWrap);

      const enChk = Object.assign(mk('input', 'w-4 h-4 accent-emerald-500 rounded shrink-0 cursor-pointer'), {
        type: 'checkbox',
        checked: w.enabled !== false,
        title: w.enabled !== false ? 'Enabled' : 'Disabled'
      });
      enChk.onchange = () => updateAsrWordInline(w, { enabled: enChk.checked });
      top.append(left, enChk);

      const bottom = mk('div', 'flex items-center gap-1.5');
      const sel = mk('select', 'inp text-xs py-1.5 h-9 flex-1 min-w-0');
      populateSelect(sel, actions, { selected: w.action || 'none' });
      sel.onchange = () => updateAsrWordInline(w, { action: sel.value });

      const testBtn = mkBtn({ cls: 'btn btn-sm h-9 px-2.5 text-xs text-emerald-400 shrink-0', icon: 'play', icCls: 'w-3 h-3', label: 'Test', onClick: () => testAsrWord(w) });
      const editBtn = mkBtn({ cls: 'btn ic-btn h-9 w-9 shrink-0', icon: 'pencil', icCls: 'w-3.5 h-3.5', title: 'Edit phrase or ID', ariaLabel: 'Edit ' + (w.phrase || w.id), onClick: () => startEditAsrWord(w) });
      const delBtn = mkDelConfirmBtn({
        scope: 'asr',
        key: String(w.id),
        label: 'Delete ' + (w.phrase || toHexByte(w.id)),
        iconSize: 'w-3.5 h-3.5',
        cfmCls: 'btn btn-sm h-9 bg-red-600 border-transparent text-white',
        onRender: renderAsrWordList,
        onConfirm: () => deleteAsrWord(w.id)
      });

      bottom.append(sel, testBtn, editBtn, delBtn);
      card.append(top, bottom);
      list.appendChild(card);
    });
    refreshIcons(list);
  }

  function updateAsrStatusCard() {
    if (!asrMounted) return;
    if ($('cfg-asr-en')) $('cfg-asr-en').checked = !!asrCfg.asr_enabled;
    const badge = $('asr-ready-badge');
    if (badge) {
      if (!asrCfg.asr_enabled) {
        badge.textContent = 'Disabled';
        badge.className = 'px-2 py-0.5 text-[10px] font-semibold rounded-md border bg-zinc-800 text-zinc-400 border-line';
      } else if (asrStatus.ready) {
        badge.textContent = 'Ready';
        badge.className = 'px-2 py-0.5 text-[10px] font-semibold rounded-md border bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      } else {
        badge.textContent = 'Waiting UART';
        badge.className = 'px-2 py-0.5 text-[10px] font-semibold rounded-md border bg-amber-500/15 text-amber-300 border-amber-500/40';
      }
    }
    const uartEl = $('asr-uart-info');
    if (uartEl) {
      const rx = asrStatus.uart_rx || 13;
      const tx = asrStatus.uart_tx || 14;
      const baud = asrStatus.baud || 115200;
      uartEl.textContent = 'Port C · RX ' + rx + ' / TX ' + tx + ' · ' + baud + ' baud';
    }
    const cntEl = $('asr-word-count');
    const cnt = asrLoaded ? asrWords.length : (asrStatus.word_count || asrWords.length || 0);
    if (cntEl) cntEl.textContent = cnt + (cnt === 1 ? ' word' : ' words');
    if ($('asr-hub-words-sub')) {
      $('asr-hub-words-sub').textContent = cnt > 0
        ? (cnt + (cnt === 1 ? ' word registered' : ' words registered') + ' · Browse, test & edit')
        : 'Browse, filter, test & edit mapped commands';
    }
    const dot = $('asr-last-dot');
    const readout = $('asr-last-readout');
    if (readout) {
      if (asrStatus.last_cmd_id >= 0) {
        const hex = asrStatus.last_cmd_hex || toHexByte(asrStatus.last_cmd_id);
        const phr = asrStatus.last_phrase ? ('"' + asrStatus.last_phrase + '"') : ('ID #' + asrStatus.last_cmd_id);
        const act = asrStatus.last_action ? (' → ' + actionLabel(asrStatus.last_action)) : '';
        readout.textContent = 'Last: ' + hex + ' ' + phr + act;
        readout.className = 'text-xs text-emerald-300 font-medium truncate';
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0';
      } else {
        readout.textContent = asrCfg.asr_enabled ? 'Last heard: waiting for voice command...' : 'Voice recognition is turned off';
        readout.className = 'text-xs text-zinc-400 truncate';
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-zinc-600 shrink-0';
      }
    }
  }

  async function pollAsrStatus() {
    const d = await apiGet('/asr/status', null);
    if (!d || typeof d !== 'object') return;
    if (d.enabled !== undefined) { asrStatus.enabled = !!d.enabled; asrCfg.asr_enabled = !!d.enabled; }
    if (d.ready !== undefined) asrStatus.ready = !!d.ready;
    if (d.uart_rx !== undefined) asrStatus.uart_rx = d.uart_rx;
    if (d.uart_tx !== undefined) asrStatus.uart_tx = d.uart_tx;
    if (d.baud !== undefined) asrStatus.baud = d.baud;
    if (d.word_count !== undefined) asrStatus.word_count = d.word_count;
    if (d.last_cmd_id !== undefined) asrStatus.last_cmd_id = d.last_cmd_id;
    if (d.last_cmd_hex !== undefined) asrStatus.last_cmd_hex = d.last_cmd_hex || '';
    if (d.last_phrase !== undefined) asrStatus.last_phrase = d.last_phrase || '';
    if (d.last_action !== undefined) asrStatus.last_action = d.last_action || '';
    if (d.last_ms !== undefined) asrStatus.last_ms = d.last_ms || 0;
    updateAsrStatusCard();
  }

  async function fetchAsrWords() {
    const list = await apiGet('/asr/words', null);
    if (Array.isArray(list)) {
      asrLoaded = true;
      asrWords = list
        .filter(w => w && typeof w === 'object' && Number.isInteger(Number(w.id)))
        .map(w => ({
          id: Math.max(0, Math.min(255, parseInt(w.id, 10))),
          hex: w.hex || toHexByte(w.id),
          phrase: String(w.phrase || ''),
          action: String(w.action || 'none'),
          enabled: w.enabled !== false
        }))
        .sort((a, b) => a.id - b.id);
    } else if (!asrLoaded && asrCfg.asr_map && typeof asrCfg.asr_map === 'object') {
      // Fallback seed from config.asr_map when player /asr/words is unreachable
      asrWords = Object.entries(asrCfg.asr_map).map(([k, v]) => {
        const id = parseCommandId(k);
        return Number.isInteger(id) ? { id, hex: toHexByte(id), phrase: 'Command #' + id, action: String(v || 'none'), enabled: true } : null;
      }).filter(Boolean).sort((a, b) => a.id - b.id);
    }
    renderAsrWordList();
    if (editingWordId === null && $('asr-in-id') && !$('asr-in-phrase').value.trim()) {
      $('asr-in-id').value = String(suggestNextWordId());
      syncAsrIdHexPreview();
    }
  }

  async function refreshAsrAll(isManual) {
    const btn = $('asr-btn-refresh');
    if (btn && isManual) btn.disabled = true;
    try {
      await Promise.all([pollAsrStatus(), fetchAsrWords()]);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function applyAsrConfigToUi(c) {
    if (c) {
      if (c.asr_enabled !== undefined) asrCfg.asr_enabled = !!c.asr_enabled;
      if (c.asr_map && typeof c.asr_map === 'object') asrCfg.asr_map = Object.assign({}, c.asr_map);
    }
    updateAsrStatusCard();
  }

  function readAsrConfigFields() {
    return {
      asr_enabled: $('cfg-asr-en') ? $('cfg-asr-en').checked : !!asrCfg.asr_enabled,
      asr_map: Object.assign({}, asrCfg.asr_map || {})
    };
  }

  function onAsrSubOpened(target) {
    mountAsrSubpage();
    applyAsrConfigToUi(asrCfg);
    if (target === 'asr-editor') {
      if (pendingEditorWord) {
        const w = pendingEditorWord;
        pendingEditorWord = null;
        populateEditorForWord(w);
      } else {
        resetAsrWordForm();
      }
    }
    refreshAsrAll(false);
    if (!asrPollTimer) {
      asrPollTimer = setInterval(() => {
        const inAsr = window.ASR_SUBPAGES ? window.ASR_SUBPAGES.has(activeSettingsPage) : activeSettingsPage === 'asr';
        if (inAsr && !document.hidden) pollAsrStatus();
      }, 3000);
    }
  }

  function onAsrSubClosed() {
    if (asrPollTimer) { clearInterval(asrPollTimer); asrPollTimer = null; }
  }

  Object.assign(window, {
    mountAudioSubpage, readAudioConfigFields, applyAudioConfigToUi, updateAudioStatusCard,
    saveAudioLiveConfig, saveBtA2dpRadioConfig, onAudioSubOpened,
    mountAsrSubpage, readAsrConfigFields, applyAsrConfigToUi, updateAsrStatusCard,
    openNewAsrWordEditor, startEditAsrWord,
    pollAsrStatus, fetchAsrWords, refreshAsrAll, onAsrSubOpened, onAsrSubClosed
  });
})();
