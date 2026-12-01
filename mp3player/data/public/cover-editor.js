// Build: 261127
// Lazy Feature Module: Cover Art Engine (ID3v2 APIC Extractor, Canvas Resizer & Unified Cover Editor Modal)
(function () {
  let modalMounted = false;

  function mountCoverEditorModal() {
    if (modalMounted || $('cover-editor-modal')) { modalMounted = true; return; }
    const root = $('subpages-root');
    if (!root) return;
    modalMounted = true;

    const pCov = Object.assign(mk('section', 'hidden space-y-3.5'), { id: 'cover-editor-modal' });
    const covTop = mk('div', 'grid grid-cols-2 gap-2.5');
    covTop.append(
      mkBtn({ cls: 'btn min-h-[42px] text-sm text-zinc-300', label: 'Cancel', onClick: closeCoverEditor }),
      mkBtn({ id: 'cov-ed-save-btn', cls: 'btn btn-p min-h-[42px] text-sm font-bold', icon: 'check', label: 'Save', onClick: saveCoverEditor })
    );
    const covStage = mk('div', 'card p-5 space-y-4 flex flex-col items-center text-center');
    const covBox = mk('div', 'w-56 h-56 sm:w-60 sm:h-60 rounded-2xl bg-elevated border border-line shadow-xl shadow-black/50 relative overflow-hidden flex items-center justify-center');
    const covImg = Object.assign(mk('img', 'w-full h-full object-cover cover-img-transition'), { id: 'cov-ed-preview-img', alt: 'Cover preview', referrerPolicy: 'no-referrer' });
    const covFb = Object.assign(mk('div', 'hidden w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-zinc-850 to-zinc-950 p-4 text-center select-none'), { id: 'cov-ed-preview-fb' });
    const covFbRing = mk('div', 'w-14 h-14 rounded-full border border-white/10 bg-white/5 flex items-center justify-center mb-2');
    covFbRing.appendChild(ic('image-off', 'w-7 h-7 text-zinc-400'));
    covFb.append(covFbRing, mk('span', 'text-xs font-semibold text-zinc-300', 'No Image Found'), mk('span', 'text-[11px] text-zinc-500 mt-1', 'Tap Use Auto Cover or upload a file'));
    covBox.append(covImg, covFb);
    const covActs = mk('div', 'w-full grid grid-cols-2 gap-2 max-w-sm');
    const covFile = Object.assign(mk('input', 'hidden'), { type: 'file', id: 'cov-ed-file', accept: 'image/*' });
    covFile.onchange = () => handleCoverEditorFilePick(covFile.files);
    covActs.append(
      covFile,
      mkBtn({ cls: 'btn min-h-[44px] text-emerald-400', icon: 'upload', label: 'Upload Image', onClick: () => covFile.click() }),
      mkBtn({ id: 'cov-ed-reset', cls: 'btn min-h-[44px] text-zinc-300', icon: 'rotate-ccw', label: 'Use Auto Cover', onClick: resetCoverEditorToAuto })
    );
    covStage.append(covBox, covActs);
    const covUrlCard = mk('div', 'card p-4 space-y-3');
    mountFormFields(covUrlCard, [{
      type: 'url', id: 'cov-ed-url', label: 'Or paste an image web link',
      labelCls: 'block text-xs font-semibold text-zinc-300 mb-1.5',
      placeholder: 'https://example.com/cover.jpg', cls: 'inp font-mono text-xs',
      onInput: onCoverEditorUrlInput, onEnter: saveCoverEditor
    }]);
    covUrlCard.appendChild(Object.assign(mk('p', 'text-xs text-zinc-400 leading-relaxed'), { id: 'cov-ed-note' }));
    pCov.append(covTop, covStage, covUrlCard);
    root.appendChild(pCov);
    refreshIcons();
  }

  async function extractMp3CoverBlob(file) {
    try {
      const buf = await file.slice(0, Math.min(file.size, 524288)).arrayBuffer();
      const b = new Uint8Array(buf);
      if (b.length < 16 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return null;
      const ver = b[3]; if (ver < 2 || ver > 4) return null;
      const tagSize = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
      const tagEnd = Math.min(b.length, 10 + tagSize);
      let pos = 10;
      if (ver >= 3 && (b[5] & 0x40) && pos + 4 <= tagEnd) {
        pos += ver === 4
          ? (((b[pos] & 0x7f) << 21) | ((b[pos + 1] & 0x7f) << 14) | ((b[pos + 2] & 0x7f) << 7) | (b[pos + 3] & 0x7f))
          : ((((b[pos] << 24) | (b[pos + 1] << 16) | (b[pos + 2] << 8) | b[pos + 3]) >>> 0) + 4);
      }
      const readStr = (arr, s, len) => { let out = ''; for (let i = 0; i < len && s + i < arr.length; i++) out += String.fromCharCode(arr[s + i]); return out; };
      while (pos + (ver === 2 ? 6 : 10) < tagEnd && b[pos] !== 0) {
        const hdrLen = ver === 2 ? 6 : 10;
        const frameId = readStr(b, pos, ver === 2 ? 3 : 4);
        const frameSize = ver === 2
          ? ((b[pos + 3] << 16) | (b[pos + 4] << 8) | b[pos + 5])
          : (ver === 4 ? (((b[pos + 4] & 0x7f) << 21) | ((b[pos + 5] & 0x7f) << 14) | ((b[pos + 6] & 0x7f) << 7) | (b[pos + 7] & 0x7f))
            : (((b[pos + 4] << 24) | (b[pos + 5] << 16) | (b[pos + 6] << 8) | b[pos + 7]) >>> 0));
        if (!frameSize || pos + hdrLen + frameSize > b.length + 1) break;
        const dataStart = pos + hdrLen, dataEnd = Math.min(b.length, dataStart + frameSize);
        if (frameId === 'APIC' || frameId === 'PIC') {
          let p = dataStart, enc = b[p++], mime = 'image/jpeg';
          if (frameId === 'PIC') { if (readStr(b, p, 3).toUpperCase() === 'PNG') mime = 'image/png'; p += 3; }
          else {
            let mEnd = p; while (mEnd < dataEnd && b[mEnd] !== 0) mEnd++;
            const mStr = readStr(b, p, mEnd - p).toLowerCase();
            if (mStr.includes('png')) mime = 'image/png'; else if (mStr.includes('webp')) mime = 'image/webp';
            p = mEnd + 1;
          }
          p++; // picture type
          if (enc === 1 || enc === 2) { while (p + 1 < dataEnd && !(b[p] === 0 && b[p + 1] === 0)) p += 2; p += 2; }
          else { while (p < dataEnd && b[p] !== 0) p++; p += 1; }
          if (p < dataEnd) {
            const imgBytes = b.slice(p, dataEnd);
            if (imgBytes.length > 64) {
              if (imgBytes[0] === 0x89 && imgBytes[1] === 0x50) mime = 'image/png';
              else if (imgBytes[0] === 0xff && imgBytes[1] === 0xd8) mime = 'image/jpeg';
              return new Blob([imgBytes], { type: mime });
            }
          }
        }
        pos = dataStart + frameSize;
      }
    } catch (_) {}
    return null;
  }

  function resizeImageToCoverBlob(blobOrFile, size, quality) {
    const targetSize = size || 240, q = quality || 0.82;
    return new Promise((resolve, reject) => {
      const objUrl = URL.createObjectURL(blobOrFile), img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        try {
          const c = document.createElement('canvas'); c.width = targetSize; c.height = targetSize;
          const ctx = c.getContext('2d'); ctx.fillStyle = '#0b0e12'; ctx.fillRect(0, 0, targetSize, targetSize);
          const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, side = Math.min(iw, ih);
          ctx.drawImage(img, Math.max(0, Math.floor((iw - side) / 2)), Math.max(0, Math.floor((ih - side) / 2)), side, side, 0, 0, targetSize, targetSize);
          const dataUrl = c.toDataURL('image/jpeg', q);
          c.toBlob(blob => blob ? resolve({ blob, dataUrl }) : reject(new Error('Encode failed')), 'image/jpeg', q);
        } catch (e) { reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(objUrl); reject(new Error('Invalid image')); };
      img.src = objUrl;
    });
  }

  async function saveFolderCoversMap() {
    configData.folder_covers = Object.assign({}, folderCoverUrlMap);
    await apiSave('/config?noreboot=1', { folder_covers: folderCoverUrlMap }, { silent: true });
  }

  async function uploadCoverBlobToFolder(folder, blob, dataUrl) {
    const f = folder || '/';
    if (f !== loadedFolder) { try { await fetch(apiUrl('/folder?f=' + encodeURIComponent(f))); } catch (_) {} }
    const r = await uploadSingleFileXHR(new File([blob], 'cover.jpg', { type: 'image/jpeg' }), () => {});
    if (!r.ok) throw new Error('Upload failed (' + r.status + ')');
    folderCoverLocalDataUrl[f] = dataUrl; delete folderCoverUrlMap[f]; delete folderCoverMissing[f];
    folderCoverRev[f] = Date.now(); refreshAllCoverSlots();
    return Math.max(1, Math.round(blob.size / 1024));
  }

  async function handleFolderCoverPickImpl(files) {
    const file = files && files[0];
    if ($('folder-cover-in')) $('folder-cover-in').value = '';
    if (!file) return;
    try {
      showToast('Resizing and saving cover art...');
      const { blob, dataUrl } = await resizeImageToCoverBlob(file, 240);
      const kb = await uploadCoverBlobToFolder(loadedFolder || '/', blob, dataUrl);
      showToast('Folder cover saved (' + kb + ' KB).');
      await updateLibrary();
    } catch (_) { showToast('Could not upload folder cover. Check connection or storage.', true); }
  }

  async function removeFolderCoverImpl(targetFolder) {
    const folder = targetFolder || loadedFolder || '/';
    const clearLocal = async () => {
      delete folderCoverLocalDataUrl[folder];
      if (folderCoverUrlMap[folder]) { delete folderCoverUrlMap[folder]; await saveFolderCoversMap(); }
      folderCoverMissing[folder] = true; folderCoverRev[folder] = Date.now();
      refreshAllCoverSlots();
    };
    try {
      if (folder !== loadedFolder) { try { await fetch(apiUrl('/folder?f=' + encodeURIComponent(folder))); } catch (_) {} }
      const r = await fetch(apiUrl('/delete?f=cover.jpg'));
      if (r.ok || r.status === 404 || folderCoverUrlMap[folder]) { await clearLocal(); showToast('Folder cover reset to auto cover.'); await updateLibrary(); }
      else showToast('Could not remove folder cover.', true);
    } catch (_) { await clearLocal(); showToast('Cover reset to auto cover.'); }
  }

  function showCoverEditorModal(target) {
    if (!target) return;
    mountCoverEditorModal();
    coverEditorCtx = target; coverEditorPendingBlob = null; coverEditorRemoved = false;
    if ($('cov-ed-file')) $('cov-ed-file').value = '';
    let currentUrl = '', autoUrl = '', noteText = '', urlInVal = '';
    if (target.kind === 'folder') {
      const f = target.folder || '/', lbl = target.title || folderDisplayName(f);
      currentUrl = getFolderCoverUrl(f); autoUrl = generateTitleCoverDataUrl(lbl, 'music', f === '/' ? 'Main Library' : 'Folder');
      noteText = 'Uploaded images are resized to 240×240 and saved directly in this folder (also shown on screen-equipped players).';
      urlInVal = folderCoverUrlMap[f] || '';
    } else if (target.kind === 'audiobook') {
      const b = audiobooks.find(x => x.id === target.id), lbl = (b && b.title) || target.title || 'Audio Book';
      currentUrl = b ? getBookCoverUrl(b) : ''; autoUrl = generateTitleCoverDataUrl(lbl, 'audiobook', b && b.author ? b.author : '');
      noteText = (b && b.source === 'folder') ? 'Saves to this audio book folder and syncs to any built-in screen.' : 'Upload an image or paste a cover link to save with this audio book.';
      urlInVal = (b && isHttpUrl(b.coverUrl)) ? b.coverUrl : '';
    } else if (target.kind === 'playlist') {
      const pl = playlists.find(x => x.id === target.id), lbl = (pl && pl.name) || target.title || 'Playlist';
      currentUrl = pl ? getPlaylistCoverUrl(pl) : ''; autoUrl = generateTitleCoverDataUrl(lbl, 'playlist', pl ? (pl.items.length + ' tracks') : '');
      noteText = 'Saved directly with your playlist on the player.'; urlInVal = (pl && isHttpUrl(pl.coverUrl)) ? pl.coverUrl : '';
    } else if (target.kind === 'radio') {
      const st = radioStations.find(x => x.id === target.id), lbl = (st && st.name) || target.title || 'Radio Station';
      currentUrl = st ? getStationCoverUrl(st) : ''; autoUrl = generateTitleCoverDataUrl(lbl, 'radio', st ? (st.category || 'Live Radio') : 'Live Radio');
      noteText = 'Shown in Radio, the Play screen, and phone lock-screen controls.'; urlInVal = (st && isHttpUrl(st.coverUrl)) ? st.coverUrl : '';
    } else if (target.kind === 'podcast') {
      const p = podcasts.find(x => x.id === target.id), lbl = (p && p.title) || target.title || 'Podcast';
      currentUrl = (p && p.artwork) || ''; autoUrl = generateTitleCoverDataUrl(lbl, 'podcast', '');
      noteText = 'Override or replace the podcast show artwork.'; urlInVal = (p && isHttpUrl(p.artwork)) ? p.artwork : '';
    }
    coverEditorCtx.autoUrl = autoUrl;
    if ($('cov-ed-url')) $('cov-ed-url').value = urlInVal;
    if ($('cov-ed-note')) $('cov-ed-note').textContent = noteText;
    applyCoverSlot($('cov-ed-preview-img'), $('cov-ed-preview-fb'), currentUrl, target.kind === 'folder' ? (target.folder || '/') : '', null, autoUrl);
    openSubPage('cover-editor-modal');
  }

  function closeCoverEditor() { coverEditorCtx = null; coverEditorPendingBlob = null; coverEditorRemoved = false; closeSubPage(); }

  async function handleCoverEditorFilePick(files) {
    const file = files && files[0];
    if ($('cov-ed-file')) $('cov-ed-file').value = '';
    if (!file || !coverEditorCtx) return;
    try {
      const b = coverEditorCtx.kind === 'audiobook' ? audiobooks.find(x => x.id === coverEditorCtx.id) : null;
      const isFol = coverEditorCtx.kind === 'folder' || (b && b.source === 'folder');
      const resized = await resizeImageToCoverBlob(file, isFol ? 240 : 128, isFol ? 0.82 : 0.72);
      coverEditorPendingBlob = resized; coverEditorRemoved = false;
      if ($('cov-ed-url')) $('cov-ed-url').value = '';
      applyCoverSlot($('cov-ed-preview-img'), $('cov-ed-preview-fb'), resized.dataUrl, '', null, coverEditorCtx.autoUrl);
      if ($('cov-ed-note')) $('cov-ed-note').textContent = 'Image file selected (' + Math.round(resized.blob.size / 1024) + ' KB). Tap Save to apply.';
    } catch (_) { showToast('Could not read that image file.', true); }
  }

  function onCoverEditorUrlInput(val) {
    if (!coverEditorCtx) return;
    const u = (val || '').trim();
    coverEditorPendingBlob = null; coverEditorRemoved = false;
    if (isHttpUrl(u)) {
      if ($('cov-ed-note')) $('cov-ed-note').textContent = 'Loading image preview from link…';
      applyCoverSlot($('cov-ed-preview-img'), $('cov-ed-preview-fb'), u, '', ok => {
        if ($('cov-ed-note')) $('cov-ed-note').textContent = ok ? 'Image loaded successfully. Tap Save to apply.' : 'Could not load image from link. Showing auto cover.';
      }, coverEditorCtx.autoUrl);
    } else if (!u) {
      if ($('cov-ed-note')) $('cov-ed-note').textContent = 'Showing auto cover preview. Paste a link or upload an image.';
      applyCoverSlot($('cov-ed-preview-img'), $('cov-ed-preview-fb'), coverEditorCtx.autoUrl, '', null, coverEditorCtx.autoUrl);
    }
  }

  function resetCoverEditorToAuto() {
    if (!coverEditorCtx) return;
    coverEditorPendingBlob = null; coverEditorRemoved = true;
    if ($('cov-ed-url')) $('cov-ed-url').value = '';
    applyCoverSlot($('cov-ed-preview-img'), $('cov-ed-preview-fb'), coverEditorCtx.autoUrl, '', null, coverEditorCtx.autoUrl);
    if ($('cov-ed-note')) $('cov-ed-note').textContent = 'Preview set to auto cover. Tap Save to apply.';
    showToast('Preview set to auto cover. Tap Save to apply.');
  }

  async function saveCoverEditor() {
    if (!coverEditorCtx) return;
    const t = coverEditorCtx, urlVal = ($('cov-ed-url') ? $('cov-ed-url').value : '').trim(), saveBtn = $('cov-ed-save-btn');
    const isReset = coverEditorRemoved || (!coverEditorPendingBlob && !urlVal);
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }
    const applySimple = async (item, field, clearEmpty, saveFn, label) => {
      if (!item) return closeCoverEditor();
      if (isReset) { if (clearEmpty) item[field] = ''; else delete item[field]; }
      else if (coverEditorPendingBlob) item[field] = coverEditorPendingBlob.dataUrl;
      else { if (!isHttpUrl(urlVal)) return showToast('Enter an image URL starting with http:// or https://', true); item[field] = urlVal; }
      if (saveFn) await saveFn();
      refreshAllCoverSlots();
      showToast(coverEditorRemoved ? (label + ' cover reset.') : (label + ' cover saved.'));
      closeCoverEditor();
    };
    try {
      if (t.kind === 'folder') {
        const f = t.folder || '/';
        if (isReset) { await removeFolderCoverImpl(f); return closeCoverEditor(); }
        if (coverEditorPendingBlob) {
          try { const kb = await uploadCoverBlobToFolder(f, coverEditorPendingBlob.blob, coverEditorPendingBlob.dataUrl); showToast('Folder cover saved (' + kb + ' KB).'); await updateLibrary(); }
          catch (_) { folderCoverLocalDataUrl[f] = coverEditorPendingBlob.dataUrl; delete folderCoverMissing[f]; refreshAllCoverSlots(); showToast('Cover applied in app preview (player offline).'); }
          return closeCoverEditor();
        }
        if (!isHttpUrl(urlVal)) return showToast('Enter an image URL starting with http:// or https://', true);
        let uploaded = false;
        try { const resp = await fetch(urlVal); if (resp.ok) { const rs = await resizeImageToCoverBlob(await resp.blob(), 240, 0.82); await uploadCoverBlobToFolder(f, rs.blob, rs.dataUrl); uploaded = true; } } catch (_) {}
        if (!uploaded) { delete folderCoverLocalDataUrl[f]; delete folderCoverMissing[f]; folderCoverUrlMap[f] = urlVal; await saveFolderCoversMap(); refreshAllCoverSlots(); }
        showToast('Folder cover saved.'); return closeCoverEditor();
      }
      if (t.kind === 'audiobook') {
        const b = audiobooks.find(x => x.id === t.id);
        if (!b) return closeCoverEditor();
        if (isReset) { delete b.coverUrl; if (b.source === 'folder') await removeFolderCoverImpl(b.folder || '/'); }
        else if (coverEditorPendingBlob) {
          if (b.source === 'folder') {
            try { await uploadCoverBlobToFolder(b.folder || '/', coverEditorPendingBlob.blob, coverEditorPendingBlob.dataUrl); delete b.coverUrl; }
            catch (_) { folderCoverLocalDataUrl[b.folder || '/'] = coverEditorPendingBlob.dataUrl; delete folderCoverMissing[b.folder || '/']; }
          } else b.coverUrl = coverEditorPendingBlob.dataUrl;
        } else { if (!isHttpUrl(urlVal)) return showToast('Enter an image URL starting with http:// or https://', true); b.coverUrl = urlVal; }
        if (window.saveAudiobooks) await window.saveAudiobooks();
        refreshAllCoverSlots(); showToast(isReset ? 'Book cover reset to auto cover.' : 'Audio book cover saved.'); return closeCoverEditor();
      }
      if (t.kind === 'playlist') return await applySimple(playlists.find(x => x.id === t.id), 'coverUrl', false, window.savePlaylists, 'Playlist');
      if (t.kind === 'radio') return await applySimple(radioStations.find(x => x.id === t.id), 'coverUrl', false, window.saveFeeds, 'Station');
      if (t.kind === 'podcast') return await applySimple(podcasts.find(x => x.id === t.id), 'artwork', true, window.saveFeeds, 'Podcast');
    } finally { if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save'; } }
  }

  Object.assign(window, {
    mountCoverEditorModal, extractMp3CoverBlob, resizeImageToCoverBlob,
    saveFolderCoversMap, uploadCoverBlobToFolder,
    handleFolderCoverPickImpl, removeFolderCoverImpl,
    showCoverEditorModal, closeCoverEditor, handleCoverEditorFilePick,
    onCoverEditorUrlInput, resetCoverEditorToAuto, saveCoverEditor
  });
})();
