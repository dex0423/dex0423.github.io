(() => {
  'use strict';

  const STORAGE_KEY = 'planet-memo-notes-v1';
  const COLORS = [
    { id: 'violet', label: '紫色', swatch: 'radial-gradient(circle at 28% 25%,#eee0ff,#8e81cf 65%,#4d4c91)' },
    { id: 'blue', label: '蓝色', swatch: 'radial-gradient(circle at 28% 25%,#d4f3ff,#71b9d9 65%,#346b9c)' },
    { id: 'mint', label: '青色', swatch: 'radial-gradient(circle at 28% 25%,#e1fff2,#75c7b9 65%,#2d8e92)' },
    { id: 'peach', label: '珊瑚色', swatch: 'radial-gradient(circle at 28% 25%,#ffe9d9,#edae9d 65%,#ae6580)' },
    { id: 'gold', label: '金色', swatch: 'radial-gradient(circle at 28% 25%,#fff4d7,#dbbe7e 65%,#a27866)' },
    { id: 'rose', label: '粉色', swatch: 'radial-gradient(circle at 28% 25%,#ffe6f4,#dfa0c5 65%,#965f9c)' }
  ];

  const $ = id => document.getElementById(id);
  const els = {
    field: $('universeField'), layer: $('planetLayer'), stars: $('starLayer'), scroll: $('universeScroll'),
    count: $('planetCount'), empty: $('emptyState'), backdrop: $('sheetBackdrop'), sheet: $('editorSheet'),
    title: $('sheetTitle'), input: $('noteInput'), charCount: $('charCount'), colors: $('colorOptions'),
    delete: $('deleteButton'), save: $('saveButton'), toast: $('toast')
  };

  const state = { notes: loadNotes(), editingId: null, selectedColor: 'violet', lastFocus: null, toastTimer: 0 };

  function loadNotes() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(note => note && typeof note.id === 'string' && typeof note.text === 'string')
        .map(note => ({ id: note.id, text: note.text.slice(0, 500), color: COLORS.some(c => c.id === note.color) ? note.color : 'violet', createdAt: note.createdAt || Date.now(), updatedAt: note.updatedAt || note.createdAt || Date.now(), x: Number.isFinite(note.x) ? note.x : null, y: Number.isFinite(note.y) ? note.y : null }));
    } catch { return []; }
  }

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.notes)); return true; }
    catch { showToast('保存失败，请检查浏览器存储空间'); return false; }
  }

  function hash(value) {
    let h = 2166136261;
    for (const char of String(value)) { h ^= char.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function seeded(seed) { let x = seed || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }

  function noteSize(note, width) {
    const length = [...note.text].length;
    const base = length < 16 ? 148 : length < 34 ? 169 : length < 75 ? 184 : 198;
    return Math.min(base, width - 46);
  }

  function displayDate(timestamp) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.valueOf())) return '';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}.${month}.${day}`;
  }

  function makePlanet(note) {
    const anchor = document.createElement('div');
    anchor.className = 'planet-anchor' + (note.text.length > 45 ? ' is-long' : '');
    anchor.dataset.id = note.id;
    anchor.dataset.color = note.color;
    anchor.style.setProperty('--drift-time', `${4.6 + (hash(note.id) % 32) / 10}s`);
    anchor.style.setProperty('--drift-delay', `${-(hash(note.id + 'd') % 60) / 10}s`);
    const orbit = document.createElement('div');
    orbit.className = 'planet-orbit';
    const button = document.createElement('button');
    button.className = 'planet';
    button.type = 'button';
    button.setAttribute('aria-label', `打开星球笔记：${note.text.slice(0, 80)}，创建于 ${displayDate(note.createdAt)}`);
    const text = document.createElement('span');
    text.className = 'planet-text';
    text.textContent = note.text;
    const date = document.createElement('span');
    date.className = 'planet-date';
    date.textContent = `创建于 ${displayDate(note.createdAt)}`;
    button.append(text);
    orbit.append(button, date);
    anchor.append(orbit);
    attachPlanetGesture(anchor, button, note);
    return anchor;
  }

  function intersects(a, b, gap = 20) {
    return a.x < b.x + b.s + gap && a.x + a.s + gap > b.x && a.y < b.y + b.s + gap && a.y + a.s + gap > b.y;
  }

  function layoutPlanets() {
    const width = els.field.clientWidth;
    if (!width || !state.notes.length) return;
    const boxes = [];
    const anchors = [...els.layer.children];
    const noteMap = new Map(state.notes.map(note => [note.id, note]));
    const manual = anchors.filter(anchor => noteMap.get(anchor.dataset.id)?.x != null);
    const automatic = anchors.filter(anchor => noteMap.get(anchor.dataset.id)?.x == null);

    for (const anchor of [...manual, ...automatic]) {
      const note = noteMap.get(anchor.dataset.id);
      if (!note) continue;
      const size = noteSize(note, width);
      const maxX = Math.max(18, width - size - 18);
      let x, y;
      if (note.x != null && note.y != null) {
        x = Math.max(18, Math.min(maxX, note.x * width));
        y = Math.max(24, note.y);
      } else {
        const rand = seeded(hash(note.id));
        let placed = false;
        for (let row = 0; row < 220 && !placed; row++) {
          const baseY = 27 + row * 29;
          for (let attempt = 0; attempt < 11; attempt++) {
            const candidate = { x: 18 + rand() * (maxX - 18), y: baseY + rand() * 12, s: size };
            if (boxes.every(box => !intersects(candidate, box))) {
              x = candidate.x; y = candidate.y; placed = true; break;
            }
          }
        }
        if (!placed) { x = 18 + rand() * (maxX - 18); y = Math.max(...boxes.map(box => box.y + box.s), 0) + 36; }
      }
      anchor.style.setProperty('--size', `${size}px`);
      anchor.style.left = `${x}px`;
      anchor.style.top = `${y}px`;
      boxes.push({ x, y, s: size });
    }
    const height = Math.max(els.scroll.clientHeight, ...boxes.map(box => box.y + box.s + 95));
    els.field.style.height = `${height}px`;
    drawStars(height, width);
  }

  function drawStars(height, width) {
    const count = Math.min(160, Math.max(42, Math.round(height * width / 5600)));
    if (els.stars.dataset.height === String(height) && els.stars.dataset.width === String(width)) return;
    els.stars.dataset.height = String(height);
    els.stars.dataset.width = String(width);
    els.stars.replaceChildren();
    const rand = seeded(981251);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const star = document.createElement('i');
      star.className = 'star' + (i % 13 === 0 ? ' big' : '');
      star.style.left = `${8 + rand() * (width - 16)}px`;
      star.style.top = `${rand() * height}px`;
      star.style.setProperty('--opacity', String(.28 + rand() * .63));
      star.style.setProperty('--duration', `${2 + rand() * 4}s`);
      star.style.setProperty('--delay', `${-rand() * 5}s`);
      fragment.append(star);
    }
    els.stars.append(fragment);
  }

  function render() {
    const notes = [...state.notes].sort((a, b) => b.createdAt - a.createdAt);
    els.layer.replaceChildren(...notes.map(makePlanet));
    els.empty.hidden = notes.length > 0;
    els.count.textContent = `${notes.length} 颗星球`;
    els.field.style.height = '';
    requestAnimationFrame(() => {
      if (notes.length) layoutPlanets();
      else drawStars(Math.max(els.scroll.clientHeight, 500), els.field.clientWidth);
    });
  }

  function attachPlanetGesture(anchor, button, note) {
    let gesture = null;
    const clear = () => {
      if (!gesture) return;
      clearTimeout(gesture.timer);
      anchor.classList.remove('dragging');
      gesture = null;
    };
    const begin = (x, y) => {
      gesture = { startX: x, startY: y, x, y, dragging: false, cancelled: false, timer: 0 };
      gesture.timer = setTimeout(() => {
        if (gesture && !gesture.cancelled) {
          gesture.dragging = true;
          anchor.classList.add('dragging');
          if (navigator.vibrate) navigator.vibrate(12);
        }
      }, 340);
    };
    const move = (x, y, event) => {
      if (!gesture) return;
      const dx = x - gesture.startX, dy = y - gesture.startY;
      if (!gesture.dragging && Math.hypot(dx, dy) > 9) { gesture.cancelled = true; clearTimeout(gesture.timer); }
      if (!gesture.dragging) return;
      if (event?.cancelable) event.preventDefault();
      const fieldRect = els.field.getBoundingClientRect();
      const scrollRect = els.scroll.getBoundingClientRect();
      const size = anchor.offsetWidth;
      const left = Math.max(18, Math.min(els.field.clientWidth - size - 18, parseFloat(anchor.style.left) + x - gesture.x));
      const top = Math.max(24, Math.min(Math.max(els.field.offsetHeight - size - 20, 24), parseFloat(anchor.style.top) + y - gesture.y));
      anchor.style.left = `${left}px`;
      anchor.style.top = `${top}px`;
      gesture.x = x; gesture.y = y;
      if (y > scrollRect.bottom - 52) els.scroll.scrollTop += 8;
      if (y < scrollRect.top + 52) els.scroll.scrollTop -= 8;
      void fieldRect;
    };
    const finish = () => {
      if (!gesture) return false;
      const wasDragging = gesture.dragging;
      if (wasDragging) {
        note.x = parseFloat(anchor.style.left) / els.field.clientWidth;
        note.y = parseFloat(anchor.style.top);
        persist();
        showToast('星球已移到新位置');
      }
      clear();
      return wasDragging;
    };
    let suppressClick = false;
    const onMouseMove = event => { if (gesture) move(event.clientX, event.clientY, event); };
    const onMouseUp = () => {
      window.removeEventListener('pointermove', onMouseMove);
      window.removeEventListener('pointerup', onMouseUp);
      if (gesture) { suppressClick = finish(); if (suppressClick) setTimeout(() => { suppressClick = false; }, 350); }
    };
    anchor.addEventListener('touchstart', event => { if (event.touches.length === 1) begin(event.touches[0].clientX, event.touches[0].clientY); }, { passive: true });
    anchor.addEventListener('touchmove', event => { if (event.touches.length === 1) move(event.touches[0].clientX, event.touches[0].clientY, event); }, { passive: false });
    anchor.addEventListener('touchend', () => { suppressClick = finish(); if (suppressClick) setTimeout(() => { suppressClick = false; }, 350); });
    anchor.addEventListener('touchcancel', clear);
    anchor.addEventListener('contextmenu', event => event.preventDefault());
    anchor.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button === 0) {
        begin(event.clientX, event.clientY);
        window.addEventListener('pointermove', onMouseMove);
        window.addEventListener('pointerup', onMouseUp);
      }
    });
    button.addEventListener('click', event => { if (suppressClick) { event.preventDefault(); return; } openEditor(note.id); });
  }

  function renderColorOptions() {
    els.colors.replaceChildren(...COLORS.map(color => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'color-option' + (state.selectedColor === color.id ? ' selected' : '');
      option.style.setProperty('--swatch', color.swatch);
      option.setAttribute('aria-label', color.label);
      option.setAttribute('aria-pressed', String(state.selectedColor === color.id));
      option.addEventListener('click', () => { state.selectedColor = color.id; renderColorOptions(); });
      return option;
    }));
  }

  function openEditor(id = null) {
    const note = state.notes.find(item => item.id === id);
    state.editingId = note?.id || null;
    state.selectedColor = note?.color || COLORS[Math.floor(Math.random() * COLORS.length)].id;
    state.lastFocus = document.activeElement;
    els.input.value = note?.text || '';
    els.title.textContent = note ? '编辑这颗星球' : '点亮一颗星球';
    els.save.textContent = note ? '保存星球' : '让它漂浮起来';
    els.delete.hidden = !note;
    els.charCount.textContent = `${els.input.value.length} / 500`;
    renderColorOptions();
    els.backdrop.hidden = false;
    els.sheet.hidden = false;
    document.body.classList.add('editing');
    setTimeout(() => els.input.focus(), 100);
  }

  function closeEditor() {
    els.backdrop.hidden = true;
    els.sheet.hidden = true;
    document.body.classList.remove('editing');
    state.lastFocus?.focus?.();
  }

  function saveEditor() {
    const text = els.input.value.trim();
    if (!text) { els.input.focus(); showToast('先写下一点内容吧'); return; }
    const now = Date.now();
    if (state.editingId) {
      const note = state.notes.find(item => item.id === state.editingId);
      if (!note) return;
      note.text = text;
      note.color = state.selectedColor;
      note.updatedAt = now;
    } else {
      state.notes.push({ id: crypto.randomUUID ? crypto.randomUUID() : `${now}-${Math.random()}`, text, color: state.selectedColor, createdAt: now, updatedAt: now, x: null, y: null });
      els.scroll.scrollTop = 0;
    }
    if (!persist()) return;
    closeEditor();
    render();
    showToast(state.editingId ? '星球已更新' : '新星球已点亮');
  }

  function deleteEditor() {
    if (!state.editingId || !confirm('确定要删除这颗星球吗？')) return;
    state.notes = state.notes.filter(note => note.id !== state.editingId);
    if (!persist()) return;
    closeEditor();
    render();
    showToast('星球已删除');
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => els.toast.classList.remove('visible'), 2500);
  }

  function toggleBackupMenu(force) {
    const hidden = force === undefined ? !els.menu.hidden : !force;
    els.menu.hidden = hidden;
    $('backupButton').setAttribute('aria-expanded', String(!hidden));
  }

  async function exportBackup() {
    toggleBackupMenu(false);
    const payload = { app: '星球笔记', version: 1, exportedAt: new Date().toISOString(), notes: state.notes };
    const filename = `星球笔记备份-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([JSON.stringify(payload, null, 2)], filename, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: '星球笔记备份' });
        showToast('备份文件已分享');
        return;
      } catch (error) { if (error?.name === 'AbortError') return; }
    }
    const blob = file;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('备份文件已导出');
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('文件过大');
      const payload = JSON.parse(await file.text());
      if (payload?.app !== '星球笔记' || !Array.isArray(payload.notes)) throw new Error('备份格式不正确');
      const existing = new Set(state.notes.map(note => note.id));
      let added = 0;
      for (const note of payload.notes) {
        if (!note || typeof note.text !== 'string' || !note.text.trim()) continue;
        const id = typeof note.id === 'string' && note.id ? note.id : `${Date.now()}-${added}`;
        if (existing.has(id)) continue;
        state.notes.push({ id, text: note.text.slice(0, 500), color: COLORS.some(c => c.id === note.color) ? note.color : 'violet', createdAt: Number(note.createdAt) || Date.now(), updatedAt: Number(note.updatedAt) || Date.now(), x: Number.isFinite(note.x) ? note.x : null, y: Number.isFinite(note.y) ? note.y : null });
        existing.add(id);
        added++;
      }
      if (!persist()) return;
      render();
      showToast(added ? `已导入 ${added} 颗星球` : '备份中的星球已经在这里');
    } catch { showToast('无法读取这个备份文件'); }
    finally { $('importFile').value = ''; toggleBackupMenu(false); }
  }

  $('addButton').addEventListener('click', () => openEditor());
  $('emptyAddButton').addEventListener('click', () => openEditor());
  els.menu = $('backupMenu');
  $('backupButton').addEventListener('click', () => toggleBackupMenu());
  $('exportButton').addEventListener('click', exportBackup);
  $('importButton').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', event => importBackup(event.target.files?.[0]));
  document.addEventListener('click', event => { if (!els.menu.hidden && !els.menu.contains(event.target) && !$('backupButton').contains(event.target)) toggleBackupMenu(false); });
  $('closeButton').addEventListener('click', closeEditor);
  els.backdrop.addEventListener('click', closeEditor);
  els.save.addEventListener('click', saveEditor);
  els.delete.addEventListener('click', deleteEditor);
  els.input.addEventListener('input', () => { els.charCount.textContent = `${els.input.value.length} / 500`; });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { if (!els.sheet.hidden) closeEditor(); else toggleBackupMenu(false); } });
  window.addEventListener('resize', () => { if (state.notes.length) layoutPlanets(); else drawStars(Math.max(els.scroll.clientHeight, 500), els.field.clientWidth); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  render();
})();
