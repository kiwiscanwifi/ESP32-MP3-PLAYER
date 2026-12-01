// Build: 261129
// Lazy Feature Module: Help Center Hub & Sub-Pages (Player Not Responding, Voice Control, Audio Guide, About, Contact)
(function () {
  let mounted = false;

  const SUPPORT_CONTACT = {
    name: '[Your Name or Company]',
    email: '[support@example.com]',
    website: '[https://example.com]',
    phone: '[+64 00 000 0000]'
  };

  function fmtAgo(ts) {
    if (!ts) return 'Not connected yet in this session';
    const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 5) return 'Just now';
    if (sec < 60) return sec + 's ago';
    const min = Math.floor(sec / 60);
    if (min < 60) return min + 'm ' + (sec % 60) + 's ago';
    return Math.floor(min / 60) + 'h ' + (min % 60) + 'm ago';
  }

  function addInfoRow(list, label, value, id, valCls) {
    const row = mk('div', 'px-3 py-2 flex items-center justify-between gap-2 text-xs');
    row.append(
      mk('span', 'text-zinc-400 shrink-0', label),
      Object.assign(mk('span', 'font-mono font-semibold text-right truncate ' + (valCls || 'text-zinc-200'), value), id ? { id } : {})
    );
    list.appendChild(row);
  }

  function mountHelpPages() {
    const hub = $('sub-help');
    if (!hub || mounted) return;
    mounted = true;

    // -------------------------------------------------------------------------
    // 1. HELP HUB (#sub-help)
    // -------------------------------------------------------------------------
    hub.innerHTML = '';
    const intro = mkCard('space-y-2');
    intro.appendChild(mkCardHeader('Help & Support', 'Troubleshooting guides, Core2 hardware manuals, version info, and support contacts.', 'circle-help'));
    const hubStatusStrip = Object.assign(mk('div', 'p-3 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2 text-xs'), { id: 'help-hub-conn-strip' });
    const hsLeft = mk('div', 'flex items-center gap-2 min-w-0');
    hsLeft.append(
      Object.assign(mk('span', 'w-2 h-2 rounded-full bg-zinc-500 shrink-0'), { id: 'help-hub-dot' }),
      Object.assign(mk('span', 'text-zinc-300 truncate font-medium', 'Checking player connection...'), { id: 'help-hub-conn-txt' })
    );
    hsLeft.id = 'help-hub-conn-left';
    hubStatusStrip.append(
      hsLeft,
      mkBtn({ cls: 'btn btn-sm min-h-[32px] px-2.5 text-xs shrink-0', icon: 'refresh-cw', icCls: 'w-3.5 h-3.5 text-emerald-400', label: 'Check', onClick: () => manualRefresh() })
    );
    intro.appendChild(hubStatusStrip);
    hub.appendChild(intro);

    const menuWrap = mk('div', 'space-y-4');
    renderMenuGroups(menuWrap, [
      {
        heading: 'Troubleshooting',
        items: [
          {
            sub: 'help-connection',
            icon: 'wifi-off',
            badgeCls: 'bg-red-500/15 border border-red-500/30 text-red-400',
            title: 'Player Not Responding',
            subText: 'Why hardware goes offline & step-by-step recovery',
            subId: 'help-hub-conn-sub'
          }
        ]
      },
      {
        heading: 'Hardware & Guides',
        items: [
          { sub: 'help-voice', icon: 'mic', title: 'Voice Control (M5Stack ASR)', subText: 'CI1302 wake words, command IDs & action mapping' },
          { sub: 'help-audio', icon: 'headphones', title: 'Audio Output & Quick Start', subText: 'Bluetooth, 3.5mm ES8388, built-in speaker & LEDs' }
        ]
      },
      {
        heading: 'Information & Support',
        items: [
          { sub: 'help-about', icon: 'info', title: 'About This Player', subText: 'App version, firmware & Core2 AWS hardware specs' },
          { sub: 'help-contact', icon: 'mail', title: 'Contact & Support', subText: 'Developer contact details & diagnostic summary' }
        ]
      }
    ]);
    hub.appendChild(menuWrap);

    // -------------------------------------------------------------------------
    // 2. PLAYER NOT RESPONDING & TROUBLESHOOTING (#sub-help-connection)
    // -------------------------------------------------------------------------
    const pConn = $('sub-help-connection');
    if (pConn) {
      pConn.innerHTML = '';

      const liveCard = mkCard('space-y-3');
      const liveTop = mk('div', 'flex items-start justify-between gap-2');
      liveTop.append(
        mkCardHeader('Player Connection Status', 'Live reachability check between this browser and your Core2 MP3 player.', 'activity'),
        Object.assign(mk('span', 'px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-elevated text-zinc-300 border-line shrink-0', 'Checking'), { id: 'help-conn-badge' })
      );
      const liveBox = mk('div', 'rounded-xl bg-canvas border border-line divide-y divide-line');
      addInfoRow(liveBox, 'Target Player', window.location.origin, 'help-conn-target');
      addInfoRow(liveBox, 'Last Response', 'Checking...', 'help-conn-last');
      addInfoRow(liveBox, 'Last Error', 'None', 'help-conn-err');

      const liveActs = mk('div', 'grid grid-cols-2 gap-2');
      liveActs.append(
        mkBtn({ cls: 'btn btn-p min-h-[44px] text-xs font-semibold', icon: 'refresh-cw', icCls: 'w-4 h-4', label: 'Retry Connection', onClick: () => retryHardwareFromHelp() }),
        mkBtn({ cls: 'btn min-h-[44px] text-xs font-semibold', icon: 'arrow-left-right', icCls: 'w-4 h-4 text-emerald-400', label: 'Switch Player', onClick: () => openSettingsSub('players') })
      );
      liveCard.append(liveTop, liveBox, liveActs);

      const whyCard = mkCard('space-y-3');
      whyCard.appendChild(mkCardHeader('What Happened? Common Causes', 'When the red "Not Responding" banner appears, this web app cannot reach the ESP32 player over your network.', 'help-circle'));
      const reasons = [
        { icon: 'power', title: 'Player Powered Off or Low Battery', desc: 'Check the Core2 screen and side power LED. Plug in USB-C power (5V) or press the side power button for 2 seconds.' },
        { icon: 'rotate-cw', title: 'Restarting After a Settings or Firmware Update', desc: 'Saving Wi-Fi, Ethernet, Bluetooth radio, or OTA updates reboots the Core2. Wait 10–15 seconds and tap Retry Connection.' },
        { icon: 'wifi-off', title: 'Wi-Fi or Ethernet Disconnected', desc: 'Verify your phone or computer is on the same home Wi-Fi network as the player, and check the Ethernet cable if using W5500 LAN.' },
        { icon: 'network', title: 'Player IP Address Changed (DHCP)', desc: 'If your router assigned a new IP address, tap Switch Player above to scan nearby players or connect via mDNS (e.g. http://mp3.local).' },
        { icon: 'shield-alert', title: 'Busy SD Card or Temporary Lockup', desc: 'If the Core2 screen is frozen, hold the side power button for 6 seconds to force a power-off, then press it again to restart.' }
      ];
      const reasonList = mk('div', 'space-y-2');
      reasons.forEach(r => {
        const item = mk('div', 'p-3 rounded-xl bg-canvas border border-line flex items-start gap-2.5');
        item.append(
          mk('div', 'w-8 h-8 rounded-lg bg-elevated text-amber-400 flex items-center justify-center shrink-0 mt-0.5'),
          mk('div', 'min-w-0 space-y-0.5')
        );
        item.firstChild.appendChild(ic(r.icon, 'w-4 h-4'));
        item.lastChild.append(
          mk('div', 'text-xs font-bold text-white', r.title),
          mk('p', 'text-[11px] text-zinc-400 leading-relaxed', r.desc)
        );
        reasonList.appendChild(item);
      });
      whyCard.appendChild(reasonList);

      const stepsCard = mkCard('space-y-2.5');
      stepsCard.appendChild(mkCardHeader('Quick Recovery Checklist', 'Follow these steps in order if the player stays offline:', 'list-checks'));
      const steps = [
        '1. Confirm the Core2 screen is awake and check the IP address shown on its display.',
        '2. Confirm your phone/PC is connected to the same local network (turn off cellular-only or VPN if active).',
        '3. Tap "Retry Connection" above, or open "Switch Player" to rediscover players on your LAN.',
        '4. If still unreachable after 30 seconds, power-cycle the Core2 via USB-C or the side power button.'
      ];
      const sBox = mk('div', 'p-3 rounded-xl bg-canvas border border-line space-y-1.5 text-xs text-zinc-300 leading-relaxed');
      steps.forEach(s => sBox.appendChild(mk('p', '', s)));
      stepsCard.appendChild(sBox);

      pConn.append(liveCard, whyCard, stepsCard);
    }

    // -------------------------------------------------------------------------
    // 3. VOICE CONTROL GUIDE (#sub-help-voice)
    // -------------------------------------------------------------------------
    const pVoice = $('sub-help-voice');
    if (pVoice) {
      pVoice.innerHTML = '';

      const v1 = mkCard('space-y-3');
      v1.appendChild(mkCardHeader('M5Stack ASR (CI1302) Voice Control', 'Hands-free offline voice recognition connected via Grove Port C (RX 13 / TX 14 · 115200 baud).', 'mic'));
      v1.appendChild(mk('p', 'text-xs text-zinc-300 leading-relaxed',
        'Your M5Stack Unit ASR runs an offline CI1302 speech model with built-in firmware wake words and command IDs. When you speak a phrase, the module sends a 5-byte UART frame (0xAA 0x55 <id> 0x55 0xAA) to Core2, which executes the mapped player action.'));
      v1.appendChild(mkBtn({ cls: 'btn btn-p w-full min-h-[42px] text-xs font-semibold', icon: 'mic', icCls: 'w-4 h-4', label: 'Open Voice Control Settings', onClick: () => openSettingsSub('asr') }));

      const v2 = mkCard('space-y-2.5');
      v2.appendChild(mkCardHeader('How Wake Words & Command IDs Work', 'Configure mappings under Settings → Network & System → Voice Control (ASR).', 'sliders-horizontal'));
      const tips = [
        { k: 'Wake Word (e.g. 0xFF / #255)', v: 'Map your wake word ID to "Wake Word Only / No Action" so saying the wake word activates the microphone without interrupting playback.' },
        { k: 'Voice Commands (IDs 0–254)', v: 'Register the numeric or hex ID from your CI1302 firmware, add a friendly label, and assign any of the 21 unified player actions (Play/Pause, Next, Volume ±10%, Mute, Folders, Sleep Timer, Screen Standby, etc.).' },
        { k: 'Live Test & UART Mode', v: 'Tap Test on any registered word to verify the mapped action immediately. Enable "Also transmit 5-byte UART frame on Test" to test the serial link.' },
        { k: 'Live Last-Heard Monitor', v: 'Speak near the Unit ASR while viewing the Voice Control hub to confirm the detected hex ID and triggered action in real time.' }
      ];
      const tList = mk('div', 'space-y-2');
      tips.forEach(t => {
        const box = mk('div', 'p-3 rounded-xl bg-canvas border border-line space-y-1');
        box.append(mk('div', 'text-xs font-bold text-emerald-400', t.k), mk('p', 'text-[11px] text-zinc-300 leading-relaxed', t.v));
        tList.appendChild(box);
      });
      v2.appendChild(tList);

      pVoice.append(v1, v2);
    }

    // -------------------------------------------------------------------------
    // 4. AUDIO OUTPUT & QUICK START (#sub-help-audio)
    // -------------------------------------------------------------------------
    const pAudio = $('sub-help-audio');
    if (pAudio) {
      pAudio.innerHTML = '';

      const a1 = mkCard('space-y-3');
      a1.appendChild(mkCardHeader('Audio Output Modes', 'Switch playback routing live from the Play tab or Settings → Audio Output & LEDs without restarting.', 'headphones'));
      const modes = [
        { name: 'Auto', desc: 'Routes to your Bluetooth A2DP speaker when connected; otherwise automatically uses 3.5mm headphones (ES8388) or the built-in Core2 I2S speaker.' },
        { name: 'Bluetooth (bt_a2dp)', desc: 'Streams audio wirelessly to your prioritized Bluetooth speaker. Manage speaker priority under Settings → Bluetooth Speakers.' },
        { name: '3.5mm Jack (es8388)', desc: 'Outputs analog stereo audio through the M5Stack ES8388 Audio Module headphone / line-out jack.' },
        { name: 'Speaker (i2s)', desc: 'Plays directly through the M5Stack Core2 built-in I2S speaker.' }
      ];
      const mList = mk('div', 'space-y-2');
      modes.forEach(m => {
        const row = mk('div', 'p-3 rounded-xl bg-canvas border border-line space-y-1');
        row.append(mk('div', 'text-xs font-bold text-white', m.name), mk('p', 'text-[11px] text-zinc-400 leading-relaxed', m.desc));
        mList.appendChild(row);
      });
      a1.append(mList, mkBtn({ cls: 'btn btn-p w-full min-h-[42px] text-xs font-semibold', icon: 'headphones', icCls: 'w-4 h-4', label: 'Open Audio Output & LEDs', onClick: () => openSettingsSub('audio') }));

      const a2 = mkCard('space-y-2.5');
      a2.appendChild(mkCardHeader('Core2 Side LEDs & Quick Controls', 'Customize ambient feedback and daily playback features.', 'sparkles'));
      const qBox = mk('div', 'p-3 rounded-xl bg-canvas border border-line space-y-2 text-xs text-zinc-300 leading-relaxed');
      qBox.append(
        mk('p', '', '• Side RGB LEDs (10× SK6812): Switch live between Status Glow, Audio VU Meter, or Off, and set brightness from 0–100%.'),
        mk('p', '', '• Library Modes: Browse local SD Card Music folders & playlists, Audio Books with automatic resume bookmarks, and direct http:// or https:// Live Radio & Podcast streams.'),
        mk('p', '', '• Schedules & Alarms: Automate wake-up alarms with gradual fade-in, daily music playlists, or Quiet Hours under the Schedule tab.')
      );
      a2.appendChild(qBox);

      pAudio.append(a1, a2);
    }

    // -------------------------------------------------------------------------
    // 5. ABOUT (#sub-help-about)
    // -------------------------------------------------------------------------
    const pAbout = $('sub-help-about');
    if (pAbout) {
      pAbout.innerHTML = '';

      const ab1 = mkCard('space-y-3');
      ab1.appendChild(mkCardHeader('Software & Device Information', 'Current web interface build and connected player details.', 'info'));
      const abList = mk('div', 'rounded-xl bg-canvas border border-line divide-y divide-line');
      addInfoRow(abList, 'Player Name', 'ATOM MP3', 'help-about-name');
      addInfoRow(abList, 'Web GUI Version', 'v' + getLocalAppVersion(), 'help-about-ver', 'text-emerald-400');
      addInfoRow(abList, 'Firmware Version', '--', 'help-about-fw');
      addInfoRow(abList, 'Connection Target', window.location.origin, 'help-about-origin');
      ab1.appendChild(abList);

      const ab2 = mkCard('space-y-3');
      ab2.appendChild(mkCardHeader('M5Stack Core2 AWS v1.3 Hardware', 'Supported core board and expansion modules.', 'cpu'));
      const hwList = mk('div', 'rounded-xl bg-canvas border border-line divide-y divide-line');
      addInfoRow(hwList, 'Controller', 'ESP32-D0WDQ6-V3 (16MB / 8MB PSRAM)');
      addInfoRow(hwList, 'Display', '2.0" 320×240 IPS Capacitive Touch');
      addInfoRow(hwList, 'Audio Module', 'ES8388 3.5mm + Built-in I2S + BT A2DP');
      addInfoRow(hwList, 'Voice Module', 'M5Stack Unit ASR (CI1302 · Port C)');
      addInfoRow(hwList, 'Ambient LEDs', '10× Side SK6812 RGB LED Bars');
      addInfoRow(hwList, 'Networking', 'Wi-Fi + Optional W5500 Ethernet Base');
      ab2.appendChild(hwList);

      pAbout.append(ab1, ab2);
    }

    // -------------------------------------------------------------------------
    // 6. CONTACT & SUPPORT (#sub-help-contact)
    // -------------------------------------------------------------------------
    const pContact = $('sub-help-contact');
    if (pContact) {
      pContact.innerHTML = '';

      const ct1 = mkCard('space-y-3');
      ct1.appendChild(mkCardHeader('Contact & Support', 'Reach out for hardware setup help, custom firmware requests, or bug reports.', 'mail'));
      const ctList = mk('div', 'rounded-xl bg-canvas border border-line divide-y divide-line');
      addInfoRow(ctList, 'Name', SUPPORT_CONTACT.name, 'help-ct-name');
      addInfoRow(ctList, 'Email', SUPPORT_CONTACT.email, 'help-ct-email', 'text-emerald-400');
      addInfoRow(ctList, 'Website', SUPPORT_CONTACT.website, 'help-ct-web', 'text-sky-400');
      addInfoRow(ctList, 'Phone', SUPPORT_CONTACT.phone, 'help-ct-phone');
      ct1.appendChild(ctList);
      ct1.appendChild(mk('p', 'text-[11px] text-zinc-500 leading-relaxed', 'Contact placeholders can be customized in help-center.js (SUPPORT_CONTACT) before deploying to your player.'));

      const ct2 = mkCard('space-y-2.5');
      ct2.appendChild(mkCardHeader('Share Diagnostic Summary', 'Copy your current player version, address, and connection status when requesting support.', 'clipboard-copy'));
      ct2.appendChild(mkBtn({ cls: 'btn btn-p w-full min-h-[44px] text-xs font-semibold', icon: 'copy', icCls: 'w-4 h-4', label: 'Copy Diagnostics Summary', onClick: copySupportDiagnostics }));

      pContact.append(ct1, ct2);
    }

    [hub, pConn, pVoice, pAudio, pAbout, pContact].forEach(el => { if (el) refreshIcons(el); });
    syncHelpLiveStatus();
  }

  function syncHelpLiveStatus() {
    if (!mounted) return;
    const state = window.getHardwareConnState ? window.getHardwareConnState() : { offline: false, fails: 0, lastOkTs: 0, lastError: '', target: window.location.origin };
    const snap = lastStatusSnap || {};
    const targetTxt = state.target || window.location.origin;

    // Hub connection strip
    const hubDot = $('help-hub-dot');
    const hubTxt = $('help-hub-conn-txt');
    const hubSub = $('help-hub-conn-sub');
    if (hubDot && hubTxt) {
      if (state.offline) {
        hubDot.className = 'w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0';
        hubTxt.textContent = 'Hardware not responding — tap below for help';
        hubTxt.className = 'text-red-300 truncate font-semibold';
      } else if (state.lastOkTs) {
        hubDot.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0';
        hubTxt.textContent = 'Connected · Last check ' + fmtAgo(state.lastOkTs);
        hubTxt.className = 'text-emerald-300 truncate font-medium';
      } else {
        hubDot.className = 'w-2 h-2 rounded-full bg-amber-400 shrink-0';
        hubTxt.textContent = 'Checking player connection...';
        hubTxt.className = 'text-zinc-300 truncate font-medium';
      }
    }
    if (hubSub) {
      hubSub.textContent = state.offline
        ? 'Player is currently unreachable — tap for recovery steps'
        : 'Why hardware goes offline & step-by-step recovery';
    }

    // Connection troubleshooting page
    const badge = $('help-conn-badge');
    if (badge) {
      if (state.offline) {
        badge.textContent = 'Not Responding';
        badge.className = 'px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-red-500/20 text-red-300 border-red-500/40 shrink-0';
      } else if (state.lastOkTs) {
        badge.textContent = 'Online';
        badge.className = 'px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shrink-0';
      } else {
        badge.textContent = 'Checking';
        badge.className = 'px-2 py-0.5 text-[11px] font-semibold rounded-md border bg-amber-500/15 text-amber-300 border-amber-500/40 shrink-0';
      }
    }
    if ($('help-conn-target')) $('help-conn-target').textContent = targetTxt;
    if ($('help-conn-last')) {
      $('help-conn-last').textContent = fmtAgo(state.lastOkTs);
      $('help-conn-last').className = 'font-mono font-semibold text-right truncate ' + (state.offline ? 'text-amber-300' : 'text-zinc-200');
    }
    if ($('help-conn-err')) {
      $('help-conn-err').textContent = state.offline ? (state.lastError || 'No response from /status') : 'None';
      $('help-conn-err').className = 'font-mono font-semibold text-right truncate ' + (state.offline ? 'text-red-400' : 'text-emerald-400');
    }

    // About page live details
    if ($('help-about-name')) $('help-about-name').textContent = (configData && configData.application_name) || ($('app-name') && $('app-name').textContent) || 'ATOM MP3';
    if ($('help-about-ver')) $('help-about-ver').textContent = 'v' + getLocalAppVersion();
    if ($('help-about-fw')) $('help-about-fw').textContent = snap.fw_version || (configData && configData.fw_version) || 'Core2 MP3 Firmware';
    if ($('help-about-origin')) $('help-about-origin').textContent = targetTxt;
  }

  async function retryHardwareFromHelp() {
    showToast('Checking player connection...');
    await updateStatus(true);
    syncHelpLiveStatus();
    const state = window.getHardwareConnState ? window.getHardwareConnState() : { offline: false };
    if (!state.offline) showToast('Player is online and responding.');
  }

  function copySupportDiagnostics() {
    const state = window.getHardwareConnState ? window.getHardwareConnState() : {};
    const snap = lastStatusSnap || {};
    const lines = [
      'Player: ' + ((configData && configData.application_name) || 'ATOM MP3'),
      'Web GUI: v' + getLocalAppVersion(),
      'Firmware: ' + (snap.fw_version || 'Unknown'),
      'Target URL: ' + (state.target || window.location.origin),
      'Hardware Reachable: ' + (state.offline ? 'NO (Not Responding)' : (state.lastOkTs ? 'YES' : 'Checking')),
      'Last Error: ' + (state.lastError || 'None')
    ].join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lines).then(() => showToast('Diagnostics summary copied.')).catch(() => showToast('Could not copy to clipboard.', true));
    } else {
      showToast('Clipboard unavailable in this browser.', true);
    }
  }

  function onHelpSubOpened() {
    mountHelpPages();
    syncHelpLiveStatus();
  }

  Object.assign(window, {
    mountHelpPages,
    syncHelpLiveStatus,
    onHelpSubOpened
  });
})();
