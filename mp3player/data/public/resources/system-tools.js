// Build: 261127
// Lazy Feature Module: System Tools (Wi-Fi & Clock, Web App & OTA Firmware Update, Advanced Tuning & Backup/Restore)
(function () {
  let mounted = false;

  const CORE_APP_FILES = [
    { name: 'index.html', path: '/index.html', desc: 'Main HTML Shell & Viewport Layout', type: 'html' },
    { name: 'styles.css', path: '/styles.css', desc: 'Tailwind Design System & Styles', type: 'css' },
    { name: 'app.js', path: '/app.js', desc: 'Core Application & Navigation', type: 'js' },
    { name: 'music.js', path: '/music.js', desc: 'Music Library, Folders & Playlists', type: 'js' },
    { name: 'audiobooks.js', path: '/audiobooks.js', desc: 'Audiobooks Shelf & Bookmarks', type: 'js' },
    { name: 'radio.js', path: '/radio.js', desc: 'Radio Stations & Podcast RSS', type: 'js' },
    { name: 'system-tools.js', path: '/system-tools.js', desc: 'System Tools & Web Updater', type: 'js' },
    { name: 'system-health.js', path: '/system-health.js', desc: 'Diagnostics & Storage Vitals', type: 'js' },
    { name: 'system-logs.js', path: '/system-logs.js', desc: 'Diagnostic System Logs', type: 'js' },
    { name: 'gamepad.js', path: '/gamepad.js', desc: 'Bluetooth Gamepad Remote', type: 'js' },
    { name: 'display-preview.js', path: '/display-preview.js', desc: 'Screen & Theme Preview', type: 'js' },
    { name: 'cover-editor.js', path: '/cover-editor.js', desc: 'Cover Art Engine & Resizer', type: 'js' }
  ];

  let otaActiveTab = 'webapp'; // 'webapp' | 'firmware'
  let netActiveTab = 'ethernet'; // 'ethernet' | 'wifi'
  let netTabUserChosen = false;
  let installedFileInventory = {};
  let stagedFiles = [];
  let otaUploadInFlight = false;

  const TZ_PRESETS = [
    ['NZST-12NZDT,M9.5.0,M4.1.0/3', 'New Zealand (Auckland / Wellington)'],
    ['AEST-10AEDT,M10.1.0,M4.1.0/3', 'Australia — Sydney / Melbourne'],
    ['AEST-10', 'Australia — Brisbane (No DST)'],
    ['AWST-8', 'Australia — Perth'],
    ['GMT0BST,M3.5.0/1,M10.5.0', 'United Kingdom (London)'],
    ['CET-1CEST,M3.5.0,M10.5.0/3', 'Central Europe (Berlin / Paris)'],
    ['EST5EDT,M3.2.0,M11.1.0', 'US & Canada — Eastern'],
    ['CST6CDT,M3.2.0,M11.1.0', 'US & Canada — Central'],
    ['MST7MDT,M3.2.0,M11.1.0', 'US & Canada — Mountain'],
    ['PST8PDT,M3.2.0,M11.1.0', 'US & Canada — Pacific'],
    ['JST-9', 'Japan (Tokyo)'],
    ['UTC0', 'UTC (No Offset)'],
    ['__custom__', 'Custom Timezone Code...']
  ];

  function initTzPresets() {
    populateSelect('cfg-tz-preset', TZ_PRESETS);
  }
  function syncTzPresetFromValue(tz) {
    const sel = $('cfg-tz-preset'), inp = $('cfg-tz'), wrap = $('cfg-tz-custom-wrap');
    if (!sel || !inp) return;
    const val = (tz || '').trim() || 'NZST-12NZDT,M9.5.0,M4.1.0/3';
    inp.value = val;
    const matched = TZ_PRESETS.some(([code]) => code === val && code !== '__custom__');
    sel.value = matched ? val : '__custom__';
    show(wrap, !matched);
  }
  function onTzPresetChange() {
    const sel = $('cfg-tz-preset'), inp = $('cfg-tz'), wrap = $('cfg-tz-custom-wrap');
    if (!sel || !inp) return;
    if (sel.value === '__custom__') { show(wrap, true); inp.focus(); }
    else { inp.value = sel.value; show(wrap, false); }
  }

  function checkStaticIpConflict() {
    const warn = $('eth-wifi-ip-warn');
    if (!warn) return;
    const wifiStatic = $('cfg-dhcp') && !$('cfg-dhcp').checked;
    const ethStatic = $('cfg-eth-dhcp') && !$('cfg-eth-dhcp').checked;
    const wifiIp = ($('cfg-ip') && $('cfg-ip').value || '').trim();
    const ethIp = ($('cfg-eth-ip') && $('cfg-eth-ip').value || '').trim();
    const same = wifiStatic && ethStatic && wifiIp && ethIp && wifiIp === ethIp;
    show(warn, !!same);
  }

  function applyTwoTabState(activeKey, pairs) {
    const base = 'btn min-h-[38px] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-all ';
    pairs.forEach(([key, tabId, panelId]) => {
      const on = key === activeKey;
      const tab = $(tabId), panel = $(panelId);
      if (tab) {
        tab.className = base + (on ? 'bg-surface text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200');
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
      }
      if (panel) show(panel, on);
    });
  }

  function switchNetTab(tab, isUser) {
    netActiveTab = tab === 'wifi' ? 'wifi' : 'ethernet';
    if (isUser) netTabUserChosen = true;
    applyTwoTabState(netActiveTab, [
      ['ethernet', 'net-tab-ethernet', 'net-panel-ethernet'],
      ['wifi', 'net-tab-wifi', 'net-panel-wifi']
    ]);
  }

  function refreshNetworkStatusBadges() {
    if (!mounted) return;
    const snap = lastStatusSnap || {};
    const ethOn = !!snap.eth_connected;
    const wifiOn = !!(snap.wifi_connected || (typeof snap.wifi_rssi === 'number' && snap.wifi_rssi !== 0));
    const ethIp = (snap.eth_ip && snap.eth_ip !== '0.0.0.0') ? snap.eth_ip : '';
    const wifiIp = (snap.wifi_ip && snap.wifi_ip !== '0.0.0.0') ? snap.wifi_ip : '';

    const topBadge = $('net-live-status-badge');
    if (topBadge) {
      let badge = 'Dual interface ready';
      if (ethOn && wifiOn) badge = 'ETH & Wi-Fi connected';
      else if (ethOn) badge = 'Ethernet connected';
      else if (wifiOn) badge = 'Wi-Fi connected';
      topBadge.textContent = badge;
    }
    const ethLive = $('net-eth-live-status');
    if (ethLive) {
      ethLive.textContent = ethOn ? ('Connected' + (ethIp ? ' · ' + ethIp : '')) : 'Link standby';
      ethLive.className = 'text-[11px] font-mono tabular-nums ' + (ethOn ? 'text-sky-400 font-semibold' : 'text-zinc-400');
    }
    const wifiLive = $('net-wifi-live-status');
    if (wifiLive) {
      wifiLive.textContent = wifiOn ? ('Connected' + (wifiIp ? ' · ' + wifiIp : '')) : 'Not connected';
      wifiLive.className = 'text-[11px] font-mono tabular-nums ' + (wifiOn ? 'text-emerald-400 font-semibold' : 'text-zinc-400');
    }
  }

  function toggleStaticFields() {
    const wifiDhcp = $('cfg-dhcp') && $('cfg-dhcp').checked;
    show('wifi-static-fields', !wifiDhcp);
    ['cfg-ip', 'cfg-subnet', 'cfg-gw', 'cfg-dns'].forEach(id => {
      const el = $(id);
      if (el) { el.disabled = wifiDhcp; el.style.opacity = wifiDhcp ? '0.45' : '1'; }
    });
    const ethDhcp = $('cfg-eth-dhcp') && $('cfg-eth-dhcp').checked;
    show('eth-static-fields', !ethDhcp);
    ['cfg-eth-ip', 'cfg-eth-subnet', 'cfg-eth-gw', 'cfg-eth-dns'].forEach(id => {
      const el = $(id);
      if (el) { el.disabled = ethDhcp; el.style.opacity = ethDhcp ? '0.45' : '1'; }
    });
    checkStaticIpConflict();
  }

  function scanWifiNetworks() {
    const btn = $('btn-wifi-scan'), box = $('wifi-scan-results');
    if (!btn || !box) return;
    btn.disabled = true; show(box, true); box.innerHTML = '';
    box.appendChild(mk('div', 'p-3 text-xs text-zinc-400', 'Scanning 2.4 GHz Wi-Fi networks...'));
    fetch(apiUrl('/wifi_scan')).then(r => r.json()).then(nets => {
      btn.disabled = false; box.innerHTML = '';
      if (!Array.isArray(nets) || !nets.length) { box.appendChild(mk('div', 'p-3 text-xs text-zinc-400', 'No 2.4 GHz networks found.')); return; }
      nets.forEach(n => {
        const row = mk('button', 'w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-elevated'); row.type = 'button';
        row.append(mk('span', 'text-xs sm:text-sm font-medium text-white truncate', n.ssid || ''), mk('span', 'font-mono text-[11px] text-zinc-400 tabular-nums shrink-0', typeof n.rssi === 'number' ? n.rssi + ' dBm' : ''));
        row.onclick = () => { $('cfg-ssid').value = n.ssid || ''; show(box, false); $('cfg-pass').focus(); };
        box.appendChild(row);
      });
    }).catch(() => { btn.disabled = false; box.innerHTML = ''; box.appendChild(mk('div', 'p-3 text-xs text-red-400', 'Wi-Fi scan failed.')); });
  }

  function mountSystemToolsSubpages() {
    if (mounted) return;
    const sWifi = $('sub-wifi'), sOta = $('sub-ota');
    if (!sWifi || !sOta) return;
    const sTune = $('sub-tuning'), sBack = $('sub-backup');
    if (!sTune && !sBack) return;
    mounted = true;

    // 1. Network & Wi-Fi
    sWifi.innerHTML = '';
    const wc = mkCard('space-y-4');
    wc.appendChild(mkCardHeader('Network & Connectivity', 'Choose your primary connection priority (Ethernet vs. Wi-Fi), wireless network, address settings, and local clock timezone. Saving restarts the player.', 'wifi'));

    // Section 0: Primary Network Interface Priority & Routing
    const wSecNet = mk('div', 'space-y-3 pb-3 border-b border-line');
    const netHdr = mk('div', 'flex items-center justify-between');
    netHdr.append(
      mk('span', 'text-xs font-bold text-white uppercase tracking-wider', 'Interface Priority & Routing'),
      Object.assign(mk('span', 'text-[11px] text-zinc-400 font-mono tabular-nums', ''), { id: 'net-live-status-badge' })
    );
    wSecNet.appendChild(netHdr);
    mountFormFields(wSecNet, [
      {
        type: 'select',
        id: 'cfg-net-priority',
        label: 'Default Network Interface',
        note: 'Determines default gateway and outbound routing priority when both Ethernet and Wi-Fi connections are available.',
        options: [
          ['ethernet_first', 'Ethernet Priority'],
          ['wifi_first', 'Wi-Fi Priority'],
          ['auto', 'Automatic']
        ],
        value: configData.network_priority || 'ethernet_first'
      },
      {
        type: 'checkbox',
        id: 'cfg-net-eth-disable-wifi',
        label: 'Disable Wi-Fi radio when Ethernet cable is connected',
        note: 'Powers down the 2.4 GHz wireless radio when a wired connection is active to conserve power and eliminate RF interference.',
        cls: 'text-xs text-zinc-200 pt-1',
        checked: configData.eth_disable_wifi !== undefined ? !!configData.eth_disable_wifi : false
      }
    ]);

    // Segmented Tab Bar: Ethernet | Wi-Fi
    const netTabSwitch = mk('div', 'grid grid-cols-2 gap-1 p-1 rounded-xl bg-canvas border border-line');
    netTabSwitch.setAttribute('role', 'tablist');

    const tabEth = mk('button', 'btn min-h-[38px] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-all ' + (netActiveTab === 'ethernet' ? 'bg-surface text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'));
    tabEth.id = 'net-tab-ethernet';
    tabEth.setAttribute('type', 'button');
    tabEth.setAttribute('role', 'tab');
    tabEth.setAttribute('aria-controls', 'net-panel-ethernet');
    tabEth.setAttribute('aria-selected', netActiveTab === 'ethernet' ? 'true' : 'false');
    tabEth.append(ic('link', 'w-3.5 h-3.5 text-sky-400'), document.createTextNode('Ethernet'));
    tabEth.onclick = () => switchNetTab('ethernet', true);

    const tabWifi = mk('button', 'btn min-h-[38px] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-all ' + (netActiveTab === 'wifi' ? 'bg-surface text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'));
    tabWifi.id = 'net-tab-wifi';
    tabWifi.setAttribute('type', 'button');
    tabWifi.setAttribute('role', 'tab');
    tabWifi.setAttribute('aria-controls', 'net-panel-wifi');
    tabWifi.setAttribute('aria-selected', netActiveTab === 'wifi' ? 'true' : 'false');
    tabWifi.append(ic('wifi', 'w-3.5 h-3.5 text-emerald-400'), document.createTextNode('Wi-Fi'));
    tabWifi.onclick = () => switchNetTab('wifi', true);

    netTabSwitch.append(tabEth, tabWifi);

    // Tab Panel 1: Ethernet Network (Independent IP Settings)
    const netPanelEth = Object.assign(mk('div', 'space-y-3'), { id: 'net-panel-ethernet' });
    netPanelEth.setAttribute('role', 'tabpanel');
    const ethLiveStrip = mk('div', 'px-3 py-2 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2');
    ethLiveStrip.append(
      mk('span', 'text-xs text-zinc-400', 'Wired Ethernet Status'),
      Object.assign(mk('span', 'text-[11px] font-mono tabular-nums text-zinc-400', 'Link standby'), { id: 'net-eth-live-status' })
    );
    netPanelEth.appendChild(ethLiveStrip);
    mountFormFields(netPanelEth, [
      {
        type: 'checkbox',
        id: 'cfg-eth-dhcp',
        label: 'Automatic IP address (DHCP)',
        cls: 'text-xs text-zinc-200',
        cbCls: '',
        checked: configData.eth_dhcp_enabled !== undefined ? !!configData.eth_dhcp_enabled : true,
        onChange: toggleStaticFields
      }
    ]);
    const ethStaticWrap = Object.assign(mk('div', 'space-y-2.5'), { id: 'eth-static-fields' });
    mountFormFields(ethStaticWrap, [
      { type: 'grid', cols: 2, fields: [
        { id: 'cfg-eth-ip', label: 'Ethernet Static IP', placeholder: '192.168.0.69', cls: 'inp font-mono text-xs', onInput: checkStaticIpConflict },
        { id: 'cfg-eth-subnet', label: 'Subnet Mask', placeholder: '255.255.255.0', cls: 'inp font-mono text-xs' },
        { id: 'cfg-eth-gw', label: 'Gateway', placeholder: '192.168.0.1', cls: 'inp font-mono text-xs' },
        { id: 'cfg-eth-dns', label: 'DNS Server', placeholder: '192.168.0.1', cls: 'inp font-mono text-xs' }
      ]}
    ]);
    netPanelEth.appendChild(ethStaticWrap);

    // Tab Panel 2: Wi-Fi Network (Independent IP Settings)
    const netPanelWifi = Object.assign(mk('div', 'space-y-3 hidden'), { id: 'net-panel-wifi' });
    netPanelWifi.setAttribute('role', 'tabpanel');
    const wifiLiveStrip = mk('div', 'px-3 py-2 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2');
    wifiLiveStrip.append(
      mk('span', 'text-xs text-zinc-400', '2.4 GHz Wi-Fi Status'),
      Object.assign(mk('span', 'text-[11px] font-mono tabular-nums text-zinc-400', 'Not connected'), { id: 'net-wifi-live-status' })
    );
    netPanelWifi.appendChild(wifiLiveStrip);
    const ssidRow = mk('div', 'flex items-center justify-between');
    const ssidLbl = mk('label', 'text-xs text-zinc-400', 'Wi-Fi Network (2.4 GHz)'); ssidLbl.htmlFor = 'cfg-ssid';
    ssidRow.append(ssidLbl, mkBtn({ id: 'btn-wifi-scan', cls: 'btn btn-sm', icon: 'wifi', icCls: 'w-3.5 h-3.5 text-emerald-500', label: 'Scan Wi-Fi', onClick: scanWifiNetworks }));
    netPanelWifi.append(ssidRow, Object.assign(mk('input', 'inp'), { type: 'text', id: 'cfg-ssid' }),
      Object.assign(mk('div', 'hidden divide-y divide-line border border-line rounded-xl bg-canvas max-h-40 overflow-y-auto'), { id: 'wifi-scan-results' }));
    mountFormFields(netPanelWifi, [
      { type: 'password', id: 'cfg-pass', label: 'Wi-Fi Password', placeholder: 'Saved (leave blank to keep)' },
      { type: 'checkbox', id: 'cfg-dhcp', label: 'Automatic IP address (DHCP)', cls: 'pt-1 text-xs text-zinc-200', cbCls: '', onChange: toggleStaticFields }
    ]);
    const wifiStaticWrap = Object.assign(mk('div', 'space-y-2.5'), { id: 'wifi-static-fields' });
    mountFormFields(wifiStaticWrap, [
      { type: 'grid', cols: 2, fields: [
        { id: 'cfg-ip', label: 'Wi-Fi Static IP', placeholder: '192.168.0.68', cls: 'inp font-mono text-xs', onInput: checkStaticIpConflict },
        { id: 'cfg-subnet', label: 'Subnet Mask', placeholder: '255.255.255.0', cls: 'inp font-mono text-xs' },
        { id: 'cfg-gw', label: 'Gateway', placeholder: '192.168.0.1', cls: 'inp font-mono text-xs' },
        { id: 'cfg-dns', label: 'DNS Server', placeholder: '192.168.0.1', cls: 'inp font-mono text-xs' }
      ]}
    ]);
    netPanelWifi.appendChild(wifiStaticWrap);

    // Persistent Non-Blocking Duplicate-IP Warning (visible regardless of active tab)
    const ipConflictWarn = Object.assign(
      mk('div', 'hidden p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 leading-relaxed'),
      { id: 'eth-wifi-ip-warn' }
    );
    const ipConflictRow = mk('div', 'flex items-start gap-2');
    ipConflictRow.append(
      ic('alert-triangle', 'w-4 h-4 shrink-0 mt-0.5 text-amber-400'),
      mk('span', '', 'Ethernet and Wi-Fi are set to the same static IP address. Use a different IP for each interface to avoid network conflicts (you can still save).')
    );
    ipConflictWarn.appendChild(ipConflictRow);

    const wSec2 = mk('div', 'space-y-3 pt-3 border-t border-line');
    mountFormFields(wSec2, [
      { type: 'checkbox', id: 'cfg-mdns-en', label: 'Allow local .local web address', cls: 'text-xs text-zinc-200', cbCls: '' },
      { id: 'cfg-mdns', label: 'Local Web Address Name', placeholder: 'mp3', cls: 'inp font-mono text-xs' },
      { id: 'cfg-ntp', label: 'Time Server (NTP)', placeholder: '192.168.0.1', cls: 'inp font-mono text-xs' },
      { type: 'select', id: 'cfg-tz-preset', label: 'Timezone', onChange: onTzPresetChange },
      { id: 'cfg-tz', wrapId: 'cfg-tz-custom-wrap', wrapCls: 'hidden', label: 'Custom Timezone Code', placeholder: 'NZST-12NZDT,M9.5.0,M4.1.0/3', cls: 'inp font-mono text-xs' }
    ]);
    const wFoot = mk('div', 'pt-3 border-t border-line space-y-2');
    wFoot.append(mkBtn({ cls: 'btn btn-p w-full min-h-[46px] text-sm', icon: 'save', label: 'Save', onClick: () => saveConfig('wifi-save-msg') }),
      Object.assign(mk('div', 'text-xs text-zinc-400 min-h-[16px]'), { id: 'wifi-save-msg' }));
    wc.append(wSecNet, netTabSwitch, netPanelEth, netPanelWifi, ipConflictWarn, wSec2, wFoot);
    sWifi.appendChild(wc);

    // 2. Software Update (Web Application & ESP32 Firmware)
    sOta.innerHTML = '';

    // Segmented tab selector
    const tabSwitch = mk('div', 'grid grid-cols-2 gap-1 p-1 rounded-xl bg-canvas border border-line');
    tabSwitch.setAttribute('role', 'tablist');

    const tabWeb = mk('button', 'btn min-h-[38px] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-all ' + (otaActiveTab === 'webapp' ? 'bg-surface text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'));
    tabWeb.id = 'ota-tab-webapp';
    tabWeb.setAttribute('type', 'button');
    tabWeb.setAttribute('role', 'tab');
    tabWeb.append(ic('globe', 'w-3.5 h-3.5 text-emerald-400'), document.createTextNode('Web Application'));
    tabWeb.onclick = () => switchOtaTab('webapp');

    const tabFw = mk('button', 'btn min-h-[38px] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-all ' + (otaActiveTab === 'firmware' ? 'bg-surface text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'));
    tabFw.id = 'ota-tab-firmware';
    tabFw.setAttribute('type', 'button');
    tabFw.setAttribute('role', 'tab');
    tabFw.append(ic('cpu', 'w-3.5 h-3.5 text-sky-400'), document.createTextNode('ESP32 Firmware (.bin)'));
    tabFw.onclick = () => switchOtaTab('firmware');

    tabSwitch.append(tabWeb, tabFw);
    sOta.appendChild(tabSwitch);

    // Panel 1: Web Application Panel
    const panWeb = mk('div', 'space-y-4 ' + (otaActiveTab === 'webapp' ? '' : 'hidden'));
    panWeb.id = 'ota-panel-webapp';

    // Current App Version Hero Card
    const heroCard = mkCard('space-y-3');
    heroCard.appendChild(mkCardHeader('Web Application Version', 'Composite application version calculated from your hardware version and latest installed web file date stamp.', 'package'));
    const heroGrid = mk('div', 'grid grid-cols-2 gap-2 pt-1');
    heroGrid.innerHTML = `
      <div class="p-3 rounded-xl bg-canvas border border-line">
        <div class="text-[11px] text-zinc-400 font-medium">Application Version</div>
        <div id="ota-hero-ver" class="font-mono text-base font-bold text-emerald-400 tabular-nums mt-0.5">v${getLocalAppVersion()}</div>
      </div>
      <div class="p-3 rounded-xl bg-canvas border border-line">
        <div class="text-[11px] text-zinc-400 font-medium">Hardware Model</div>
        <div class="font-mono text-xs font-semibold text-white mt-1">v${DEFAULT_FW_SEMVER} · ESP32</div>
      </div>
    `;
    const heroMeta = mk('div', 'px-3 py-2 rounded-xl bg-canvas/60 border border-line flex items-center justify-between text-xs');
    heroMeta.innerHTML = `
      <span class="text-zinc-400">Latest Software Build</span>
      <span id="ota-hero-date" class="font-mono text-xs font-medium text-zinc-200">${formatBuildDate(window.appLatestBuildDate || GUI_BUILD_DATE)}</span>
    `;
    heroCard.append(heroGrid, heroMeta);

    // Upload / Drag & Drop Package Card
    const upCard = mkCard('space-y-3.5');
    upCard.appendChild(mkCardHeader('Upload Update Package or Files', 'Upload a .zip package containing updated web assets, or upload individual .js, .css, or .html files.', 'upload-cloud'));

    const dropZone = mk('div', 'border-2 border-dashed border-line hover:border-emerald-500/60 rounded-2xl p-5 text-center bg-canvas/40 transition-colors cursor-pointer');
    dropZone.innerHTML = `
      <div class="flex flex-col items-center justify-center gap-2 pointer-events-none">
        <div class="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-400">
          <i data-lucide="archive" class="w-5 h-5"></i>
        </div>
        <div class="text-xs font-bold text-white">Drop .ZIP Package or Web Files Here</div>
        <div class="text-[11px] text-zinc-400 max-w-[280px]">Accepts complete .zip packages or individual files (.html, .js, .css). Files are unpacked client-side in your browser.</div>
      </div>
    `;
    const fileIn = Object.assign(mk('input', 'hidden'), {
      type: 'file',
      id: 'web-app-file-in',
      multiple: true,
      accept: '.zip,.html,.js,.css,.json,.svg'
    });
    fileIn.onchange = () => {
      if (fileIn.files && fileIn.files.length) {
        handleFilesSelected(fileIn.files);
        fileIn.value = '';
      }
    };
    dropZone.onclick = () => fileIn.click();

    dropZone.ondragover = (e) => { e.preventDefault(); dropZone.classList.add('border-emerald-400', 'bg-emerald-500/5'); };
    dropZone.ondragleave = (e) => { e.preventDefault(); dropZone.classList.remove('border-emerald-400', 'bg-emerald-500/5'); };
    dropZone.ondrop = (e) => {
      e.preventDefault();
      dropZone.classList.remove('border-emerald-400', 'bg-emerald-500/5');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handleFilesSelected(e.dataTransfer.files);
      }
    };

    const upBtnRow = mk('div', 'flex items-center gap-2');
    upBtnRow.append(
      mkBtn({ cls: 'btn btn-p flex-1 min-h-[44px] text-xs font-bold flex items-center justify-center gap-2', icon: 'file-up', label: 'Select ZIP Package or Files', onClick: () => fileIn.click() }),
      mkBtn({ cls: 'btn min-h-[44px] px-3 text-xs text-zinc-300', icon: 'rotate-cw', label: 'Reload', title: 'Hard reload web page to clear cache', onClick: () => location.reload() })
    );

    upCard.append(dropZone, fileIn, upBtnRow);

    // Staging Review Box (dynamically populated on drop/select)
    const stageBox = mk('div', 'hidden space-y-3.5');
    stageBox.id = 'ota-staging-box';

    // Installed Files Inventory Card
    const invCard = mkCard('space-y-3');
    const invHdr = mk('div', 'flex items-center justify-between gap-2');
    invHdr.append(
      mkCardHeader('Installed Files Inventory', 'Core web application assets with current embedded version stamps and sizes.', 'database'),
      mkBtn({
        id: 'btn-rescan-files',
        cls: 'btn btn-sm min-h-[34px] px-2.5 text-xs text-zinc-300 hover:text-white shrink-0',
        icon: 'refresh-cw',
        icCls: 'w-3.5 h-3.5 text-emerald-400',
        label: 'Rescan',
        onClick: () => scanAllInstalledFiles(false)
      })
    );
    const invList = Object.assign(mk('div', 'divide-y divide-line border border-line rounded-xl bg-canvas overflow-hidden'), { id: 'ota-inventory-table' });
    invCard.append(invHdr, invList);

    panWeb.append(heroCard, upCard, stageBox, invCard);

    // Panel 2: ESP32 Firmware Panel (Existing OTA)
    const panFw = mk('div', 'space-y-4 ' + (otaActiveTab === 'firmware' ? '' : 'hidden'));
    panFw.id = 'ota-panel-firmware';

    const oc = mkCard('space-y-4');
    oc.appendChild(mkCardHeader('Firmware Binary OTA (.bin)', 'Update your player\'s low-level ESP32 firmware using a compiled .bin file. Audio playback is paused while flashing. Do not power off the player.', 'download'));
    const verBox = mk('div', 'px-3.5 py-2.5 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2');
    verBox.append(mk('span', 'text-xs text-zinc-400', 'Current Version'), Object.assign(mk('span', 'font-mono text-xs font-bold text-sky-400 tabular-nums', 'v' + getLocalAppVersion()), { id: 'ota-current-ver' }));
    const otaIn = Object.assign(mk('input', 'block w-full text-xs text-zinc-300 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border file:border-line file:text-xs file:font-semibold file:bg-elevated file:text-white cursor-pointer'), { type: 'file', id: 'ota-in', accept: '.bin' });
    oc.append(verBox, otaIn, mkBtn({ cls: 'btn btn-p w-full min-h-[46px] text-sm', icon: 'upload', label: 'Install Firmware Update', onClick: uploadOTA }),
      Object.assign(mk('div', 'text-xs font-semibold min-h-[18px] text-emerald-400'), { id: 'ota-msg' }));
    panFw.appendChild(oc);

    sOta.append(panWeb, panFw);

    loadInventoryCache();
    renderInventoryTable();
    recomputeLatestAppVersion();
    setTimeout(() => {
      if (!installedFileInventory['app.js'] || !installedFileInventory['app.js'].size) {
        scanAllInstalledFiles(true);
      }
    }, 250);

    // 3. Tuning & Backup
    const ac1 = mkCard();
    ac1.appendChild(mkCardHeader('Connection & Audio Tuning', 'Fine-tune background updates and wireless priority. Changes apply immediately without restarting.'));
    const aFields = mk('div', 'space-y-3');
    mountFormFields(aFields, [
      { type: 'select', id: 'cfg-poll', label: 'Auto-Refresh Interval', options: [['0','Manual Refresh Only'],['1','Every 1 second (Fastest)'],['2','Every 2 seconds'],['5','Every 5 seconds (Default)'],['10','Every 10 seconds (Low Traffic)'],['30','Every 30 seconds (Minimal)']], value: '5' },
      { type: 'grid', cols: 2, fields: [
        { type: 'select', id: 'cfg-bt-poll', label: 'Speaker Scan Pace', options: [['1000','Fast (1s)'],['2000','Normal (2s)'],['3000','Gentle (3s)']], value: '2000' },
        { type: 'select', id: 'cfg-coex', label: 'Wireless Priority', options: [['balanced','Balanced'],['prefer_bt','Prioritize Bluetooth Audio']], value: 'balanced' }
      ]}
    ]);
    const aChecks = mk('div', 'space-y-2.5 pt-2 border-t border-line text-xs text-zinc-200');
    mountFormFields(aChecks, [
      { type: 'checkbox', id: 'cfg-sparse', checked: true, label: 'Compact status updates (reduces wireless traffic)' },
      { type: 'checkbox', id: 'cfg-inline-cmd', checked: true, label: 'Include instant status reply on playback controls' },
      { type: 'checkbox', id: 'cfg-etag', checked: true, label: 'Cache app pages to avoid brief audio pauses on reload' },
      { type: 'checkbox', id: 'cfg-pause-tab', checked: true, label: 'Pause background updates when this screen is hidden' },
      { type: 'checkbox', id: 'cfg-probes', checked: true, label: 'Reduce unnecessary background browser requests' }
    ]);
    const aRelay = mk('div', 'pt-2 border-t border-line space-y-1.5');
    mountFormFields(aRelay, [{ type: 'url', id: 'cfg-relay-url', label: 'Optional Home Stream Relay (for HTTPS Radio & Podcasts)', labelCls: 'block text-xs text-zinc-300 font-medium mb-1.5', placeholder: 'http://192.168.0.10:8090/proxy?url=', cls: 'inp font-mono text-xs', note: 'Leave blank for standard http:// radio and home-server audio books. Add a local relay address if you also want the Bluetooth speaker to play secure https:// streams.' }]);
    aFields.append(aChecks, aRelay, mkBtn({ cls: 'btn btn-p w-full min-h-[46px] text-sm', icon: 'zap', label: 'Save', onClick: saveHttpConfigLive }),
      Object.assign(mk('div', 'text-xs font-medium min-h-[16px] text-emerald-400'), { id: 'http-save-msg' }));
    ac1.appendChild(aFields);

    const ac2 = mkCard('space-y-3');
    ac2.appendChild(mkCardHeader('Backup & Restore', 'Save your schedules, playlists, saved players, and tuning to a file—or copy them onto another player.', 'download'));
    const bIn = Object.assign(mk('input', 'hidden'), { type: 'file', id: 'backup-in', accept: '.json,application/json' });
    bIn.onchange = () => importPlayerBackup(bIn.files);
    const bBtns = mk('div', 'grid grid-cols-2 gap-2');
    bBtns.append(mkBtn({ cls: 'btn min-h-[44px]', icon: 'download', icCls: 'w-4 h-4 text-emerald-500', label: 'Export Backup', onClick: exportPlayerBackup }),
      mkBtn({ cls: 'btn min-h-[44px]', icon: 'upload', icCls: 'w-4 h-4 text-emerald-500', label: 'Restore File', onClick: () => bIn.click() }));
    ac2.append(bBtns, bIn);
    mountFormFields(ac2, [{ type: 'checkbox', id: 'backup-include-sys', label: 'Also restore Wi-Fi, IP & Startup settings on import (restarts player)', cls: 'text-xs text-zinc-300 pt-1' }]);
    ac2.appendChild(Object.assign(mk('div', 'text-xs font-medium min-h-[16px] text-zinc-400'), { id: 'backup-msg' }));

    if (sTune) { sTune.innerHTML = ''; sTune.appendChild(ac1); }
    if (sBack) { sBack.innerHTML = ''; sBack.appendChild(ac2); }

    initTzPresets();
    syncSystemToolsUi(configData);
    [sWifi, sOta, sTune, sBack].forEach(el => { if (el) refreshIcons(el); });
  }

  function syncSystemToolsUi(c) {
    if (!mounted) return;
    const cfg = c || {};
    if ($('cfg-net-priority')) $('cfg-net-priority').value = cfg.network_priority || 'ethernet_first';
    if ($('cfg-net-eth-disable-wifi')) $('cfg-net-eth-disable-wifi').checked = !!cfg.eth_disable_wifi;
    refreshNetworkStatusBadges();
    if (!netTabUserChosen) {
      const snap = lastStatusSnap || {};
      const prio = cfg.network_priority || 'ethernet_first';
      netActiveTab = (snap.eth_connected || prio === 'ethernet_first') ? 'ethernet' : 'wifi';
    }
    switchNetTab(netActiveTab, false);
    if ($('cfg-eth-dhcp')) $('cfg-eth-dhcp').checked = cfg.eth_dhcp_enabled !== undefined ? !!cfg.eth_dhcp_enabled : true;
    if ($('cfg-eth-ip')) $('cfg-eth-ip').value = cfg.eth_static_ip || '192.168.0.69';
    if ($('cfg-eth-subnet')) $('cfg-eth-subnet').value = cfg.eth_subnet || '255.255.255.0';
    if ($('cfg-eth-gw')) $('cfg-eth-gw').value = cfg.eth_gateway || '192.168.0.1';
    if ($('cfg-eth-dns')) $('cfg-eth-dns').value = cfg.eth_dns_server || '192.168.0.1';
    if ($('cfg-ssid')) $('cfg-ssid').value = cfg.wifi_ssid || '';
    if ($('cfg-pass')) {
      $('cfg-pass').value = '';
      $('cfg-pass').placeholder = cfg.has_wifi_password ? 'Saved (leave blank to keep)' : 'Enter Wi-Fi password';
    }
    if ($('cfg-dhcp')) $('cfg-dhcp').checked = !!cfg.dhcp_enabled;
    if ($('cfg-ip')) $('cfg-ip').value = cfg.static_ip || '192.168.0.68';
    if ($('cfg-subnet')) $('cfg-subnet').value = cfg.subnet || '255.255.255.0';
    if ($('cfg-gw')) $('cfg-gw').value = cfg.gateway || '192.168.0.1';
    if ($('cfg-dns')) $('cfg-dns').value = cfg.dns_server || '192.168.0.1';
    if ($('cfg-ntp')) $('cfg-ntp').value = cfg.ntp_server || '192.168.0.1';
    if ($('cfg-mdns-en')) $('cfg-mdns-en').checked = !!cfg.mdns_enabled;
    if ($('cfg-mdns')) $('cfg-mdns').value = cfg.mdns_name || 'mp3';
    syncTzPresetFromValue(cfg.timezone || 'NZST-12NZDT,M9.5.0,M4.1.0/3');
    if ($('cfg-poll')) $('cfg-poll').value = String(statusPollSec);
    if ($('cfg-sparse')) $('cfg-sparse').checked = cfg.http_sparse_status !== undefined ? !!cfg.http_sparse_status : true;
    if ($('cfg-inline-cmd')) $('cfg-inline-cmd').checked = httpInlineCmdStatus;
    if ($('cfg-etag')) $('cfg-etag').checked = cfg.http_etag_cache !== undefined ? !!cfg.http_etag_cache : true;
    if ($('cfg-pause-tab')) $('cfg-pause-tab').checked = httpPauseHiddenTab;
    if ($('cfg-probes')) $('cfg-probes').checked = httpSuppressProbes;
    if ($('cfg-bt-poll')) $('cfg-bt-poll').value = String(btScanPollMs);
    if ($('cfg-coex')) $('cfg-coex').value = cfg.bt_coex_mode || 'balanced';
    if ($('cfg-relay-url')) $('cfg-relay-url').value = streamRelayUrl;
    if ($('ota-current-ver')) $('ota-current-ver').textContent = 'v' + getLocalAppVersion();
    if ($('ota-hero-ver')) $('ota-hero-ver').textContent = 'v' + getLocalAppVersion();
    if ($('ota-hero-date')) $('ota-hero-date').textContent = formatBuildDate(window.appLatestBuildDate || GUI_BUILD_DATE);
    toggleStaticFields();
  }

  function readHttpConfigFieldsImpl() {
    if (!mounted) {
      return Object.assign({
        status_poll_sec: statusPollSec,
        http_sparse_status: configData.http_sparse_status !== undefined ? !!configData.http_sparse_status : true,
        http_inline_cmd_status: httpInlineCmdStatus,
        http_etag_cache: configData.http_etag_cache !== undefined ? !!configData.http_etag_cache : true,
        http_pause_hidden_tab: httpPauseHiddenTab,
        http_suppress_probes: httpSuppressProbes,
        bt_scan_poll_ms: btScanPollMs,
        bt_coex_mode: configData.bt_coex_mode || 'balanced',
        stream_relay_url: streamRelayUrl,
        folder_covers: folderCoverUrlMap
      }, getDisplayConfigPayload(), getGamepadConfigPayload());
    }
    return Object.assign({
      status_poll_sec: parseInt($('cfg-poll').value, 10),
      http_sparse_status: $('cfg-sparse').checked,
      http_inline_cmd_status: $('cfg-inline-cmd').checked,
      http_etag_cache: $('cfg-etag').checked,
      http_pause_hidden_tab: $('cfg-pause-tab').checked,
      http_suppress_probes: $('cfg-probes').checked,
      bt_scan_poll_ms: parseInt($('cfg-bt-poll').value, 10) || 2000,
      bt_coex_mode: $('cfg-coex').value || 'balanced',
      stream_relay_url: ($('cfg-relay-url') ? $('cfg-relay-url').value : '').trim(),
      folder_covers: folderCoverUrlMap
    }, getDisplayConfigPayload(), getGamepadConfigPayload());
  }

  function readWifiFieldsImpl() {
    if (!mounted) {
      return {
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
    }
    return {
      network_priority: ($('cfg-net-priority') && $('cfg-net-priority').value) || 'ethernet_first',
      eth_disable_wifi: $('cfg-net-eth-disable-wifi') ? $('cfg-net-eth-disable-wifi').checked : false,
      eth_dhcp_enabled: $('cfg-eth-dhcp') ? $('cfg-eth-dhcp').checked : true,
      eth_static_ip: ($('cfg-eth-ip') ? $('cfg-eth-ip').value : '').trim(),
      eth_subnet: ($('cfg-eth-subnet') ? $('cfg-eth-subnet').value : '').trim(),
      eth_gateway: ($('cfg-eth-gw') ? $('cfg-eth-gw').value : '').trim(),
      eth_dns_server: ($('cfg-eth-dns') ? $('cfg-eth-dns').value : '').trim(),
      wifi_ssid: $('cfg-ssid').value, wifi_password: $('cfg-pass').value,
      dhcp_enabled: $('cfg-dhcp').checked, static_ip: $('cfg-ip').value.trim(),
      subnet: $('cfg-subnet').value.trim(), gateway: $('cfg-gw').value.trim(),
      dns_server: $('cfg-dns').value.trim(), ntp_server: $('cfg-ntp').value.trim(),
      mdns_enabled: $('cfg-mdns-en').checked, mdns_name: $('cfg-mdns').value,
      timezone: $('cfg-tz').value
    };
  }

  async function saveHttpConfigLive() {
    const f = readHttpConfigFieldsImpl();
    setStatusMsg('http-save-msg', 'Applying...');
    const r = await apiSave('/config?noreboot=1', f, { silent: true });
    if (r.ok) {
      Object.assign(configData, f);
      statusPollSec = f.status_poll_sec; httpInlineCmdStatus = f.http_inline_cmd_status; httpPauseHiddenTab = f.http_pause_hidden_tab;
      httpSuppressProbes = f.http_suppress_probes; btScanPollMs = f.bt_scan_poll_ms; streamRelayUrl = f.stream_relay_url || '';
      if (libraryMode === 'radio' && window.renderRadioStations) window.renderRadioStations();
      scheduleNextStatusPoll(); setStatusMsg('http-save-msg', 'Saved & applied live (no reboot).', 'ok');
      if (statusPollSec > 0) updateStatus(true);
    } else setStatusMsg('http-save-msg', r.res ? ('Failed: ' + (await r.res.text())) : 'Request failed.', 'err');
  }

  async function exportPlayerBackup() {
    setStatusMsg('backup-msg', 'Preparing backup file...');
    try {
      if (!configLoaded) await loadConfig();
      await loadAlarms(); await loadSchedules();
      if (window.loadPlaylists) await window.loadPlaylists();
      await loadDevices();
      if (window.loadAudiobooks) await window.loadAudiobooks();
      await loadFeedsDataOnly();
      const playerName = ($('app-name') && $('app-name').textContent) || 'ATOM MP3';
      const wifi = readWifiFieldsImpl();
      const backup = {
        version: 2, exported_at: new Date().toISOString(), player_name: playerName,
        alarms, schedules: { rules: extraRules }, playlists, devices: savedDevices, audiobooks,
        feeds: { stations: radioStations, podcasts }, tuning: readHttpConfigFieldsImpl(),
        system: {
          network_priority: wifi.network_priority || 'ethernet_first',
          eth_disable_wifi: !!wifi.eth_disable_wifi,
          eth_dhcp_enabled: wifi.eth_dhcp_enabled !== undefined ? !!wifi.eth_dhcp_enabled : true,
          eth_static_ip: wifi.eth_static_ip, eth_subnet: wifi.eth_subnet,
          eth_gateway: wifi.eth_gateway, eth_dns_server: wifi.eth_dns_server,
          wifi_ssid: wifi.wifi_ssid || '', dhcp_enabled: wifi.dhcp_enabled, static_ip: wifi.static_ip,
          subnet: wifi.subnet, gateway: wifi.gateway, dns_server: wifi.dns_server,
          ntp_server: wifi.ntp_server, mdns_enabled: wifi.mdns_enabled, mdns_name: wifi.mdns_name,
          timezone: wifi.timezone, alarm_fade_sec: parseInt(($('cfg-fade') && $('cfg-fade').value) || '0', 10) || 0,
          default_volume: snapVol(parseInt(($('cfg-vol') && $('cfg-vol').value) || '80', 10)),
          play_on_boot: !!($('cfg-boot') && $('cfg-boot').checked),
          bt_speaker: configData.bt_speaker || '', bt_speakers: configData.bt_speakers || []
        }
      };
      const slug = playerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mp3-player';
      downloadTextFile(slug + '-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(backup, null, 2), 'application/json');
      setStatusMsg('backup-msg', 'Backup downloaded (Wi-Fi password & PIN are excluded for security).', 'ok');
      showToast('Backup file downloaded.');
    } catch (_) { setStatusMsg('backup-msg', 'Could not create backup file.', 'err'); }
  }

  async function importPlayerBackup(files) {
    const file = files && files[0];
    if ($('backup-in')) $('backup-in').value = '';
    if (!file) return;
    setStatusMsg('backup-msg', 'Reading backup file...');
    let data;
    try { data = JSON.parse(await file.text()); if (!data || typeof data !== 'object') throw new Error('Invalid'); }
    catch (_) { setStatusMsg('backup-msg', 'That file is not a valid player backup.', 'err'); return showToast('Invalid backup file.', true); }
    const includeSys = $('backup-include-sys') && $('backup-include-sys').checked, restored = [];
    const restorePart = async (label, path, body, tag) => { setStatusMsg('backup-msg', 'Restoring ' + label + '...'); if ((await postJson(path, body)).ok) restored.push(tag || label); };
    try {
      if (Array.isArray(data.playlists)) { playlists = data.playlists; await restorePart('playlists', '/playlists', playlists); }
      if (Array.isArray(data.audiobooks)) { audiobooks = data.audiobooks; await restorePart('audio books', '/audiobooks', audiobooks); }
      if (data.feeds && typeof data.feeds === 'object') {
        if (Array.isArray(data.feeds.stations)) radioStations = data.feeds.stations;
        if (Array.isArray(data.feeds.podcasts)) podcasts = data.feeds.podcasts;
        await restorePart('radio & podcasts', '/feeds', { stations: radioStations, podcasts });
      }
      if (Array.isArray(data.devices)) { savedDevices = data.devices; await restorePart('saved players', '/devices', savedDevices); }
      if (Array.isArray(data.alarms)) { alarms = data.alarms; await restorePart('play alarms', '/alarms', alarms, 'alarms'); }
      if (data.schedules && Array.isArray(data.schedules.rules)) {
        extraRules = data.schedules.rules;
        await restorePart('schedule events', '/schedules', { rules: extraRules }, 'schedules');
      }
      if (data.tuning && typeof data.tuning === 'object') await restorePart('connection tuning', '/config?noreboot=1', data.tuning, 'tuning');
      if (includeSys && data.system && typeof data.system === 'object') {
        await restorePart('Wi-Fi & startup settings (restarting player)', '/config', Object.assign({}, data.system, data.tuning || {}, { application_name: data.player_name || ($('app-name') && $('app-name').textContent) || 'ATOM MP3', wifi_password: '' }), 'Wi-Fi & startup');
      }
      renderAlarms();
      if (window.renderManagePlaylists) window.renderManagePlaylists();
      if (window.renderBrowsePlaylists) window.renderBrowsePlaylists();
      if (window.renderAudiobooks) window.renderAudiobooks();
      if (window.renderRadioStations) window.renderRadioStations();
      if (window.renderPodcasts) window.renderPodcasts();
      populateSchedMediaOptions();
      const summary = restored.length ? ('Restored: ' + restored.join(', ') + (includeSys ? '. Player is restarting...' : '.')) : 'Nothing to restore in this file.';
      setStatusMsg('backup-msg', summary, restored.length ? 'ok' : 'warn');
      showToast(restored.length ? 'Backup restored!' : 'No compatible items found.', !restored.length);
    } catch (_) { setStatusMsg('backup-msg', 'Could not reach the player during restore.', 'err'); showToast('Restore failed — could not reach the player.', true); }
  }

  // --- Web Application Version & Package Update Engine ---

  function parseFileBuildDate(content) {
    if (!content) return null;
    const m = content.match(/(?:\/\*|\/\/|<!--)\s*(?:Build|Version|Date):\s*(?:v?\d+\.\d+\.)?(\d{6}|\d{8}|\d{4}-\d{2}-\d{2})/i);
    if (m) return m[1];
    const mGui = content.match(/GUI_BUILD_DATE\s*=\s*['"](\d+)['"]/);
    if (mGui) return mGui[1];
    return null;
  }

  function formatBuildDate(dateStr) {
    if (!dateStr || dateStr === 'Unknown') return 'Unknown';
    if (/^\d{6}$/.test(dateStr)) {
      const yy = dateStr.slice(0, 2);
      const mm = dateStr.slice(2, 4);
      const dd = dateStr.slice(4, 6);
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      const mName = months[parseInt(mm, 10) - 1] || mm;
      return `${mName} ${parseInt(dd, 10)}, 20${yy} (${dateStr})`;
    }
    return dateStr;
  }

  let jsZipLoadingPromise = null;
  function ensureJSZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (jsZipLoadingPromise) return jsZipLoadingPromise;
    jsZipLoadingPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      s.onload = () => {
        jsZipLoadingPromise = null;
        resolve(window.JSZip);
      };
      s.onerror = () => {
        jsZipLoadingPromise = null;
        reject(new Error('Could not load ZIP unpacker'));
      };
      document.head.appendChild(s);
    });
    return jsZipLoadingPromise;
  }

  function loadInventoryCache() {
    try {
      const raw = localStorage.getItem('app_file_inventory');
      if (raw) installedFileInventory = JSON.parse(raw);
    } catch (_) {}
    if (!installedFileInventory || typeof installedFileInventory !== 'object') {
      installedFileInventory = {};
    }
    CORE_APP_FILES.forEach(f => {
      if (!installedFileInventory[f.name]) {
        installedFileInventory[f.name] = {
          name: f.name,
          desc: f.desc,
          type: f.type,
          version: GUI_BUILD_DATE,
          size: null
        };
      }
    });
  }

  function saveInventoryCache() {
    try {
      localStorage.setItem('app_file_inventory', JSON.stringify(installedFileInventory));
    } catch (_) {}
  }

  function recomputeLatestAppVersion() {
    let maxDate = GUI_BUILD_DATE;
    for (const k in installedFileInventory) {
      const v = installedFileInventory[k].version;
      if (v && /^\d{6}$/.test(v) && v > maxDate) {
        maxDate = v;
      }
    }
    window.appLatestBuildDate = maxDate;
    try { localStorage.setItem('app_latest_build', maxDate); } catch (_) {}
    if ($('ota-current-ver')) $('ota-current-ver').textContent = 'v' + getLocalAppVersion();
    if ($('ota-hero-ver')) $('ota-hero-ver').textContent = 'v' + getLocalAppVersion();
    if ($('ota-hero-date')) $('ota-hero-date').textContent = formatBuildDate(maxDate);
    if ($('sys-ota-val')) $('sys-ota-val').textContent = 'v' + getLocalAppVersion();
  }

  async function scanFileRecord(fileObj) {
    try {
      const res = await fetch(apiUrl(fileObj.path), { cache: 'no-cache' });
      if (res.ok) {
        const text = await res.text();
        const ver = parseFileBuildDate(text) || GUI_BUILD_DATE;
        const size = text.length;
        installedFileInventory[fileObj.name] = {
          name: fileObj.name,
          desc: fileObj.desc,
          type: fileObj.type,
          version: ver,
          size: size,
          lastScanned: Date.now()
        };
        return installedFileInventory[fileObj.name];
      }
    } catch (_) {}
    if (!installedFileInventory[fileObj.name]) {
      installedFileInventory[fileObj.name] = {
        name: fileObj.name,
        desc: fileObj.desc,
        type: fileObj.type,
        version: GUI_BUILD_DATE,
        size: null,
        lastScanned: Date.now()
      };
    }
    return installedFileInventory[fileObj.name];
  }

  async function scanAllInstalledFiles(silent) {
    const btn = $('btn-rescan-files');
    if (btn) btn.disabled = true;
    if (!silent) showToast('Scanning installed file versions...');
    for (const f of CORE_APP_FILES) {
      await scanFileRecord(f);
    }
    saveInventoryCache();
    recomputeLatestAppVersion();
    renderInventoryTable();
    if (btn) btn.disabled = false;
    if (!silent) showToast('Inventory updated.');
  }

  function switchOtaTab(tab) {
    otaActiveTab = tab === 'firmware' ? 'firmware' : 'webapp';
    applyTwoTabState(otaActiveTab, [
      ['webapp', 'ota-tab-webapp', 'ota-panel-webapp'],
      ['firmware', 'ota-tab-firmware', 'ota-panel-firmware']
    ]);
  }

  function renderInventoryTable() {
    const root = $('ota-inventory-table');
    if (!root) return;
    root.innerHTML = '';

    CORE_APP_FILES.forEach(item => {
      const rec = installedFileInventory[item.name] || { version: GUI_BUILD_DATE, size: null };
      const row = mk('div', 'p-3 flex items-center justify-between gap-2 hover:bg-elevated/40 transition-colors');

      const left = mk('div', 'min-w-0 flex-1');
      const titleRow = mk('div', 'flex items-center gap-1.5 flex-wrap');
      titleRow.append(
        mk('span', 'font-mono text-xs font-bold text-white', item.name),
        mk('span', 'font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 tabular-nums', rec.version ? 'v' + rec.version : 'v' + GUI_BUILD_DATE)
      );
      const descRow = mk('div', 'text-[11px] text-zinc-400 truncate mt-0.5', item.desc);
      const metaRow = mk('div', 'text-[10px] text-zinc-500 font-mono mt-0.5', 'Size: ' + formatBytes(rec.size));
      left.append(titleRow, descRow, metaRow);

      const right = mk('div', 'shrink-0 flex items-center gap-1.5');
      const upBtn = mkBtn({
        cls: 'btn btn-sm min-h-[34px] px-2.5 text-xs text-emerald-400 hover:text-white',
        icon: 'upload',
        icCls: 'w-3.5 h-3.5',
        label: 'Update',
        title: 'Upload newer version of ' + item.name,
        onClick: () => triggerSingleFileUpdate(item.name, item.type)
      });
      right.appendChild(upBtn);

      row.append(left, right);
      root.appendChild(row);
    });
    refreshIcons(root);
  }

  function triggerSingleFileUpdate(fileName, fileType) {
    let inEl = $('single-file-updater-in');
    if (!inEl) {
      inEl = Object.assign(mk('input', 'hidden'), { id: 'single-file-updater-in', type: 'file' });
      document.body.appendChild(inEl);
    }
    inEl.accept = '.' + (fileType || 'js');
    inEl.onchange = () => {
      if (inEl.files && inEl.files[0]) {
        handleFilesSelected([inEl.files[0]]);
        inEl.value = '';
      }
    };
    inEl.click();
  }

  async function extractBuildDate(name, getText) {
    if (!/\.(html|js|css)$/i.test(name)) return 'Unknown';
    try { return parseFileBuildDate(await getText()) || 'Unknown'; } catch (_) { return 'Unknown'; }
  }

  async function handleFilesSelected(fileList) {
    if (!fileList || !fileList.length) return;
    stagedFiles = [];
    const files = Array.from(fileList);
    showToast('Analyzing ' + files.length + ' file(s)...');

    for (const f of files) {
      if (f.name.toLowerCase().endsWith('.zip')) {
        try {
          showToast('Extracting ZIP package...');
          const JSZipLib = await ensureJSZip();
          if (!JSZipLib) throw new Error('ZIP engine not available');
          const zip = await JSZipLib.loadAsync(f);
          for (const relPath of Object.keys(zip.files)) {
            const entry = zip.files[relPath];
            if (entry.dir) continue;
            const cleanName = relPath.split('/').pop();
            if (!cleanName || cleanName.startsWith('.') || cleanName.startsWith('__')) continue;
            if (!/\.(html|js|css|json|svg|png|jpg|ico)$/i.test(cleanName)) continue;
            const contentBlob = await entry.async('blob');
            const buildDate = await extractBuildDate(cleanName, () => entry.async('text'));
            stagedFiles.push({ name: cleanName, size: contentBlob.size, blob: contentBlob, buildDate, source: 'zip' });
          }
        } catch (err) {
          showToast('Failed to unpack ZIP: ' + err.message, true);
        }
      } else {
        const buildDate = await extractBuildDate(f.name, () => f.text());
        stagedFiles.push({ name: f.name, size: f.size, blob: f, buildDate, source: 'file' });
      }
    }

    if (!stagedFiles.length) {
      showToast('No compatible web application files found in selection.', true);
      return;
    }

    renderStagedFilesPreview();
  }

  function renderStagedFilesPreview() {
    const box = $('ota-staging-box');
    if (!box) return;
    box.innerHTML = '';
    show(box, true);

    const cardEl = mkCard('space-y-3.5 border-emerald-500/40 bg-surface/90');
    const header = mk('div', 'flex items-center justify-between gap-2');
    header.append(
      mkCardHeader('Update Staging Review', `${stagedFiles.length} file(s) staged for installation. Review versions before installing.`, 'layers'),
      mkBtn({ cls: 'btn btn-sm min-h-[34px] text-zinc-400 hover:text-white', icon: 'x', label: 'Cancel', onClick: dismissStagedPreview })
    );

    const list = mk('div', 'divide-y divide-line border border-line rounded-xl bg-canvas overflow-hidden');

    stagedFiles.forEach(item => {
      const current = installedFileInventory[item.name];
      const curVer = (current && current.version) || GUI_BUILD_DATE;
      const isNewer = item.buildDate && curVer && item.buildDate > curVer;
      const isOlder = item.buildDate && curVer && item.buildDate < curVer;
      const isNewFile = !current;

      let badgeCls = 'bg-zinc-800 text-zinc-300 border-line';
      let badgeLabel = 'Same Version';
      if (isNewer) { badgeCls = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'; badgeLabel = 'Newer'; }
      else if (isOlder) { badgeCls = 'bg-amber-500/15 text-amber-400 border-amber-500/30'; badgeLabel = 'Older'; }
      else if (isNewFile) { badgeCls = 'bg-sky-500/15 text-sky-400 border-sky-500/30'; badgeLabel = 'New File'; }

      const row = mk('div', 'p-3 flex items-center justify-between gap-2 text-xs');
      const rLeft = mk('div', 'min-w-0 flex-1');
      const rTop = mk('div', 'flex items-center gap-2');
      rTop.append(
        mk('span', 'font-mono font-bold text-white', item.name),
        mk('span', 'text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + badgeCls, badgeLabel)
      );
      const rSub = mk('div', 'text-zinc-400 text-[11px] font-mono mt-1',
        `Current: v${curVer} → New: v${item.buildDate} · ${formatBytes(item.size)}`
      );
      rLeft.append(rTop, rSub);

      row.appendChild(rLeft);
      list.appendChild(row);
    });

    const progressWrap = mk('div', 'hidden space-y-2 pt-1');
    progressWrap.id = 'ota-upload-progress-wrap';
    const pBarOuter = mk('div', 'w-full h-2 rounded-full bg-line overflow-hidden');
    const pBarInner = Object.assign(mk('div', 'h-full bg-emerald-500 transition-all duration-200'), { id: 'ota-upload-bar', style: 'width: 0%' });
    pBarOuter.appendChild(pBarInner);
    const pStatus = Object.assign(mk('div', 'text-xs text-zinc-300 font-mono text-center'), { id: 'ota-upload-status', textContent: 'Preparing upload...' });
    progressWrap.append(pBarOuter, pStatus);

    const actions = mk('div', 'pt-2 flex items-center gap-2');
    actions.id = 'ota-stage-actions';
    const installBtn = mkBtn({
      cls: 'btn btn-p flex-1 min-h-[46px] text-sm font-bold flex items-center justify-center gap-2',
      icon: 'upload-cloud',
      label: `Install ${stagedFiles.length} Update${stagedFiles.length > 1 ? 's' : ''}`,
      onClick: installStagedUpdates
    });
    const cancelBtn = mkBtn({
      cls: 'btn min-h-[46px] px-4 text-xs text-zinc-300',
      label: 'Cancel',
      onClick: dismissStagedPreview
    });
    actions.append(installBtn, cancelBtn);

    cardEl.append(header, list, progressWrap, actions);
    box.appendChild(cardEl);
    refreshIcons(box);
    cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function dismissStagedPreview() {
    stagedFiles = [];
    const box = $('ota-staging-box');
    if (box) { box.innerHTML = ''; show(box, false); }
  }

  async function installStagedUpdates() {
    if (!stagedFiles.length || otaUploadInFlight) return;
    otaUploadInFlight = true;

    const progWrap = $('ota-upload-progress-wrap');
    const progBar = $('ota-upload-bar');
    const progText = $('ota-upload-status');
    const actions = $('ota-stage-actions');
    if (progWrap) show(progWrap, true);
    if (actions) show(actions, false);

    const total = stagedFiles.length;
    let completed = 0;
    let failed = 0;

    for (let i = 0; i < total; i++) {
      const item = stagedFiles[i];
      if (progText) progText.textContent = `Uploading ${item.name} (${i + 1} of ${total})...`;
      if (progBar) progBar.style.width = Math.round((i / total) * 100) + '%';

      try {
        const fd = new FormData();
        fd.append('file', item.blob, item.name);
        const res = await fetch(apiUrl('/upload?root=1'), { method: 'POST', body: fd });
        if (res.ok) {
          completed++;
          installedFileInventory[item.name] = {
            name: item.name,
            desc: (installedFileInventory[item.name] && installedFileInventory[item.name].desc) || 'Application File',
            type: item.name.split('.').pop() || 'js',
            version: item.buildDate !== 'Unknown' ? item.buildDate : GUI_BUILD_DATE,
            size: item.size,
            lastScanned: Date.now()
          };
        } else {
          failed++;
        }
      } catch (err) {
        failed++;
      }
      if (progBar) progBar.style.width = Math.round(((i + 1) / total) * 100) + '%';
    }

    saveInventoryCache();
    recomputeLatestAppVersion();
    renderInventoryTable();
    otaUploadInFlight = false;

    if (progText) {
      if (failed === 0) {
        progText.className = 'text-xs text-emerald-400 font-semibold text-center';
        progText.textContent = `Update complete! ${completed} file(s) installed successfully.`;
        if (actions) {
          show(actions, true);
          actions.innerHTML = `
            <div class="flex items-center gap-2 w-full">
              <button type="button" onclick="location.reload()" class="btn btn-p flex-1 min-h-[46px] text-xs font-bold flex items-center justify-center gap-2">
                <i data-lucide="rotate-cw" class="w-4 h-4"></i><span>Reload Web App Now</span>
              </button>
              <button type="button" onclick="dismissStagedPreview()" class="btn min-h-[46px] px-4 text-xs text-zinc-300">Close</button>
            </div>
          `;
          refreshIcons(actions);
        }
        showToast('Web application updated! Reload to apply.');
      } else {
        progText.className = 'text-xs text-red-400 font-semibold text-center';
        progText.textContent = `Completed with errors: ${completed} installed, ${failed} failed.`;
        if (actions) {
          show(actions, true);
          actions.innerHTML = `
            <button type="button" onclick="dismissStagedPreview()" class="btn w-full min-h-[44px] text-xs text-zinc-300">Close</button>
          `;
        }
        showToast(`Update finished: ${completed} succeeded, ${failed} failed.`, true);
      }
    }
  }

  async function uploadOTA() {
    const file = $('ota-in') && $('ota-in').files[0], msg = $('ota-msg');
    if (!file) return showToast('Select a firmware update file (.bin) first.', true);
    msg.className = 'text-xs font-semibold min-h-[18px] text-emerald-400';
    msg.textContent = 'Installing update... Please do not unplug the player.';
    const fd = new FormData(); fd.append('firmware', file);
    try {
      const r = await fetch(apiUrl('/ota'), { method: 'POST', body: fd });
      if (r.ok) { msg.textContent = 'Update complete! Restarting player...'; setTimeout(() => location.reload(), 6000); }
      else { msg.className = 'text-xs font-semibold min-h-[18px] text-red-400'; msg.textContent = 'Update could not be installed: ' + (await r.text()); }
    } catch (_) { msg.className = 'text-xs font-semibold min-h-[18px] text-red-400'; msg.textContent = 'Update was interrupted. Please try again.'; }
  }

  function onSystemToolsSubOpened() {
    mountSystemToolsSubpages();
    syncSystemToolsUi(configData);
  }

  Object.assign(window, {
    mountSystemToolsSubpages, syncSystemToolsUi, onSystemToolsSubOpened,
    readHttpConfigFieldsImpl, readWifiFieldsImpl,
    scanWifiNetworks, toggleStaticFields, switchNetTab, refreshNetworkStatusBadges,
    initTzPresets, syncTzPresetFromValue, onTzPresetChange,
    saveHttpConfigLive, exportPlayerBackup, importPlayerBackup, uploadOTA,
    switchOtaTab, scanAllInstalledFiles, triggerSingleFileUpdate, handleFilesSelected,
    dismissStagedPreview, installStagedUpdates, renderInventoryTable, recomputeLatestAppVersion
  });
})();
