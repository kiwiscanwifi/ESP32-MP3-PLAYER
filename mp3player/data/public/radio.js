// Build: 261127
// Lazy Feature Module: Live Radio Stations & Podcast RSS Feeds (On-demand on Radio sub-tab)
(function () {
  let modalsMounted = false;
  let feedsFetchedOnce = false;

  const STARTER_STATIONS = [
    { name: 'Groove Salad (SomaFM)', category: 'Chill / Ambient', url: 'http://ice1.somafm.com/groovesalad-128-mp3' },
    { name: 'Drone Zone (SomaFM)', category: 'Sleep / Deep Ambient', url: 'http://ice1.somafm.com/dronezone-128-mp3' },
    { name: 'Secret Agent (SomaFM)', category: 'Downtempo Lounge', url: 'http://ice1.somafm.com/secretagent-128-mp3' },
    { name: 'Lush (SomaFM)', category: 'Mellow Vocals', url: 'http://ice1.somafm.com/lush-128-mp3' },
    { name: 'Radio Paradise (Main Mix)', category: 'Eclectic Rock', url: 'http://stream.radioparadise.com/mp3-128' },
    { name: 'Radio Paradise (Mellow)', category: 'Mellow Acoustic', url: 'http://stream.radioparadise.com/mellow-128' }
  ];

  const STARTER_PODCASTS = [
    {
      name: 'Best of Storytime (RNZ)',
      category: 'Children · Stories & Songs (Radio New Zealand)',
      url: 'https://www.rnz.co.nz/oggcasts/best-of-storytime-rnz.rss',
      migratedUrl: 'https://www.rnz.co.nz/podcasts/acast/best-of-storytime-rnz.rss',
      artwork: 'https://media.rnztools.nz/rnz/image/upload/s--CV8690ZN--/c_fill,f_auto,g_auto,h_300,q_auto,w_300/v1712551351/4KS1C96_best_of_storytime_cover_external_2023_png?_a=BACCd2AD'
    },
    {
      name: 'The Detail (RNZ)',
      category: 'News · Daily In-Depth (Radio New Zealand)',
      url: 'https://www.rnz.co.nz/podcasts/the-detail.rss',
      artwork: 'https://media.rnztools.nz/rnz/image/upload/s--wJ9M4_8L--/c_fill,f_auto,g_auto,h_300,q_auto,w_300/v1617154261/The_Detail_Logo_2021_RGB_2000_Square.jpg'
    },
    {
      name: 'BBC News Minute',
      category: 'News · 60-Second World Headlines (BBC)',
      url: 'https://podcasts.files.bbci.co.uk/p02nq0gn.rss',
      artwork: 'https://ichef.bbci.co.uk/images/ic/1008x1008/p08y17s9.jpg'
    }
  ];

  function mountRadioModals() {
    if (modalsMounted) return;
    const root = $('subpages-root');
    if (!root) return;
    modalsMounted = true;
    if (!$('station-modal')) {
      const pSt = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'station-modal' });
      pSt.appendChild(mountSubPageHeader({ id: 'station-modal', backLabel: 'Radio', titleElId: 'station-modal-title', titleTextId: 'station-modal-title-txt', title: 'Add Radio Station', icon: 'radio', onBack: closeStationModal }));
      const stc = mk('div', 'card p-4 space-y-3.5');
      mountFormFields(stc, [
        { id: 'st-name-in', label: 'Station Name', placeholder: 'e.g. Groove Salad' },
        { id: 'st-cat-in', label: 'Genre or Category (optional)', placeholder: 'e.g. Chill, News, Jazz' },
        { type: 'url', id: 'st-url-in', label: 'Stream URL', placeholder: 'http://ice1.somafm.com/groovesalad-128-mp3', cls: 'inp font-mono text-xs', hintId: 'st-url-hint', note: 'Paste a direct http:// or https:// MP3 stream link.', onInput: updateStationUrlHint },
        { type: 'url', id: 'st-cover-in', label: 'Station Cover URL (optional)', placeholder: 'https://example.com/station-logo.jpg', cls: 'inp font-mono text-xs' }
      ]);
      stc.appendChild(mkActionsFoot('Save', saveStationFromModal, closeStationModal));
      pSt.appendChild(stc);
      root.appendChild(pSt);
    }

    if (!$('podcast-modal')) {
      const pPod = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'podcast-modal' });
      pPod.appendChild(mountSubPageHeader({ id: 'podcast-modal', backLabel: 'Podcasts', title: 'Add Podcast Feed', icon: 'podcast', onBack: closePodcastModal }));
      const podc = mk('div', 'card p-4 space-y-3.5');
      mountFormFields(podc, [
        { type: 'url', id: 'pod-url-in', label: 'Podcast RSS Feed URL', placeholder: 'https://feeds.example.com/show.xml', cls: 'inp font-mono text-xs' },
        { id: 'pod-title-in', label: 'Podcast Name (optional — auto-filled if left blank)', placeholder: 'e.g. Daily Tech News' }
      ]);
      podc.append(mk('p', 'text-xs text-zinc-400 leading-relaxed', 'Episodes load automatically when you open the show. Some podcast hosts block browser previews—if so, you can still add a direct episode audio link inside the podcast.'),
        mkActionsFoot('Add Podcast', savePodcastFromModal, closePodcastModal));
      pPod.appendChild(podc);
      root.appendChild(pPod);
    }

    if (!$('podcast-ep-modal')) {
      const pEp = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'podcast-ep-modal' });
      pEp.appendChild(mountSubPageHeader({ id: 'podcast-ep-modal', backLabel: 'Podcasts', title: 'Episode Details', icon: 'file-text', onBack: () => closeSubPage() }));

      const topCard = mk('div', 'card p-4 space-y-3.5 text-center');
      const coverBox = mk('div', 'w-44 h-44 sm:w-52 sm:h-52 rounded-2xl bg-elevated border border-line/80 shadow-xl relative overflow-hidden mx-auto flex items-center justify-center');
      coverBox.id = 'ep-modal-cover-wrap';
      const img = mk('img', 'w-full h-full object-cover cover-img-transition hidden');
      img.id = 'ep-modal-cover-img'; img.referrerPolicy = 'no-referrer';
      const fb = mk('div', 'w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 text-sky-400');
      fb.id = 'ep-modal-cover-fb';
      fb.appendChild(ic('podcast', 'w-12 h-12'));
      coverBox.append(img, fb);

      const titleBox = mk('div', 'space-y-1 px-1');
      const epH = mk('h2', 'text-base sm:text-lg font-bold text-white leading-snug break-words');
      epH.id = 'ep-modal-title';
      const showP = mk('p', 'text-xs font-semibold text-sky-400 flex items-center justify-center gap-1.5');
      showP.id = 'ep-modal-show';
      titleBox.append(epH, showP);

      const badgesRow = mk('div', 'flex items-center justify-center gap-1.5 flex-wrap text-[11px] font-mono tabular-nums');
      badgesRow.id = 'ep-modal-badges';

      const navRow = mk('div', 'flex items-center justify-between gap-2 p-2 rounded-xl bg-elevated/80 border border-line');
      const bNavPrev = mkBtn({ id: 'ep-modal-nav-prev', cls: 'btn btn-sm text-xs font-semibold px-2.5 py-1.5 flex items-center gap-1.5', label: 'Previous', icon: 'chevron-left', icCls: 'w-3.5 h-3.5 text-sky-400' });
      const navNum = Object.assign(mk('div', 'text-xs font-mono text-zinc-300 tabular-nums px-2 text-center truncate'), { id: 'ep-modal-nav-num', textContent: 'Episode -- of --' });
      const bNavNext = mkBtn({ id: 'ep-modal-nav-next', cls: 'btn btn-sm text-xs font-semibold px-2.5 py-1.5 flex items-center gap-1.5', label: 'Next', icon: 'chevron-right', icCls: 'w-3.5 h-3.5 text-sky-400', iconRight: true });
      navRow.append(bNavPrev, navNum, bNavNext);

      const actionsRow = mk('div', 'grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-line');
      const bPhone = mkBtn({ id: 'ep-modal-btn-phone', cls: 'btn btn-p min-h-[46px] font-semibold text-xs', label: 'Listen on Web Viewer', icon: 'headphones', icCls: 'w-4 h-4' });
      const bSpk = mkBtn({ id: 'ep-modal-btn-speaker', cls: 'btn min-h-[46px] font-semibold text-xs', label: 'Play on Speaker', icon: 'bluetooth', icCls: 'w-4 h-4 text-emerald-400' });
      actionsRow.append(bPhone, bSpk);

      topCard.append(coverBox, titleBox, badgesRow, navRow, actionsRow);

      const descCard = mk('div', 'card p-4 space-y-2 text-left');
      const descHdr = mk('div', 'flex items-center gap-2 text-xs font-semibold text-zinc-300 uppercase tracking-wider');
      descHdr.append(ic('file-text', 'w-3.5 h-3.5 text-sky-400'), mk('span', '', 'Episode Notes & Synopsis'));
      const descBody = mk('div', 'text-xs sm:text-sm text-zinc-300 leading-relaxed whitespace-pre-line select-text max-h-[380px] overflow-y-auto pr-1');
      descBody.id = 'ep-modal-desc';
      descCard.append(descHdr, descBody);

      pEp.append(topCard, descCard);
      root.appendChild(pEp);
    }
    refreshIcons();
  }

  function loadFeeds() {
    feedsFetchedOnce = true;
    return loadFeedsDataOnly().then(() => {
      if (libraryMode === 'radio') { renderRadioStations(); renderStarterStations(); renderPodcasts(); renderStarterPodcasts(); }
    });
  }

  async function saveFeeds(silent) {
    populateSchedMediaOptions();
    if (libraryMode === 'radio') { renderRadioStations(); renderStarterStations(); renderPodcasts(); renderStarterPodcasts(); }
    await apiSave('/feeds', { stations: radioStations, podcasts }, { silent, errPrefix: 'Could not save radio & podcasts', netErr: 'Could not reach the player to save radio & podcasts.' });
  }

  function toggleStarterList(listId, chevId, renderFn) {
    const box = $(listId), chev = $(chevId);
    if (!box) return;
    const hidden = box.classList.toggle('hidden');
    if (chev) {
      const fresh = ic(hidden ? 'chevron-down' : 'chevron-up', chev.getAttribute('class') || 'w-4 h-4 text-zinc-400');
      fresh.id = chevId;
      chev.replaceWith(fresh);
      refreshIcons(fresh.parentElement);
    }
    if (!hidden) renderFn();
  }

  const toggleStarterStationsImpl = () => toggleStarterList('starter-stations-list', 'starter-stations-chev', renderStarterStations);
  const toggleStarterPodcastsImpl = () => toggleStarterList('starter-podcasts-list', 'starter-podcasts-chev', renderStarterPodcasts);

  function renderStarterStations() {
    const box = $('starter-stations-list'); if (!box) return;
    box.innerHTML = '';
    STARTER_STATIONS.forEach(st => {
      const added = radioStations.some(x => x.url === st.url);
      const row = mk('div', 'px-4 py-2.5 flex items-center justify-between gap-2.5');
      const info = mk('div', 'min-w-0 flex-1');
      info.append(mk('div', 'text-xs font-semibold text-white truncate', st.name), mk('div', 'text-[11px] text-zinc-400 truncate', st.category));
      const acts = mk('div', 'flex items-center gap-1.5 shrink-0');
      acts.append(
        mkBtn({ cls: 'btn ic-btn text-sky-400 hover:bg-sky-500/10', icon: 'headphones', icCls: 'w-3.5 h-3.5', title: 'Preview on this phone', onClick: () => playStationOnPhone(st) }),
        mkBtn({ cls: 'btn btn-sm min-h-[36px] ' + (added ? 'text-emerald-400' : 'btn-p'), label: added ? 'Added ✓' : '+ Add', disabled: added, onClick: () => { radioStations.push({ id: 'st_' + Date.now(), name: st.name, category: st.category, url: st.url }); saveFeeds(); showToast('Added "' + st.name + '" to Saved Stations.'); } }));
      row.append(mkCoverEl({ boxCls: 'w-10 h-10 rounded-lg bg-elevated border border-line overflow-hidden shrink-0', alt: st.name + ' cover', directSrc: generateTitleCoverDataUrl(st.name, 'radio', st.category || 'Live Radio') }), info, acts);
      box.appendChild(row);
    });
    refreshIcons(box);
  }

  function renderStarterPodcasts() {
    const box = $('starter-podcasts-list'); if (!box) return;
    box.innerHTML = '';
    STARTER_PODCASTS.forEach(pod => {
      const added = podcasts.some(x => x.feedUrl === pod.url || (pod.migratedUrl && x.feedUrl === pod.migratedUrl));
      const row = mk('div', 'px-4 py-2.5 flex items-center justify-between gap-2.5');
      const info = mk('div', 'min-w-0 flex-1');
      info.append(mk('div', 'text-xs font-semibold text-white truncate', pod.name), mk('div', 'text-[11px] text-zinc-400 truncate', pod.category));
      const acts = mk('div', 'flex items-center gap-1.5 shrink-0');
      acts.append(
        mkBtn({
          cls: 'btn btn-sm min-h-[36px] ' + (added ? 'text-emerald-400' : 'btn-p'),
          label: added ? 'Subscribed ✓' : '+ Subscribe',
          disabled: added,
          onClick: () => {
            const newPod = { id: 'pod_' + Date.now(), title: pod.name, feedUrl: pod.url, artwork: pod.artwork || '', bookmarks: {}, manualEpisodes: [] };
            podcasts.push(newPod);
            openPodcastId = newPod.id;
            saveFeeds();
            showToast('Subscribed to "' + pod.name + '".');
            fetchPodcastEpisodes(newPod, true);
          }
        })
      );
      row.append(mkCoverEl({
        boxCls: 'w-10 h-10 rounded-lg bg-elevated border border-line overflow-hidden shrink-0',
        alt: pod.name + ' cover',
        url: pod.artwork,
        directSrc: pod.artwork || generateTitleCoverDataUrl(pod.name, 'podcast', '')
      }), info, acts);
      box.appendChild(row);
    });
    refreshIcons();
  }

  function updateStationUrlHint() {
    const url = ($('st-url-in') ? $('st-url-in').value : '').trim(), hint = $('st-url-hint');
    if (!hint) return;
    hint.textContent = isHttpsUrl(url)
      ? (streamRelayUrl ? 'Secure https:// stream — routed through your Home Stream Relay.' : 'Secure https:// stream — add a Home Stream Relay in Settings → Advanced if your player needs direct streaming.')
      : 'Paste a direct http:// or https:// MP3 stream link.';
  }

  function openStationModalImpl(editId) {
    mountRadioModals();
    editingStationId = editId || null;
    const st = editId ? radioStations.find(x => x.id === editId) : null;
    $('station-modal-title-txt').textContent = st ? 'Edit Radio Station' : 'Add Radio Station';
    $('st-name-in').value = st ? (st.name || '') : ''; $('st-cat-in').value = st ? (st.category || '') : ''; $('st-url-in').value = st ? (st.url || '') : '';
    if ($('st-cover-in')) $('st-cover-in').value = (st && isHttpUrl(st.coverUrl)) ? st.coverUrl : '';
    updateStationUrlHint(); openSubPage('station-modal', 'Radio');
    setTimeout(() => $('st-name-in').focus(), 40);
  }
  const closeStationModal = () => { editingStationId = null; closeSubPage(); };

  function saveStationFromModal() {
    const name = ($('st-name-in').value || '').trim(), category = ($('st-cat-in').value || '').trim() || 'Live Radio';
    const url = ($('st-url-in').value || '').trim(), coverUrl = ($('st-cover-in') ? $('st-cover-in').value : '').trim();
    if (!name) return showToast('Enter a station name.', true);
    if (!isHttpUrl(url)) return showToast('Enter a stream URL starting with http:// or https://', true);
    const wasEdit = !!editingStationId;
    if (editingStationId) {
      const ex = radioStations.find(x => x.id === editingStationId);
      if (ex) { Object.assign(ex, { name, category, url }); if (isHttpUrl(coverUrl)) ex.coverUrl = coverUrl; else if (!coverUrl && isHttpUrl(ex.coverUrl)) delete ex.coverUrl; }
    } else {
      const stObj = { id: 'st_' + Date.now(), name, category, url };
      if (isHttpUrl(coverUrl)) stObj.coverUrl = coverUrl;
      radioStations.push(stObj);
    }
    closeStationModal(); saveFeeds(); refreshAllCoverSlots();
    showToast(wasEdit ? 'Station updated.' : 'Added "' + name + '".');
  }

  function playStationOnSpeaker(st) { playRemoteUrlOnSpeaker({ url: st.url, type: 'radio', id: st.id, title: st.name, onPhoneFallback: () => playStationOnPhone(st) }); }
  function playStationOnPhone(st) {
    const list = radioStations.some(x => x.url === st.url) ? radioStations : [st];
    playLocalMediaQueue(list.map(s => ({ kind: 'radio', title: s.name, subtitle: s.category || 'Live Radio', artwork: getStationCoverUrl(s), src: s.url })), Math.max(0, list.findIndex(x => x.url === st.url)));
  }

  function renderRadioStations() {
    const box = $('stations-list'); if (!box) return;
    box.innerHTML = '';
    const q = trackSearchQuery.toLowerCase();
    const filtered = radioStations.filter(s => !q || (s.name || '').toLowerCase().includes(q) || (s.category || '').toLowerCase().includes(q));
    if ($('stations-count')) $('stations-count').textContent = radioStations.length + (radioStations.length === 1 ? ' station' : ' stations');
    if (!radioStations.length) {
      show('stations-card', false);
      show('stations-empty-wrap', true);
      const empWrap = $('stations-empty-wrap');
      if (empWrap) {
        empWrap.innerHTML = '';
        empWrap.appendChild(mkEmptyCard({
          icon: 'radio',
          title: 'No Saved Radio Stations',
          desc: 'Use the + Station button above to add a live stream, or expand Quick-Add Starter Stations below.'
        }));
      }
      refreshIcons();
      return;
    }
    show('stations-card', true);
    show('stations-empty-wrap', false);
    if (!filtered.length) { box.appendChild(mkSearchEmpty('stations', false)); return; }
    const audioEl = $('local-audio'), localPlayingNow = audioEl && !audioEl.paused && !audioEl.ended;
    filtered.forEach(st => {
      const curBt = activeMediaType === 'radio' && activeMediaId === st.id, curLoc = isLocalSrc(st.url);
      const covBtn = mk('button', 'pl-3 py-2.5 pr-1 flex items-center justify-center shrink-0 group');
      covBtn.type = 'button'; covBtn.title = 'Tap to change cover for ' + st.name; covBtn.setAttribute('aria-label', 'Change cover for ' + st.name);
      covBtn.appendChild(mkCoverEl({ boxCls: 'w-12 h-12 rounded-xl bg-elevated border border-line relative overflow-hidden', alt: st.name + ' cover', icon: 'radio', url: getStationCoverUrl(st), autoUrl: generateTitleCoverDataUrl(st.name, 'radio', st.category || 'Live Radio') }));
      covBtn.onclick = () => openCoverEditor({ kind: 'radio', id: st.id, title: st.name });
      const txt = mk('div', 'flex-1 min-w-0');
      txt.append(mk('div', 'text-sm font-semibold truncate ' + (curBt ? 'text-emerald-400' : 'text-white'), st.name), mk('div', 'text-xs text-zinc-400 truncate mt-0.5', (curBt ? 'Playing · ' : '') + (st.category || 'Live Radio')));
      box.appendChild(mkMediaRow({
        active: curBt, localActive: curLoc, leftExtra: covBtn,
        mainCls: 'flex-1 min-w-0 flex items-center gap-2.5 pl-2 pr-2 py-3 min-h-[64px] text-left',
        speakerTitle: 'Play ' + st.name, content: [txt], onSpeaker: () => playStationOnSpeaker(st),
        phoneOpts: { active: curLoc, playing: localPlayingNow, minH: 'min-h-[58px]', title: 'Listen on this phone', ariaLabel: 'Listen to ' + st.name + ' on this phone', onClick: () => playStationOnPhone(st) },
        extraRight: [
          mkBtn({ cls: 'w-10 min-h-[58px] flex items-center justify-center border-l border-line/60 text-zinc-400 hover:text-white hover:bg-elevated/60', icon: 'pencil', icCls: 'w-3.5 h-3.5', title: 'Edit station', ariaLabel: 'Edit ' + st.name, onClick: () => openStationModalImpl(st.id) }),
          mkDelConfirmBtn({ scope: 'station', key: st.id, label: 'Delete ' + st.name, cfmCls: 'px-2.5 min-h-[58px] bg-red-600 text-white text-xs font-bold', idleCls: 'w-10 min-h-[58px] flex items-center justify-center border-l border-line/60 text-red-400/80 hover:text-red-400 hover:bg-red-950/40', onRender: renderRadioStations, onConfirm: () => { radioStations = radioStations.filter(x => x.id !== st.id); saveFeeds(); showToast('Removed "' + st.name + '".'); } })
        ]
      }));
    });
    refreshIcons();
  }

  function openPodcastModalImpl() { mountRadioModals(); $('pod-url-in').value = ''; $('pod-title-in').value = ''; openSubPage('podcast-modal', 'Podcasts'); setTimeout(() => $('pod-url-in').focus(), 40); }
  const closePodcastModal = () => closeSubPage();

  function sanitizeRssText(raw) {
    if (!raw) return '';
    return raw
      .replace(/<br\s*[\/]?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<p[^>]*>/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function parsePodcastRss(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    if (doc.querySelector('parsererror')) throw new Error('Invalid RSS XML');
    const chTitle = (doc.querySelector('channel > title')?.textContent || doc.querySelector('title')?.textContent || '').trim();
    const itImg = doc.getElementsByTagName('itunes:image')[0], stdImg = doc.querySelector('channel > image > url') || doc.querySelector('image > url');
    const artwork = ((itImg && (itImg.getAttribute('href') || itImg.getAttribute('url'))) || (stdImg && stdImg.textContent) || '').trim();

    // Check for iTunes / RSS Feed Migration header (<itunes:new-feed-url>)
    const newFeedEl = doc.getElementsByTagName('itunes:new-feed-url')[0] || doc.querySelector('new-feed-url');
    const newFeedUrl = (newFeedEl?.textContent || '').trim();

    const episodes = [];
    const items = Array.from(doc.querySelectorAll('item'));
    items.slice(0, 60).forEach((it, idx) => {
      const enc = it.querySelector('enclosure');
      let url = (enc?.getAttribute('url') || '').trim();
      let encType = (enc?.getAttribute('type') || '').toLowerCase().trim();

      // Fall back to media:content if enclosure missing
      if (!isHttpUrl(url)) {
        const mc = it.getElementsByTagName('media:content')[0] || it.querySelector('content');
        if (mc && isHttpUrl(mc.getAttribute('url'))) {
          url = mc.getAttribute('url').trim();
          encType = (mc.getAttribute('type') || '').toLowerCase().trim();
        }
      }
      if (!isHttpUrl(url)) return;

      const title = (it.querySelector('title')?.textContent || ('Episode ' + (idx + 1))).trim();
      const guid = (it.querySelector('guid')?.textContent || url).trim();
      const pubRaw = (it.querySelector('pubDate')?.textContent || '').trim();
      let pubDate = '';
      if (pubRaw) {
        const dt = new Date(pubRaw);
        if (!isNaN(dt.getTime())) pubDate = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: dt.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
      }

      // Format detection: MP3 vs OGG vs M4A
      const lowerUrl = url.toLowerCase();
      let format = 'MP3';
      if (lowerUrl.includes('.ogg') || encType.includes('ogg') || encType.includes('vorbis')) format = 'OGG';
      else if (lowerUrl.includes('.m4a') || lowerUrl.includes('.mp4') || encType.includes('mp4') || encType.includes('m4a') || encType.includes('aac')) format = 'M4A';
      else if (lowerUrl.includes('.wav') || encType.includes('wav')) format = 'WAV';

      const durEl = it.getElementsByTagName('itunes:duration')[0] || it.querySelector('duration');
      let durText = durEl ? (durEl.textContent || '').trim() : '';
      if (/^\d+$/.test(durText)) {
        durText = fmtAudioTime(parseInt(durText, 10));
      }

      // Item-level artwork fallback to channel artwork
      const epItImg = it.getElementsByTagName('itunes:image')[0];
      const epImgUrl = (epItImg && (epItImg.getAttribute('href') || epItImg.getAttribute('url'))) ||
                       it.querySelector('image > url')?.textContent ||
                       it.getElementsByTagName('media:thumbnail')[0]?.getAttribute('url') || '';
      const epArtwork = isHttpUrl(epImgUrl?.trim()) ? epImgUrl.trim() : (isHttpUrl(artwork) ? artwork : '');

      // Item-level description / show notes
      const rawDesc = it.querySelector('description')?.textContent ||
                      it.getElementsByTagName('itunes:summary')[0]?.textContent ||
                      it.getElementsByTagName('content:encoded')[0]?.textContent ||
                      it.getElementsByTagName('itunes:subtitle')[0]?.textContent || '';
      const epDescription = sanitizeRssText(rawDesc);

      episodes.push({ guid, title, url, pubDate, duration: durText, format, artwork: epArtwork, description: epDescription });
    });
    return { title: chTitle, artwork: isHttpUrl(artwork) ? artwork : '', newFeedUrl: isHttpUrl(newFeedUrl) ? newFeedUrl : '', episodes };
  }

  async function fetchPodcastEpisodes(pod, force) {
    const cached = podcastEpisodesCache[pod.id];
    if (!force && cached && cached.status === 'ready') return;
    podcastEpisodesCache[pod.id] = { status: 'loading', episodes: cached ? cached.episodes : [], error: '' };
    renderPodcasts();

    async function fetchRawXml(url) {
      const enc = encodeURIComponent(url);
      const candidates = ['/api/feed-proxy?url=' + enc, url];
      if (streamRelayUrl) candidates.push(streamRelayUrl + enc);
      candidates.push('https://api.allorigins.win/raw?url=' + enc);
      for (const target of candidates) {
        try {
          const r = await fetch(target);
          if (r.ok) {
            const t = await r.text();
            if (t.includes('<rss') || t.includes('<feed') || t.includes('<channel')) return t;
          }
        } catch (_) {}
      }
      throw new Error('Could not fetch podcast feed via proxy or direct link.');
    }

    try {
      let xmlText = await fetchRawXml(pod.feedUrl);
      let parsed = parsePodcastRss(xmlText);

      // Automatic Migration: If feed points to a modern URL (<itunes:new-feed-url>), follow it!
      if (parsed.newFeedUrl && parsed.newFeedUrl !== pod.feedUrl) {
        try {
          const migratedXml = await fetchRawXml(parsed.newFeedUrl);
          const migratedParsed = parsePodcastRss(migratedXml);
          if (migratedParsed.episodes && migratedParsed.episodes.length > 0) {
            pod.feedUrl = parsed.newFeedUrl;
            parsed = migratedParsed;
          }
        } catch (migErr) {
          console.warn('Could not follow new-feed-url, keeping original episodes', migErr);
        }
      }

      let changed = false;
      if (parsed.title && (!pod.title || pod.title === 'Podcast')) { pod.title = parsed.title; changed = true; }
      if (parsed.artwork && pod.artwork !== parsed.artwork) { pod.artwork = parsed.artwork; changed = true; }
      if (changed) saveFeeds(true);
      podcastEpisodesCache[pod.id] = { status: 'ready', episodes: parsed.episodes, error: '' };
    } catch (_) {
      podcastEpisodesCache[pod.id] = { status: 'error', episodes: [], error: 'Could not load podcast feed. Check your connection or add direct episode links.' };
    }
    renderPodcasts();
  }

  async function savePodcastFromModal() {
    const feedUrl = ($('pod-url-in').value || '').trim();
    let title = ($('pod-title-in').value || '').trim();
    if (!isHttpUrl(feedUrl)) return showToast('Enter a valid RSS feed URL starting with http:// or https://', true);
    if (!title) { try { title = new URL(feedUrl).hostname.replace(/^www\./, ''); } catch (_) { title = 'Podcast'; } }
    const pod = { id: 'pod_' + Date.now(), title, feedUrl, bookmarks: {}, manualEpisodes: [] };
    podcasts.push(pod); openPodcastId = pod.id;
    closePodcastModal(); saveFeeds(); showToast('Subscribed to "' + title + '".');
    fetchPodcastEpisodes(pod, true);
  }

  function savePodcastBookmark(podId, epGuid, posSec) {
    const pod = podcasts.find(p => p.id === podId); if (!pod) return;
    if (!pod.bookmarks || typeof pod.bookmarks !== 'object') pod.bookmarks = {};
    if (posSec > 0) pod.bookmarks[epGuid] = Math.floor(posSec); else delete pod.bookmarks[epGuid];
    saveFeeds(true);
  }

  let activePodcastEpisode = null;
  function getActivePodcastEpisode() { return activePodcastEpisode; }
  const closePodcastEpModal = () => closeSubPage();

  function setActivePodcastEpisode(pod, ep) {
    activePodcastEpisode = { pod, ep };
  }

  function playPodcastEpisodeOnSpeaker(pod, ep) {
    activePodcastEpisode = { pod, ep };
    playRemoteUrlOnSpeaker({
      url: ep.url,
      type: 'podcast',
      id: pod.id,
      title: ep.title,
      sec: getResumeSec(pod.bookmarks && pod.bookmarks[ep.guid]),
      onPhoneFallback: () => playPodcastEpisodeOnPhone(pod, ep)
    });
    const cache = podcastEpisodesCache[pod.id];
    const allEps = [...(cache?.episodes || []), ...(Array.isArray(pod.manualEpisodes) ? pod.manualEpisodes : [])];
    const targetIdx = allEps.findIndex(e => e.guid === ep.guid || e.url === ep.url);
    if (ep.description) {
      show('np-podcast-notes', true);
      if ($('np-podcast-desc-text')) $('np-podcast-desc-text').textContent = ep.description;
      if ($('np-pod-pos')) $('np-pod-pos').textContent = `Episode ${(targetIdx >= 0 ? targetIdx : 0) + 1} of ${allEps.length || 1}`;
      if ($('np-pod-prev')) $('np-pod-prev').disabled = targetIdx <= 0;
      if ($('np-pod-next')) $('np-pod-next').disabled = targetIdx >= allEps.length - 1;
    }
  }

  function playNextPodcastEpisodeOnSpeaker() {
    if (!activePodcastEpisode || !activePodcastEpisode.pod || !activePodcastEpisode.ep) return;
    const { pod, ep } = activePodcastEpisode;
    const cache = podcastEpisodesCache[pod.id];
    const allEps = [...(cache?.episodes || []), ...(Array.isArray(pod.manualEpisodes) ? pod.manualEpisodes : [])];
    const idx = allEps.findIndex(e => e.guid === ep.guid || e.url === ep.url);
    if (idx >= 0 && idx < allEps.length - 1) {
      playPodcastEpisodeOnSpeaker(pod, allEps[idx + 1]);
      showToast('Next: "' + allEps[idx + 1].title + '"');
    } else {
      showToast('Already at the latest episode.');
    }
  }

  function playPrevPodcastEpisodeOnSpeaker() {
    if (!activePodcastEpisode || !activePodcastEpisode.pod || !activePodcastEpisode.ep) return;
    const { pod, ep } = activePodcastEpisode;
    const cache = podcastEpisodesCache[pod.id];
    const allEps = [...(cache?.episodes || []), ...(Array.isArray(pod.manualEpisodes) ? pod.manualEpisodes : [])];
    const idx = allEps.findIndex(e => e.guid === ep.guid || e.url === ep.url);
    if (idx > 0) {
      playPodcastEpisodeOnSpeaker(pod, allEps[idx - 1]);
      showToast('Previous: "' + allEps[idx - 1].title + '"');
    } else {
      showToast('Already at the first episode.');
    }
  }

  function playPodcastEpisodeOnPhone(pod, ep) {
    activePodcastEpisode = { pod, ep };
    const cache = podcastEpisodesCache[pod.id];
    const allEps = [...(cache?.episodes || []), ...(Array.isArray(pod.manualEpisodes) ? pod.manualEpisodes : [])];
    const targetIdx = allEps.findIndex(e => e.guid === ep.guid || e.url === ep.url);
    const epsToQueue = allEps.length ? allEps : [ep];
    const queueItems = epsToQueue.map(e => ({
      kind: 'podcast',
      podId: pod.id,
      epGuid: e.guid,
      title: e.title,
      subtitle: pod.title || 'Podcast',
      artwork: e.artwork || pod.artwork || '',
      description: e.description || '',
      pubDate: e.pubDate || '',
      duration: e.duration || '',
      format: e.format || 'MP3',
      src: e.url,
      startSec: getResumeSec(pod.bookmarks && pod.bookmarks[e.guid])
    }));
    playLocalMediaQueue(queueItems, targetIdx >= 0 ? targetIdx : 0);
    if (ep.description) {
      show('np-podcast-notes', true);
      if ($('np-podcast-desc-text')) $('np-podcast-desc-text').textContent = ep.description;
      if ($('np-pod-pos')) $('np-pod-pos').textContent = `Episode ${(targetIdx >= 0 ? targetIdx : 0) + 1} of ${epsToQueue.length}`;
      if ($('np-pod-prev')) $('np-pod-prev').disabled = targetIdx <= 0;
      if ($('np-pod-next')) $('np-pod-next').disabled = targetIdx >= epsToQueue.length - 1;
    }
  }

  function openPodcastEpisodeModal(pod, ep) {
    if (!pod || !ep) return;
    mountRadioModals();
    activePodcastEpisode = { pod, ep };

    const epTitle = ep.title || 'Episode';
    const showTitle = pod.title || 'Podcast';
    const coverUrl = ep.artwork || pod.artwork || '';
    const autoUrl = generateTitleCoverDataUrl(epTitle, 'podcast', showTitle);

    applyCoverSlot($('ep-modal-cover-img'), $('ep-modal-cover-fb'), coverUrl, '', null, autoUrl);
    $('ep-modal-title').textContent = epTitle;
    $('ep-modal-show').textContent = showTitle;

    const bWrap = $('ep-modal-badges');
    bWrap.innerHTML = '';
    if (ep.pubDate) {
      const bDate = mk('span', 'bg-elevated px-2 py-0.5 rounded-md border border-line text-zinc-300 flex items-center gap-1');
      bDate.append(ic('calendar', 'w-3 h-3 text-zinc-400'), mk('span', '', ep.pubDate));
      bWrap.appendChild(bDate);
    }
    if (ep.duration) {
      const bDur = mk('span', 'bg-elevated px-2 py-0.5 rounded-md border border-line text-zinc-300 flex items-center gap-1');
      bDur.append(ic('clock', 'w-3 h-3 text-zinc-400'), mk('span', '', ep.duration));
      bWrap.appendChild(bDur);
    }
    if (ep.format) {
      const bFmt = mk('span', 'bg-sky-950/60 border border-sky-500/40 text-sky-300 font-bold px-2 py-0.5 rounded-md', ep.format);
      bWrap.appendChild(bFmt);
    }
    const savedPos = (pod.bookmarks && pod.bookmarks[ep.guid]) || 0;
    if (savedPos > 0) {
      const bBm = mk('span', 'bg-amber-950/60 border border-amber-500/40 text-amber-300 font-medium px-2 py-0.5 rounded-md flex items-center gap-1');
      bBm.append(ic('rotate-ccw', 'w-3 h-3 text-amber-400'), mk('span', '', 'Resume ' + fmtAudioTime(savedPos)));
      bWrap.appendChild(bBm);
    }

    // Episode before / after navigation
    const cache = podcastEpisodesCache[pod.id];
    const allEps = [...(cache?.episodes || []), ...(Array.isArray(pod.manualEpisodes) ? pod.manualEpisodes : [])];
    const curIdx = allEps.findIndex(e => e.guid === ep.guid || e.url === ep.url);
    const prevEp = curIdx > 0 ? allEps[curIdx - 1] : null;
    const nextEp = (curIdx >= 0 && curIdx < allEps.length - 1) ? allEps[curIdx + 1] : null;

    const navNumEl = $('ep-modal-nav-num');
    if (navNumEl) {
      navNumEl.textContent = allEps.length > 0 ? `Episode ${curIdx >= 0 ? curIdx + 1 : 1} of ${allEps.length}` : 'Episode 1 of 1';
    }

    const bNavPrev = $('ep-modal-nav-prev');
    if (bNavPrev) {
      bNavPrev.disabled = !prevEp;
      bNavPrev.title = prevEp ? ('Previous: ' + prevEp.title) : 'No previous episode';
      bNavPrev.onclick = () => { if (prevEp) openPodcastEpisodeModal(pod, prevEp); };
    }

    const bNavNext = $('ep-modal-nav-next');
    if (bNavNext) {
      bNavNext.disabled = !nextEp;
      bNavNext.title = nextEp ? ('Next: ' + nextEp.title) : 'No next episode';
      bNavNext.onclick = () => { if (nextEp) openPodcastEpisodeModal(pod, nextEp); };
    }

    const curLoc = isLocalSrc(ep.url);
    const audioEl = $('local-audio');
    const localPlaying = curLoc && audioEl && !audioEl.paused && !audioEl.ended;

    const bPhone = $('ep-modal-btn-phone');
    if (bPhone) {
      bPhone.innerHTML = '';
      bPhone.append(ic(localPlaying ? 'pause' : 'headphones', 'w-4 h-4 mr-1.5'), mk('span', '', localPlaying ? 'Pause on Web Viewer' : (curLoc ? 'Resume on Web Viewer' : 'Listen on Web Viewer')));
      bPhone.onclick = () => {
        playPodcastEpisodeOnPhone(pod, ep);
        openPodcastEpisodeModal(pod, ep);
      };
    }

    const bSpk = $('ep-modal-btn-speaker');
    if (bSpk) {
      bSpk.onclick = () => {
        playPodcastEpisodeOnSpeaker(pod, ep);
        showToast('Streaming "' + epTitle + '" to speaker.');
      };
    }

    const descEl = $('ep-modal-desc');
    if (descEl) {
      descEl.textContent = ep.description || 'No written description or show notes provided for this episode in the feed.';
    }

    openSubPage('podcast-ep-modal', 'Podcasts');
    refreshIcons();
  }

  function openCurrentPodcastEpModal() {
    if (activePodcastEpisode && activePodcastEpisode.pod && activePodcastEpisode.ep) {
      openPodcastEpisodeModal(activePodcastEpisode.pod, activePodcastEpisode.ep);
      return;
    }
    const cur = typeof currentLocalItem === 'function' ? currentLocalItem() : null;
    if (cur && cur.kind === 'podcast' && cur.podId) {
      const pod = podcasts.find(p => p.id === cur.podId);
      if (pod) {
        const cache = podcastEpisodesCache[pod.id];
        const allEps = [...(cache?.episodes || []), ...(pod.manualEpisodes || [])];
        const ep = allEps.find(e => e.guid === cur.epGuid) || {
          guid: cur.epGuid || cur.src,
          title: cur.title,
          url: cur.src,
          artwork: cur.artwork,
          description: cur.description,
          pubDate: cur.pubDate || '',
          duration: cur.duration || '',
          format: cur.format || 'MP3'
        };
        openPodcastEpisodeModal(pod, ep);
        return;
      }
    }
    showToast('No podcast episode currently playing.');
  }

  function renderPodcasts() {
    const wrap = $('podcasts-list'); if (!wrap) return;
    wrap.innerHTML = '';
    const q = trackSearchQuery.toLowerCase();
    const filtered = podcasts.filter(p => !q || (p.title || '').toLowerCase().includes(q) || (p.feedUrl || '').toLowerCase().includes(q));
    if (!podcasts.length) { wrap.appendChild(mkEmptyCard({ icon: 'podcast', title: 'No Podcasts Yet', desc: 'Use the + Podcast button above to subscribe to any podcast RSS link to browse episodes and remember your place.' })); refreshIcons(); return; }
    if (!filtered.length) { wrap.appendChild(mkSearchEmpty('podcasts', true)); return; }
    const audioEl = $('local-audio'), localPlayingNow = audioEl && !audioEl.paused && !audioEl.ended;
    filtered.forEach(pod => {
      const card = mk('div', 'card overflow-hidden'), open = openPodcastId === pod.id, pTitle = pod.title || 'Podcast';
      const head = mk('div', 'px-4 py-3 flex items-center justify-between gap-2.5');
      const info = mk('button', 'flex-1 min-w-0 text-left'); info.type = 'button';
      info.append(mk('div', 'text-sm font-bold text-white truncate', pTitle), mk('div', 'text-xs text-zinc-400 truncate mt-0.5', open ? 'Tap to hide episodes' : 'Tap to browse episodes'));
      info.onclick = () => { openPodcastId = open ? null : pod.id; renderPodcasts(); if (!open) fetchPodcastEpisodes(pod, false); };
      const acts = mk('div', 'flex items-center gap-1.5 shrink-0');
      acts.append(
        mkBtn({ cls: 'btn ic-btn', icon: 'refresh-cw', icCls: 'w-3.5 h-3.5', title: 'Refresh episodes', ariaLabel: 'Refresh ' + pod.title, onClick: () => { openPodcastId = pod.id; fetchPodcastEpisodes(pod, true); } }),
        mkDelConfirmBtn({ scope: 'podcast', key: pod.id, label: 'Remove ' + pod.title, onRender: renderPodcasts, onConfirm: () => { podcasts = podcasts.filter(x => x.id !== pod.id); delete podcastEpisodesCache[pod.id]; saveFeeds(); showToast('Removed "' + pod.title + '".'); } }));
      head.append(mkCoverEl({ tag: 'button', boxCls: 'w-12 h-12 rounded-xl bg-elevated border border-line relative overflow-hidden shrink-0 cursor-pointer', alt: pTitle + ' artwork', title: 'Tap to change cover for ' + pTitle, ariaLabel: 'Change cover for ' + pTitle, icon: 'podcast', url: pod.artwork || '', autoUrl: generateTitleCoverDataUrl(pTitle, 'podcast', ''), onClick: () => openCoverEditor({ kind: 'podcast', id: pod.id, title: pTitle }) }), info, acts);
      card.appendChild(head);
      if (open) {
        const body = mk('div', 'border-t border-line bg-canvas/50');
        const cache = podcastEpisodesCache[pod.id] || { status: 'idle', episodes: [], error: '' };
        if (cache.status === 'loading') body.appendChild(mk('div', 'p-5 text-center text-xs text-zinc-400', 'Loading episodes...'));
        else {
          const allEps = [...(cache.episodes || []), ...(Array.isArray(pod.manualEpisodes) ? pod.manualEpisodes : [])];
          if (cache.status === 'error') {
            const errBox = mk('div', 'p-4 space-y-2.5 border-b border-line');
            const mRow = mk('div', 'flex items-center gap-2');
            const mInp = Object.assign(mk('input', 'inp flex-1 min-w-0 font-mono text-xs'), { type: 'url', placeholder: 'Paste episode MP3 link (http:// or https://)' });
            mRow.append(mInp, mkBtn({ cls: 'btn btn-p btn-sm shrink-0 min-h-[42px]', label: '+ Add', onClick: () => {
              const u = (mInp.value || '').trim(); if (!isHttpUrl(u)) return showToast('Enter a valid episode audio link.', true);
              if (!Array.isArray(pod.manualEpisodes)) pod.manualEpisodes = [];
              const epTitle = u.split('/').pop().split('?')[0] || ('Episode ' + (pod.manualEpisodes.length + 1));
              pod.manualEpisodes.unshift({ guid: 'm_' + Date.now(), title: decodeURIComponent(epTitle), url: u, pubDate: 'Added', duration: '', format: 'MP3' });
              saveFeeds();
            }}));
            errBox.append(mk('p', 'text-xs text-amber-300 leading-relaxed', cache.error), mRow);
            body.appendChild(errBox);
          }
          if (!allEps.length && cache.status !== 'error') body.appendChild(mk('div', 'p-5 text-center text-xs text-zinc-400', 'No playable audio episodes found in this feed.'));
          else if (allEps.length) {
            const epList = mk('div', 'divide-y divide-line max-h-80 overflow-y-auto');
            allEps.forEach(ep => {
              const curLoc = isLocalSrc(ep.url), savedPos = (pod.bookmarks && pod.bookmarks[ep.guid]) || 0;
              const meta = [ep.pubDate, ep.duration, ep.format, savedPos > 0 ? ('Resume ' + fmtAudioTime(savedPos)) : ''].filter(Boolean).join(' · ');
              const epCoverUrl = ep.artwork || pod.artwork || '';
              const epCovBtn = mkCoverEl({
                tag: 'button',
                boxCls: 'w-11 h-11 rounded-lg bg-elevated border border-line relative overflow-hidden shrink-0 my-auto ml-3 cursor-pointer group',
                alt: ep.title + ' cover',
                icon: 'podcast',
                title: 'View episode details for ' + ep.title,
                ariaLabel: 'View details for ' + ep.title,
                url: epCoverUrl,
                autoUrl: generateTitleCoverDataUrl(ep.title, 'podcast', pod.title || ''),
                onClick: () => openPodcastEpisodeModal(pod, ep)
              });
              const content = [
                mk('div', 'text-xs font-semibold text-zinc-100 line-clamp-2', ep.title),
                meta ? mk('div', 'text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5', meta) : mk('span', 'hidden'),
                ep.description ? mk('div', 'text-[11px] text-zinc-500 line-clamp-1 mt-0.5 select-none', ep.description) : mk('span', 'hidden')
              ];
              epList.appendChild(mkMediaRow({
                localActive: curLoc,
                leftExtra: epCovBtn,
                mainCls: 'flex-1 min-w-0 pl-2.5 pr-2 py-2.5 min-h-[56px] text-left',
                content,
                onSpeaker: () => playPodcastEpisodeOnSpeaker(pod, ep),
                phoneOpts: { active: curLoc, playing: localPlayingNow, title: 'Listen on this phone', onClick: () => playPodcastEpisodeOnPhone(pod, ep) },
                extraRight: [
                  mkBtn({
                    cls: 'w-10 min-h-[56px] flex items-center justify-center border-l border-line/60 text-zinc-400 hover:text-white hover:bg-elevated/60',
                    icon: 'info',
                    icCls: 'w-3.5 h-3.5 text-sky-400',
                    title: 'Episode notes & description',
                    ariaLabel: 'Episode details for ' + ep.title,
                    onClick: () => openPodcastEpisodeModal(pod, ep)
                  })
                ]
              }));
            });
            body.appendChild(epList);
          }
        }
        card.appendChild(body);
      }
      wrap.appendChild(card);
    });
    refreshIcons();
  }

  function initRadioModule() {
    mountRadioModals();
    if (!feedsFetchedOnce) loadFeeds();
    else { renderRadioStations(); renderStarterStations(); renderPodcasts(); renderStarterPodcasts(); }
  }

  Object.assign(window, {
    mountRadioModals, initRadioModule,
    loadFeeds, saveFeeds, toggleStarterStationsImpl, renderStarterStations,
    toggleStarterPodcastsImpl, renderStarterPodcasts,
    updateStationUrlHint, openStationModalImpl, closeStationModal, saveStationFromModal,
    playStationOnSpeaker, playStationOnPhone, renderRadioStations,
    openPodcastModalImpl, closePodcastModal, parsePodcastRss, fetchPodcastEpisodes,
    savePodcastFromModal, savePodcastBookmark, playPodcastEpisodeOnSpeaker,
    playPodcastEpisodeOnPhone, renderPodcasts,
    openPodcastEpisodeModal, closePodcastEpModal, openCurrentPodcastEpModal, getActivePodcastEpisode
  });
})();
