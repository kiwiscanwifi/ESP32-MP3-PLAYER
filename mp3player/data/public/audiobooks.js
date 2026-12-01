// Build: 261127
// Prefetched Primary Domain Module (#2): Audio Books (Shelf, Bookmarks, Chapter Resumption & Add/Edit Modal)
(function () {
  let modalMounted = false;

  function mountBookModal() {
    if (modalMounted || $('book-modal')) { modalMounted = true; return; }
    const root = $('subpages-root');
    if (!root) return;
    modalMounted = true;

    const pBook = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'book-modal' });
    pBook.appendChild(mountSubPageHeader({
      id: 'book-modal', backLabel: 'Audio Books', titleElId: 'book-modal-title',
      titleTextId: 'book-modal-title-txt', title: 'Add Audio Book', icon: 'book-open',
      iconCls: 'text-amber-400', onBack: closeBookModal
    }));
    const bc = mk('div', 'card p-4 space-y-4');
    const bsTabs = mk('div', 'grid grid-cols-2 gap-1 p-1 rounded-xl bg-canvas border border-line');
    bsTabs.setAttribute('role', 'tablist'); bsTabs.setAttribute('aria-label', 'Audio book source');
    [['folder', 'Player Folder'], ['url', 'Home Server URLs']].forEach(([val, lbl]) => {
      const b = mkBtn({ cls: 'bs-tab min-h-[38px] rounded-lg text-xs font-semibold', label: lbl, onClick: () => setBookModalSource(val) });
      b.setAttribute('role', 'tab'); b.dataset.bs = val; bsTabs.appendChild(b);
    });
    bc.appendChild(bsTabs);
    mountFormFields(bc, [
      { id: 'book-title-in', label: 'Book Title', placeholder: 'e.g. Bedtime Stories' },
      { id: 'book-author-in', label: 'Author (optional)', placeholder: 'e.g. Classic Collection' }
    ]);
    const bFolWrap = Object.assign(mk('div', 'space-y-2.5'), { id: 'book-folder-wrap' });
    mountFormFields(bFolWrap, [{ type: 'select', id: 'book-folder-sel', label: 'Folder on Player', cls: 'inp font-mono', note: 'Plays chapters in order and remembers where you stopped.', onChange: syncBookModalCoverPreview }]);
    const bCovRow = mk('div', 'flex items-center gap-3 p-2.5 rounded-xl bg-canvas border border-line');
    const bCovBox = mk('div', 'w-12 h-12 rounded-lg bg-elevated border border-line relative overflow-hidden shrink-0');
    const bCovImg = Object.assign(mk('img', 'hidden w-full h-full object-cover cover-img-transition'), { id: 'book-modal-cover-img', alt: 'Book cover', referrerPolicy: 'no-referrer' });
    const bCovFb = Object.assign(mk('div', 'w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 text-amber-400'), { id: 'book-modal-cover-fb' });
    bCovFb.appendChild(ic('book-open', 'w-5 h-5'));
    bCovBox.append(bCovImg, bCovFb);
    const bCovTxt = mk('div', 'flex-1 min-w-0');
    bCovTxt.append(mk('div', 'text-xs font-semibold text-white', 'Book Cover Image'), Object.assign(mk('div', 'text-[11px] text-zinc-400 truncate mt-0.5', 'Optional square cover saved in folder'), { id: 'book-modal-cover-note' }));
    const bCovIn = Object.assign(mk('input', 'hidden'), { type: 'file', id: 'book-cover-file-in', accept: 'image/*' });
    bCovIn.onchange = () => handleBookModalCoverPick(bCovIn.files);
    bCovRow.append(bCovBox, bCovTxt, bCovIn, mkBtn({ cls: 'btn btn-sm min-h-[36px] shrink-0 text-amber-400', label: 'Choose', onClick: () => bCovIn.click() }));
    bFolWrap.appendChild(bCovRow);
    const bUrlWrap = Object.assign(mk('div', 'hidden space-y-2.5'), { id: 'book-urls-wrap' });
    mountFormFields(bUrlWrap, [
      { type: 'url', id: 'book-cover-url-in', label: 'Cover Image URL (optional)', placeholder: 'http://192.168.0.10/books/cover.jpg', cls: 'inp font-mono text-xs' },
      { type: 'textarea', id: 'book-chapters-in', label: 'Chapter Audio Links (one per line)', placeholder: 'Chapter 1 | http://192.168.0.10/books/ch01.mp3\nChapter 2 | http://192.168.0.10/books/ch02.mp3', note: 'Use Title | URL or just paste each http:// MP3 link on its own line.' }
    ]);
    bc.append(bFolWrap, bUrlWrap, mkActionsFoot('Save', saveBookFromModal, closeBookModal));
    pBook.appendChild(bc);
    root.appendChild(pBook);
    refreshIcons(pBook);
  }

  function loadAudiobooks() {
    return apiGet('/audiobooks', []).then(d => {
      audiobooks = Array.isArray(d) ? d : [];
      populateSchedMediaOptions();
      if (libraryMode === 'audiobooks') renderAudiobooks();
    });
  }

  async function saveAudiobooks(silent) {
    populateSchedMediaOptions();
    if (libraryMode === 'audiobooks') renderAudiobooks();
    await apiSave('/audiobooks', audiobooks, { silent, errPrefix: 'Could not save audio books', netErr: 'Could not reach the player to save audio books.' });
  }

  function saveBookBookmark(bookId, chapterIdx, positionSec, durationSec, finished) {
    const b = audiobooks.find(x => x.id === bookId); if (!b) return;
    const prev = b.progress || {};
    b.progress = { chapterIdx: Math.max(0, chapterIdx || 0), positionSec: Math.max(0, Math.floor(positionSec || 0)), durationSec: durationSec > 0 ? durationSec : (prev.durationSec || 0), finished: !!finished, updatedAt: new Date().toISOString() };
    saveAudiobooks(true);
  }

  function setBookModalSource(src) {
    bookModalSource = src === 'url' ? 'url' : 'folder';
    syncSegTabs('.bs-tab', 'bs', bookModalSource, 'bs-tab min-h-[38px] rounded-lg text-xs font-semibold');
    show('book-folder-wrap', bookModalSource === 'folder'); show('book-urls-wrap', bookModalSource === 'url');
  }

  function syncBookModalCoverPreview() {
    const f = ($('book-folder-sel') && $('book-folder-sel').value) || '/';
    const bTitle = ($('book-title-in') && $('book-title-in').value.trim()) || folderDisplayName(f);
    const autoUrl = generateTitleCoverDataUrl(bTitle, 'audiobook', '');
    if (pendingBookCover && pendingBookCover.dataUrl) {
      applyCoverSlot($('book-modal-cover-img'), $('book-modal-cover-fb'), pendingBookCover.dataUrl, '', null, autoUrl);
      if ($('book-modal-cover-note')) $('book-modal-cover-note').textContent = 'New cover ready to upload on save';
    } else {
      applyCoverSlot($('book-modal-cover-img'), $('book-modal-cover-fb'), getFolderCoverUrl(f), f, ok => {
        if ($('book-modal-cover-note')) $('book-modal-cover-note').textContent = ok ? ('Using cover saved in ' + f) : 'Using auto-generated cover · Choose to customize';
      }, autoUrl);
    }
  }

  async function handleBookModalCoverPick(files) {
    const file = files && files[0];
    if ($('book-cover-file-in')) $('book-cover-file-in').value = '';
    if (!file) return;
    try {
      await loadLazyModule('cover', '/cover-editor.js');
      pendingBookCover = await window.resizeImageToCoverBlob(file, 240);
      syncBookModalCoverPreview();
    } catch (_) { showToast('Could not read that image file.', true); }
  }

  function openBookModalImpl(editId) {
    mountBookModal();
    editingBookId = editId || null; pendingBookCover = null;
    const b = editId ? audiobooks.find(x => x.id === editId) : null;
    populateSelect('book-folder-sel', allFolders, { getValue: f => f, getLabel: f => f === '/' ? '/ (Root)' : f, selected: (b && b.source === 'folder' && allFolders.includes(b.folder)) ? b.folder : (loadedFolder || allFolders[0]) });
    $('book-modal-title-txt').textContent = b ? 'Edit Audio Book' : 'Add Audio Book';
    $('book-title-in').value = b ? (b.title || '') : ''; $('book-author-in').value = b ? (b.author || '') : '';
    if ($('book-cover-url-in')) $('book-cover-url-in').value = b ? (b.coverUrl || '') : '';
    setBookModalSource(b ? (b.source || 'folder') : 'folder');
    $('book-chapters-in').value = (b && Array.isArray(b.chapters)) ? b.chapters.map(c => (c.title ? (c.title + ' | ') : '') + c.url).join('\n') : '';
    syncBookModalCoverPreview();
    openSubPage('book-modal', 'Audio Books');
    setTimeout(() => $('book-title-in').focus(), 40);
  }
  const closeBookModal = () => { editingBookId = null; pendingBookCover = null; closeSubPage(); };

  async function saveBookFromModal() {
    const title = ($('book-title-in').value || '').trim(), author = ($('book-author-in').value || '').trim();
    if (!title) return showToast('Enter a book title.', true);
    let bookObj, coverToUpload = pendingBookCover, targetFolder = '';
    if (bookModalSource === 'folder') {
      targetFolder = $('book-folder-sel').value || '/';
      bookObj = { source: 'folder', folder: targetFolder, chapters: [], coverUrl: '' };
    } else {
      const chapters = [];
      ($('book-chapters-in').value || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach((line, i) => {
        const parts = line.split('|').map(s => s.trim());
        const url = parts.length > 1 ? parts.slice(1).join('|').trim() : parts[0];
        if (isHttpUrl(url)) chapters.push({ title: (parts.length > 1 && parts[0]) || ('Chapter ' + (i + 1)), url });
      });
      if (!chapters.length) return showToast('Add at least one valid http:// or https:// chapter link.', true);
      const coverUrl = ($('book-cover-url-in') ? $('book-cover-url-in').value : '').trim();
      bookObj = { source: 'url', folder: '', chapters, coverUrl: isHttpUrl(coverUrl) ? coverUrl : '' };
      coverToUpload = null;
    }
    const wasEdit = !!editingBookId;
    if (editingBookId) { const ex = audiobooks.find(x => x.id === editingBookId); if (ex) Object.assign(ex, { title, author }, bookObj); }
    else audiobooks.push(Object.assign({ id: 'bk_' + Date.now(), title, author, progress: { chapterIdx: 0, positionSec: 0, durationSec: 0, finished: false } }, bookObj));
    closeBookModal(); saveAudiobooks();
    if (coverToUpload && targetFolder) {
      try {
        await loadLazyModule('cover', '/cover-editor.js');
        await window.uploadCoverBlobToFolder(targetFolder, coverToUpload.blob, coverToUpload.dataUrl);
        return showToast((wasEdit ? 'Updated' : 'Added') + ' "' + title + '" with cover art.');
      } catch (_) {}
    }
    showToast(wasEdit ? 'Audio book updated.' : 'Added "' + title + '".');
  }

  function resetBookProgress(id) { const b = audiobooks.find(x => x.id === id); if (!b) return; b.progress = { chapterIdx: 0, positionSec: 0, durationSec: 0, finished: false }; saveAudiobooks(); showToast('Progress reset for "' + b.title + '".'); }
  function toggleBookFinished(id) { const b = audiobooks.find(x => x.id === id); if (!b) return; if (!b.progress) b.progress = { chapterIdx: 0, positionSec: 0, durationSec: 0, finished: false }; b.progress.finished = !b.progress.finished; saveAudiobooks(); showToast(b.progress.finished ? 'Marked as finished.' : 'Marked as in progress.'); }

  function flushSpeakerBookBookmark(force) {
    if (activeMediaType !== 'audiobook' || !activeMediaId) return;
    const curBook = audiobooks.find(b => b.id === activeMediaId); if (!curBook) return;
    const now = Date.now(); if (!force && now - lastSpeakerBookSaveTs < 20000) return;
    const pos = Math.max(0, Math.floor(activePosSec || 0)), ch = curBook.source === 'folder' ? Math.max(0, currentIdx || 0) : ((curBook.progress && curBook.progress.chapterIdx) || 0);
    const prev = curBook.progress || {};
    if (!force && prev.chapterIdx === ch && Math.abs((prev.positionSec || 0) - pos) < 5) return;
    lastSpeakerBookSaveTs = now;
    saveBookBookmark(curBook.id, ch, pos, activeDurSec || prev.durationSec || 0, false);
  }

  async function playBookOnSpeaker(book, chIdx) {
    if (activeMediaType === 'audiobook' && activeMediaId && activeMediaId !== book.id) flushSpeakerBookBookmark(true);
    const resuming = typeof chIdx !== 'number' && book.progress && !book.progress.finished;
    const idx = typeof chIdx === 'number' ? chIdx : (resuming ? (book.progress.chapterIdx || 0) : 0);
    const startSec = resuming ? getResumeSec(book.progress.positionSec) : 0;
    if (book.source === 'folder') {
      try {
        if (book.folder && book.folder !== loadedFolder) { await fetch(apiUrl('/folder?f=' + encodeURIComponent(book.folder))); await updateLibrary(); }
        if (!currentTracks.length) return showToast('No audio files in ' + book.folder + '.', true);
        const safeIdx = Math.max(0, Math.min(currentTracks.length - 1, idx));
        await cmd('/play?i=' + safeIdx);
        if (startSec > 0) fetch(apiUrl('/seek?sec=' + encodeURIComponent(String(startSec)))).catch(() => {});
        saveBookBookmark(book.id, safeIdx, startSec, (book.progress && book.progress.durationSec) || 0, false);
        showToast(startSec > 0 ? ('Resuming "' + book.title + '" at ' + fmtAudioTime(startSec) + '.') : ('Playing "' + book.title + '".'));
      } catch (_) { showToast('Could not start audio book on the player.', true); }
    } else {
      const chs = Array.isArray(book.chapters) ? book.chapters : [];
      if (!chs.length) return showToast('This book has no chapter links.', true);
      const safeIdx = Math.max(0, Math.min(chs.length - 1, idx)), ch = chs[safeIdx];
      playRemoteUrlOnSpeaker({ url: ch.url, type: 'audiobook', id: book.id, title: book.title + ' — ' + ch.title, sec: startSec, onPhoneFallback: () => playBookOnPhone(book, typeof chIdx === 'number' ? safeIdx : undefined) });
      saveBookBookmark(book.id, safeIdx, startSec, (book.progress && book.progress.durationSec) || 0, false);
    }
  }

  async function playBookOnPhone(book, chIdx) {
    const resuming = typeof chIdx !== 'number' && book.progress && !book.progress.finished;
    const idx = typeof chIdx === 'number' ? chIdx : (resuming ? (book.progress.chapterIdx || 0) : 0);
    const startSec = resuming ? getResumeSec(book.progress.positionSec) : 0, bookArt = getBookCoverUrl(book);
    if (book.source === 'folder') {
      if (book.folder && book.folder !== loadedFolder) { try { await fetch(apiUrl('/folder?f=' + encodeURIComponent(book.folder))); await updateLibrary(); } catch (_) {} }
      if (!currentTracks.length) return showToast('No audio files in ' + book.folder + '.', true);
      const safeIdx = Math.max(0, Math.min(currentTracks.length - 1, idx));
      playLocalMediaQueue(currentTracks.map((t, i) => ({ kind: 'audiobook', bookId: book.id, chapterIdx: i, folder: book.folder, track: t, title: t, subtitle: book.title + ' · Ch ' + (i + 1), artwork: bookArt, src: apiUrl('/stream?f=' + encodeURIComponent(book.folder || '/') + '&t=' + encodeURIComponent(t)), startSec: i === safeIdx ? startSec : 0 })), safeIdx);
    } else {
      const chs = Array.isArray(book.chapters) ? book.chapters : [];
      if (!chs.length) return showToast('This book has no chapter links.', true);
      const safeIdx = Math.max(0, Math.min(chs.length - 1, idx));
      playLocalMediaQueue(chs.map((ch, i) => ({ kind: 'audiobook', bookId: book.id, chapterIdx: i, title: ch.title || ('Chapter ' + (i + 1)), subtitle: book.title + ' · Ch ' + (i + 1) + '/' + chs.length, artwork: bookArt, src: ch.url, startSec: i === safeIdx ? startSec : 0 })), safeIdx);
    }
  }

  function renderAudiobooks() {
    const wrap = $('books-list'); if (!wrap) return;
    wrap.innerHTML = '';
    const q = trackSearchQuery.toLowerCase();
    const filtered = audiobooks.filter(b => !q || (b.title || '').toLowerCase().includes(q) || (b.author || '').toLowerCase().includes(q) || (Array.isArray(b.chapters) && b.chapters.some(c => (c.title || '').toLowerCase().includes(q))));
    if ($('books-count-label')) $('books-count-label').textContent = audiobooks.length ? (audiobooks.length + (audiobooks.length === 1 ? ' book' : ' books')) : 'Resume stories from your player or home server';
    if (!audiobooks.length) { wrap.appendChild(mkEmptyCard({ icon: 'book-open', iconCls: 'text-amber-400', title: 'No Audio Books Yet', desc: 'Use the Add Book button above to turn any player folder into an audio book, or link chapters stored on a home server.' })); refreshIcons(); return; }
    if (!filtered.length) { wrap.appendChild(mkSearchEmpty('audio books', true)); return; }
    const audioEl = $('local-audio'), localPlayingNow = audioEl && !audioEl.paused && !audioEl.ended, curLocal = currentLocalItem();
    const grid = mk('div', 'grid grid-cols-2 gap-3'); let openBookObj = null;
    filtered.forEach(book => {
      const open = openBookId === book.id; if (open) openBookObj = book;
      const p = book.progress || { chapterIdx: 0, positionSec: 0, durationSec: 0, finished: false }, isFolder = book.source === 'folder';
      const chCount = isFolder ? (book.folder === loadedFolder ? currentTracks.length : 0) : (Array.isArray(book.chapters) ? book.chapters.length : 0);
      const pct = p.finished ? 100 : (chCount > 0 ? Math.min(99, Math.round((((p.chapterIdx || 0) + (p.durationSec > 0 ? (p.positionSec / p.durationSec) : 0)) / chCount) * 100)) : (p.durationSec > 0 ? Math.min(99, Math.round((p.positionSec / p.durationSec) * 100)) : 0));
      const isLocBook = curLocal && curLocal.kind === 'audiobook' && curLocal.bookId === book.id;
      const card = mk('div', 'card overflow-hidden flex flex-col transition-all ' + (open ? 'border-amber-400/70 ring-1 ring-amber-400/35' : ''));
      const covArea = mk('div', 'relative w-full aspect-square bg-elevated overflow-hidden group');
      const barWrap = mk('div', 'absolute inset-x-0 bottom-0 h-1.5 bg-black/60');
      const barFill = mk('div', 'h-full ' + (p.finished ? 'bg-emerald-500' : 'bg-amber-400')); barFill.style.width = pct + '%'; barWrap.appendChild(barFill);
      covArea.append(
        mkCoverEl({ tag: 'button', boxCls: 'w-full h-full block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400', imgCls: 'w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]', alt: book.title + ' cover', title: open ? 'Hide chapters' : 'Open chapters for ' + book.title, icon: 'book-open', iconCls: 'w-8 h-8', fbCls: 'text-amber-400', url: getBookCoverUrl(book), folderKey: isFolder ? (book.folder || '/') : '', autoUrl: generateTitleCoverDataUrl(book.title, 'audiobook', book.author || ''), onClick: () => { openBookId = open ? null : book.id; renderAudiobooks(); } }),
        mkCoverEditBtn(book.title, 'hover:text-amber-400', () => openCoverEditor({ kind: 'audiobook', id: book.id, folder: book.folder || '', title: book.title })),
        barWrap);
      const body = mk('div', 'p-2.5 flex-1 flex flex-col justify-between gap-2.5');
      const metaBtn = mk('button', 'w-full text-left space-y-0.5 min-w-0'); metaBtn.type = 'button';
      metaBtn.onclick = () => { openBookId = open ? null : book.id; renderAudiobooks(); };
      const progText = p.finished ? 'Finished' : ((p.positionSec > 0 || p.chapterIdx > 0) ? ('Ch ' + ((p.chapterIdx || 0) + 1) + (p.positionSec > 0 ? ' · ' + fmtAudioTime(p.positionSec) : '')) : (isFolder ? (book.folder || '/') : (chCount + (chCount === 1 ? ' ch' : ' chs'))));
      metaBtn.append(mk('div', 'text-xs font-bold text-white leading-snug line-clamp-2', book.title), book.author ? mk('div', 'text-[11px] text-zinc-400 truncate', book.author) : mk('span', 'hidden'), mk('div', 'text-[11px] text-amber-300/90 font-mono tabular-nums truncate pt-0.5', progText));
      const playRow = mk('div', 'flex items-center gap-1.5');
      playRow.append(
        mkBtn({ cls: 'btn btn-p btn-sm flex-1 min-h-[38px] px-2 text-xs', icon: 'play', icCls: 'w-3.5 h-3.5', label: (p.positionSec > 0 || p.chapterIdx > 0) && !p.finished ? 'Resume' : 'Play', onClick: () => playBookOnSpeaker(book) }),
        mkBtn({ cls: 'btn ic-btn min-h-[38px] w-[38px] shrink-0 ' + (isLocBook ? 'border-sky-500/60 bg-sky-500/15 text-sky-400' : 'text-sky-400 hover:bg-sky-500/10'), icon: isLocBook && localPlayingNow ? 'pause' : 'headphones', title: 'Listen on this phone', ariaLabel: 'Listen to ' + book.title + ' on this phone', onClick: () => playBookOnPhone(book) }));
      body.append(metaBtn, playRow); card.append(covArea, body); grid.appendChild(card);
    });
    wrap.appendChild(grid);
    if (openBookObj) {
      const book = openBookObj, p = book.progress || { chapterIdx: 0, positionSec: 0, durationSec: 0, finished: false }, isFolder = book.source === 'folder';
      const drawer = mk('div', 'card overflow-hidden border-amber-400/40');
      const dHead = mk('div', 'px-4 py-3 border-b border-line flex items-center justify-between gap-2');
      const dTitle = mk('div', 'min-w-0');
      dTitle.append(mk('div', 'text-sm font-bold text-white truncate', book.title), mk('div', 'text-xs text-zinc-400 truncate mt-0.5', (book.author ? book.author + ' · ' : '') + (isFolder ? ('Folder ' + (book.folder || '/')) : 'Home Server')));
      const dActs = mk('div', 'flex items-center gap-1 shrink-0');
      dActs.append(
        mkBtn({ cls: 'btn ic-btn', icon: 'pencil', icCls: 'w-3.5 h-3.5', title: 'Edit book', ariaLabel: 'Edit ' + book.title, onClick: () => openBookModalImpl(book.id) }),
        mkDelConfirmBtn({ scope: 'book', key: book.id, label: 'Delete ' + book.title, onRender: renderAudiobooks, onConfirm: () => { openBookId = null; audiobooks = audiobooks.filter(x => x.id !== book.id); saveAudiobooks(); showToast('Removed "' + book.title + '".'); } }),
        mkBtn({ cls: 'btn ic-btn', icon: 'x', ariaLabel: 'Close chapters', onClick: () => { openBookId = null; renderAudiobooks(); } }));
      dHead.append(dTitle, dActs);
      const tools = mk('div', 'px-4 py-2.5 border-b border-line bg-canvas/50 flex items-center justify-between gap-2 text-xs');
      tools.append(mkBtn({ cls: 'text-zinc-300 hover:text-emerald-400 font-semibold', label: p.finished ? 'Mark In Progress' : 'Mark Finished', onClick: () => toggleBookFinished(book.id) }),
        mkBtn({ cls: 'text-zinc-400 hover:text-amber-400 font-semibold', label: 'Reset Progress', onClick: () => resetBookProgress(book.id) }));
      const chList = mk('div', 'divide-y divide-line bg-canvas/40');
      if (isFolder && book.folder !== loadedFolder) {
        const loadRow = mk('div', 'p-4 text-center space-y-2');
        loadRow.append(mk('div', 'text-xs text-zinc-400', 'Folder ' + book.folder + ' is not currently loaded.'),
          mkBtn({ cls: 'btn btn-sm text-emerald-400', label: 'Load Chapters from ' + book.folder, onClick: async () => { await cmdLib('/folder?f=' + encodeURIComponent(book.folder)); renderAudiobooks(); } }));
        chList.appendChild(loadRow);
      } else {
        const chapters = isFolder ? currentTracks.map(t => ({ title: t })) : (Array.isArray(book.chapters) ? book.chapters : []);
        if (!chapters.length) chList.appendChild(mk('div', 'p-4 text-center text-xs text-zinc-400', 'No chapters found.'));
        else chapters.forEach((ch, ci) => {
          const isCurCh = ci === (p.chapterIdx || 0) && !p.finished;
          chList.appendChild(mkMediaRow({
            rowCls: isCurCh ? 'bg-amber-500/10' : 'hover:bg-elevated/50',
            mainCls: 'flex-1 min-w-0 pl-4 pr-2 py-2.5 min-h-[46px] flex items-center gap-2.5 text-left',
            content: [mk('span', 'font-mono text-xs tabular-nums shrink-0 ' + (isCurCh ? 'text-amber-400 font-bold' : 'text-zinc-500'), String(ci + 1).padStart(2, '0')), mk('span', 'flex-1 min-w-0 text-xs truncate ' + (isCurCh ? 'text-amber-300 font-semibold' : 'text-zinc-200'), ch.title)],
            onSpeaker: () => playBookOnSpeaker(book, ci),
            phoneOpts: { minH: 'min-h-[46px]', title: 'Play chapter on phone', onClick: () => playBookOnPhone(book, ci) }
          }));
        });
      }
      drawer.append(dHead, tools, chList); wrap.appendChild(drawer);
    }
    refreshIcons();
  }

  function initAudiobooksModule() {
    mountBookModal();
    loadAudiobooks().then(() => renderAudiobooks());
  }

  Object.assign(window, {
    mountBookModal, initAudiobooksModule,
    loadAudiobooks, saveAudiobooks, saveBookBookmark, flushSpeakerBookBookmark,
    setBookModalSource, syncBookModalCoverPreview, handleBookModalCoverPick,
    openBookModalImpl, closeBookModal, saveBookFromModal,
    resetBookProgress, toggleBookFinished, playBookOnSpeaker, playBookOnPhone, renderAudiobooks
  });
})();
