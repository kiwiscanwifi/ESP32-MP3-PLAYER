// Build: 261127
// Prefetched Primary Domain Module (#1): Music Library (Folders, Tracks, Playlists, Upload & Modals)
(function () {
  let mounted = false;

  function mountMusicUi() {
    if (mounted) return;
    mounted = true;

    // 1. Settings -> Folders & Tracks (#sub-folders)
    const sFolders = $('sub-folders');
    if (sFolders) {
      sFolders.innerHTML = '';
      const fc = mkCard('space-y-3');
      const fTop = mk('div', 'flex items-center justify-between gap-2');
      fTop.append(mk('h3', 'text-sm font-bold text-white', 'Folders'),
        mkBtn({ cls: 'btn btn-sm min-h-[36px] shrink-0', icon: 'folder-plus', icCls: 'w-3.5 h-3.5 text-emerald-500', label: 'New Folder', onClick: openFolderModal }));
      const fRow = mk('div', 'flex items-center gap-1.5');
      const fSel = Object.assign(mk('select', 'inp flex-1 min-w-0'), { id: 'folder-sel' });
      fSel.setAttribute('aria-label', 'Selected folder');
      fSel.onchange = () => cmdLib('/folder?f=' + encodeURIComponent(fSel.value));
      fRow.append(fSel,
        mkBtn({ id: 'btn-ren-folder', cls: 'btn ic-btn', icon: 'pencil', title: 'Rename folder', ariaLabel: 'Rename folder', onClick: openRenameFolderModal }),
        mkBtn({ id: 'btn-del-folder', cls: 'btn btn-d ic-btn', icon: 'trash-2', title: 'Delete folder', ariaLabel: 'Delete folder', onClick: requestDeleteFolder }));
      const fSort = mk('div', 'flex items-center justify-between gap-2 pt-2 border-t border-line text-xs text-zinc-400');
      const tcWrap = mk('span', 'font-mono tabular-nums');
      tcWrap.append(Object.assign(mk('strong', 'text-zinc-100', '0'), { id: 'track-count' }), document.createTextNode(' tracks'));
      const sBtns = mk('div', 'flex items-center gap-1.5');
      sBtns.append(mkBtn({ cls: 'btn btn-sm', label: 'A → Z', onClick: () => sortTracks('az') }), mkBtn({ cls: 'btn btn-sm', label: 'Z → A', onClick: () => sortTracks('za') }));
      fSort.append(tcWrap, sBtns);

      const fCov = mk('div', 'flex items-center gap-3 pt-2.5 border-t border-line');
      const fCovBox = mk('div', 'w-12 h-12 rounded-xl bg-elevated border border-line relative overflow-hidden shrink-0');
      const fCovImg = Object.assign(mk('img', 'hidden w-full h-full object-cover cover-img-transition'), { id: 'folder-cover-img', alt: 'Folder cover', referrerPolicy: 'no-referrer' });
      const fCovFb = Object.assign(mk('div', 'w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 text-zinc-400'), { id: 'folder-cover-fb' });
      fCovFb.appendChild(ic('image', 'w-5 h-5'));
      fCovBox.append(fCovImg, fCovFb);
      const fCovTxt = mk('div', 'flex-1 min-w-0');
      fCovTxt.append(mk('div', 'text-xs font-semibold text-white', 'Folder Cover Art'),
        Object.assign(mk('div', 'text-[11px] text-zinc-400 truncate mt-0.5', 'Auto-resized square image for this folder'), { id: 'folder-cover-note' }));
      const fCovActs = mk('div', 'flex items-center gap-1.5 shrink-0');
      const fCovIn = Object.assign(mk('input', 'hidden'), { type: 'file', id: 'folder-cover-in', accept: 'image/*' });
      fCovIn.onchange = () => handleFolderCoverPick(fCovIn.files);
      fCovActs.append(fCovIn,
        mkBtn({ cls: 'btn btn-sm min-h-[36px] text-emerald-400', icon: 'image-plus', icCls: 'w-3.5 h-3.5', label: 'Set Cover', onClick: () => fCovIn.click() }),
        mkBtn({ id: 'btn-rm-folder-cover', cls: 'hidden btn btn-d ic-btn min-h-[36px] w-9', icon: 'trash-2', icCls: 'w-3.5 h-3.5', title: 'Remove folder cover', ariaLabel: 'Remove folder cover', onClick: () => removeFolderCover() }));
      fCov.append(fCovBox, fCovTxt, fCovActs);
      fc.append(fTop, fRow, fSort, fCov);

      const trListCard = mk('div', 'card overflow-hidden');
      const trListHdr = mk('div', 'px-4 py-2.5 border-b border-line text-[11px] text-zinc-400 flex items-center justify-between');
      trListHdr.innerHTML = '<span>Use arrows to reorder tracks or <strong class="text-zinc-200">+</strong> to add to a playlist</span>';
      trListCard.append(trListHdr, Object.assign(mk('div', 'divide-y divide-line'), { id: 'list' }));
      sFolders.append(fc, trListCard);
    }

    // 2. Settings -> Playlists (#sub-playlists)
    const sPl = $('sub-playlists');
    if (sPl) {
      sPl.innerHTML = '';
      const pc = mkCard('space-y-3');
      pc.appendChild(mkCardHeader('Custom Playlists', 'Group tracks from any folder into your own playlists. Add tracks from Folders & Tracks.', 'list-plus'));
      const plRow = mk('div', 'flex items-center gap-2');
      const plIn = Object.assign(mk('input', 'inp flex-1 min-w-0'), { type: 'text', id: 'new-pl-name', placeholder: 'New playlist name' });
      plIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); createPlaylistFromInput(); } };
      plRow.append(plIn, mkBtn({ cls: 'btn btn-p shrink-0', icon: 'plus', label: 'Create', onClick: createPlaylistFromInput }));
      pc.append(plRow, Object.assign(mk('div', 'divide-y divide-line border-t border-line'), { id: 'manage-playlists' }));
      sPl.appendChild(pc);
    }

    // 3. Settings -> Upload Music (#sub-upload)
    const sUp = $('sub-upload');
    if (sUp) {
      sUp.innerHTML = '';
      const uc = mkCard('space-y-3');
      uc.appendChild(mkCardHeader('Destination Folder', 'Choose which folder to add your MP3 files to.', 'upload-cloud'));
      const uRow = mk('div', 'flex items-center gap-2');
      const uSel = Object.assign(mk('select', 'inp flex-1 min-w-0'), { id: 'upload-folder-sel' });
      uSel.setAttribute('aria-label', 'Upload destination folder');
      uSel.onchange = syncUploadDestNote;
      uRow.append(uSel, mkBtn({ cls: 'btn shrink-0', icon: 'folder-plus', icCls: 'w-4 h-4 text-emerald-500', label: 'New', onClick: openFolderModal }));
      const uAutoLbl = mk('label', 'flex items-center justify-between gap-3 pt-2.5 border-t border-line cursor-pointer min-h-[40px]');
      const uAutoTxt = mk('span', 'min-w-0');
      uAutoTxt.append(mk('span', 'block text-xs font-semibold text-zinc-200', 'Auto-save cover art from MP3 files'),
        mk('span', 'block text-[11px] text-zinc-400 mt-0.5', 'Extracts embedded artwork and saves a compact square cover'));
      const uAutoCb = Object.assign(mk('input', 'w-5 h-5 accent-emerald-500 rounded shrink-0'), { type: 'checkbox', id: 'upload-auto-cover', checked: true });
      uAutoLbl.append(uAutoTxt, uAutoCb);
      const uPrev = Object.assign(mk('div', 'hidden flex items-center gap-2.5 p-2 rounded-xl bg-canvas border border-line'), { id: 'upload-cover-preview' });
      uPrev.append(Object.assign(mk('img', 'w-10 h-10 rounded-lg object-cover shrink-0'), { id: 'upload-cover-img', alt: 'Extracted cover preview' }),
        Object.assign(mk('span', 'text-[11px] text-emerald-400 font-medium truncate', 'Embedded cover art ready'), { id: 'upload-cover-txt' }));
      uc.append(uRow, Object.assign(mk('div', 'text-xs text-zinc-400 leading-relaxed'), { id: 'upload-dest-note' }), uAutoLbl, uPrev);

      const dz = Object.assign(mk('div', 'card border-2 border-dashed border-line hover:border-emerald-500/70 p-6 text-center cursor-pointer transition-colors space-y-2.5'), { id: 'dz', tabIndex: 0 });
      dz.setAttribute('role', 'button');
      const fileIn = Object.assign(mk('input', 'hidden'), { type: 'file', id: 'file-in', accept: '.mp3,.html', multiple: true });
      fileIn.onchange = () => uploadFiles(fileIn.files);
      dz.onclick = () => fileIn.click();
      dz.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } };
      const dzBadge = mk('div', 'w-12 h-12 mx-auto rounded-xl bg-elevated flex items-center justify-center');
      dzBadge.appendChild(ic('upload-cloud', 'w-6 h-6 text-emerald-500'));
      dz.append(dzBadge, Object.assign(mk('div', 'text-sm font-semibold text-zinc-100', 'Tap to Select MP3 Files'), { id: 'dz-label' }),
        mk('p', 'text-xs text-zinc-400 leading-relaxed', 'Multiple files supported. Music pauses automatically while uploading for faster transfers.'), fileIn);

      const uProg = Object.assign(mk('div', 'hidden card p-4 space-y-2'), { id: 'upload-progress-wrap' });
      const uProgTop = mk('div', 'flex items-center justify-between gap-2 text-xs');
      uProgTop.append(Object.assign(mk('span', 'font-semibold text-white truncate', 'Uploading...'), { id: 'upload-progress-file' }),
        Object.assign(mk('span', 'font-mono font-bold text-emerald-400 tabular-nums shrink-0', '0%'), { id: 'upload-progress-pct' }));
      const uProgTrack = mk('div', 'h-2 rounded-full bg-elevated overflow-hidden');
      const uProgBar = Object.assign(mk('div', 'h-full bg-emerald-500 transition-all duration-150'), { id: 'upload-progress-bar' });
      uProgBar.style.width = '0%';
      uProgTrack.appendChild(uProgBar);
      uProg.append(uProgTop, uProgTrack, Object.assign(mk('div', 'font-mono text-[11px] text-zinc-400 tabular-nums', '0 / 0 KB'), { id: 'upload-progress-bytes' }));

      const stCard = mkCard('space-y-2.5');
      const stRow = mk('div', 'flex justify-between text-xs');
      const stVal = mk('span', 'font-mono text-zinc-400 tabular-nums');
      stVal.append(Object.assign(mk('span', '', '-- / -- KB'), { id: 'storage' }), document.createTextNode(' ('), Object.assign(mk('span', '', '--%'), { id: 'storage-pct' }), document.createTextNode(')'));
      stRow.append(mk('span', 'font-medium text-zinc-300', 'Player Storage'), stVal);
      const stTrack = mk('div', 'h-2 rounded-full bg-elevated overflow-hidden');
      const stBar = Object.assign(mk('div', 'h-full bg-emerald-500 transition-all duration-300'), { id: 'storage-bar' });
      stBar.style.width = '0%';
      stTrack.appendChild(stBar);
      stCard.append(stRow, stTrack);
      sUp.append(uc, dz, uProg, stCard);
      bindDropzone();
    }

    // 4. Full-Screen Modals: Playlist, New Folder, Rename Folder
    const root = $('subpages-root');
    if (root) {
      if (!$('playlist-modal')) {
        const pPl = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'playlist-modal' });
        pPl.appendChild(mountSubPageHeader({ id: 'playlist-modal', backLabel: 'Tracks', title: 'Add to Playlist', subTextId: 'pl-modal-track', onBack: closePlaylistModal }));
        const plc = mk('div', 'card p-4 space-y-3');
        const plNewWrap = mk('div', 'pt-2 border-t border-line space-y-2');
        const plNewLbl = mk('label', 'block text-xs text-zinc-400', 'Or create a new playlist'); plNewLbl.htmlFor = 'pl-modal-new';
        const plNewRow = mk('div', 'flex items-center gap-2');
        const plNewIn = Object.assign(mk('input', 'inp flex-1 min-w-0'), { type: 'text', id: 'pl-modal-new', placeholder: 'Playlist name' });
        plNewIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); createAndAddToPlaylist(); } };
        plNewRow.append(plNewIn, mkBtn({ cls: 'btn btn-p shrink-0 min-h-[42px] px-4', label: '+ Create & Add', onClick: createAndAddToPlaylist }));
        plNewWrap.append(plNewLbl, plNewRow);
        plc.append(mk('h3', 'text-sm font-bold text-white', 'Select Playlist'),
          Object.assign(mk('div', 'divide-y divide-line border border-line rounded-xl bg-canvas overflow-hidden max-h-56 overflow-y-auto'), { id: 'pl-modal-list' }),
          plNewWrap, mkBtn({ cls: 'btn w-full min-h-[42px] text-sm text-zinc-300 mt-2', label: 'Done', onClick: closePlaylistModal }));
        pPl.appendChild(plc);
        root.appendChild(pPl);
      }
      if (!$('folder-modal')) {
        const pFol = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'folder-modal' });
        pFol.appendChild(mountSubPageHeader({ id: 'folder-modal', backLabel: 'Folders', title: 'New Folder', onBack: closeFolderModal }));
        const folc = mk('div', 'card p-4 space-y-4');
        mountFormFields(folc, [{ id: 'new-folder-input', label: 'Folder Name (letters, numbers, _ or -)', placeholder: 'e.g. evening', cls: 'inp font-mono', onEnter: submitNewFolder }]);
        folc.appendChild(mkActionsFoot('Create Folder', submitNewFolder, closeFolderModal));
        pFol.appendChild(folc);
        root.appendChild(pFol);
      }
      if (!$('rename-folder-modal')) {
        const pRen = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'rename-folder-modal' });
        pRen.appendChild(mountSubPageHeader({ id: 'rename-folder-modal', backLabel: 'Folders', title: 'Rename Folder', onBack: closeRenameFolderModal }));
        const renc = mk('div', 'card p-4 space-y-4');
        const renLbl = mk('label', 'block text-xs text-zinc-400 mb-1.5'); renLbl.htmlFor = 'rename-folder-input';
        renLbl.append(document.createTextNode('New Name for '), Object.assign(mk('span', 'font-mono text-zinc-200', '/'), { id: 'rename-folder-from' }));
        const renIn = Object.assign(mk('input', 'inp font-mono'), { type: 'text', id: 'rename-folder-input', placeholder: 'e.g. bedtime' });
        renIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submitRenameFolder(); } };
        const renBox = mk('div'); renBox.append(renLbl, renIn);
        renc.append(renBox, mkActionsFoot('Rename Folder', submitRenameFolder, closeRenameFolderModal));
        pRen.appendChild(renc);
        root.appendChild(pRen);
      }
    }
    syncMusicLibraryDropdowns();
    refreshIcons();
  }

  function syncMusicLibraryDropdowns() {
    const prevUpload = $('upload-folder-sel') ? $('upload-folder-sel').value : '';
    populateSelect('folder-sel', allFolders, { getValue: f => f, getLabel: f => 'Folder: ' + f, selected: loadedFolder });
    populateSelect('upload-folder-sel', allFolders, { getValue: f => f, getLabel: f => f === '/' ? '/ (Root)' : f, selected: (prevUpload && allFolders.includes(prevUpload)) ? prevUpload : loadedFolder });
    if ($('storage') && lastStorageText) $('storage').textContent = lastStorageText;
    if ($('storage-pct')) $('storage-pct').textContent = lastStoragePctNum + '%';
    if ($('storage-bar')) $('storage-bar').style.width = lastStoragePctNum + '%';
  }

  // --- Folder Modals & Actions ---
  function openFolderModal() { mountMusicUi(); $('new-folder-input').value = ''; openSubPage('folder-modal', 'Folders'); setTimeout(() => $('new-folder-input').focus(), 40); }
  const closeFolderModal = () => closeSubPage();
  function submitNewFolder() {
    const clean = $('new-folder-input').value.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!clean) return showToast('Use letters, numbers, _ or -.', true);
    closeFolderModal();
    if ($('upload-folder-sel')) $('upload-folder-sel').value = '';
    cmdLib('/folder?f=' + encodeURIComponent(clean));
  }
  function syncFolderActionButtons() {
    const isRoot = !loadedFolder || loadedFolder === '/';
    const ren = $('btn-ren-folder'), del = $('btn-del-folder');
    if (ren) ren.disabled = isRoot;
    if (del) {
      del.disabled = isRoot;
      del.innerHTML = '';
      if (delFolderConfirm && !isRoot) { del.className = 'btn btn-sm bg-red-600 border-transparent text-white shrink-0'; del.textContent = 'Delete?'; }
      else { del.className = 'btn btn-d ic-btn'; del.appendChild(ic('trash-2', 'w-4 h-4')); refreshIcons(del); }
    }
  }
  function openRenameFolderModal() {
    mountMusicUi();
    if (!loadedFolder || loadedFolder === '/') return showToast('Root folder cannot be renamed.', true);
    $('rename-folder-from').textContent = loadedFolder;
    $('rename-folder-input').value = loadedFolder.replace(/^\/+/, '');
    openSubPage('rename-folder-modal', 'Folders');
    setTimeout(() => $('rename-folder-input').focus(), 40);
  }
  const closeRenameFolderModal = () => closeSubPage();
  async function submitRenameFolder() {
    const clean = $('rename-folder-input').value.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!clean) return showToast('Use letters, numbers, _ or -.', true);
    closeRenameFolderModal();
    try {
      const r = await fetch(apiUrl('/folder_rename?from=' + encodeURIComponent(loadedFolder) + '&to=' + encodeURIComponent(clean)));
      if (r.ok) { showToast('Renamed folder to /' + clean + '.'); await updateLibrary(); await loadPlaylists(); await loadAlarms(); await updateStatus(true); }
      else showToast('Rename failed (' + r.status + '): ' + (await r.text()), true);
    } catch (_) { showToast('Folder rename request failed.', true); }
  }
  async function requestDeleteFolder() {
    if (!loadedFolder || loadedFolder === '/') return showToast('Root folder cannot be deleted.', true);
    if (delFolderConfirm) {
      delFolderConfirm = false; syncFolderActionButtons();
      try {
        const r = await fetch(apiUrl('/folder_delete?f=' + encodeURIComponent(loadedFolder)));
        if (r.ok) { showToast('Deleted folder ' + loadedFolder + '.'); await updateLibrary(); await updateStatus(true); }
        else showToast('Delete failed (' + r.status + '): ' + (await r.text()), true);
      } catch (_) { showToast('Folder delete request failed.', true); }
    } else {
      delFolderConfirm = true; syncFolderActionButtons();
      setTimeout(() => { if (delFolderConfirm) { delFolderConfirm = false; syncFolderActionButtons(); } }, 4000);
    }
  }

  // --- Browse Folders, Tracks & Playlists ---
  function renderBrowseFolders() {
    const box = $('browse-folders');
    if (!box) return;
    box.innerHTML = '';
    if ($('browse-folder-count')) $('browse-folder-count').textContent = allFolders.length + (allFolders.length === 1 ? ' folder' : ' folders');
    if ($('browse-active-folder')) $('browse-active-folder').textContent = loadedFolder;
    allFolders.forEach(f => {
      const on = f === loadedFolder, label = folderDisplayName(f);
      const card = mk('div', 'group rounded-xl overflow-hidden border transition-all relative ' +
        (on ? 'border-emerald-500/80 bg-emerald-500/10 ring-1 ring-emerald-500/40' : 'border-line bg-canvas/70 hover:border-zinc-600'));
      const selBtn = mk('button', 'w-full text-left block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500');
      selBtn.type = 'button'; selBtn.onclick = () => cmdLib('/folder?f=' + encodeURIComponent(f));
      const covWrap = mkCoverEl({
        boxCls: 'w-full aspect-square bg-elevated relative overflow-hidden',
        imgCls: 'w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]',
        alt: label + ' cover', icon: 'folder', iconCls: 'w-6 h-6', fbCls: 'text-emerald-500',
        url: getFolderCoverUrl(f), folderKey: f,
        autoUrl: generateTitleCoverDataUrl(label, 'music', f === '/' ? 'Main Library' : 'Folder')
      });
      const cap = mk('div', 'px-2.5 py-2 flex items-center justify-between gap-1.5');
      cap.appendChild(mk('div', 'text-xs font-semibold truncate ' + (on ? 'text-emerald-300' : 'text-zinc-100'), label));
      if (on) cap.appendChild(ic('volume-2', 'w-3.5 h-3.5 text-emerald-400 shrink-0'));
      selBtn.append(covWrap, cap);
      card.append(selBtn, mkCoverEditBtn(label, 'hover:text-emerald-400', () => openCoverEditor({ kind: 'folder', folder: f, title: label })));
      box.appendChild(card);
    });
    refreshIcons();
  }

  function renderBrowseTracks() {
    const q = trackSearchQuery.toLowerCase();
    const matches = currentTracks.map((track, idx) => ({ track, idx })).filter(it => !q || it.track.toLowerCase().includes(q));
    if ($('browse-track-count')) $('browse-track-count').textContent = q ? (matches.length + ' of ' + currentTracks.length) : (currentTracks.length + (currentTracks.length === 1 ? ' track' : ' tracks'));
    const list = $('browse-list'); if (!list) return;
    list.innerHTML = '';
    if (!currentTracks.length) {
      show('browse-card', false);
      show('browse-empty-wrap', true);
      const empWrap = $('browse-empty-wrap');
      if (empWrap) {
        empWrap.innerHTML = '';
        empWrap.appendChild(mkEmptyCard({
          icon: 'music',
          title: 'No Tracks in ' + (loadedFolder === '/' ? 'Root Folder' : loadedFolder),
          desc: 'No MP3 audio files were found in this folder on the player.'
        }));
      }
      refreshIcons();
      return;
    }
    show('browse-card', true);
    show('browse-empty-wrap', false);
    if (!matches.length) { list.appendChild(mkSearchEmpty('tracks', false)); return; }
    const audioEl = $('local-audio'), localPlayingNow = audioEl && !audioEl.paused && !audioEl.ended;
    matches.forEach(({ track: t, idx: i }) => {
      const curBt = i === currentIdx, curLoc = isLocalTrack(loadedFolder, t);
      list.appendChild(mkMediaRow({
        active: curBt, localActive: curLoc, speakerTitle: 'Play on Bluetooth speaker',
        content: [
          mk('span', 'font-mono text-xs tabular-nums shrink-0 ' + (curBt ? 'text-emerald-400 font-bold' : 'text-zinc-500'), String(i + 1).padStart(2, '0')),
          mk('span', 'flex-1 min-w-0 text-sm break-all line-clamp-2 ' + (curBt ? 'text-emerald-400 font-bold' : 'text-zinc-100 font-medium'), t),
          ic(curBt ? 'volume-2' : 'play', 'w-4 h-4 shrink-0 ' + (curBt ? 'text-emerald-400' : 'text-zinc-500'))
        ],
        onSpeaker: () => cmd('/play?i=' + i),
        phoneOpts: { active: curLoc, playing: localPlayingNow, w: 'w-12', title: curLoc && localPlayingNow ? 'Pause on this phone' : 'Play locally on this phone', ariaLabel: (curLoc && localPlayingNow ? 'Pause ' : 'Play ') + t + ' on this phone', onClick: () => playLocalQueue(currentTracks.map(n => ({ folder: loadedFolder, track: n })), i) }
      }));
    });
    refreshIcons();
  }

  async function playFromPlaylist(plId, itemIdx, folder, track) {
    try {
      if (plId) {
        const r = await fetch(apiUrl('/play_playlist?id=' + encodeURIComponent(plId) + '&i=' + (itemIdx || 0)));
        if (r.ok) { await applyCmdStatus(r); return; }
      }
      if (folder && folder !== loadedFolder) { await fetch(apiUrl('/folder?f=' + encodeURIComponent(folder))); await updateLibrary(); }
      const idx = currentTracks.indexOf(track);
      if (idx < 0) return showToast('Track not found in ' + folder + '.', true);
      await cmd('/play?i=' + idx);
    } catch (_) { showToast('Could not start playlist track.', true); }
  }

  function renderBrowsePlaylists() {
    const wrap = $('browse-playlists'); if (!wrap) return;
    wrap.innerHTML = '';
    if (!playlists.length) {
      wrap.appendChild(mkEmptyCard({
        icon: 'list-music',
        title: 'No Playlists Yet',
        desc: 'Create custom playlists to group and play your favorite tracks.'
      }));
      refreshIcons();
      return;
    }
    const q = trackSearchQuery.toLowerCase();
    const filteredPls = playlists.map(pl => {
      const nameMatch = !q || (pl.name || '').toLowerCase().includes(q);
      const matchedItems = pl.items.map((it, idx) => ({ it, idx })).filter(({ it }) => !q || nameMatch || (it.track || '').toLowerCase().includes(q) || (it.folder || '').toLowerCase().includes(q));
      return { pl, nameMatch, matchedItems };
    }).filter(x => !q || x.nameMatch || x.matchedItems.length > 0);
    if (!filteredPls.length) { wrap.appendChild(mkSearchEmpty('playlists or tracks', true)); return; }
    const audioEl = $('local-audio'), localPlayingNow = audioEl && !audioEl.paused && !audioEl.ended;
    filteredPls.forEach(({ pl, matchedItems }) => {
      const card = mk('div', 'card overflow-hidden'), open = openBrowsePlId === pl.id || (!!q && matchedItems.length > 0);
      const head = mk('div', 'px-3.5 py-3 flex items-center justify-between gap-2.5');
      const firstFolder = (!pl.coverUrl && Array.isArray(pl.items) && pl.items.length && pl.items[0].folder) ? pl.items[0].folder : '';
      const info = mk('button', 'flex-1 min-w-0 text-left'); info.type = 'button';
      info.append(mk('div', 'text-sm font-bold text-white truncate', pl.name), mk('div', 'text-xs text-zinc-400 font-mono tabular-nums mt-0.5', pl.items.length + (pl.items.length === 1 ? ' track' : ' tracks')));
      info.onclick = () => { openBrowsePlId = openBrowsePlId === pl.id ? null : pl.id; renderBrowsePlaylists(); };
      const acts = mk('div', 'flex items-center gap-1.5 shrink-0');
      acts.append(
        mkBtn({ cls: 'btn ic-btn text-sky-400 hover:bg-sky-500/15', icon: 'headphones', disabled: !pl.items.length, title: 'Play playlist on this phone', ariaLabel: 'Play ' + pl.name + ' on this phone', onClick: () => { if (pl.items.length) playLocalQueue(pl.items, 0); } }),
        mkBtn({ cls: 'btn btn-p btn-sm min-h-[38px] shrink-0', icon: 'play', icCls: 'w-3.5 h-3.5', label: 'Play', disabled: !pl.items.length, title: 'Play playlist on Bluetooth speaker', onClick: () => { if (pl.items.length) playFromPlaylist(pl.id, 0, pl.items[0].folder, pl.items[0].track); } }));
      head.append(mkCoverEl({ tag: 'button', boxCls: 'w-[52px] h-[52px] rounded-xl bg-elevated border border-line relative overflow-hidden shrink-0 cursor-pointer', alt: pl.name + ' cover', title: 'Tap to change cover for ' + pl.name, ariaLabel: 'Change cover for ' + pl.name, icon: 'list-music', url: getPlaylistCoverUrl(pl), folderKey: firstFolder, autoUrl: generateTitleCoverDataUrl(pl.name, 'playlist', pl.items.length + (pl.items.length === 1 ? ' track' : ' tracks')), onClick: () => openCoverEditor({ kind: 'playlist', id: pl.id, title: pl.name }) }), info, acts);
      card.appendChild(head);
      if (open) {
        const body = mk('div', 'border-t border-line divide-y divide-line');
        if (!pl.items.length) body.appendChild(mk('div', 'p-4 text-xs text-zinc-400 text-center', 'Empty playlist. Add tracks in Settings → Folders & Tracks.'));
        else matchedItems.forEach(({ it, idx }) => {
          const curLoc = isLocalTrack(it.folder, it.track);
          body.appendChild(mkMediaRow({
            localActive: curLoc, rowCls: 'hover:bg-elevated/60',
            mainCls: 'flex-1 min-w-0 pl-4 pr-2 py-2.5 min-h-[46px] flex items-center gap-2.5 text-left',
            speakerTitle: 'Play on Bluetooth speaker',
            content: [mk('span', 'font-mono text-xs text-zinc-500 tabular-nums shrink-0', String(idx + 1).padStart(2, '0')), mk('span', 'flex-1 min-w-0 text-xs text-zinc-100 truncate', it.track), mk('span', 'font-mono text-[10px] text-zinc-400 shrink-0', it.folder)],
            onSpeaker: () => playFromPlaylist(pl.id, idx, it.folder, it.track),
            phoneOpts: { active: curLoc, playing: localPlayingNow, minH: 'min-h-[46px]', title: curLoc && localPlayingNow ? 'Pause on this phone' : 'Play locally on this phone', ariaLabel: 'Play ' + it.track + ' on this phone', onClick: () => playLocalQueue(pl.items, idx) }
          }));
        });
        card.appendChild(body);
      }
      wrap.appendChild(card);
    });
    refreshIcons();
  }

  // --- Playlists & Track Management ---
  function loadPlaylists() {
    return apiGet('/playlists', []).then(d => {
      playlists = Array.isArray(d) ? d : [];
      renderManagePlaylists();
      if (tracksView === 'playlists') renderBrowsePlaylists();
    });
  }
  async function savePlaylists() {
    renderManagePlaylists();
    if (tracksView === 'playlists') renderBrowsePlaylists();
    await apiSave('/playlists', playlists, { errPrefix: 'Could not save playlists', netErr: 'Could not reach the player to save playlists.' });
  }
  function openPlaylistModal(folder, track) { mountMusicUi(); plTargetTrack = { folder, track }; $('pl-modal-track').textContent = folder + ' · ' + track; $('pl-modal-new').value = ''; renderPlaylistModalList(); openSubPage('playlist-modal', 'Tracks'); }
  const closePlaylistModal = () => { plTargetTrack = null; closeSubPage(); };
  function renderPlaylistModalList() {
    const box = $('pl-modal-list'); if (!box) return;
    box.innerHTML = '';
    if (!playlists.length) { box.appendChild(mk('div', 'py-4 text-center text-xs text-zinc-400', 'No playlists yet. Enter a name below to create one.')); return; }
    playlists.forEach(pl => {
      const has = plTargetTrack && pl.items.some(it => it.folder === plTargetTrack.folder && it.track === plTargetTrack.track);
      const row = mk('button', 'w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-elevated/50 px-1'); row.type = 'button';
      row.append(mk('span', 'text-sm font-semibold text-white truncate', pl.name), mk('span', 'text-xs font-semibold shrink-0 ' + (has ? 'text-emerald-400' : 'text-zinc-400'), has ? 'Added ✓' : '+ Add'));
      row.onclick = () => {
        if (!plTargetTrack) return;
        if (has) pl.items = pl.items.filter(it => !(it.folder === plTargetTrack.folder && it.track === plTargetTrack.track));
        else pl.items.push({ folder: plTargetTrack.folder, track: plTargetTrack.track });
        savePlaylists(); renderPlaylistModalList(); showToast(has ? 'Removed from ' + pl.name : 'Added to ' + pl.name);
      };
      box.appendChild(row);
    });
  }
  function createAndAddToPlaylist() {
    const name = $('pl-modal-new').value.trim(); if (!name) return showToast('Enter a playlist name.', true);
    playlists.push({ id: 'pl_' + Date.now(), name, items: plTargetTrack ? [{ folder: plTargetTrack.folder, track: plTargetTrack.track }] : [] });
    savePlaylists(); $('pl-modal-new').value = ''; renderPlaylistModalList(); showToast('Added to ' + name);
  }
  function createPlaylistFromInput() {
    const inp = $('new-pl-name'), name = inp.value.trim(); if (!name) return showToast('Enter a playlist name.', true);
    const pl = { id: 'pl_' + Date.now(), name, items: [] };
    playlists.push(pl); openManagePlId = pl.id; inp.value = ''; savePlaylists(); showToast('Created playlist "' + name + '".');
  }
  function renderManagePlaylists() {
    const el = $('manage-playlists'); if (!el) return;
    el.innerHTML = '';
    if (!playlists.length) {
      el.appendChild(mkEmptyCard({
        icon: 'list-music',
        title: 'No Playlists Yet',
        desc: 'Create your first playlist using the form above or tap + on any track in your library.'
      }));
      refreshIcons();
      return;
    }
    playlists.forEach((pl, pi) => {
      const open = openManagePlId === pl.id, wrap = mk('div', 'py-2.5 space-y-2'), head = mk('div', 'flex items-center justify-between gap-2.5');
      const firstFolder = (!pl.coverUrl && Array.isArray(pl.items) && pl.items.length && pl.items[0].folder) ? pl.items[0].folder : '';
      const left = mk('button', 'flex-1 min-w-0 text-left'); left.type = 'button';
      left.append(mk('div', 'text-sm font-semibold text-white truncate', pl.name), mk('div', 'text-[11px] font-mono text-zinc-400 tabular-nums', pl.items.length + (pl.items.length === 1 ? ' track' : ' tracks') + (open ? ' · Tap to hide' : ' · Tap to edit')));
      left.onclick = () => { openManagePlId = open ? null : pl.id; renderManagePlaylists(); };
      const act = mk('div', 'flex items-center gap-1.5 shrink-0');
      act.append(
        mkBtn({ cls: 'btn btn-sm min-h-[36px]', icon: 'play', icCls: 'w-3.5 h-3.5 text-emerald-400', disabled: !pl.items.length, onClick: () => { if (pl.items.length) playFromPlaylist(pl.id, 0, pl.items[0].folder, pl.items[0].track); } }),
        mkDelConfirmBtn({ scope: 'playlist', key: pl.id, label: 'Delete playlist', iconSize: 'w-4 h-4', onRender: renderManagePlaylists, onConfirm: () => { playlists.splice(pi, 1); savePlaylists(); } }));
      head.append(mkCoverEl({ tag: 'button', boxCls: 'w-11 h-11 rounded-lg bg-elevated border border-line relative overflow-hidden shrink-0 cursor-pointer', alt: pl.name + ' cover', title: 'Tap to change cover for ' + pl.name, ariaLabel: 'Change cover for ' + pl.name, icon: 'list-music', iconCls: 'w-4 h-4', url: getPlaylistCoverUrl(pl), folderKey: firstFolder, autoUrl: generateTitleCoverDataUrl(pl.name, 'playlist', pl.items.length + (pl.items.length === 1 ? ' track' : ' tracks')), onClick: () => openCoverEditor({ kind: 'playlist', id: pl.id, title: pl.name }) }), left, act);
      wrap.appendChild(head);
      if (open) {
        const itemsBox = mk('div', 'rounded-xl bg-canvas border border-line divide-y divide-line');
        if (!pl.items.length) itemsBox.appendChild(mk('div', 'p-3 text-xs text-zinc-400 text-center', 'Tap + on any track above to add it here.'));
        else pl.items.forEach((it, idx) => {
          const r = mk('div', 'px-2.5 py-2 flex items-center gap-1.5');
          const lbl = mk('div', 'flex-1 min-w-0 px-1');
          lbl.append(mk('div', 'text-xs font-medium text-zinc-100 truncate', it.track), mk('div', 'text-[10px] font-mono text-zinc-500', it.folder));
          r.append(
            mkBtn({ cls: 'btn ic-btn', icon: 'chevron-up', icCls: 'w-3.5 h-3.5', disabled: idx === 0, onClick: () => { [pl.items[idx], pl.items[idx - 1]] = [pl.items[idx - 1], pl.items[idx]]; savePlaylists(); } }),
            mkBtn({ cls: 'btn ic-btn', icon: 'chevron-down', icCls: 'w-3.5 h-3.5', disabled: idx === pl.items.length - 1, onClick: () => { [pl.items[idx], pl.items[idx + 1]] = [pl.items[idx + 1], pl.items[idx]]; savePlaylists(); } }),
            lbl, mkBtn({ cls: 'btn btn-d ic-btn', icon: 'x', icCls: 'w-3.5 h-3.5', onClick: () => { pl.items.splice(idx, 1); savePlaylists(); } }));
          itemsBox.appendChild(r);
        });
        wrap.appendChild(itemsBox);
      }
      el.appendChild(wrap);
    });
    refreshIcons();
  }
  function moveTrack(i, dir) {
    const j = i + dir; if (j < 0 || j >= currentTracks.length) return;
    [currentTracks[i], currentTracks[j]] = [currentTracks[j], currentTracks[i]];
    renderTracks(); renderBrowseTracks();
    postJson('/reorder', currentTracks).then(() => updateStatus(true)).catch(() => showToast('Reorder failed.', true));
  }
  function sortTracks(mode) { fetch(apiUrl('/sort_tracks?mode=' + mode)).then(() => updateLibrary()).catch(() => showToast('Sort failed.', true)); }
  function renderTracks() {
    if ($('track-count')) $('track-count').textContent = currentTracks.length;
    const list = $('list'); if (!list) return;
    list.innerHTML = '';
    if (!currentTracks.length) { list.appendChild(mk('div', 'p-7 text-center text-xs text-zinc-400', 'Folder is empty. Open Settings → Upload to add MP3 tracks.')); return; }
    currentTracks.forEach((t, i) => {
      const cur = i === currentIdx, row = Object.assign(mk('div', 'flex items-center gap-1.5 px-2.5 py-2 min-h-[52px] ' + (cur ? 'bg-emerald-500/10' : 'hover:bg-elevated/50')), { id: 't-' + i });
      const mv = mk('div', 'flex items-center gap-1 shrink-0');
      mv.append(
        mkBtn({ cls: 'btn ic-btn', icon: 'chevron-up', disabled: i === 0, ariaLabel: 'Move up', onClick: () => moveTrack(i, -1) }),
        mkBtn({ cls: 'btn ic-btn', icon: 'chevron-down', disabled: i === currentTracks.length - 1, ariaLabel: 'Move down', onClick: () => moveTrack(i, 1) }));
      const playBtn = mk('button', 'flex-1 min-w-0 min-h-[40px] px-1.5 text-left flex items-center gap-1.5 rounded-lg'); playBtn.type = 'button';
      playBtn.append(mk('span', 'font-mono text-xs tabular-nums shrink-0 ' + (cur ? 'text-emerald-400 font-bold' : 'text-zinc-500'), String(i + 1).padStart(2, '0')), mk('span', 'text-xs break-all line-clamp-2 ' + (cur ? 'text-emerald-400 font-bold' : 'text-zinc-100 font-medium'), t));
      playBtn.onclick = () => cmd('/play?i=' + i);
      row.append(mv, playBtn,
        mkBtn({ cls: 'btn ic-btn', icon: 'list-plus', icCls: 'w-4 h-4 text-emerald-400', title: 'Add to playlist', ariaLabel: 'Add ' + t + ' to playlist', onClick: () => openPlaylistModal(loadedFolder, t) }),
        mkDelConfirmBtn({ scope: 'track', key: t, label: 'Delete ' + t, iconSize: 'w-4 h-4', cfmCls: 'btn btn-sm bg-red-600 border-transparent text-white shrink-0', onRender: renderTracks, onConfirm: () => cmdLib('/delete?f=' + encodeURIComponent(t)) }));
      list.appendChild(row);
    });
    refreshIcons();
  }

  // --- Upload Music ---
  function syncUploadDestNote() {
    const target = ($('upload-folder-sel') && $('upload-folder-sel').value) || loadedFolder || '/';
    if ($('upload-dest-note')) $('upload-dest-note').textContent = 'Selected MP3 files will be added to "' + target + '".';
  }
  function bindDropzone() {
    const dz = $('dz'); if (!dz) return;
    dz.ondragover = e => { e.preventDefault(); dz.classList.add('dz-active'); };
    dz.ondragleave = () => dz.classList.remove('dz-active');
    dz.ondrop = e => { e.preventDefault(); dz.classList.remove('dz-active'); uploadFiles(e.dataTransfer.files); };
  }
  async function uploadFiles(files) {
    if (!files || !files.length) return;
    const target = ($('upload-folder-sel') && $('upload-folder-sel').value) || loadedFolder || '/';
    const list = Array.from(files), hasMedia = list.some(f => f.name.toLowerCase() !== 'index.html');
    const pw = $('upload-progress-wrap'), pf = $('upload-progress-file'), pp = $('upload-progress-pct'), pb = $('upload-progress-bar'), pby = $('upload-progress-bytes');
    show('upload-banner', true); show(pw, true);
    if (hasMedia && target !== loadedFolder) {
      $('upload-banner-text').textContent = 'Switching destination folder to ' + target + '...';
      try { await fetch(apiUrl('/folder?f=' + encodeURIComponent(target))); } catch (_) {}
    }
    let extractedCover = null;
    if (($('upload-auto-cover') ? $('upload-auto-cover').checked : true) && hasMedia) {
      const mp3s = list.filter(f => /\.mp3$/i.test(f.name));
      if (mp3s.length) {
        try {
          await loadLazyModule('cover', '/cover-editor.js');
          for (const mf of mp3s) {
            const rawBlob = await window.extractMp3CoverBlob(mf);
            if (rawBlob) {
              extractedCover = await window.resizeImageToCoverBlob(rawBlob, 240);
              if ($('upload-cover-img') && $('upload-cover-preview')) {
                $('upload-cover-img').src = extractedCover.dataUrl;
                $('upload-cover-txt').textContent = 'Cover art extracted (' + Math.max(1, Math.round(extractedCover.blob.size / 1024)) + ' KB) — saving to ' + target;
                show('upload-cover-preview', true);
              }
              break;
            }
          }
        } catch (_) {}
      }
    }
    let ok = 0;
    for (let i = 0; i < list.length; i++) {
      const f = list[i], prefix = '(' + (i + 1) + '/' + list.length + ') ' + f.name;
      pf.textContent = prefix; pp.textContent = '0%'; pb.style.width = '0%';
      pby.textContent = '0 / ' + Math.max(1, Math.round(f.size / 1024)) + ' KB';
      $('upload-banner-text').textContent = 'Uploading ' + prefix + ' (0%)';
      $('dz-label').textContent = 'Uploading ' + prefix + '...';
      try {
        const r = await uploadSingleFileXHR(f, (loaded, total) => {
          const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
          pp.textContent = pct + '%'; pb.style.width = pct + '%';
          pby.textContent = Math.round(loaded / 1024) + ' / ' + Math.max(1, Math.round(total / 1024)) + ' KB';
          $('upload-banner-text').textContent = 'Uploading ' + prefix + ' (' + pct + '%)';
        });
        if (r.ok) { ok++; pp.textContent = '100%'; pb.style.width = '100%'; }
        else showToast('Upload failed (' + r.status + '): ' + r.text, true);
      } catch (_) { showToast('Network error uploading ' + f.name, true); }
    }
    let coverSaved = false;
    if (extractedCover && ok > 0 && window.uploadCoverBlobToFolder) {
      try { pf.textContent = 'Saving folder cover art...'; await window.uploadCoverBlobToFolder(target, extractedCover.blob, extractedCover.dataUrl); coverSaved = true; } catch (_) {}
    }
    show('upload-banner', false); show(pw, false);
    $('upload-banner-text').textContent = 'Uploading files... Music paused for faster Wi-Fi transfers.';
    $('dz-label').textContent = 'Tap to Select MP3 Files'; $('file-in').value = '';
    if (ok) showToast('Uploaded ' + ok + ' file' + (ok === 1 ? '' : 's') + (coverSaved ? ' + cover art' : '') + ' to ' + target + '.');
    await updateLibrary(); await updateStatus(true);
  }

  function initMusicModule() {
    mountMusicUi();
    syncUploadDestNote();
    syncFolderActionButtons();
    renderBrowseFolders();
    renderBrowseTracks();
    renderBrowsePlaylists();
    renderTracks();
    renderManagePlaylists();
    syncFolderCoverSlots();
    loadPlaylists();
  }

  Object.assign(window, {
    mountMusicUi, initMusicModule, syncMusicLibraryDropdowns,
    openFolderModal, closeFolderModal, submitNewFolder, syncFolderActionButtons,
    openRenameFolderModal, closeRenameFolderModal, submitRenameFolder, requestDeleteFolder,
    renderBrowseFolders, renderBrowseTracks, playFromPlaylist, renderBrowsePlaylists,
    loadPlaylists, savePlaylists, openPlaylistModal, closePlaylistModal, renderPlaylistModalList,
    createAndAddToPlaylist, createPlaylistFromInput, renderManagePlaylists,
    moveTrack, sortTracks, renderTracks, syncUploadDestNote, bindDropzone, uploadFiles
  });
})();
