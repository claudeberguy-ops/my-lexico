'use strict';
const app = document.getElementById('app');
let DATA = null;
let ORIGINAL = null;      // data.json original (para restaurar)
let lang = null;          // 'en' | 'ja'
const LS_KEY = 'my-lexico-data-v4';
const APP_VERSION = '9.4.0';
const SCHEMA_VERSION = 2;
const Core = window.LexicoCore;
let textIndex = 0;
/* ---------- configurações e metadados (chaves separadas da base) ---------- */
const SETTINGS_KEY = 'my-lexico-settings-v1';
const META_KEY = 'my-lexico-meta-v1';
const SETTINGS = Object.assign(
  { theme: 'system', font: 'normal', reduceMotion: false, audioRate: 1, voice: '',
    voiceEn: '', voiceJa: '', audioProvider: 'system', reviewNew: 10, reviewLimit: 30,
    reminders: false, backupReminder: true, driveAuto: false, onboardingSeen: false },
  (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; } })());
const META = Object.assign(
  { lastBackupAt: null, lastExportAt: null, lastSharedAt: null, lastChangeAt: null,
    recentSearches: [], review: {}, studyDays: {}, progressHistory: {}, snapshot: null,
    snapshots: [], backupHistory: [], tombstones: [], reviewSession: null,
    activity: [], legacyStudyCounts: {}, historyMigrationDone: false, lastOpened: null,
    drive: { connected: false, account: '', lastUploadAt: null, lastDownloadAt: null,
      lastRevision: null, lastHash: null, state: 'manual' }, lastError: null },
  (() => { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; } })());
/* ElevenLabs: chave da própria pessoa, só neste aparelho. Fica fora de
   SETTINGS de propósito: backup/exportação/Drive nunca carregam a chave. */
const ELEVEN_KEY = 'my-lexico-elevenlabs-v1';
const elevenConfig = () => {
  try { return Object.assign({ apiKey: '', voiceId: '', model: 'eleven_multilingual_v2' },
    JSON.parse(localStorage.getItem(ELEVEN_KEY)) || {}); }
  catch { return { apiKey: '', voiceId: '', model: 'eleven_multilingual_v2' }; }
};
function saveElevenConfig(patch) {
  const next = { ...elevenConfig(), ...patch };
  try { localStorage.setItem(ELEVEN_KEY, JSON.stringify(next)); } catch { /* sem espaço */ }
  return next;
}
const elevenReady = () => { const c = elevenConfig(); return !!(c.apiKey && c.voiceId); };
let storageErrorShown = false;
function storageWrite(key, value) {
  try { localStorage.setItem(key, value); return true; }
  catch (error) {
    META.lastError = { at: new Date().toISOString(), message: 'Não consegui salvar neste aparelho. Pode faltar espaço.' };
    if (!storageErrorShown && document.body) {
      storageErrorShown = true;
      setTimeout(() => showToast('Não consegui salvar neste aparelho. Exporta um backup e libera espaço.'), 0);
    }
    return false;
  }
}
function saveSettings() {
  delete SETTINGS.elevenApiKey; delete SETTINGS.elevenlabsKey; delete SETTINGS.apiKey;
  if (!SETTINGS.voiceEn && SETTINGS.voice) SETTINGS.voiceEn = SETTINGS.voice;
  const ok = storageWrite(SETTINGS_KEY, JSON.stringify(SETTINGS));
  applySettings(); return ok;
}
function saveMeta() { return storageWrite(META_KEY, JSON.stringify(META)); }
function applySettings() {
  const dark = SETTINGS.theme === 'dark' ||
    (SETTINGS.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.font = SETTINGS.font;
  document.documentElement.classList.toggle('reduce-motion', !!SETTINGS.reduceMotion);
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#101613' : '#f7f5ef');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  if (SETTINGS.theme === 'system') applySettings();
});
applySettings();
function fullState() {
  return { data: DATA ? JSON.parse(JSON.stringify(DATA)) : null,
    settings: JSON.parse(JSON.stringify(SETTINGS)),
    meta: JSON.parse(JSON.stringify({ ...META, snapshot: null, snapshots: [] })) };
}
function snapshotBase(reason) {
  if (!DATA) return;
  const snapshot = { at: new Date().toISOString(), reason, state: fullState(),
    data: JSON.stringify(DATA) };
  META.snapshot = snapshot;
  META.snapshots = [snapshot, ...(META.snapshots || [])].slice(0, 3);
  saveMeta();
}
function restoreSnapshot() {
  const snapshot = META.snapshot;
  if (!snapshot) return false;
  try {
    const state = snapshot.state;
    const d = state?.data || JSON.parse(snapshot.data);
    if (!validData(d)) return false;
    DATA = ensureData(d);
    /* Restaurar snapshot é escolha deliberada: não apagar seed restaurado. */
    DATA.seedMigration = Core.SEED_MIGRATION;
    if (state?.settings) Object.assign(SETTINGS, state.settings);
    if (state?.meta) Object.assign(META, state.meta, { snapshot, snapshots: META.snapshots || [] });
    META.activity = activityList();
    META.historyMigrationDone = true;
    ensureTextVocab(); saveSettings(); saveMeta(); saveLocal(); textIndex = 0;
    return true;
  } catch { return false; }
}
const fmtDateTime = iso => iso
  ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : 'nunca';
const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let player = null;        // estado do player de áudio

/* ---------- histórico, status e dias estudados (só neste aparelho) ---------- */
const ACTIVITY_LABELS = {
  added: 'Adicionado', edited: 'Editado', learned: 'Aprendido',
  reviewed: 'Revisado', 'text-studied': 'Texto estudado', removed: 'Removido',
};
const fmtDate = value => {
  if (!value) return '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? ''
    : date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
const validIsoDate = value => !!value && !Number.isNaN(Date.parse(value));
function stampRecord(record, created = false) {
  if (!record || typeof record !== 'object') return record;
  const now = new Date().toISOString();
  if (created && !validIsoDate(record.createdAt)) record.createdAt = now;
  record.updatedAt = now;
  return record;
}
function activityList() {
  META.activity = Core ? Core.sanitizeActivity(META.activity) : [];
  return META.activity;
}
function recordActivity(type, options = {}) {
  const record = options.item || options.text || options.record || null;
  const at = options.at || new Date().toISOString();
  const event = {
    id: options.id || `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
    at,
    day: options.day || todayKey(new Date(at)),
    type,
    lang: options.lang || lang || '',
    categoryId: options.categoryId || options.cat?.id || (options.text ? 'texto-com-audio' : ''),
    itemId: options.itemId || record?.id || '',
    label: options.label || record?.term || record?.title || '',
    detail: options.detail || '',
    study: options.study ?? ['added', 'learned', 'reviewed', 'text-studied'].includes(type),
    migrated: !!options.migrated,
  };
  META.activity = [event, ...activityList().filter(item => item.id !== event.id)].slice(0, 5000);
  saveMeta();
  return event;
}
function recordLastOpened(lk, categoryId, record, kind = 'item') {
  if (!record?.id) return;
  const next = { lang: lk, categoryId, itemId: record.id, kind,
    label: record.term || record.title || '', at: new Date().toISOString() };
  if (META.lastOpened?.itemId === next.itemId &&
      META.lastOpened?.lang === next.lang &&
      META.lastOpened?.categoryId === next.categoryId) return;
  META.lastOpened = next;
  saveMeta();
}
function findRecordById(itemId) {
  if (!DATA || !itemId) return null;
  for (const lk of ['en', 'ja']) {
    const L = DATA.languages[lk];
    for (const cat of L.categories || []) {
      const item = (cat.items || []).find(entry => entry.id === itemId);
      if (item) return { kind: 'item', lang: lk, cat, categoryId: cat.id, record: item };
    }
    const textIndexFound = (L.texts || []).findIndex(entry => entry.id === itemId);
    if (textIndexFound >= 0)
      return { kind: 'text', lang: lk, categoryId: 'texto-com-audio',
        record: L.texts[textIndexFound], textIndex: textIndexFound };
  }
  return null;
}
function openRecordTarget(target) {
  const found = findRecordById(target?.itemId || target?.id);
  if (!found) return false;
  lang = found.lang;
  if (found.kind === 'text') {
    textIndex = found.textIndex;
    showText();
  } else {
    showCategory(found.cat, null, found.record.term);
  }
  return true;
}
function reviewMetaFor(lk, categoryId, record) {
  if (!record) return null;
  return META.review?.[record.id] ||
    META.review?.[`${lk}|${categoryId}|${String(record.term || '').toLowerCase()}`] || null;
}
function statusHtml(lk, categoryId, record, kind = 'item') {
  const review = kind === 'item' ? reviewMetaFor(lk, categoryId, record) : null;
  const state = kind === 'text'
    ? (record.studied ? 'Estudado' : 'Não estudado')
    : (record.learned ? 'Aprendida' : 'Palavra p/ aprender');
  const parts = [`<strong>${state}</strong>`];
  if (validIsoDate(record.createdAt)) parts.push(`criado em ${fmtDate(record.createdAt)}`);
  if (validIsoDate(record.updatedAt) && record.updatedAt !== record.createdAt)
    parts.push(`atualizado em ${fmtDate(record.updatedAt)}`);
  if (review?.last) parts.push(`última revisão em ${fmtDate(review.last)}`);
  if (review?.next) parts.push(`próximo retorno em ${fmtDate(review.next)}`);
  return `<p class="record-status" aria-label="Status">${parts.join(' · ')}</p>`;
}
function studyCounts() {
  return Core ? Core.studyCountsByDay(activityList(), META.legacyStudyCounts || {}) : {};
}
function studyStats() {
  return Core ? Core.heatmapStats(studyCounts()) :
    { totalDays: 0, currentStreak: 0, longestStreak: 0 };
}
function heatLevel(count) {
  if (!count) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  return 3;
}
function heatmapHtml(weeks = 26, selectedDay = '') {
  const counts = studyCounts();
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - start.getDay() - (weeks - 1) * 7);
  const cells = [];
  for (let offset = 0; offset < weeks * 7; offset++) {
    const date = new Date(start);
    date.setDate(start.getDate() + offset);
    const day = todayKey(date);
    const future = date > today;
    const count = future ? 0 : (counts[day] || 0);
    const label = future
      ? `${fmtDate(day)}: dia futuro`
      : `${fmtDate(day)}: ${count ? plural(count, 'registro de estudo', 'registros de estudo') : 'sem estudo registrado'}`;
    cells.push(`<button type="button" class="heat-cell level-${heatLevel(count)}${day === todayKey() ? ' is-today' : ''}${day === selectedDay ? ' is-selected' : ''}"
      data-heat-day="${day}" title="${esc(label)}" aria-label="${esc(label)}" ${future ? 'disabled' : ''}></button>`);
  }
  return `<div class="heatmap-scroll"><div class="heatmap" style="--weeks:${weeks}"
    role="group" aria-label="Calendário de dias estudados">${cells.join('')}</div></div>
    <p class="heat-legend"><span>menos</span><i class="level-0"></i><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><span>mais</span></p>`;
}
function bindHeatmap() {
  app.querySelectorAll('.heatmap-scroll').forEach(el => {
    requestAnimationFrame(() => { el.scrollLeft = el.scrollWidth; });
  });
  app.querySelectorAll('[data-heat-day]').forEach(button =>
    button.addEventListener('click', () => showHistory({ day: button.dataset.heatDay })));
}
function migrateHistoryOnce() {
  if (META.historyMigrationDone) {
    META.activity = activityList();
    return;
  }
  const existingActivity = activityList();
  if (existingActivity.length) {
    /* Backup novo já traz histórico: não somar studyDays de novo. */
    META.legacyStudyCounts = META.legacyStudyCounts || {};
  } else {
    const legacy = {};
    for (const [day, value] of Object.entries(META.studyDays || {}))
      legacy[day] = Math.max(legacy[day] || 0, Number(value) || 0);
    for (const [day, value] of Object.entries(META.progressHistory || {}))
      legacy[day] = Math.max(legacy[day] || 0, Number(value?.total) || 0);
    META.legacyStudyCounts = Object.fromEntries(
      Object.entries(legacy).filter(([day, value]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(day) && value > 0));
    const migrated = [];
    for (const [key, review] of Object.entries(META.review || {})) {
      if (!review?.last || !/^\d{4}-\d{2}-\d{2}$/.test(review.last)) continue;
      const found = findRecordById(key);
      const legacyParts = key.split('|');
      migrated.push({
        id: `migrated-review-${Core.hash(key)}-${review.last}`,
        at: null, day: review.last, type: 'reviewed',
        lang: found?.lang || (['en', 'ja'].includes(legacyParts[0]) ? legacyParts[0] : ''),
        categoryId: found?.categoryId || legacyParts[1] || '',
        itemId: found?.record?.id || '',
        label: found?.record?.term || legacyParts.slice(2).join('|') || 'Item revisado',
        detail: 'Registro anterior ao histórico detalhado',
        study: false, migrated: true,
      });
    }
    META.activity = Core.sanitizeActivity(migrated);
  }
  META.historyMigrationDone = true;
  saveMeta();
}
function migrateLegacySeedOnce() {
  if (!DATA || DATA.seedMigration === Core.SEED_MIGRATION) return null;
  const result = Core.removeLegacySeed(DATA);
  DATA = result.data;
  for (const removed of result.removed) {
    const tomb = { id: removed.id || '',
      key: `${removed.lang}|${removed.categoryId}|${fold(removed.label)}`,
      label: removed.label, lang: removed.lang, categoryId: removed.categoryId,
      at: new Date().toISOString(), seedMigration: true };
    META.tombstones = [tomb, ...(META.tombstones || [])
      .filter(item => item.id !== tomb.id && item.key !== tomb.key)].slice(0, 5000);
  }
  if (META.lastOpened && !findRecordById(META.lastOpened.itemId))
    META.lastOpened = null;
  saveMeta();
  return result;
}

const GOJUON = ['あ','か','さ','た','な','は','ま','や','ら','わ'];
const GOJUON_ROWS = {
  'あ':'あいうえおぁぃぅぇぉアイウエオァィゥェォ',
  'か':'かきくけこがぎぐげごカキクケコガギグゲゴ',
  'さ':'さしすせそざじずぜぞサシスセソザジズゼゾ',
  'た':'たちつてとだぢづでどっタチツテトダヂヅデドッ',
  'な':'なにぬねのナニヌネノ',
  'は':'はひふへほばびぶべぼぱぴぷぺぽハヒフヘホバビブベボパピプペポ',
  'ま':'まみむめもマミムメモ',
  'や':'やゆよゃゅょヤユヨャュョ',
  'ら':'らりるれろラリルレロ',
  'わ':'わをんゎワヲン'
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* busca sem acento/caixa: espirito acha espírito */
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const reducedMotion = () => SETTINGS.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
/* título em letras recortadas de jornal (só títulos): cada letra um recorte
   com fonte/fundo/rotação variados, legível; layout não muda */
/* v7.0.0: tipografia editorial limpa — sem letras de recorte */
function ransom(text, cls = '') {
  return `<span class="plain-title ${cls}">${esc(String(text ?? '').trim())}</span>`;
}
/* confirmação própria em papel pautado (sem confirm() nativo) + desfazer */
function trapModal(back, done) {
  const previousFocus = document.activeElement;
  const focusables = () => [...back.querySelectorAll('button,input,select,textarea,[tabindex]:not([tabindex="-1"])')]
    .filter(el => !el.disabled && !el.hidden);
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); done(null); return; }
    if (e.key !== 'Tab') return;
    const items = focusables(); if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey);
  return () => {
    document.removeEventListener('keydown', onKey);
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  };
}
function choiceDialog(html, choices) {
  return new Promise(resolve => {
    document.querySelector('.modal-back')?.remove();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal-paper" role="dialog" aria-modal="true" aria-label="Escolher ação">
      <div class="anki-preview-body">${html}</div>
      <div class="modal-actions modal-choices">${choices.map(c =>
        `<button data-choice="${esc(c.value)}" class="${c.primary ? 'modal-ok go' : 'modal-cancel'}">${esc(c.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(back);
    let release = () => {};
    const done = value => { window.__lastChoiceFull = !!back.querySelector('#import-full')?.checked; back.remove(); release(); resolve(value); };
    release = trapModal(back, done);
    back.addEventListener('click', e => { if (e.target === back) done(null); });
    back.querySelectorAll('[data-choice]').forEach(b =>
      b.addEventListener('click', () => done(b.dataset.choice)));
    back.querySelector('[data-choice]')?.focus();
  });
}
function confirmDialog(message, okLabel = 'Apagar') {
  return new Promise(resolve => {
    document.querySelector('.modal-back')?.remove();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal-paper" role="alertdialog" aria-modal="true" aria-label="Confirmar">
      <p>${esc(message)}</p>
      <div class="modal-actions"><button class="modal-cancel">Cancelar</button>
      <button class="modal-ok danger">${esc(okLabel)}</button></div></div>`;
    document.body.appendChild(back);
    let release = () => {};
    const done = v => { back.remove(); release(); resolve(v === null ? false : v); };
    release = trapModal(back, done);
    back.addEventListener('click', e => { if (e.target === back) done(false); });
    back.querySelector('.modal-cancel').addEventListener('click', () => done(false));
    back.querySelector('.modal-ok').addEventListener('click', () => done(true));
    back.querySelector('.modal-cancel').focus();
  });
}
function showToast(message, actionLabel = '', onAction = null) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(message)}</span>${actionLabel ? `<button class="toast-action">${esc(actionLabel)}</button>` : ''}<button class="toast-close" aria-label="Fechar">×</button>`;
  document.body.appendChild(el);
  const timer = setTimeout(() => el.remove(), 8000);
  el.querySelector('.toast-close').addEventListener('click', () => { clearTimeout(timer); el.remove(); });
  el.querySelector('.toast-action')?.addEventListener('click', () => { clearTimeout(timer); el.remove(); onAction?.(); });
}
/* apaga com confirmação própria e oferece desfazer (restaura a base) */
async function deleteWithUndo(message, applyDelete, rerender) {
  if (!await confirmDialog(message)) return false;
  snapshotBase('antes de apagar item');
  const snapshot = JSON.stringify(DATA);
  const beforeMeta = JSON.stringify(META.tombstones || []);
  const beforeLastOpened = META.lastOpened ? { ...META.lastOpened } : null;
  const deleted = applyDelete();
  const removedEvents = [];
  for (const entry of [].concat(deleted || [])) {
    if (!entry) continue;
    addTombstone(entry);
    const record = entry.item || entry.text || entry;
    removedEvents.push(recordActivity('removed', {
      lang: entry.lang || lang, categoryId: entry.categoryId || entry.cat?.id || '',
      record, detail: entry.text ? 'Texto removido' : 'Item removido', study: false,
    }).id);
    if (META.lastOpened?.itemId === record.id) META.lastOpened = null;
  }
  saveMeta(); saveLocal(); rerender();
  showToast('Apagado.', 'Desfazer', () => {
    DATA = JSON.parse(snapshot); META.tombstones = JSON.parse(beforeMeta);
    META.activity = activityList().filter(event => !removedEvents.includes(event.id));
    META.lastOpened = beforeLastOpened;
    saveMeta(); saveLocal(); rerender();
  });
  return true;
}
/* Esc fecha opções/painéis abertos */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const panel = document.getElementById('options-panel');
  if (panel && !panel.hidden) {
    panel.hidden = true;
    document.getElementById('options-btn')?.setAttribute('aria-expanded', 'false');
    document.getElementById('options-btn')?.focus();
  }
  document.querySelectorAll('.foot-pop:not([hidden])').forEach(x => x.hidden = true);
  document.querySelectorAll('.icon-btn[aria-expanded="true"]').forEach(x => {
    x.setAttribute('aria-expanded', 'false'); x.classList.remove('on');
  });
});

/* ---------- persistência (localStorage) ---------- */
function validData(d) { return Core ? Core.validData(d) : false; }
function validationErrors(d) { return Core ? Core.validateData(d) : ['Núcleo de dados não carregou.']; }
function ensureData(d) {
  if (!d) return d;
  d.schemaVersion = SCHEMA_VERSION;
  return Core ? Core.ensureIds(d) : d;
}
function tombstoneKeys() {
  return new Set((META.tombstones || []).flatMap(t => [t.id, t.key].filter(Boolean)));
}
function addTombstone(entry) {
  const item = entry.item || entry.text || entry;
  const lk = entry.lang || lang || '';
  const cat = entry.categoryId || entry.cat?.id || '';
  const label = item.term || item.title || '';
  if (!label && !item.id) return;
  const tomb = { id: item.id || '', key: `${lk}|${cat}|${fold(label)}`,
    label, lang: lk, categoryId: cat, at: new Date().toISOString() };
  META.tombstones = [tomb, ...(META.tombstones || [])
    .filter(t => t.id !== tomb.id && t.key !== tomb.key)].slice(0, 5000);
  saveMeta();
}
function isTombstoned(lk, catId, entry) {
  const keys = tombstoneKeys();
  return keys.has(entry.id) || keys.has(`${lk}|${catId}|${fold(entry.term || entry.title || '')}`);
}
function loadLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    if (raw.length > 20 * 1024 * 1024) return null;
    const d = JSON.parse(raw);
    return validData(d) ? ensureData(d) : null;
  } catch { return null; }
}
let _lastSavedHash = null;
function saveLocal() {
  if (!DATA) return false;
  ensureData(DATA);
  const raw = JSON.stringify(DATA);
  const ok = storageWrite(LS_KEY, raw);
  if (ok && _lastSavedHash !== null && raw !== _lastSavedHash) {
    META.lastChangeAt = new Date().toISOString(); saveMeta();
    maybeAutoDrive();
  }
  if (ok) _lastSavedHash = raw;
  return ok;
}
/* Mescla campos novos publicados sem ressuscitar exclusões do aparelho. */
function mergePublished(local, published) {
  const pub = ensureData(JSON.parse(JSON.stringify(published)));
  if (!local) {
    for (const lk of ['en', 'ja']) {
      const L = pub.languages[lk];
      for (const c of L.categories) c.items = (c.items || []).filter(i => !isTombstoned(lk, c.id, i));
      L.texts = (L.texts || []).filter(t => !isTombstoned(lk, 'texto-com-audio', t));
    }
    return pub;
  }
  const result = ensureData(local);
  for (const lk of ['en', 'ja']) {
    const L = result.languages[lk], P = pub.languages[lk];
    if (!L || !P) continue;
    for (const pc of P.categories) {
      let lc = L.categories.find(c => c.id === pc.id);
      if (!lc) { lc = JSON.parse(JSON.stringify(pc)); lc.items = []; L.categories.push(lc); }
      if (!Array.isArray(pc.items)) continue;
      lc.items = lc.items || [];
      for (const pi of pc.items) {
        if (isTombstoned(lk, pc.id, pi)) continue;
        const li = lc.items.find(i => i.id === pi.id) ||
          lc.items.find(i => i.term.toLowerCase() === pi.term.toLowerCase());
        if (!li) { lc.items.push(JSON.parse(JSON.stringify(pi))); continue; }
        for (const [k, v] of Object.entries(pi))
          if (li[k] === undefined || li[k] === '' ||
              (Array.isArray(li[k]) && !li[k].length && Array.isArray(v) && v.length))
            li[k] = JSON.parse(JSON.stringify(v));
      }
    }
    for (const pt of P.texts || []) {
      if (isTombstoned(lk, 'texto-com-audio', pt)) continue;
      const lt = (L.texts || []).find(t => t.id === pt.id) ||
        (L.texts || []).find(t => t.title === pt.title);
      if (!lt) (L.texts = L.texts || []).push(JSON.parse(JSON.stringify(pt)));
      else for (const [k, v] of Object.entries(pt))
        if (lt[k] === undefined) lt[k] = JSON.parse(JSON.stringify(v));
    }
  }
  return ensureData(result);
}
/* Vocabulário do texto com áudio tem que existir nas categorias:
   palavra nova de um texto que ainda não está em nenhuma categoria entra
   (palavras soltas no EN; hiragana/katakana/kanji/expressões no JP). */
const vocabKey = term => fold(String(term ?? '').trim()).replace(/\s+/g, ' ');
function findVocabAll(L, term) {
  const q = vocabKey(term);
  const hits = [];
  for (const c of L?.categories || []) for (const i of c.items || [])
    if (vocabKey(i.term) === q) hits.push({ cat: c, item: i });
  return hits;
}
function findVocab(L, term) {
  const hits = findVocabAll(L, term);
  return hits.find(hit => hit.item.meaning?.trim() &&
    hit.item.meaning.trim() !== '(significado a preencher)') || hits[0] || null;
}
function textVocabCategoryId(lk, word) {
  if (lk !== 'ja') return 'palavras-soltas';
  return /[\u30a0-\u30ff]/.test(word) ? 'katakana'
    : /[\u4e00-\u9fff]/.test(word)
      ? (word.length > 1 ? 'expressoes' : 'kanji')
      : (word.length > 4 ? 'expressoes' : 'hiragana');
}
function ensureTextVocab() {
  for (const lk of ['en', 'ja']) {
    const L = DATA?.languages?.[lk]; if (!L) continue;
    for (const t of L.texts || []) for (const w of t.newWords || []) {
      if (!w || findVocab(L, w)) continue;
      const catId = textVocabCategoryId(lk, w);
      const cat = L.categories.find(c => c.id === catId);
      if (cat && !isTombstoned(lk, catId, { term: w }))
        (cat.items = cat.items || []).push(
          { id: Core.stableId('item', lk, catId, w), term: w,
            meaning: '(significado a preencher)', sentence: '', anki: false,
            learned: false, favorite: false, tags: [], fromText: t.title });
    }
  }
}
/* já aprendeu? Se houver duplicados antigos, só conta como aprendida
   quando todos estão aprendidos; o botão corrige todos de uma vez. */
function isLearned(term) {
  const hits = findVocabAll(DATA.languages[lang], term);
  return hits.length > 0 && hits.every(hit => !!hit.item.learned);
}
/* download que funciona no navegador E no APK: no WebView o clique num
   link blob: não baixa nada (sem DownloadListener), então no app quem
   salva em Downloads é a ponte AndroidLexico.saveFile */
const nativeCallbacks = new Map();
let nativeSeq = 0;
window.__lexicoNativeResult = (id, ok, message = '') => {
  const pending = nativeCallbacks.get(Number(id));
  if (!pending) return;
  nativeCallbacks.delete(Number(id));
  pending({ ok: !!ok, message: String(message || '') });
};
function nativeCall(method, args = [], timeoutMs = 120000) {
  return new Promise(resolve => {
    const fn = window.AndroidLexico?.[method];
    if (!fn) { resolve({ ok: false, message: 'Ponte Android indisponível.' }); return; }
    const id = ++nativeSeq;
    nativeCallbacks.set(id, resolve);
    setTimeout(() => {
      if (nativeCallbacks.delete(id)) resolve({ ok: false, message: 'O Android não confirmou a ação.' });
    }, timeoutMs);
    try { fn.call(window.AndroidLexico, id, ...args); }
    catch { nativeCallbacks.delete(id); resolve({ ok: false, message: 'A ponte Android falhou.' }); }
  });
}
async function downloadText(name, content, mime) {
  if (window.AndroidLexico?.saveTextFileV9)
    return { ...(await nativeCall('saveTextFileV9', [name, content, mime])), where: 'android' };
  if (window.AndroidLexico?.saveTextFile) {
    window.AndroidLexico.saveTextFile(name, content, mime);
    return { ok: false, pending: true, where: 'android', message: 'Salvando em Downloads…' };
  }
  const blob = new Blob([content], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { ok: false, initiated: true, where: 'browser', message: 'Download iniciado.' };
}
const stampName = () => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};
const backupName = () => `my-lexico-backup-${stampName()}.json`;
async function sha256(text) {
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch { return `fnv-${Core.hash(text)}`; }
}
function deviceLabel() {
  if (window.AndroidLexico) return 'Android';
  return /Android/i.test(navigator.userAgent) ? 'Android web' :
    /iPhone|iPad/i.test(navigator.userAgent) ? 'iOS web' : 'Navegador';
}
async function buildBackupEnvelope() {
  ensureData(DATA);
  const payload = {
    format: 'my-lexico-backup', schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION, exportedAt: new Date().toISOString(),
    device: deviceLabel(), revision: Number(META.drive?.lastRevision || 0) + 1,
    data: JSON.parse(JSON.stringify(DATA)),
    settings: JSON.parse(JSON.stringify(SETTINGS)),
    meta: JSON.parse(JSON.stringify({ review: META.review, studyDays: META.studyDays,
      progressHistory: META.progressHistory, recentSearches: META.recentSearches,
      tombstones: META.tombstones, backupHistory: META.backupHistory,
      activity: activityList(), legacyStudyCounts: META.legacyStudyCounts || {},
      historyMigrationDone: true, lastOpened: META.lastOpened || null }))
  };
  payload.checksum = await sha256(JSON.stringify({ ...payload, checksum: undefined }));
  return payload;
}
async function backupContent() {
  return JSON.stringify(await buildBackupEnvelope(), null, 2) + '\n';
}
function recordBackup(kind, confirmed = true) {
  const at = new Date().toISOString();
  if (confirmed) META.lastBackupAt = at;
  META.lastExportAt = at;
  META.backupHistory = [{ at, kind, confirmed }, ...(META.backupHistory || [])].slice(0, 20);
  saveMeta();
}
function markBackup() { recordBackup('backup', true); }
async function exportData(msg) {
  const name = backupName();
  if (msg) msg.textContent = 'Preparando backup completo…';
  const result = await downloadText(name, await backupContent(), 'application/json');
  if (result.ok) {
    recordBackup('celular', true);
    const text = `${name} salvo em Downloads.`;
    if (msg) msg.textContent = text; showToast(text);
  } else if (result.initiated) {
    recordBackup('download', false);
    const text = `${name}: download iniciado. Confirma na pasta de downloads antes de confiar nele.`;
    if (msg) msg.textContent = text; showToast(text);
  } else {
    const text = result.message || 'Não consegui salvar o backup.';
    if (msg) msg.textContent = text; showToast(text);
  }
  return name;
}
async function shareFile(name, content, mime, msg) {
  if (window.AndroidLexico?.shareFileV9) {
    if (msg) msg.textContent = 'Abrindo o compartilhamento do Android…';
    const result = await nativeCall('shareFileV9', [name, content, mime]);
    if (result.ok) {
      META.lastSharedAt = new Date().toISOString(); saveMeta();
      if (msg) msg.textContent = 'Arquivo enviado para compartilhamento. Isso não confirma onde ele foi guardado.';
      return 'android-shared';
    }
    if (msg) msg.textContent = result.message || 'Compartilhamento cancelado.';
    return 'cancelled';
  }
  try {
    const file = new File([content], name, { type: mime });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      META.lastSharedAt = new Date().toISOString(); saveMeta();
      if (msg) msg.textContent = 'Backup compartilhado. Isso não confirma onde ele foi guardado.';
      return 'web-share';
    }
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';
  }
  const result = await downloadText(name, content, mime);
  if (msg) msg.textContent = result.ok
    ? 'Compartilhamento não disponível aqui — arquivo salvo em Downloads.'
    : 'Compartilhamento não disponível aqui — download iniciado.';
  return result.ok ? 'download-confirmed' : 'download';
}
function notesMarkdown() {
  const out = [`# My Lexico — notas`, ``, `Exportado em ${fmtDateTime(new Date().toISOString())} · By Berg`, ``];
  for (const lk of ['en', 'ja']) {
    const L = DATA.languages[lk];
    out.push(`## ${lk === 'en' ? 'English' : '日本語 · Japonês'}`, ``);
    for (const c of L.categories) {
      if (c.type === 'texts') continue;
      out.push(`### ${c.title}`, ``);
      if (!(c.items || []).length) { out.push(`_Nada aqui ainda._`, ``); continue; }
      for (const i of [...c.items].sort((a, b) => a.term.localeCompare(b.term))) {
        out.push(`- **${i.term}**${i.reading ? ` (${i.reading})` : ''}${i.type ? ` — ${i.type}` : ''}${i.pronunciation ? ` ${i.pronunciation}` : ''}`);
        if (i.definition) out.push(`  - Definição: ${i.definition}`);
        if (i.meaning) out.push(`  - Significado: ${i.meaning}`);
        if (i.sentence) out.push(`  - Exemplo: ${i.sentence}${i.sentenceTranslation || i.sentenceMeaning ? ` — ${i.sentenceTranslation || i.sentenceMeaning}` : ''}`);
        if (i.collocations?.length) out.push(`  - Collocations: ${i.collocations.join('; ')}`);
        if (i.chunks?.length) out.push(`  - Chunks: ${i.chunks.join('; ')}`);
        out.push(`  - Anki: ${i.anki ? 'sim' : 'não'} · Aprendido: ${i.learned ? 'sim' : 'não'}`);
      }
      out.push(``);
    }
    out.push(`### Texto com áudio`, ``);
    if (!(L.texts || []).length) out.push(`_Nenhum texto ainda._`, ``);
    for (const t of L.texts || []) {
      out.push(`#### ${t.title}`, ``, t.text, ``);
      if (t.newWords?.length) out.push(`Palavras novas: ${t.newWords.join(', ')}`, ``);
    }
  }
  return out.join('\n');
}
async function exportNotes(msg, share = false) {
  const name = `my-lexico-notas-${stampName()}.md`;
  const content = notesMarkdown();
  if (share) return shareFile(name, content, 'text/markdown', msg);
  const result = await downloadText(name, content, 'text/markdown');
  META.lastExportAt = new Date().toISOString(); saveMeta();
  const text = result.ok ? `${name} salvo em Downloads.`
    : result.initiated ? `${name}: download iniciado.` : (result.message || 'Não consegui exportar as notas.');
  if (msg) msg.textContent = text;
  showToast(text);
}
async function driveSaveManual(msg) {
  const name = backupName(), content = await backupContent();
  if (window.AndroidLexico?.saveDocumentV9) {
    if (msg) msg.textContent = 'Escolhe o Google Drive e a pasta no seletor do Android.';
    const result = await nativeCall('saveDocumentV9', [name, content, 'application/json']);
    if (result.ok) {
      recordBackup('drive-manual', true);
      if (msg) msg.textContent = 'Backup salvo no destino escolhido.';
      showToast('Backup salvo no destino escolhido.');
    } else if (msg) msg.textContent = result.message || 'Salvar no Drive foi cancelado.';
    return result;
  }
  const how = await shareFile(name, content, 'application/json', msg);
  if (msg && how !== 'cancelled')
    msg.textContent = 'No navegador, compartilha/baixa o backup e envia ele pro teu Google Drive manualmente.';
  return { ok: false, how };
}
function driveRestoreManual(msg, rerender) {
  try {
    if (window.AndroidLexico?.openBackupFile) {
      window.__lexicoImportBackup = text => {
        if (!text) { if (msg) msg.textContent = 'Nenhum arquivo escolhido.'; return; }
        importBackupText(text, err => { if (err && msg) msg.textContent = err; }, rerender);
      };
      window.AndroidLexico.openBackupFile();
      if (msg) msg.textContent = 'Escolhe o backup no seletor — pode ser do Google Drive.';
      return true;
    }
  } catch { /* usa o seletor de arquivo comum */ }
  return false;
}
async function exportAnki(msg) {
  if (!window.LexicoAnki) { if (msg) msg.textContent = 'Módulo do Anki não carregou. Recarrega a página.'; return; }
  const { text, count } = window.LexicoAnki.buildAnkiTsv(DATA);
  if (!count) { if (msg) msg.textContent = 'Ainda não tem item pra exportar pro Anki.'; return; }
  const result = await downloadText('my-lexico-anki.txt', text, 'text/plain');
  const done = result.ok
    ? `my-lexico-anki.txt salvo em Downloads (${count} cartões) — importa ele no Anki.`
    : `my-lexico-anki.txt: download iniciado (${count} cartões) — importa ele no Anki.`;
  if (msg) msg.textContent = done;
  showToast(done);
}
async function readFileText(file) {
  if (file.arrayBuffer) return new TextDecoder().decode(await file.arrayBuffer());
  return file.text();
}
function countItems(d) {
  let n = 0;
  for (const k of ['en', 'ja']) {
    for (const c of d.languages[k].categories) n += (c.items || []).length;
    n += (d.languages[k].texts || []).length;
  }
  return n;
}
function backupSummary(d) {
  const rows = [];
  for (const lk of ['en', 'ja']) {
    const L = d.languages[lk];
    const items = L.categories.reduce((a, c) => a + (c.items || []).length, 0);
    rows.push(`<li>${lk === 'en' ? 'English' : '日本語 · Japonês'}: <strong>${items}</strong> itens · <strong>${(L.texts || []).length}</strong> textos</li>`);
  }
  return rows.join('');
}
async function parseBackupText(txt) {
  if (String(txt).length > 25 * 1024 * 1024) throw new Error('Arquivo grande demais (máx. 25 MB).');
  const parsed = JSON.parse(String(txt).replace(/^\uFEFF/, ''));
  if (parsed?.format === 'my-lexico-backup') {
    if (!parsed.data) throw new Error('Backup sem dados.');
    if (parsed.checksum) {
      const expected = await sha256(JSON.stringify({ ...parsed, checksum: undefined }));
      if (expected !== parsed.checksum) throw new Error('Checksum do backup não confere. O arquivo pode estar corrompido.');
    }
    const errors = validationErrors(parsed.data);
    if (errors.length) throw new Error(errors.join(' '));
    return { envelope: parsed, data: ensureData(parsed.data), legacy: false };
  }
  const errors = validationErrors(parsed);
  if (errors.length) throw new Error(errors.join(' '));
  return { envelope: null, data: ensureData(parsed), legacy: true };
}
function mergeImportedActivity(envelope) {
  if (!envelope?.meta || typeof envelope.meta !== 'object') return;
  if (Array.isArray(envelope.meta.activity))
    META.activity = Core.sanitizeActivity([...envelope.meta.activity, ...activityList()]);
  if (envelope.meta.legacyStudyCounts &&
      typeof envelope.meta.legacyStudyCounts === 'object') {
    const merged = { ...(META.legacyStudyCounts || {}) };
    for (const [day, value] of Object.entries(envelope.meta.legacyStudyCounts))
      merged[day] = Math.max(Number(merged[day]) || 0, Number(value) || 0);
    META.legacyStudyCounts = merged;
  }
  META.historyMigrationDone = true;
}
function applyImportedMeta(envelope, full) {
  if (!full || !envelope) return;
  if (envelope.settings && typeof envelope.settings === 'object') {
    const incoming = { ...envelope.settings };
    delete incoming.elevenApiKey; delete incoming.elevenlabsKey; delete incoming.apiKey;
    Object.assign(SETTINGS, incoming);
  }
  if (envelope.meta && typeof envelope.meta === 'object') {
    for (const key of ['review', 'studyDays', 'progressHistory', 'recentSearches', 'tombstones', 'backupHistory'])
      if (envelope.meta[key] != null) META[key] = envelope.meta[key];
    /* União por ID: restaurar/mesclar não apaga histórico deste aparelho. */
    mergeImportedActivity(envelope);
    if (envelope.meta.lastOpened && typeof envelope.meta.lastOpened === 'object')
      META.lastOpened = envelope.meta.lastOpened;
  }
  saveSettings(); saveMeta();
}
async function importBackupText(txt, onDone, rerender) {
  try {
    const { envelope, data: incoming, legacy } = await parseBackupText(txt);
    const comparison = Core.compareData(DATA, incoming);
    const choice = await choiceDialog(
      `<p>Prévia do backup${legacy ? ' antigo' : ' completo'}: <strong>${countItems(incoming)}</strong> itens/textos.</p>
       <ul class="anki-preview">${backupSummary(incoming)}</ul>
       <p class="anki-preview-note">Comparando com este aparelho: ${comparison.added} novos,
       ${comparison.changed} diferentes/conflitos, ${comparison.identical} iguais e
       ${comparison.onlyLocal} só aqui. ${envelope
         ? 'Backup completo pode restaurar também configurações, revisão, progresso e histórico.'
         : 'Backup antigo contém só os dados; o histórico atual deste aparelho é mantido.'}
       Antes de importar, guardo um snapshot completo para desfazer.</p>
       <label class="f-check"><input type="checkbox" id="import-full" ${envelope ? 'checked' : 'disabled'}>
       <span>Restaurar também configurações, revisão e progresso</span></label>`,
      [
        { value: 'merge-local', label: 'Mesclar', primary: true },
        { value: 'merge-incoming', label: 'Mesclar usando backup nos conflitos' },
        { value: 'replace', label: 'Substituir tudo' },
        { value: 'cancel', label: 'Cancelar' }
      ]);
    if (!choice || choice === 'cancel') { onDone?.(null); return; }
    const full = !!window.__lastChoiceFull;
    snapshotBase('antes de importar backup');
    DATA = choice === 'replace' ? incoming
      : Core.mergeData(DATA, incoming, choice === 'merge-incoming' ? 'incoming' : 'local');
    ensureData(DATA);
    /* Importar é escolha da pessoa, inclusive backup antigo com seed:
       a migração automática não apaga essa restauração depois. */
    DATA.seedMigration = Core.SEED_MIGRATION;
    ensureTextVocab();
    applyImportedMeta(envelope, full);
    META.historyMigrationDone = true;
    recordActivity('edited', { label: 'Backup importado',
      detail: `${countItems(incoming)} itens/textos no arquivo`, study: false });
    saveLocal(); textIndex = 0;
    onDone?.(null); rerender?.();
    showToast('Backup importado.', 'Desfazer', () => {
      if (restoreSnapshot()) rerender?.();
    });
  } catch (error) {
    onDone?.(error?.message || 'Esse arquivo não é um backup válido do My Lexico.');
  }
}
async function importData(file, onDone, rerender) {
  if (file.size > 25 * 1024 * 1024) { onDone?.('Arquivo grande demais (máx. 25 MB).'); return; }
  try { await importBackupText(await readFileText(file), onDone, rerender); }
  catch { onDone?.('Não consegui ler esse arquivo.'); }
}
/* importar .apkg do Anki: lê no aparelho, mostra prévia por categoria,
   confirma, entra na base local marcado Está no Anki: Sim */
async function importAnki(file, msg, rerender) {
  if (!window.LexicoAnki) { if (msg) msg.textContent = 'Módulo do Anki não carregou. Recarrega a página.'; return; }
  if (file.size > 200 * 1024 * 1024) { if (msg) msg.textContent = 'Arquivo grande demais (máx. 200 MB).'; return; }
  if (msg) msg.textContent = 'Lendo o .apkg…';
  let parsed, plan;
  try {
    parsed = await window.LexicoAnki.parseApkg(await file.arrayBuffer());
    plan = window.LexicoAnki.planImport(DATA, parsed);
  } catch (e) {
    if (msg) msg.textContent = e.message || 'Não consegui ler esse .apkg.';
    return;
  }
  const catTitle = (lang, catId) =>
    DATA.languages[lang].categories.find(c => c.id === catId)?.title || catId;
  const lines = Object.entries(plan.counts)
    .map(([key, n]) => {
      const [lang, catId] = key.split('|');
      return `<li>${lang === 'en' ? 'Inglês' : 'Japonês'} · ${esc(catTitle(lang, catId))}: <strong>${n}</strong></li>`;
    }).join('');
  const ok = await previewDialog(
    `<p><strong>${parsed.totalNotes}</strong> cartões no .apkg (${esc(parsed.format)}).</p>
     ${plan.toAdd.length ? `<p>Entram no caderno:</p><ul class="anki-preview">${lines}</ul>`
       : '<p>Nenhum item novo — tudo já está no caderno.</p>'}
     ${plan.duplicates ? `<p>${plan.duplicates} já existiam/duplicados (ficam marcados “Está no Anki: Sim”).</p>` : ''}
     ${parsed.skipped ? `<p>${parsed.skipped} sem termo foram pulados.</p>` : ''}
     <p class="anki-preview-note">Mescla na tua base deste aparelho (não substitui o que já tem) e fica salvo só aqui. Dá pra desfazer logo depois.</p>`,
    plan.toAdd.length ? `Importar ${plan.toAdd.length}` : 'Marcar no Anki');
  if (!ok) { if (msg) msg.textContent = 'Importação do Anki cancelada.'; return; }
  snapshotBase('antes de importar do Anki');
  const snapshot = JSON.stringify(DATA);
  plan.toAdd.forEach(entry => stampRecord(entry.item, true));
  const added = window.LexicoAnki.applyImport(DATA, plan);
  ensureData(DATA);
  const importEvent = added ? recordActivity('added', {
    label: `${added} ${added === 1 ? 'item importado' : 'itens importados'} do Anki`,
    detail: 'Importação confirmada do arquivo .apkg', study: true,
  }) : null;
  saveLocal();
  if (msg) msg.textContent = `Anki importado: ${added} itens novos.`;
  rerender?.();
  showToast(`Anki importado: ${added} itens novos.`, 'Desfazer', () => {
    DATA = JSON.parse(snapshot);
    if (importEvent)
      META.activity = activityList().filter(event => event.id !== importEvent.id);
    saveMeta(); saveLocal(); rerender?.();
  });
}
function previewDialog(html, okLabel) {
  return new Promise(resolve => {
    document.querySelector('.modal-back')?.remove();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal-paper" role="alertdialog" aria-modal="true" aria-label="Prévia da importação">
      <div class="anki-preview-body">${html}</div>
      <div class="modal-actions"><button class="modal-cancel">Cancelar</button>
      <button class="modal-ok go">${esc(okLabel)}</button></div></div>`;
    document.body.appendChild(back);
    let release = () => {};
    const done = v => { back.remove(); release(); resolve(v === null ? false : v); };
    release = trapModal(back, done);
    back.addEventListener('click', e => { if (e.target === back) done(false); });
    back.querySelector('.modal-cancel').addEventListener('click', () => done(false));
    back.querySelector('.modal-ok').addEventListener('click', () => done(true));
    back.querySelector('.modal-ok').focus();
  });
}
const DEFAULT_SETTINGS = () => ({ theme: 'system', font: 'normal', reduceMotion: false,
  audioRate: 1, voice: '', voiceEn: '', voiceJa: '', audioProvider: 'system',
  reviewNew: 10, reviewLimit: 30, reminders: false, backupReminder: true,
  driveAuto: false, onboardingSeen: false });
const DEFAULT_META = () => ({ lastBackupAt: null, lastExportAt: null, lastSharedAt: null,
  lastChangeAt: null, recentSearches: [], review: {}, studyDays: {}, progressHistory: {},
  snapshot: null, snapshots: [], backupHistory: [], tombstones: [], reviewSession: null,
  activity: [], legacyStudyCounts: {}, historyMigrationDone: true, lastOpened: null,
  drive: { connected: false, account: '', lastUploadAt: null, lastDownloadAt: null,
    lastRevision: null, lastHash: null, state: 'manual', lastError: null }, lastError: null });
/* Zerar tudo: nenhum snapshot/arquivo residual do reset. Não apaga o
   arquivo remoto do Drive; só desconecta e limpa este aparelho. */
async function resetAllLocal() {
  stopAudio();
  try { await driveDisconnect(null); } catch { /* segue limpando local */ }
  driveAccessToken = null;
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && (key.startsWith('my-lexico-') || key.startsWith('my-lexico:'))) keys.push(key);
  }
  keys.forEach(key => localStorage.removeItem(key));
  Object.keys(SETTINGS).forEach(key => delete SETTINGS[key]);
  Object.assign(SETTINGS, DEFAULT_SETTINGS(), { onboardingSeen: true });
  Object.keys(META).forEach(key => delete META[key]);
  Object.assign(META, DEFAULT_META());
  DATA = ORIGINAL ? mergePublished(null, ORIGINAL) : DATA;
  delete DATA.seedMigration;
  DATA = Core.removeLegacySeed(DATA).data; /* cache antigo nunca ressuscita o exemplo */
  ensureTextVocab();
  textIndex = 0; lang = null;
  applySettings();
  _lastSavedHash = null;
  saveLocal(); /* só a base inicial; configurações/meta/snapshot não voltam */
}
function restoreData() {
  if (!ORIGINAL) return false;
  DATA = mergePublished(null, ORIGINAL);
  delete DATA.seedMigration;
  DATA = Core.removeLegacySeed(DATA).data; /* restaurar é sempre a base vazia atual */
  ensureTextVocab(); saveLocal();
  textIndex = 0;
  return true;
}
/* ---------- Google Drive direto (OAuth + Drive API, drive.file) ---------- */
const DRIVE_CONFIG = window.MY_LEXICO_DRIVE_CONFIG || {};
let driveAccessToken = null;
let driveTokenClient = null;
const driveConfigured = () => !!(window.AndroidLexico ? DRIVE_CONFIG.androidClientId : DRIVE_CONFIG.webClientId);
/* Erro do Google em linguagem acionável, com código seguro (sem token). */
function driveErrorInfo(error) {
  const raw = String(error?.message || error || '');
  const codeMatch = raw.match(/\b(redirect_uri_mismatch|invalid_client|invalid_grant|access_denied|invalid_request|unauthorized_client|popup_closed|popup_failed_to_open|origin_mismatch|idpiframe_initialization_failed)\b/i);
  const httpMatch = raw.match(/\b(400|401|403|404|429|5\d\d)\b/);
  const code = (codeMatch?.[1] || (httpMatch ? `HTTP ${httpMatch[1]}` : 'sem-código')).toLowerCase();
  const hints = {
    redirect_uri_mismatch: 'O endereço de retorno do login não bateu com o cadastrado no Google. Atualiza o app e tenta de novo; se repetir, o cadastro OAuth precisa de revisão.',
    invalid_client: 'O Google não reconheceu o cliente OAuth deste app. Atualiza o app; se repetir, o cadastro no Google Cloud precisa de revisão.',
    origin_mismatch: 'Este endereço do site não está autorizado no cadastro OAuth do Google.',
    access_denied: 'A autorização foi negada ou cancelada na tela do Google. Nada foi apagado; toca em Conectar para tentar de novo.',
    popup_closed: 'A janela oficial do Google foi fechada antes de terminar. Toca em Conectar para tentar de novo.',
    popup_failed_to_open: 'O navegador bloqueou a janela oficial do Google. Permite pop-ups deste site e tenta de novo.',
    invalid_grant: 'A autorização do Google expirou ou foi revogada. Toca em Conectar para autorizar de novo; nada foi apagado.',
    'http 401': 'A autorização do Google expirou. Toca em Conectar para autorizar de novo; nada foi apagado.',
    'http 403': 'O Google recusou o acesso (403). Confere se a conta certa está conectada e se a permissão do Drive foi aceita.',
    'http 429': 'O Google pediu para esperar um pouco (limite temporário). Tenta de novo em alguns minutos.',
  };
  const message = hints[code] || (raw && raw.length < 220 ? raw
    : 'Não consegui falar com o Google Drive. Confere a conexão e tenta de novo.');
  return { code, message: `${message} (código: ${code})` };
}
function driveFail(error, msg) {
  const info = driveErrorInfo(error);
  const needsReauth = /invalid_grant|access_denied|popup_closed|http 401/.test(info.code);
  driveState({ state: needsReauth ? 'reautorizar' : 'erro',
    connected: needsReauth ? false : META.drive?.connected,
    lastError: { at: new Date().toISOString(), code: info.code, message: info.message } });
  if (msg) msg.textContent = info.message;
  return info;
}
function driveState(patch = {}) {
  META.drive = { ...(META.drive || {}), ...patch };
  saveMeta(); return META.drive;
}
function loadGoogleIdentity() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true; script.defer = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Não consegui carregar o login oficial do Google.'));
    document.head.appendChild(script);
  });
}
async function driveConnectWeb() {
  if (!DRIVE_CONFIG.webClientId) throw new Error('A conexão direta aguarda a configuração Google.');
  await loadGoogleIdentity();
  return new Promise((resolve, reject) => {
    driveTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: DRIVE_CONFIG.webClientId,
      scope: DRIVE_CONFIG.scope || 'https://www.googleapis.com/auth/drive.file',
      callback: response => {
        if (response.error) return reject(new Error(
          `${response.error}${response.error_description ? `: ${response.error_description}` : ''}`));
        driveAccessToken = response.access_token;
        resolve(response);
      },
      error_callback: error => reject(new Error(
        `${error?.type || 'popup_closed'}${error?.message ? `: ${error.message}` : ''}`))
    });
    driveTokenClient.requestAccessToken({ prompt: META.drive?.connected ? '' : 'consent' });
  });
}
async function driveFetch(path, options = {}, retried = false) {
  if (!driveAccessToken) await driveConnectWeb();
  const response = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${driveAccessToken}`, ...(options.headers || {}) }
  });
  if (response.status === 401 && !retried) {
    driveAccessToken = null;
    driveState({ state: 'reautorizar' });
    await driveConnectWeb();
    return driveFetch(path, options, true);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    let detail = '';
    try { detail = JSON.parse(body)?.error?.message || ''; } catch { /* corpo não-JSON */ }
    throw new Error(`HTTP ${response.status}${detail ? `: ${detail.slice(0, 160)}` : ''}`);
  }
  return response;
}
async function driveFolderId() {
  const name = DRIVE_CONFIG.folderName || 'My Lexico';
  const query = encodeURIComponent(
    `name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const list = await (await driveFetch(`files?q=${query}&fields=files(id,name)&spaces=drive`)).json();
  if (list.files?.[0]?.id) return list.files[0].id;
  const created = await (await driveFetch('files?fields=id,name', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' })
  })).json();
  return created.id;
}
async function driveBackupFile() {
  const folder = await driveFolderId();
  const name = DRIVE_CONFIG.backupFileName || 'my-lexico-backup.json';
  const query = encodeURIComponent(`name='${name}' and '${folder}' in parents and trashed=false`);
  const list = await (await driveFetch(
    `files?q=${query}&fields=files(id,name,modifiedTime,size)&spaces=drive`)).json();
  return { folder, file: list.files?.[0] || null, name };
}
async function driveAccountName() {
  try {
    const about = await (await driveFetch('about?fields=user(displayName,emailAddress)')).json();
    return about.user?.emailAddress || about.user?.displayName || 'Conta Google conectada';
  } catch { return 'Conta Google conectada'; }
}
async function driveConnect(msg) {
  if (!driveConfigured()) {
    if (msg) msg.textContent = 'A conexão direta aguarda a configuração Google. O Drive manual continua funcionando.';
    return false;
  }
  try {
    if (window.AndroidLexico?.driveConnectV9) {
      const result = await nativeCall('driveConnectV9', [DRIVE_CONFIG.androidClientId], 600000);
      if (!result.ok) throw new Error(result.message || 'Login Google cancelado.');
      driveState({ connected: true, account: result.message || 'Conta Google conectada', state: 'conectado', lastError: null });
    } else {
      await driveConnectWeb();
      driveState({ connected: true, account: await driveAccountName(), state: 'conectado', lastError: null });
    }
    if (msg) msg.textContent = `Google Drive conectado: ${META.drive.account}`;
    return true;
  } catch (error) {
    driveFail(error, msg);
    return false;
  }
}
async function driveDownloadEnvelope() {
  if (window.AndroidLexico?.driveRestoreV9) {
    const result = await nativeCall('driveRestoreV9', []);
    if (!result.ok) {
      if (/não encontrado|not found/i.test(result.message || '')) return null;
      throw new Error(result.message || 'Não consegui baixar do Google Drive.');
    }
    if (!String(result.message || '').trim()) return null;
    return parseBackupText(result.message);
  }
  const { file } = await driveBackupFile();
  if (!file) return null;
  const text = await (await driveFetch(`files/${file.id}?alt=media`)).text();
  return parseBackupText(text);
}
async function driveSaveDirect(msg, automatic = false) {
  if (!driveConfigured()) {
    if (msg) msg.textContent = 'A conexão direta aguarda a configuração Google. O Drive manual continua funcionando.';
    return false;
  }
  try {
    if (!META.drive?.connected && !await driveConnect(msg)) return false;
    const remote = await driveDownloadEnvelope().catch(() => null);
    const localEnvelope = await buildBackupEnvelope();
    if (remote?.envelope) {
      const comparison = Core.compareData(DATA, remote.data);
      const remoteChanged = META.drive.lastHash && remote.envelope.checksum !== META.drive.lastHash;
      const localChanged = META.lastChangeAt && META.drive.lastUploadAt &&
        META.lastChangeAt > META.drive.lastUploadAt;
      if (remoteChanged && localChanged && comparison.changed) {
        driveState({ state: 'conflito' });
        const choice = await choiceDialog(
          `<p>Este aparelho e o Google Drive mudaram desde a última sincronização.</p>
           <p class="anki-preview-note">${comparison.added} itens só no Drive,
           ${comparison.changed} diferentes e ${comparison.onlyLocal} só aqui.
           Nada será sobrescrito sem a tua escolha.</p>`,
          [
            { value: 'merge', label: 'Mesclar sem perder', primary: true },
            { value: 'local', label: 'Usar este aparelho' },
            { value: 'remote', label: 'Usar o Drive' },
            { value: 'cancel', label: 'Cancelar' }
          ]);
        if (!choice || choice === 'cancel') return false;
        if (choice === 'remote') {
          snapshotBase('antes de usar backup do Drive');
          DATA = remote.data; DATA.seedMigration = Core.SEED_MIGRATION;
          ensureTextVocab(); applyImportedMeta(remote.envelope, true);
          saveLocal(); driveState({ state: 'sincronizado', lastDownloadAt: new Date().toISOString(),
            lastHash: remote.envelope.checksum, lastRevision: remote.envelope.revision || 0 });
          if (msg) msg.textContent = 'Base do Google Drive restaurada.';
          return true;
        }
        if (choice === 'merge') {
          snapshotBase('antes de mesclar com o Drive');
          DATA = Core.mergeData(DATA, remote.data, 'local');
          DATA.seedMigration = Core.SEED_MIGRATION;
          mergeImportedActivity(remote.envelope);
          ensureTextVocab(); saveMeta(); saveLocal();
        }
      }
    }
    const envelope = await buildBackupEnvelope();
    const content = JSON.stringify(envelope, null, 2) + '\n';
    if (window.AndroidLexico?.driveSaveV9) {
      const result = await nativeCall('driveSaveV9', [content]);
      if (!result.ok) throw new Error(result.message || 'Não consegui salvar no Google Drive.');
    } else {
      const { folder, file, name } = await driveBackupFile();
      if (file) {
        const response = await fetch(
          `https://www.googleapis.com/upload/drive/v3/files/${file.id}?uploadType=media&fields=id,modifiedTime`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${driveAccessToken}`,
              'Content-Type': 'application/json' },
            body: content
          });
        if (response.status === 401) {
          driveAccessToken = null; driveState({ state: 'reautorizar' });
          throw new Error('A autorização do Google expirou. Conecta de novo para salvar.');
        }
        if (!response.ok) throw new Error(`Google Drive respondeu ${response.status} ao atualizar o backup.`);
      } else {
        const boundary = `my-lexico-${Date.now()}`;
        const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
          `${JSON.stringify({ name, parents: [folder], mimeType: 'application/json' })}\r\n` +
          `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
        const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', {
          method: 'POST',
          headers: { Authorization: `Bearer ${driveAccessToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}` },
          body
        });
        if (!response.ok) throw new Error(`Google Drive respondeu ${response.status} ao criar o backup.`);
      }
    }
    recordBackup('drive-direto', true);
    driveState({ connected: true, state: 'sincronizado',
      lastUploadAt: new Date().toISOString(), lastHash: envelope.checksum,
      lastRevision: envelope.revision });
    if (msg) msg.textContent = automatic ? 'Backup automático salvo no Google Drive.'
      : 'Backup salvo direto no Google Drive, na pasta My Lexico.';
    return true;
  } catch (error) {
    driveFail(error, msg);
    return false;
  }
}
async function driveRestoreDirect(msg, rerender) {
  if (!driveConfigured()) {
    if (msg) msg.textContent = 'A conexão direta aguarda a configuração Google. O Drive manual continua funcionando.';
    return false;
  }
  try {
    if (!META.drive?.connected && !await driveConnect(msg)) return false;
    const remote = await driveDownloadEnvelope();
    if (!remote) {
      if (msg) msg.textContent = 'Ainda não há backup do My Lexico nessa conta do Drive.';
      return false;
    }
    await importBackupText(JSON.stringify(remote.envelope || remote.data),
      err => { if (err && msg) msg.textContent = err; }, rerender);
    driveState({ state: 'sincronizado', lastDownloadAt: new Date().toISOString(),
      lastHash: remote.envelope?.checksum || META.drive.lastHash,
      lastRevision: remote.envelope?.revision || META.drive.lastRevision });
    return true;
  } catch (error) {
    driveFail(error, msg);
    return false;
  }
}
async function driveDisconnect(msg) {
  try {
    if (window.AndroidLexico?.driveDisconnectV9)
      await nativeCall('driveDisconnectV9', []);
    else if (driveAccessToken && window.google?.accounts?.oauth2?.revoke)
      await new Promise(resolve => google.accounts.oauth2.revoke(driveAccessToken, resolve));
  } catch { /* desconecta localmente mesmo assim */ }
  driveAccessToken = null;
  driveState({ connected: false, account: '', state: 'desconectado' });
  if (msg) msg.textContent = 'Google Drive desconectado neste aparelho.';
}
let autoDriveTimer = null;
function maybeAutoDrive() {
  if (!SETTINGS.driveAuto || !META.drive?.connected || !driveConfigured()) return;
  clearTimeout(autoDriveTimer);
  autoDriveTimer = setTimeout(() => driveSaveDirect(null, true), 15000);
}


/* ---------- Configurações (tela profissional, estilo editorial v7) ---------- */
function dataTools() {
  return `<button class="settings-gear" id="options-btn" aria-label="Configurações"
    title="Configurações">${ICON.gear}</button>`;
}
function bindDataTools(rerender) {
  document.getElementById('options-btn')?.addEventListener('click', () => showSettings(rerender));
}
const segRow = (title, desc, group, options, current) => `
  <div class="set-row">
    <div class="set-row-txt"><span class="set-row-title">${title}</span>
    ${desc ? `<span class="set-row-desc">${desc}</span>` : ''}</div>
    <div class="seg" role="group" aria-label="${title}">${options.map(([v, label]) =>
      `<button data-seg="${group}" data-value="${v}" class="${String(current) === String(v) ? 'sel' : ''}"
        aria-pressed="${String(current) === String(v)}">${label}</button>`).join('')}</div>
  </div>`;
const switchRow = (title, desc, key, current) => `
  <div class="set-row">
    <div class="set-row-txt"><span class="set-row-title">${title}</span>
    ${desc ? `<span class="set-row-desc">${desc}</span>` : ''}</div>
    <button class="switch ${current ? 'on' : ''}" data-switch="${key}" role="switch"
      aria-checked="${!!current}" aria-label="${title}"><span></span></button>
  </div>`;
const actionRow = (id, icon, title, desc, value = '') => `
  <button class="set-row set-action" id="${id}">
    <span class="set-row-ic">${icon}</span>
    <span class="set-row-txt"><span class="set-row-title">${title}</span>
    ${desc ? `<span class="set-row-desc">${desc}</span>` : ''}</span>
    ${value ? `<span class="set-row-value">${value}</span>` : ''}
    <span class="set-row-go">${ICON.next}</span>
  </button>`;

function showSettings(backTo) {
  setRoute('#/settings');
  stopAudio();
  const back = () => goBack(backTo || (lang ? showMenu : () => showHome()));
  const changedSince = META.lastChangeAt && (!META.lastBackupAt || META.lastChangeAt > META.lastBackupAt);
  const voices = availableVoices();
  const enVoices = voices.filter(v => /^en/i.test(v.lang || ''));
  const jaVoices = voices.filter(v => /^ja/i.test(v.lang || ''));
  const voiceSelect = (id, list, current, label) => `
    <div class="set-row"><div class="set-row-txt">
      <span class="set-row-title">${label}</span>
      <span class="set-row-desc">${list.length ? 'Vozes oferecidas por este aparelho/navegador.' :
        'Nenhuma voz listada; o aparelho usa a padrão ou precisa instalar uma voz.'}</span></div>
      <select class="set-select" id="${id}" aria-label="${label}" ${list.length ? '' : 'disabled'}>
        <option value="">Automática</option>
        ${list.map(v => `<option value="${esc(v.name)}" ${current === v.name ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}
      </select></div>`;
  const drive = META.drive || {};
  const driveStatus = !driveConfigured()
    ? 'A conexão direta aguarda a configuração Google. O Drive manual continua funcionando.'
    : drive.state === 'reautorizar'
      ? 'A autorização do Google expirou. Reconecta pela tela oficial do Google; o backup no Drive não foi apagado.'
      : drive.connected
        ? `${drive.account || 'Conta Google conectada'} · estado: ${drive.state || 'conectado'}`
        : 'Conecta pela tela oficial do Google. A senha nunca é pedida dentro do My Lexico. Permissão só para arquivos criados pelo app.';
  app.innerHTML = `
    <div class="book">
    <section class="page settings-page">
      <header class="cat-head">
        <button class="back" id="set-back">${ICON.back} voltar</button>
        <span class="head-brand">My Lexico</span><span class="head-spacer"></span>
      </header>
      <div class="menu-head settings-head">
        <p class="menu-kicker">My Lexico · v${APP_VERSION}</p>
        <h1 class="page-title">Configurações</h1>
        <p class="page-sub">Aparência, conta, backup, estudo e áudio — a base fica neste aparelho até tu enviares.</p>
        <label class="search-field settings-search"><span class="search-ic">${ICON.search}</span>
          <input type="search" id="settings-search" placeholder="Buscar nas configurações…" autocomplete="off"
            aria-label="Buscar nas configurações"></label>
      </div>

      <section class="set-section" aria-label="Aparência">
        <h2 class="set-section-title">Aparência</h2>
        ${segRow('Tema', 'Claro, escuro ou o do sistema.', 'theme',
          [['light', 'Claro'], ['dark', 'Escuro'], ['system', 'Sistema']], SETTINGS.theme)}
        ${segRow('Tamanho da fonte', 'Vale para o app inteiro.', 'font',
          [['small', 'Pequena'], ['normal', 'Normal'], ['large', 'Grande']], SETTINGS.font)}
        ${switchRow('Reduzir animações', 'Desliga transições e movimentos do app.',
          'reduceMotion', SETTINGS.reduceMotion)}
      </section>

      <section class="set-section" aria-label="Conta e sincronização">
        <h2 class="set-section-title">Conta e sincronização</h2>
        <p class="set-note">${esc(driveStatus)}</p>
        ${drive.lastError ? `<p class="set-note drive-error" role="status">Último erro do Drive (${esc(fmtDateTime(drive.lastError.at))}): ${esc(drive.lastError.message || drive.lastError.code || '')}</p>` : ''}
        <div class="set-row"><div class="set-row-txt">
          <span class="set-row-title">Google Drive direto</span>
          <span class="set-row-desc">Pasta visível “My Lexico”, permissão só para arquivos criados pelo app.</span></div>
          <span class="set-row-value">${drive.connected ? 'conectado' : drive.state === 'reautorizar' ? 'reautorizar' : driveConfigured() ? 'desconectado' : 'aguardando configuração'}</span></div>
        ${drive.connected
          ? `${actionRow('set-drive-direct-save', ICON.upload, 'Salvar agora no Drive',
              `Último envio: ${fmtDateTime(drive.lastUploadAt)}`, '')}
             ${actionRow('set-drive-direct-restore', ICON.download, 'Restaurar do Drive',
              `Último download: ${fmtDateTime(drive.lastDownloadAt)}`, '')}
             ${switchRow('Backup automático no Drive', 'Desligado por padrão. Só envia depois de alterações, com conflito protegido.',
              'driveAuto', SETTINGS.driveAuto)}
             ${actionRow('set-drive-disconnect', ICON.restore, 'Desconectar Google Drive',
              'Remove o acesso neste aparelho; não apaga o backup do Drive.', '')}`
          : actionRow('set-drive-connect', ICON.upload, 'Conectar Google Drive',
              driveConfigured() ? 'Abre a tela oficial do Google. Permissão só para arquivos criados pelo app.'
                : 'Aguardando a configuração Google; usa o Drive manual abaixo por enquanto.', '')}
      </section>

      <section class="set-section" aria-label="Dados e backup">
        <h2 class="set-section-title">Dados e backup</h2>
        <div class="set-row"><div class="set-row-txt">
          <span class="set-row-title">Último backup confirmado</span>
          <span class="set-row-desc">${changedSince ? 'Houve alterações desde o último backup confirmado.' :
            'Compartilhar não conta como backup confirmado.'}</span></div>
          <span class="set-row-value">${fmtDateTime(META.lastBackupAt)}</span></div>
        ${actionRow('set-save-phone', ICON.download, 'Salvar backup completo no celular',
          'Dados, configurações, revisão e progresso em JSON datado.', '')}
        ${actionRow('set-share', ICON.upload, 'Compartilhar backup',
          'Enviar para outro app; não confirma onde foi guardado.', '')}
        ${actionRow('set-notes', ICON.book, 'Exportar notas legíveis',
          'Markdown com verbetes, exemplos e textos.', '')}
        ${actionRow('set-notes-share', ICON.upload, 'Compartilhar notas',
          'Enviar o Markdown das notas.', '')}
        ${actionRow('set-import', ICON.download, 'Importar backup',
          'Prévia, mescla ou substituição, com snapshot antes.', '')}
        ${actionRow('set-anki-export', ICON.cards, 'Exportar para o Anki (.txt)',
          'Cartões para importar no Anki.', '')}
        ${actionRow('set-anki-import', ICON.cards, 'Importar do Anki (.apkg)',
          'Mescla nas categorias, sem apagar o que já tem.', '')}
        ${switchRow('Lembrar de fazer backup', 'Aviso discreto após alterações ou muitos dias sem backup confirmado.',
          'backupReminder', SETTINGS.backupReminder)}
        ${(META.backupHistory || []).length ? `<div class="set-row"><div class="set-row-txt">
          <span class="set-row-title">Histórico de backups</span>
          <span class="set-row-desc">${META.backupHistory.slice(0, 3).map(h =>
            `${fmtDateTime(h.at)} · ${esc(h.kind)}${h.confirmed ? ' · confirmado' : ''}`).join('<br>')}</span></div></div>` : ''}
      </section>

      <section class="set-section" aria-label="Google Drive manual">
        <h2 class="set-section-title">Google Drive manual</h2>
        <p class="set-note">Alternativa sem conectar a conta: escolhe a pasta no seletor do Android
          ou envia o arquivo baixado para o teu Drive.</p>
        ${actionRow('set-drive-save', ICON.upload, 'Salvar manualmente no Google Drive',
          window.AndroidLexico?.saveDocumentV9 ? 'Abre o seletor do Android para escolher Drive e pasta.'
            : 'Baixa/compartilha o backup para enviares ao Drive.', '')}
        ${actionRow('set-drive-restore', ICON.download, 'Restaurar manualmente do Google Drive',
          'Abre o seletor de arquivo; escolhe o backup no Drive.', '')}
      </section>

      <section class="set-section" aria-label="Estudo">
        <h2 class="set-section-title">Estudo</h2>
        ${segRow('Itens novos por revisão', 'Quantos itens novos entram na fila do dia.',
          'reviewNew', [[5, '5'], [10, '10'], [20, '20']], SETTINGS.reviewNew)}
        ${segRow('Limite total da revisão', 'Vencidos e novos juntos, para a sessão não virar avalanche.',
          'reviewLimit', [[10, '10'], [20, '20'], [30, '30'], [50, '50']], SETTINGS.reviewLimit)}
        ${switchRow('Lembretes de estudo', 'Opt-in. Desligado por padrão; o app fica silencioso.',
          'reminders', SETTINGS.reminders)}
      </section>

      <section class="set-section" aria-label="Áudio">
        <h2 class="set-section-title">Áudio</h2>
        ${segRow('Provedor de voz', 'Sistema/Google do aparelho é grátis e escolhe a melhor voz disponível. ElevenLabs usa a tua própria chave e pode custar crédito da tua conta.', 'audioProvider',
          [['system', 'Sistema/Google'], ['elevenlabs', 'ElevenLabs']], SETTINGS.audioProvider || 'system')}
        <div class="set-row eleven-row"><div class="set-row-txt">
          <span class="set-row-title">Chave ElevenLabs (só neste aparelho)</span>
          <span class="set-row-desc">Cola a tua chave aqui no app — nunca no chat. Ela não entra em backup, exportação nem Drive. Sem chave/crédito, o app volta para a voz do aparelho.</span></div>
          <input class="set-input" type="password" id="set-eleven-key" autocomplete="off"
            placeholder="${elevenConfig().apiKey ? 'chave guardada neste aparelho' : 'colar chave ElevenLabs'}"
            aria-label="Chave ElevenLabs"></div>
        <div class="set-row eleven-row"><div class="set-row-txt">
          <span class="set-row-title">Voice ID do ElevenLabs</span>
          <span class="set-row-desc">ID da voz na tua conta ElevenLabs.</span></div>
          <input class="set-input" type="text" id="set-eleven-voice" autocomplete="off"
            value="${esc(elevenConfig().voiceId)}" placeholder="voice ID"
            aria-label="Voice ID do ElevenLabs"></div>
        <div class="set-row eleven-row"><div class="set-row-txt">
          <span class="set-row-title">Modelo ElevenLabs</span>
          <span class="set-row-desc">Padrão multilíngue; troca só se souberes o nome do modelo.</span></div>
          <input class="set-input" type="text" id="set-eleven-model" autocomplete="off"
            value="${esc(elevenConfig().model)}" placeholder="eleven_multilingual_v2"
            aria-label="Modelo ElevenLabs"></div>
        ${actionRow('set-eleven-test', ICON.phones, 'Testar voz ElevenLabs',
          elevenReady() ? 'Ouvir uma frase curta (usa crédito da tua conta).' : 'Preenche chave e voice ID primeiro.', '')}
        ${elevenConfig().apiKey ? actionRow('set-eleven-clear', ICON.trash, 'Remover chave ElevenLabs',
          'Apaga a chave guardada neste aparelho.', '') : ''}
        ${segRow('Velocidade da voz', 'Vale para palavra, exemplo e texto.', 'audioRate',
          [[0.75, '0,75×'], [1, '1×'], [1.25, '1,25×'], [1.5, '1,5×']], SETTINGS.audioRate)}
        ${voiceSelect('set-voice-en', enVoices, SETTINGS.voiceEn, 'Voz em inglês')}
        ${voiceSelect('set-voice-ja', jaVoices, SETTINGS.voiceJa, 'Voz em japonês')}
        ${actionRow('set-voice-test-en', ICON.phones, 'Testar voz em inglês',
          enVoices.length ? 'Ouvir uma frase curta em inglês.' : 'Sem voz inglesa listada neste aparelho.', '')}
        ${actionRow('set-voice-test-ja', ICON.phones, 'Testar voz em japonês',
          jaVoices.length ? 'Ouvir uma frase curta em japonês.' : 'Sem voz japonesa listada; instala uma voz ja-JP no aparelho.', '')}
      </section>

      <section class="set-section" aria-label="Sobre e ajuda">
        <h2 class="set-section-title">Sobre e ajuda</h2>
        <div class="set-row"><div class="set-row-txt">
          <span class="set-row-title">My Lexico</span>
          <span class="set-row-desc">Dicionário pessoal de inglês e japonês · By Berg</span></div>
          <span class="set-row-value">v${APP_VERSION}</span></div>
        <div class="set-row"><div class="set-row-txt">
          <span class="set-row-title">Base deste aparelho</span>
          <span class="set-row-desc">Cada aparelho tem a sua. A base publicada em data.json nasce vazia e é pública no site/GitHub; inserções locais e histórico não sobem sozinhos.</span></div>
          <span class="set-row-value">${countItems(DATA)} itens/textos</span></div>
        ${actionRow('set-news', ICON.book, 'Novidades da versão', `O que mudou na v${APP_VERSION}.`, '')}
        ${actionRow('set-help', ICON.book, 'Ajuda', 'Backup, Drive, voz, Anki, importar e offline.', '')}
        ${actionRow('set-privacy', ICON.book, 'Privacidade', 'O que fica no aparelho e o que só sai quando tu envias.', '')}
        ${actionRow('set-install', ICON.download, 'Instalar o app web', 'Adicionar à tela inicial quando o navegador permitir.', '')}
        ${actionRow('set-update', ICON.restore, 'Verificar atualização', 'Confere a versão publicada no GitHub.', '')}
        ${actionRow('set-diagnostic', ICON.cards, 'Copiar diagnóstico', 'Versão e contagens, sem conteúdo da tua base.', '')}
      </section>

      <section class="set-section danger-zone" aria-label="Zona de risco">
        <h2 class="set-section-title">Zona de risco</h2>
        ${META.snapshot ? actionRow('set-undo', ICON.restore, 'Desfazer última ação destrutiva',
          `Snapshot de ${fmtDateTime(META.snapshot.at)} · ${esc(META.snapshot.reason || '')}`, '') : ''}
        ${actionRow('set-restore', ICON.trash, 'Restaurar base vazia original',
          'Apaga inserções deste aparelho e volta à base vazia publicada; snapshot completo antes.', '')}
        ${actionRow('set-reset-all', ICON.trash, 'Zerar tudo neste aparelho',
          'Sem snapshot e sem arquivo residual: some base local, configurações, revisão, histórico, tokens do Drive e chave ElevenLabs. O arquivo no Drive remoto não é apagado.', '')}
      </section>

      <input type="file" id="set-file" accept="application/json,.json" hidden>
      <input type="file" id="set-anki-file" accept=".apkg,.colpkg,application/octet-stream" hidden>
      <p class="dt-msg" id="set-msg" role="status"></p>
    </section>
    ${bottomNav(lang || 'home')}</div>`;

  const msg = document.getElementById('set-msg');
  const rerender = () => showSettings(backTo);
  document.getElementById('set-back').addEventListener('click', back);
  document.getElementById('settings-search').addEventListener('input', e => {
    const q = fold(e.target.value.trim());
    app.querySelectorAll('.set-section').forEach(section => {
      let any = false;
      section.querySelectorAll('.set-row,.set-note').forEach(row => {
        const show = !q || fold(row.textContent).includes(q);
        row.hidden = !show; if (show) any = true;
      });
      section.hidden = !!q && !any && !fold(section.textContent).includes(q);
    });
  });
  app.querySelectorAll('[data-seg]').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.seg;
    SETTINGS[key] = ['audioRate', 'reviewNew', 'reviewLimit'].includes(key)
      ? Number(b.dataset.value) : b.dataset.value;
    saveSettings(); rerender();
  }));
  app.querySelectorAll('[data-switch]').forEach(b => b.addEventListener('click', async () => {
    const key = b.dataset.switch;
    SETTINGS[key] = !SETTINGS[key];
    if (key === 'reminders' && SETTINGS.reminders && 'Notification' in window &&
        Notification.permission === 'default') {
      const permission = await Notification.requestPermission().catch(() => 'denied');
      if (permission !== 'granted') SETTINGS.reminders = false;
    }
    saveSettings(); rerender();
  }));
  document.getElementById('set-voice-en')?.addEventListener('change', e => {
    SETTINGS.voiceEn = e.target.value; SETTINGS.voice = e.target.value; saveSettings();
  });
  document.getElementById('set-voice-ja')?.addEventListener('change', e => {
    SETTINGS.voiceJa = e.target.value; saveSettings();
  });
  document.getElementById('set-voice-test-en').addEventListener('click', () =>
    speakOnce('Hello, this is My Lexico.', 'en'));
  document.getElementById('set-voice-test-ja').addEventListener('click', () =>
    speakOnce('こんにちは、マイレキシコです。', 'ja'));
  document.getElementById('set-eleven-key')?.addEventListener('change', e => {
    const value = e.target.value.trim();
    if (value) { saveElevenConfig({ apiKey: value }); e.target.value = '';
      e.target.placeholder = 'chave guardada neste aparelho';
      msg.textContent = 'Chave ElevenLabs guardada só neste aparelho.'; }
  });
  document.getElementById('set-eleven-voice')?.addEventListener('change', e =>
    saveElevenConfig({ voiceId: e.target.value.trim() }));
  document.getElementById('set-eleven-model')?.addEventListener('change', e =>
    saveElevenConfig({ model: e.target.value.trim() || 'eleven_multilingual_v2' }));
  document.getElementById('set-eleven-test')?.addEventListener('click', async () => {
    if (!elevenReady()) { msg.textContent = 'Preenche a chave e o voice ID do ElevenLabs primeiro.'; return; }
    msg.textContent = 'Testando ElevenLabs…';
    try {
      await elevenSpeak('Hello, this is My Lexico with ElevenLabs.', {
        onDone: () => { msg.textContent = 'ElevenLabs funcionou neste aparelho.'; } });
      msg.textContent = 'Tocando voz ElevenLabs…';
    } catch (error) { msg.textContent = error.message || 'ElevenLabs falhou.'; }
  });
  document.getElementById('set-eleven-clear')?.addEventListener('click', () => {
    saveElevenConfig({ apiKey: '' }); rerender();
  });
  document.getElementById('set-save-phone').addEventListener('click', async () => {
    await exportData(msg); rerender();
  });
  document.getElementById('set-share').addEventListener('click', async () => {
    await shareFile(backupName(), await backupContent(), 'application/json', msg); rerender();
  });
  document.getElementById('set-notes').addEventListener('click', () => exportNotes(msg));
  document.getElementById('set-notes-share').addEventListener('click', () => exportNotes(msg, true));
  document.getElementById('set-drive-save').addEventListener('click', async () => {
    await driveSaveManual(msg); rerender();
  });
  document.getElementById('set-drive-connect')?.addEventListener('click', async () => {
    await driveConnect(msg); rerender();
  });
  document.getElementById('set-drive-direct-save')?.addEventListener('click', async () => {
    await driveSaveDirect(msg); rerender();
  });
  document.getElementById('set-drive-direct-restore')?.addEventListener('click', async () => {
    await driveRestoreDirect(msg, rerender); rerender();
  });
  document.getElementById('set-drive-disconnect')?.addEventListener('click', async () => {
    await driveDisconnect(msg); rerender();
  });
  const file = document.getElementById('set-file');
  document.getElementById('set-import').addEventListener('click', () => file.click());
  document.getElementById('set-drive-restore').addEventListener('click', () => {
    if (!driveRestoreManual(msg, rerender)) file.click();
  });
  file.addEventListener('change', () => {
    const chosen = file.files[0]; file.value = '';
    if (chosen) importData(chosen, err => { if (err) msg.textContent = err; }, rerender);
  });
  document.getElementById('set-anki-export').addEventListener('click', () => exportAnki(msg));
  const ankiFile = document.getElementById('set-anki-file');
  document.getElementById('set-anki-import').addEventListener('click', () => ankiFile.click());
  ankiFile.addEventListener('change', () => {
    const chosen = ankiFile.files[0]; ankiFile.value = '';
    if (chosen) importAnki(chosen, msg, rerender);
  });
  document.getElementById('set-undo')?.addEventListener('click', async () => {
    if (!await confirmDialog('Voltar ao snapshot completo guardado antes da última ação destrutiva?', 'Restaurar snapshot')) return;
    if (restoreSnapshot()) { showToast('Snapshot restaurado.'); rerender(); }
    else msg.textContent = 'Não consegui restaurar o snapshot.';
  });
  document.getElementById('set-restore').addEventListener('click', async () => {
    if (!await confirmDialog('Restaurar a base vazia original? As inserções manuais e importações deste aparelho serão apagadas. Guardo um snapshot completo antes, para desfazer.', 'Apagar e restaurar')) return;
    snapshotBase('antes de restaurar a base vazia');
    if (restoreData()) { showToast('Base vazia original restaurada.'); rerender(); }
    else msg.textContent = 'Não consegui carregar o data.json original.';
  });
  document.getElementById('set-reset-all').addEventListener('click', async () => {
    const ok = await confirmDialog(
      'Zerar tudo neste aparelho? Some: base local e inserções, configurações, revisão, progresso e histórico de estudo, ' +
      'snapshots, histórico de backups, buscas recentes, conexão/tokens do Google Drive neste aparelho ' +
      'e a chave ElevenLabs. Não fica snapshot nem arquivo residual do reset. ' +
      'Fica: a base vazia publicada do app. O arquivo já salvo no teu Google Drive remoto NÃO é apagado.',
      'Zerar tudo');
    if (!ok) return;
    await resetAllLocal();
    showToast('Tudo zerado neste aparelho, sem arquivo residual.');
    showHome();
  });
  document.getElementById('set-news').addEventListener('click', () => showInfoPage('news'));
  document.getElementById('set-help').addEventListener('click', () => showInfoPage('help'));
  document.getElementById('set-privacy').addEventListener('click', () => showInfoPage('privacy'));
  document.getElementById('set-install').addEventListener('click', async () => {
    if (window.__lexicoInstallPrompt) {
      await window.__lexicoInstallPrompt.prompt();
      window.__lexicoInstallPrompt = null;
    } else msg.textContent = 'Neste navegador, usa o menu ⋮ ou Compartilhar e escolhe “Adicionar à tela inicial”.';
  });
  document.getElementById('set-update').addEventListener('click', async () => {
    msg.textContent = 'Verificando atualização…';
    try {
      const response = await fetch('https://api.github.com/repos/claudeberguy-ops/my-lexico/releases/latest',
        { headers: { Accept: 'application/vnd.github+json' } });
      if (!response.ok) throw new Error(response.status);
      const release = await response.json();
      msg.textContent = release.tag_name === `v${APP_VERSION}`
        ? `Tu já estás na versão mais recente publicada (${release.tag_name}).`
        : `Versão publicada: ${release.tag_name}. Abre a release no GitHub para baixar o APK.`;
    } catch { msg.textContent = 'Não consegui verificar agora. Confere a conexão e tenta de novo.'; }
  });
  document.getElementById('set-diagnostic').addEventListener('click', async () => {
    const diagnostic = [
      `My Lexico v${APP_VERSION}`, `Aparelho: ${deviceLabel()}`,
      `Itens/textos: ${countItems(DATA)}`, `Tema: ${SETTINGS.theme}`,
      `Drive direto: ${driveConfigured() ? (META.drive?.connected ? 'conectado' : 'desconectado') : 'aguardando configuração'}`,
      `Último backup confirmado: ${fmtDateTime(META.lastBackupAt)}`,
      `Último erro local: ${META.lastError?.message || 'nenhum'}`,
      `Último erro do Drive: ${META.drive?.lastError ? `${META.drive.lastError.code} em ${fmtDateTime(META.drive.lastError.at)}` : 'nenhum'}`,
      `Provedor de voz: ${SETTINGS.audioProvider || 'system'}${SETTINGS.audioProvider === 'elevenlabs' ? (elevenReady() ? ' (chave presente)' : ' (sem chave/voice ID)') : ''}`
    ].join('\n');
    try { await navigator.clipboard.writeText(diagnostic); msg.textContent = 'Diagnóstico copiado, sem conteúdo da base.'; }
    catch { msg.textContent = diagnostic; }
  });
}
function infoPageContent(slug) {
  const pages = {
    news: { title: `Novidades da v${APP_VERSION}`, body: `<p><strong>Experiência redistribuída:</strong> o Início mostra primeiro continuar estudando, depois Hoje em faixa única, línguas em lista compacta e backup discreto. Busca, adicionar e configurações ficam acessíveis sem botão flutuante competindo.</p>
    <p><strong>Biblioteca clara:</strong> English e 日本語 abrem com busca visível e categorias em lista compacta, com itens e aprendidas. Estudo continua disponível, sem empurrar as categorias para baixo.</p>
    <p><strong>Texto com áudio focado:</strong> Ler e Destacar são modos separados; a legenda aparece só ao destacar. O texto respira, o vocabulário fica resumido e expansível e o player compacto vem antes das ações secundárias.</p>
    <p><strong>Sem perder nada:</strong> base local, categorias, letra → palavra base pura → expressão, tradução PT obrigatória, destaques, já aprendi/voltar, parágrafos japoneses, revisão manual, histórico/heatmap, backup, Drive, ElevenLabs opcional, .apkg, PWA e Android continuam como estavam.</p>` },
    help: { title: 'Ajuda', body: `
    <h3>Base vazia</h3><p>O app nasce sem exemplo em English e 日本語. Adiciona a primeira palavra ou texto; cada aparelho guarda a própria base.</p>
    <h3>Histórico e dias estudados</h3><p>No Início, a área Estudo abre Revisão de hoje, Progresso e Histórico. Tocar num dia do calendário mostra os registros daquele dia. O histórico fica neste aparelho e entra no backup completo/Drive quando tu exportas ou salvas.</p>
    <h3>Backup</h3><p>Salvar backup completo guarda dados, configurações, revisão, progresso e histórico.
    Compartilhar não confirma onde o arquivo foi guardado. Backup antigo continua importável; se ele trouxer o exemplo antigo, isso é uma restauração tua e a migração automática não apaga depois.</p>
    <h3>Google Drive</h3><p>Direto usa a tela oficial do Google e a pasta visível My Lexico.
    Manual usa o seletor do Android ou o arquivo baixado.</p>
    <h3>Voz</h3><p>Se não houver voz EN/JP, instala uma voz de texto-para-fala no aparelho e testa em Áudio.</p>
    <h3>Anki e offline</h3><p>Importar .apkg mescla nas categorias. Depois do primeiro acesso,
    o site instalado funciona offline; o APK já é offline.</p>` },
    privacy: { title: 'Privacidade', body: `
    <p>A base de cada aparelho fica no próprio aparelho. Nada sobe sozinho:
    backup, compartilhar e Drive só acontecem quando tu tocas.</p>
    <p>A base publicada em <strong>data.json</strong> nasce vazia e é pública no site e no GitHub.
    Inserções locais, configurações, revisão e histórico não são publicados por isso.</p>
    <p>O histórico de estudo fica local e só sai no backup completo/Drive que tu mandares salvar ou compartilhar. Sem analytics e sem anúncios. O diagnóstico copiável não inclui palavras, textos nem histórico.</p>
    <p><a href="privacy.html">Abrir a página pública de privacidade</a></p>` },
  };
  return pages[slug] || pages.news;
}
function showInfoPage(slug) {
  const page = infoPageContent(slug);
  setRoute(`#/info/${slug}`);
  stopAudio();
  app.innerHTML = `<div class="book"><section class="page">
    <header class="cat-head"><button class="back" id="info-back">${ICON.back} voltar</button>
      <span class="head-brand">My Lexico</span><span class="head-spacer"></span></header>
    <div class="menu-head"><p class="menu-kicker">My Lexico · v${APP_VERSION}</p>
      <h1 class="page-title">${esc(page.title)}</h1></div>
    <article class="info-body">${page.body}</article>
    </section>${bottomNav(lang || 'home')}</div>`;
  document.getElementById('info-back').addEventListener('click', () => goBack(() => showSettings()));
}
async function maybeShowOnboarding() {
  if (SETTINGS.onboardingSeen || !DATA) return;
  const choice = await choiceDialog(
    `<p><strong>Bem-vindo ao My Lexico.</strong></p>
     <p class="anki-preview-note">Cada aparelho tem a própria base, e ela começa vazia:
     English e 日本語 sem exemplo pronto. Escolhe um idioma, adiciona a primeira
     palavra ou texto e faz um backup completo em Configurações. Tua base e teu
     histórico ficam neste aparelho e não sobem sozinhos.</p>`,
    [{ value: 'start', label: 'Começar', primary: true },
     { value: 'settings', label: 'Ver backup' }]);
  SETTINGS.onboardingSeen = true; saveSettings();
  if (choice === 'settings') showSettings();
}
function handleSharedText() {
  const params = new URLSearchParams(location.search);
  const shared = params.get('text') || params.get('shared_text') || '';
  if (shared) showQuickAdd({ text: shared });
  try {
    const nativeShared = window.AndroidLexico?.getSharedText?.();
    if (nativeShared) showQuickAdd({ text: nativeShared });
  } catch { /* sem texto compartilhado */ }
}

const ICON = {
  back: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  book: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
  play: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.4" height="15" rx="1"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1"/></svg>',
  fwd: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5v13l9-6.5z"/><rect x="15.5" y="5" width="3.4" height="14" rx="1"/></svg>',
  prev: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg>',
  next: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6l6 6-6 6"/></svg>',
  phones: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4.4" height="7" rx="2"/><rect x="16.6" y="14" width="4.4" height="7" rx="2"/></svg>',
  pen: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/></svg>',
  plus: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  trash: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0l-.8 13a2 2 0 0 1-2 1.9H8.8a2 2 0 0 1-2-1.9L6 7"/><path d="M10 11v6M14 11v6"/></svg>',
  download: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M4.5 20h15"/></svg>',
  upload: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M4.5 20h15"/></svg>',
  restore: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9a8 8 0 1 1-.6 5"/><path d="M4 4v5h5"/></svg>',
    gear: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="17" r="2.2"/></svg>',
  search: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.3 15.3L21 21"/></svg>',
  save: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-7h8v7"/></svg>',
  pencil: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/></svg>',
  cards: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v11"/></svg>',
  marker: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 4.5l6 6L11 19H5v-6z"/><path d="M11.5 6.5l6 6M4 21h16"/></svg>',
  bookPlus: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-2-1.6-5-2-8-1.4v13.8c3-.6 6-.2 8 1.4 2-1.6 5-2 8-1.4V4.6c-3-.6-6-.2-8 1.4z"/><path d="M12 6v13.8M17 8v4M15 10h4"/></svg>',
  eye: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3.2"/></svg>',
  prevTrack: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="3" height="14" rx="1"/><path d="M20 5.5v13L9.5 12z"/></svg>',
  nextTrack: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5v13L14.5 12z"/><rect x="17" y="5" width="3" height="14" rx="1"/></svg>'
};

function spiral() { return ''; } /* sem espiral desde a v6 */

/* abas de texto discretas de navegação entre as categorias */
function tabsNav(activeId) {
  const cats = DATA.languages[lang].categories;
  return `<nav class="tabs" aria-label="Categorias">${cats.map((c, i) =>
    `<button data-tab="${esc(c.id)}" class="${c.id === activeId ? 'sel' : ''}" ${c.id === activeId ? 'aria-current="page"' : ''}
       title="${esc(c.title)}${c.id === activeId ? ' (categoria atual)' : ''}"
>${esc(c.title)}</button>`).join('')}</nav>`;
}
function bindTabs() {
  app.querySelectorAll('[data-tab]').forEach(b =>
    b.addEventListener('click', () => {
      const cat = DATA.languages[lang].categories.find(c => c.id === b.dataset.tab);
      cat.type === 'texts' ? showTextList() : showCategory(cat);
    }));
}

/* ---------- áudio: vozes, velocidade, ouvir palavra/exemplo ---------- */
function availableVoices() {
  try {
    if (window.AndroidLexico?.getVoices) {
      const list = JSON.parse(window.AndroidLexico.getVoices() || '[]');
      if (Array.isArray(list) && list.length) return list;
    }
  } catch { /* sem ponte de vozes */ }
  if ('speechSynthesis' in window)
    return speechSynthesis.getVoices()
      .filter(v => /^(en|ja)/i.test(v.lang || ''))
      .map(v => ({ name: v.name, lang: v.lang, local: !!v.localService }));
  return [];
}
/* Voz menos robótica sem custo: prefere Google/natural/neural/premium e
   o sotaque certo (en-US / ja-JP). Vale web e Android (qualidade nativa). */
function voiceScore(voice, speechLang) {
  const name = String(voice?.name || '').toLowerCase();
  const tag = String(voice?.lang || '').toLowerCase().replace('_', '-');
  const want = String(speechLang || '').toLowerCase();
  let score = 0;
  if (tag === want) score += 40;
  else if (tag.startsWith(want.slice(0, 2))) score += 15;
  else return -1;
  if (/google/.test(name)) score += 50;
  if (/natural|neural|premium|enhanced|wavenet|studio/.test(name)) score += 45;
  if (/microsoft.*(aria|jenny|guy|ana|natural)/.test(name)) score += 25;
  if (/samantha|alex|kyoko|otoya/.test(name)) score += 15;
  if (/compact|espeak|festival|robot/.test(name)) score -= 40;
  if (voice?.quality) score += Math.min(40, Number(voice.quality) * 8);
  if (voice?.network) score += 6; /* voz de rede do Google costuma soar melhor */
  if (voice?.local) score += 2;
  return score;
}
const bestVoiceName = (lk) => {
  const speechLang = DATA?.languages?.[lk]?.speechLang || (lk === 'ja' ? 'ja-JP' : 'en-US');
  const ranked = availableVoices()
    .map(v => ({ v, score: voiceScore(v, speechLang) }))
    .filter(x => x.score >= 0).sort((a, b) => b.score - a.score);
  return ranked[0]?.v.name || '';
};
const chosenVoiceName = lk =>
  (lk === 'ja' ? SETTINGS.voiceJa : SETTINGS.voiceEn) || SETTINGS.voice || bestVoiceName(lk);

/* ---------- ElevenLabs opcional (chave da própria pessoa) ---------- */
let elevenAudio = null;
let elevenFallbackShown = false;
function stopEleven() {
  if (elevenAudio) { try { elevenAudio.pause(); } catch { /* ok */ }
    if (elevenAudio.src?.startsWith('blob:')) URL.revokeObjectURL(elevenAudio.src);
    elevenAudio = null; }
}
async function elevenSpeak(text, { onDone, onError } = {}) {
  const cfg = elevenConfig();
  if (!cfg.apiKey || !cfg.voiceId) throw new Error('ElevenLabs sem chave ou voice ID.');
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cfg.voiceId)}?output_format=mp3_44100_128`,
    { method: 'POST',
      headers: { 'xi-api-key': cfg.apiKey, 'Content-Type': 'application/json',
        Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: cfg.model || 'eleven_multilingual_v2',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 } }) });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    let message = `ElevenLabs respondeu ${response.status}.`;
    if (response.status === 401) message = 'ElevenLabs recusou a chave (401). Confere a chave em Configurações > Áudio.';
    else if (response.status === 402 || /quota|credit/i.test(detail))
      message = 'ElevenLabs sem crédito/quota nesta conta. Usando a voz do aparelho.';
    else if (response.status === 422) message = 'ElevenLabs não aceitou o voice ID/modelo (422). Confere em Configurações > Áudio.';
    throw new Error(message);
  }
  const blob = await response.blob();
  stopEleven();
  const audio = new Audio(URL.createObjectURL(blob));
  audio.playbackRate = SETTINGS.audioRate || 1;
  elevenAudio = audio;
  audio.onended = () => { if (elevenAudio === audio) elevenAudio = null; onDone?.(); };
  audio.onerror = () => { if (elevenAudio === audio) elevenAudio = null;
    onError?.(new Error('Não consegui tocar o áudio do ElevenLabs.')); };
  await audio.play();
  return audio;
}
const useEleven = () => SETTINGS.audioProvider === 'elevenlabs' && elevenReady();
function elevenFallback(error) {
  if (!elevenFallbackShown) {
    elevenFallbackShown = true;
    showToast(`${error?.message || 'ElevenLabs falhou.'} Usando a voz do aparelho.`);
  }
}

function speakOnce(text, lk) {
  const speechLang = DATA?.languages?.[lk]?.speechLang || (lk === 'ja' ? 'ja-JP' : 'en-US');
  if (SETTINGS.audioProvider === 'elevenlabs') {
    if (!elevenReady()) {
      showToast('ElevenLabs escolhido, mas falta chave ou voice ID em Configurações > Áudio. Usando a voz do aparelho.');
    } else {
      elevenSpeak(text).catch(error => { elevenFallback(error); speakOnceSystem(text, lk); });
      return true;
    }
  }
  return speakOnceSystem(text, lk);
}
function speakOnceSystem(text, lk) {
  const speechLang = DATA?.languages?.[lk]?.speechLang || (lk === 'ja' ? 'ja-JP' : 'en-US');
  try {
    if (window.AndroidLexico?.speakRate) {
      window.AndroidLexico.speakRate(0, text, speechLang, SETTINGS.audioRate, chosenVoiceName(lk));
      return true;
    }
    if (window.AndroidLexico?.speak) { window.AndroidLexico.speak(0, text, speechLang); return true; }
  } catch { /* navegador abaixo */ }
  if (!('speechSynthesis' in window)) { showToast('Sem voz disponível neste aparelho/navegador.'); return false; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = speechLang; u.rate = SETTINGS.audioRate; u.pitch = 1;
  const wanted = chosenVoiceName(lk);
  const voice = speechSynthesis.getVoices().find(v => v.name === wanted)
    || speechSynthesis.getVoices()
      .map(v => ({ v, score: voiceScore({ name: v.name, lang: v.lang, local: v.localService }, speechLang) }))
      .filter(x => x.score >= 0).sort((a, b) => b.score - a.score)[0]?.v;
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
  return true;
}

/* ---------- revisão do dia (repetição espaçada leve) ---------- */
const reviewKey = (lk, catId, term, item = null) => item?.id || `${lk}|${catId}|${term.toLowerCase()}`;
function allReviewItems() {
  const out = [];
  for (const lk of ['en', 'ja']) {
    const L = DATA.languages[lk];
    for (const c of L.categories) for (const i of c.items || [])
      out.push({ lk, cat: c, item: i, key: reviewKey(lk, c.id, i.term, i), legacyKey: `${lk}|${c.id}|${i.term.toLowerCase()}` });
  }
  return out;
}
function reviewQueue() {
  const today = todayKey();
  const all = allReviewItems();
  for (const x of all) {
    if (!META.review[x.key] && META.review[x.legacyKey]) {
      META.review[x.key] = META.review[x.legacyKey];
      delete META.review[x.legacyKey];
    }
  }
  const due = all.filter(x => {
    const m = META.review[x.key];
    return m && m.next && m.next <= today;
  });
  const fresh = all.filter(x => !META.review[x.key] && !x.item.learned)
    .slice(0, SETTINGS.reviewNew || 10);
  return [...due, ...fresh].slice(0, SETTINGS.reviewLimit || 30);
}
const REVIEW_INTERVALS = [1, 3, 7, 14, 30, 60];
function showReview(queue = null, idx = 0, done = 0) {
  setRoute('#/review');
  stopAudio();
  if (!queue && META.reviewSession?.keys?.length) {
    const byKey = new Map(allReviewItems().map(x => [x.key, x]));
    const resumed = META.reviewSession.keys.map(k => byKey.get(k)).filter(Boolean);
    if (resumed.length) { queue = resumed; idx = Math.min(META.reviewSession.idx || 0, resumed.length); done = META.reviewSession.done || idx; }
  }
  queue = queue || reviewQueue();
  const total = queue.length;
  const current = queue[idx] || null;
  const head = `
    <header class="cat-head">
      <button class="back" id="rev-back">${ICON.back} voltar</button>
      <span class="head-brand">My Lexico</span><span class="head-spacer"></span>
    </header>
    <div class="menu-head">
      <p class="menu-kicker">${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })} · <span class="today">hoje</span></p>
      <h1 class="page-title">Revisão do dia</h1>
      <p class="page-sub">${total
        ? `${done} de ${total} nesta sessão · fila com vencidos e itens novos.`
        : 'Nada vencido e nenhum item novo na fila. Volta amanhã ou adiciona palavras.'}</p>
      ${total ? `<div class="progress review-progress" aria-hidden="true"><div style="width:${Math.round(done / total * 100)}%"></div></div>` : ''}
    </div>`;
  app.innerHTML = `<div class="book"><section class="page review-page">${head}
    ${current ? `
    <article class="flashcard">
      <p class="cat-tag"><span>${current.lk === 'en' ? 'English' : '日本語'} · ${esc(current.cat.title)}</span>
        <span class="cat-pos">${idx + 1} de ${total}</span></p>
      <h2 class="flash-term">${esc(current.item.term)}${current.item.reading ? ` <span class="pron">${esc(current.item.reading)}</span>` : ''}</h2>
      ${current.item.pronunciation ? `<p class="word-type">${esc(current.item.type || '')} <span class="pron">${esc(current.item.pronunciation)}</span></p>` : ''}
      <div class="item-tools">
        <button id="rev-speak">${ICON.phones} Ouvir</button>
        <button id="rev-reveal">Mostrar resposta</button>
      </div>
      <div class="flash-answer" id="rev-answer" hidden>
        ${current.item.definition ? `<div class="dict-sec"><h3>Definição</h3><p>${esc(current.item.definition)}</p></div>` : ''}
        <div class="dict-sec"><h3>Significado</h3><p class="meaning">${esc(current.item.meaning)}</p></div>
        ${current.item.sentence ? `<div class="dict-sec"><h3>Exemplo</h3><p class="sentence">“${esc(current.item.sentence)}”</p>
          ${current.item.sentenceTranslation || current.item.sentenceMeaning
            ? `<p class="sentence-meaning">${esc(current.item.sentenceTranslation || current.item.sentenceMeaning)}</p>` : ''}</div>` : ''}
        <div class="review-grades" role="group" aria-label="Como foi a revisão">
          <button data-grade="again">Errei</button>
          <button data-grade="hard">Difícil</button>
          <button data-grade="good" class="primary">Bom</button>
          <button data-grade="easy">Fácil</button>
        </div>
        <div class="item-tools"><button id="rev-pause">Pausar sessão</button></div>
      </div>
    </article>`
    : `<p class="empty">${done ? `Sessão fechada: <strong>${done}</strong> ${done === 1 ? 'item revisado' : 'itens revisados'}.` : 'A fila de hoje está vazia.'}</p>
       <div class="item-tools"><button id="rev-progress">${ICON.book} Ver progresso</button></div>`}
    </section>${bottomNav(lang || 'home')}</div>`;
  document.getElementById('rev-back').addEventListener('click', () => lang ? showMenu() : showHome());
  document.getElementById('rev-progress')?.addEventListener('click', () => showProgress());
  if (!current) return;
  document.getElementById('rev-speak').addEventListener('click', () => speakOnce(current.item.term, current.lk));
  document.getElementById('rev-reveal').addEventListener('click', e => {
    document.getElementById('rev-answer').hidden = false;
    e.currentTarget.hidden = true;
  });
  const grade = value => {
    const m = META.review[current.key] || { reps: 0 };
    const reps = value === 'again' ? 0 : (m.reps || 0) + 1;
    const days = Core.reviewInterval(value, Math.max(1, reps));
    const next = new Date(); next.setDate(next.getDate() + days);
    META.review[current.key] = {
      last: todayKey(), next: todayKey(next), reps, grade: value,
      state: value === 'again' ? 'revisar' : 'aprendido'
    };
    META.studyDays[todayKey()] = (META.studyDays[todayKey()] || 0) + 1;
    const history = META.progressHistory[todayKey()] || { total: 0, again: 0, hard: 0, good: 0, easy: 0 };
    history.total++; history[value] = (history[value] || 0) + 1;
    META.progressHistory[todayKey()] = history;
    META.reviewSession = { keys: queue.map(x => x.key), idx: idx + 1, done: done + 1,
      at: new Date().toISOString() };
    current.item.learned = value !== 'again';
    stampRecord(current.item);
    recordActivity('reviewed', { lang: current.lk, categoryId: current.cat.id,
      item: current.item, detail: { again: 'Errei', hard: 'Difícil', good: 'Bom', easy: 'Fácil' }[value],
      study: true });
    saveMeta();
    saveLocal();
    if (idx + 1 >= queue.length) META.reviewSession = null;
    saveMeta();
    showReview(queue, idx + 1, done + 1);
  };
  app.querySelectorAll('[data-grade]').forEach(b =>
    b.addEventListener('click', () => grade(b.dataset.grade)));
  document.getElementById('rev-pause')?.addEventListener('click', () => {
    META.reviewSession = { keys: queue.map(x => x.key), idx, done, at: new Date().toISOString() };
    saveMeta(); showToast('Sessão pausada. Ela continua daqui quando voltares.');
    lang ? showMenu() : showHome();
  });
}

/* ---------- progresso, histórico e dias estudados ---------- */
function studyStreak() { return studyStats().currentStreak; }
function showProgress() {
  setRoute('#/progress');
  stopAudio();
  const totals = langTotals();
  const counts = studyCounts();
  const stats = studyStats();
  const reviewedToday = (META.legacyStudyCounts?.[todayKey()] || 0) +
    activityList().filter(event => event.type === 'reviewed' && event.study &&
      (event.day || String(event.at || '').slice(0, 10)) === todayKey()).length;
  const queue = reviewQueue().length;
  const catRows = lk => DATA.languages[lk].categories.map(c => {
    const n = c.type === 'texts' ? (DATA.languages[lk].texts || []).length : (c.items || []).length;
    const learned = (c.items || []).filter(i => i.learned).length;
    return `<div class="set-row"><div class="set-row-txt">
      <span class="set-row-title">${esc(c.title)}</span>
      <span class="set-row-desc">${c.type === 'texts' ? plural(n, 'texto', 'textos') : `${learned} aprendidos de ${n}`}</span></div>
      <span class="set-row-value">${n}</span></div>`;
  }).join('');
  app.innerHTML = `<div class="book"><section class="page">
    <header class="cat-head">
      <button class="back" id="prog-back">${ICON.back} voltar</button>
      <span class="head-brand">My Lexico</span><span class="head-spacer"></span>
    </header>
    <div class="menu-head">
      <p class="menu-kicker">My Lexico · estudo</p>
      <h1 class="page-title">Progresso</h1>
      <p class="page-sub">Só números reais da tua base e do estudo registrado neste aparelho.</p>
    </div>
    <nav class="study-links" aria-label="Estudo">
      <button id="prog-review-link">${ICON.cards} Revisão de hoje <span>${queue} na fila</span></button>
      <button id="prog-history">${ICON.book} Histórico</button>
    </nav>
    <div class="progress-numbers">
      <div><strong>${totals.en + totals.ja}</strong><span>itens guardados</span></div>
      <div><strong>${reviewedToday}</strong><span>revisados hoje</span></div>
      <div><strong>${queue}</strong><span>na fila de revisão</span></div>
      <div><strong>${stats.currentStreak}</strong><span>${stats.currentStreak === 1 ? 'dia de sequência' : 'dias de sequência'}</span></div>
    </div>
    <section class="set-section heat-section">
      <h2 class="set-section-title">Dias estudados</h2>
      <p class="set-note">${plural(stats.totalDays, 'dia estudado', 'dias estudados')} ·
        sequência atual ${stats.currentStreak} · maior sequência ${stats.longestStreak}.
        Toca num quadradinho para ver o dia.</p>
      ${heatmapHtml(52)}
    </section>
    <section class="set-section"><h2 class="set-section-title">Últimos 7 dias</h2>
      ${Array.from({ length: 7 }, (_, offset) => {
        const d = new Date(); d.setDate(d.getDate() - (6 - offset));
        const key = todayKey(d), h = META.progressHistory[key] || {};
        return `<div class="set-row"><div class="set-row-txt"><span class="set-row-title">${d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}</span>
          <span class="set-row-desc">Revisão — Errei ${h.again || 0} · Difícil ${h.hard || 0} · Bom ${h.good || 0} · Fácil ${h.easy || 0}</span></div>
          <span class="set-row-value">${counts[key] || 0} estudo</span></div>`;
      }).join('')}
      <div class="set-row"><div class="set-row-txt"><span class="set-row-title">Previsão de amanhã</span>
      <span class="set-row-desc">Itens vencendo amanhã, sem contar os novos.</span></div>
      <span class="set-row-value">${allReviewItems().filter(x => {
        const d = new Date(); d.setDate(d.getDate() + 1);
        return META.review[x.key]?.next === todayKey(d);
      }).length}</span></div>
    </section>
    <section class="set-section"><h2 class="set-section-title">English · ${totals.en} itens</h2>${catRows('en')}</section>
    <section class="set-section"><h2 class="set-section-title">日本語 · Japonês · ${totals.ja} itens</h2>${catRows('ja')}</section>
    <div class="item-tools"><button id="prog-review">${ICON.cards} Abrir revisão do dia</button></div>
    </section>${bottomNav(lang || 'home')}</div>`;
  document.getElementById('prog-back').addEventListener('click', () => lang ? showMenu() : showHome());
  document.getElementById('prog-review').addEventListener('click', () => showReview());
  document.getElementById('prog-review-link').addEventListener('click', () => showReview());
  document.getElementById('prog-history').addEventListener('click', () => showHistory());
  bindHeatmap();
}
function activityDay(event) {
  return event.day || String(event.at || '').slice(0, 10);
}
function activityRowHtml(event) {
  const found = event.itemId ? findRecordById(event.itemId) : null;
  const category = event.categoryId
    ? DATA.languages[event.lang]?.categories.find(c => c.id === event.categoryId)?.title || event.categoryId
    : '';
  const meta = [ACTIVITY_LABELS[event.type] || event.type,
    event.lang === 'en' ? 'English' : event.lang === 'ja' ? '日本語' : '',
    category, event.detail].filter(Boolean).join(' · ');
  const time = event.at
    ? new Date(event.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : 'registro antigo';
  const inner = `<span class="history-main"><strong>${esc(event.label || 'Registro')}</strong>
      <span>${esc(meta)}</span></span><span class="history-time">${esc(time)}</span>`;
  return found
    ? `<button class="history-row" data-history-open="${esc(event.itemId)}">${inner}</button>`
    : `<div class="history-row is-gone">${inner}</div>`;
}
function showHistory(state = {}) {
  const type = ['all', ...Core.ACTIVITY_TYPES].includes(state.type) ? state.type : 'all';
  const filterLang = ['all', 'en', 'ja'].includes(state.lang) ? state.lang : 'all';
  const selectedDay = /^\d{4}-\d{2}-\d{2}$/.test(state.day || '') ? state.day : '';
  const params = new URLSearchParams();
  if (type !== 'all') params.set('type', type);
  if (filterLang !== 'all') params.set('lang', filterLang);
  if (selectedDay) params.set('day', selectedDay);
  setRoute(`#/history${params.toString() ? `?${params}` : ''}`, !!state.replace);
  stopAudio();
  const stats = studyStats();
  const counts = studyCounts();
  const allEvents = activityList();
  const filtered = allEvents.filter(event =>
    (type === 'all' || event.type === type) &&
    (filterLang === 'all' || event.lang === filterLang));
  const groups = new Map();
  for (const event of filtered) {
    const day = activityDay(event);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(event);
  }
  const dayEvents = selectedDay
    ? allEvents.filter(event => activityDay(event) === selectedDay) : [];
  const legacyDay = selectedDay ? (META.legacyStudyCounts?.[selectedDay] || 0) : 0;
  app.innerHTML = `<div class="book"><section class="page history-page">
    <header class="cat-head">
      <button class="back" id="hist-back">${ICON.back} voltar</button>
      <span class="head-brand">My Lexico</span><span class="head-spacer"></span>
    </header>
    <div class="menu-head">
      <p class="menu-kicker">My Lexico · estudo</p>
      <h1 class="page-title">Histórico</h1>
      <p class="page-sub">O que foi adicionado, editado, aprendido, revisado, estudado e removido
        neste aparelho. Nada daqui sobe sozinho.</p>
    </div>
    <nav class="study-links" aria-label="Estudo">
      <button id="hist-review">${ICON.cards} Revisão de hoje</button>
      <button id="hist-progress">${ICON.book} Progresso</button>
    </nav>
    <section class="set-section heat-section">
      <h2 class="set-section-title">Dias estudados</h2>
      <p class="set-note">${plural(stats.totalDays, 'dia estudado', 'dias estudados')} ·
        sequência atual ${stats.currentStreak} · maior sequência ${stats.longestStreak}.</p>
      ${heatmapHtml(52, selectedDay)}
    </section>
    ${selectedDay ? `<section class="set-section history-day" aria-label="Detalhes do dia">
      <h2 class="set-section-title">${esc(fmtDate(selectedDay))}</h2>
      <p class="set-note">${counts[selectedDay]
        ? plural(counts[selectedDay], 'registro de estudo', 'registros de estudo')
        : 'Sem estudo registrado neste dia.'}${legacyDay
        ? ` Inclui ${plural(legacyDay, 'revisão antiga', 'revisões antigas')} guardada${legacyDay === 1 ? '' : 's'} antes do histórico detalhado.` : ''}</p>
      ${dayEvents.length ? `<div class="history-list">${dayEvents.map(activityRowHtml).join('')}</div>`
        : '<p class="empty">Nenhum detalhe guardado para este dia.</p>'}
      <div class="item-tools"><button id="hist-clear-day">Ver histórico inteiro</button></div>
    </section>` : ''}
    <section class="set-section">
      <h2 class="set-section-title">Registros</h2>
      <div class="history-filters" aria-label="Filtrar histórico">
        <label>Tipo <select id="hist-type">
          <option value="all" ${type === 'all' ? 'selected' : ''}>Todos</option>
          ${Core.ACTIVITY_TYPES.map(value =>
            `<option value="${value}" ${type === value ? 'selected' : ''}>${ACTIVITY_LABELS[value]}</option>`).join('')}
        </select></label>
        <label>Idioma <select id="hist-lang">
          <option value="all" ${filterLang === 'all' ? 'selected' : ''}>Todos</option>
          <option value="en" ${filterLang === 'en' ? 'selected' : ''}>English</option>
          <option value="ja" ${filterLang === 'ja' ? 'selected' : ''}>日本語</option>
        </select></label>
      </div>
      ${filtered.length ? [...groups.entries()].map(([day, events]) => `
        <h3 class="history-date">${esc(fmtDate(day))}${day === todayKey() ? ' · hoje' : ''}</h3>
        <div class="history-list">${events.map(activityRowHtml).join('')}</div>`).join('')
        : `<p class="empty">Ainda não há registros aqui. Adiciona uma palavra, revisa ou marca
           um texto como estudado — o histórico nasce do uso real, sem inventar dias antigos.</p>`}
    </section>
    </section>${bottomNav(lang || 'home')}</div>`;
  document.getElementById('hist-back').addEventListener('click', () =>
    goBack(() => lang ? showMenu() : showHome()));
  document.getElementById('hist-review').addEventListener('click', () => showReview());
  document.getElementById('hist-progress').addEventListener('click', () => showProgress());
  document.getElementById('hist-clear-day')?.addEventListener('click', () =>
    showHistory({ type, lang: filterLang }));
  document.getElementById('hist-type').addEventListener('change', event =>
    showHistory({ type: event.target.value, lang: filterLang, day: selectedDay, replace: true }));
  document.getElementById('hist-lang').addEventListener('change', event =>
    showHistory({ type, lang: event.target.value, day: selectedDay, replace: true }));
  app.querySelectorAll('[data-history-open]').forEach(button =>
    button.addEventListener('click', () => openRecordTarget({ itemId: button.dataset.historyOpen })));
  bindHeatmap();
}

/* ---------- adicionar rápido: colar texto e confirmar candidatos ---------- */
const QUICK_STOP = new Set(('the of and a an to in is are was were be been it its this that with for on as at by from or not but ' +
  'i you he she we they my your his her our their me him them us do does did have has had will would can could should ' +
  'de da do das dos e em um uma uns umas o a os as que para com por pelo pela se não nao ao aos à às foi são sao ser ter').split(' '));
function detectCandidates(text, lk) {
  const L = DATA.languages[lk];
  const known = new Set();
  for (const c of L.categories) for (const i of c.items || []) known.add(i.term.toLowerCase());
  const counts = new Map();
  const add = (term, context = '') => {
    const clean = String(term || '').trim().replace(/^[-']+|[-']+$/g, '');
    const key = clean.toLowerCase();
    if (!clean || known.has(key) || QUICK_STOP.has(key)) return;
    const current = counts.get(key) || { term: clean, count: 0, context };
    current.count++; if (!current.context && context) current.context = context;
    counts.set(key, current);
  };
  if (lk === 'ja') {
    for (const sentence of sentencesOf(String(text))) {
      const runs = sentence.match(/[\u3040-\u30ff\u4e00-\u9fff]{2,}/g) || [];
      runs.forEach(run => {
        add(run, sentence);
        if (run.length > 4) add(run.slice(0, Math.min(6, run.length)), sentence);
      });
    }
  } else {
    const sentences = sentencesOf(String(text));
    for (const sentence of sentences) {
      const tokens = (sentence.toLowerCase().match(/[a-zà-ÿ][a-zà-ÿ'-]{1,}/g) || [])
        .map(t => t.replace(/^[-']+|[-']+$/g, ''));
      tokens.forEach((token, index) => {
        if (token.length >= 3) add(token, sentence);
        const bigram = tokens.slice(index, index + 2).join(' ');
        const trigram = tokens.slice(index, index + 3).join(' ');
        if (index + 1 < tokens.length && !QUICK_STOP.has(tokens[index]) &&
            /^(up|down|out|off|on|in|away|back|over|through|with|for|to)$/.test(tokens[index + 1]))
          add(bigram, sentence);
        if (index + 2 < tokens.length && tokens[index + 1] === 'to') add(trigram, sentence);
      });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || b.term.length - a.term.length || a.term.localeCompare(b.term))
    .slice(0, 60)
    .map(x => x.term);
}
function showQuickAdd(state = {}) {
  setRoute('#/quickadd', !!state.candidates);
  stopAudio();
  const lk = state.lk || lang || 'en';
  const cats = DATA.languages[lk].categories.filter(c => c.type !== 'texts');
  const catId = state.catId || cats[0]?.id;
  const candidates = state.candidates || null;
  app.innerHTML = `<div class="book"><section class="page">
    <header class="cat-head">
      <button class="back" id="qa-back">${ICON.back} voltar</button>
      <span class="head-brand">My Lexico</span><span class="head-spacer"></span>
    </header>
    <div class="menu-head">
      <p class="menu-kicker">My Lexico · adicionar</p>
      <h1 class="page-title">Colar texto</h1>
      <p class="page-sub">Cola um texto de estudo. Eu listo o que ainda não está salvo
        e tu confirmas — nada entra sozinho e nenhum significado é inventado.</p>
    </div>
    <form class="entry-form" id="qa-form">
      <div class="qa-controls">
        <label class="f-field"><span class="f-label">Idioma</span>
          <select id="qa-lang">
            <option value="en" ${lk === 'en' ? 'selected' : ''}>English</option>
            <option value="ja" ${lk === 'ja' ? 'selected' : ''}>日本語 · Japonês</option>
          </select></label>
        <label class="f-field"><span class="f-label">Categoria dos confirmados</span>
          <select id="qa-cat">${cats.map(c =>
            `<option value="${esc(c.id)}" ${c.id === catId ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select></label>
      </div>
      ${field('Texto', `<textarea id="qa-text" rows="7" placeholder="Cola aqui o texto que tu estudaste…">${esc(state.text || '')}</textarea>`)}
      <div class="f-actions">
        <button type="submit" class="save-btn">Detectar candidatos</button>
        <button type="button" class="cancel-btn" id="qa-cancel">Cancelar</button>
      </div>
    </form>
    ${candidates ? `<section class="set-section qa-results">
      <h2 class="set-section-title">Candidatos ainda não salvos · ${candidates.length}</h2>
      ${candidates.length ? `
      <p class="set-note">Marca os que queres guardar e preenche o significado quando souberes.
        Sem significado, entra como “a preencher” e dá pra completar depois.</p>
      <div id="qa-list">${candidates.map((t, i) => `
        <div class="qa-row">
          <label class="qa-check"><input type="checkbox" data-qa-check="${i}" checked>
            <span class="qa-term">${esc(t)}</span></label>
          <input type="text" data-qa-meaning="${i}" placeholder="significado (PT) — opcional" autocomplete="off">
        </div>`).join('')}</div>
      <div class="f-actions">
        <button class="save-btn" id="qa-save">Salvar confirmados</button>
      </div>`
      : '<p class="empty">Nenhum candidato novo nesse texto — tudo já está salvo ou é palavra comum demais.</p>'}
    </section>` : ''}
    </section>${bottomNav(lang || 'home')}</div>`;
  const back = () => lang ? showMenu() : showHome();
  document.getElementById('qa-back').addEventListener('click', back);
  document.getElementById('qa-cancel').addEventListener('click', back);
  document.getElementById('qa-lang').addEventListener('change', e =>
    showQuickAdd({ lk: e.target.value, text: document.getElementById('qa-text').value }));
  document.getElementById('qa-form').addEventListener('submit', e => {
    e.preventDefault();
    const text = document.getElementById('qa-text').value;
    showQuickAdd({
      lk: document.getElementById('qa-lang').value,
      catId: document.getElementById('qa-cat').value,
      text,
      candidates: detectCandidates(text, document.getElementById('qa-lang').value)
    });
  });
  document.getElementById('qa-save')?.addEventListener('click', () => {
    const cat = DATA.languages[lk].categories.find(c =>
      c.id === document.getElementById('qa-cat').value);
    let added = 0, firstBlank = null;
    candidates.forEach((t, i) => {
      if (!document.querySelector(`[data-qa-check="${i}"]`)?.checked) return;
      if (findVocab(DATA.languages[lk], t)) return;
      const meaning = document.querySelector(`[data-qa-meaning="${i}"]`)?.value.trim() || '';
      const item = stampRecord({ id: Core.stableId('item', lk, cat.id, t), term: t,
        meaning: meaning || '(significado a preencher)',
        sentence: '', anki: false, learned: false, favorite: false, tags: [] }, true);
      (cat.items = cat.items || []).push(item);
      recordActivity('added', { lang: lk, categoryId: cat.id, item,
        detail: 'Adicionado ao colar texto', study: true });
      added++;
      if (!meaning && !firstBlank) firstBlank = item;
    });
    if (!added) { showToast('Nenhum candidato confirmado.'); return; }
    saveLocal();
    lang = lk;
    showCategory(cat, null, firstBlank?.term || null);
    showToast(`${added} ${added === 1 ? 'item salvo' : 'itens salvos'} em ${cat.title}.`,
      firstBlank ? 'Completar significado' : '',
      firstBlank ? () => showItemForm(cat, firstBlank) : null);
  });
}


/* ---------- navegação com histórico, deep links e restauração ---------- */
let currentRoute = '#/home';
let routeStack = [];
let restoringRoute = false;
const ROUTE_KEY = 'my-lexico-route-v1';
function routeScrollKey(route) { return `my-lexico-scroll:${route}`; }
function rememberScroll() {
  try { sessionStorage.setItem(routeScrollKey(currentRoute), String(window.scrollY || 0)); } catch {}
  try { localStorage.setItem(ROUTE_KEY, currentRoute); } catch {}
}
function restoreScroll(route) {
  let y = 0;
  try { y = Number(sessionStorage.getItem(routeScrollKey(route)) || 0); } catch {}
  requestAnimationFrame(() => window.scrollTo(0, y));
}
function setRoute(route, replace = false) {
  if (!route) return;
  rememberScroll();
  const same = route === currentRoute;
  currentRoute = route;
  try { localStorage.setItem(ROUTE_KEY, route); } catch {}
  if (restoringRoute) return;
  const state = { route, depth: routeStack.length };
  try {
    if (replace || same) history.replaceState(state, '', route);
    else { routeStack.push(route); history.pushState(state, '', route); }
  } catch { /* WebView antigo: pilha interna abaixo continua valendo */ }
  if (!replace && !same && routeStack[routeStack.length - 1] !== route) routeStack.push(route);
  restoreScroll(route);
}
function goBack(fallback) {
  rememberScroll();
  if (routeStack.length > 1) {
    routeStack.pop();
    const route = routeStack[routeStack.length - 1];
    restoringRoute = true;
    try { history.back(); } catch { dispatchRoute(route); }
    setTimeout(() => { restoringRoute = false; }, 0);
    return true;
  }
  if (fallback) { fallback(); return true; }
  return false;
}
window.__lexicoBack = () => {
  if (document.querySelector('.modal-back')) {
    document.querySelector('.modal-back .modal-cancel')?.click();
    return true;
  }
  return goBack(null);
};
function categoryById(lk, id) { return DATA?.languages?.[lk]?.categories.find(c => c.id === id); }
function dispatchRoute(route) {
  if (!DATA) return;
  const clean = String(route || '#/home').replace(/^#/, '');
  const [path, queryString = ''] = clean.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = new URLSearchParams(queryString);
  restoringRoute = true;
  try {
    if (!parts.length || parts[0] === 'home') showHome(false);
    else if (parts[0] === 'choose') showHome(true);
    else if (parts[0] === 'settings') showSettings();
    else if (parts[0] === 'info') showInfoPage(parts[1] || 'news');
    else if (parts[0] === 'review') showReview();
    else if (parts[0] === 'progress') showProgress();
    else if (parts[0] === 'history') showHistory({
      type: query.get('type') || 'all', lang: query.get('lang') || 'all',
      day: query.get('day') || '' });
    else if (parts[0] === 'quickadd') showQuickAdd({ text: query.get('text') || '' });
    else if (parts[0] === 'search') {
      if (query.get('lang')) lang = query.get('lang');
      showSearch(query.get('q') || '', { lk: query.get('lang') || lang || 'all', cat: 'all', state: 'all' });
    } else if (['en', 'ja'].includes(parts[0])) {
      lang = parts[0];
      if (parts[1] === 'texts') {
        textIndex = Math.max(0, Number(parts[2] || 0));
        parts[2] == null ? showTextList() : showText();
      } else if (parts[1]) {
        const cat = categoryById(lang, parts[1]);
        if (cat?.type === 'texts') showTextList();
        else if (cat) showCategory(cat, query.get('letter') || null, query.get('selected') || null);
        else showMenu();
      } else showMenu();
    } else showHome(false);
  } finally {
    currentRoute = route || '#/home';
    if (!routeStack.length || routeStack[routeStack.length - 1] !== currentRoute)
      routeStack.push(currentRoute);
    restoringRoute = false;
    restoreScroll(currentRoute);
  }
}
window.addEventListener('popstate', event => {
  const route = event.state?.route || location.hash || '#/home';
  if (routeStack.length > 1 && routeStack[routeStack.length - 1] !== route) routeStack.pop();
  dispatchRoute(route);
});
window.addEventListener('hashchange', () => {
  if (!restoringRoute && location.hash && location.hash !== currentRoute) dispatchRoute(location.hash);
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && DATA) {
    e.preventDefault(); showSearch();
  }
});

/* navegação inferior discreta (v7): início, idiomas e busca */
function bottomNav(active = '') {
  const item = (id, icon, label) =>
    `<button data-nav="${id}" class="${active === id ? 'sel' : ''}" ${active === id ? 'aria-current="page"' : ''} aria-label="${label}">${ICON[icon]}<span>${label}</span></button>`;
  return `<nav class="bottom-nav" aria-label="Navegação principal">
    ${item('home', 'book', 'Início')}${item('en', 'pen', 'English')}
    ${item('ja', 'cards', '日本語')}${item('search', 'search', 'Buscar')}
  </nav>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-nav]');
  if (!b || !DATA) return;
  const nav = b.dataset.nav;
  if (nav === 'home') showHome();
  else if (nav === 'en' || nav === 'ja') { lang = nav; textIndex = 0; showMenu(); }
  else if (nav === 'search') showSearch('', { lk: lang || 'all', cat: 'all', state: 'all' });
});
document.addEventListener('click', e => {
  if (e.target.closest?.('[data-empty-quickadd]')) showQuickAdd();
  if (e.target.closest?.('[data-empty-settings]')) showSettings();
});
function setPlayBtn(icon, label) {
  const btn = document.getElementById('play');
  if (btn) { btn.innerHTML = ICON[icon]; btn.title = label; btn.setAttribute('aria-label', label); }
}
const fmtTime = ms => { const s = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const estMsOf = text => sentencesOf(text).reduce((a, x) => a + Math.max(1200, x.length * 75), 0);

function stopAudio() {
  if (player?.timer) clearInterval(player.timer);
  player = null;
  stopEleven();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  try { window.AndroidLexico?.stopSpeak(); } catch { /* navegador comum */ }
}
/* voz nativa do APK (WebView não tem speechSynthesis): a ponte Android
   avisa o fim de cada frase por window.__lexicoTtsDone(id) */
let ttsSeq = 0;
const nativeTts = () => !!(window.AndroidLexico && window.AndroidLexico.speak);

/* ---------- primeira tela: capa editorial ---------- */
function langTotals() {
  const total = L => (L.categories || []).reduce((a, c) =>
    a + (c.type === 'texts' ? (L.texts || []).length : (c.items || []).length), 0);
  return { en: total(DATA.languages.en), ja: total(DATA.languages.ja) };
}
function allItemContexts() {
  const out = [];
  for (const lk of ['en', 'ja'])
    for (const cat of DATA.languages[lk].categories || [])
      for (const item of cat.items || [])
        out.push({ kind: 'item', lang: lk, cat, categoryId: cat.id, record: item });
  return out;
}
function allTextContexts() {
  const out = [];
  for (const lk of ['en', 'ja'])
    (DATA.languages[lk].texts || []).forEach((text, index) =>
      out.push({ kind: 'text', lang: lk, categoryId: 'texto-com-audio',
        record: text, textIndex: index }));
  return out;
}
function dueReviewCount() {
  const today = todayKey();
  return allReviewItems().filter(x => {
    const review = META.review?.[x.key] || META.review?.[x.legacyKey];
    return review?.next && review.next <= today;
  }).length;
}
function lastActivityForLang(lk) {
  const event = activityList().find(item => item.lang === lk);
  if (event) return event.at || event.day;
  const dates = [...allItemContexts(), ...allTextContexts()]
    .filter(context => context.lang === lk)
    .flatMap(context => [context.record.updatedAt, context.record.createdAt])
    .filter(validIsoDate).sort();
  return dates.at(-1) || '';
}
function wordOfDay() {
  const items = allItemContexts();
  if (!items.length) return null;
  const learning = items.filter(context => !context.record.learned);
  const pool = learning.length ? learning : items;
  const seed = Number.parseInt(Core.hash(todayKey()).slice(0, 8), 36) || 0;
  return pool[seed % pool.length];
}
function recentAdded(limit = 5) {
  const seen = new Set();
  const out = [];
  for (const event of activityList()) {
    if (event.type !== 'added' || !event.itemId || seen.has(event.itemId)) continue;
    const found = findRecordById(event.itemId);
    if (!found) continue;
    seen.add(event.itemId);
    out.push({ ...found, at: event.at || event.day });
    if (out.length >= limit) return out;
  }
  const dated = [...allItemContexts(), ...allTextContexts()]
    .filter(context => validIsoDate(context.record.createdAt) && !seen.has(context.record.id))
    .sort((a, b) => b.record.createdAt.localeCompare(a.record.createdAt));
  for (const context of dated) {
    out.push({ ...context, at: context.record.createdAt });
    if (out.length >= limit) break;
  }
  return out;
}
function showHome(choosing = false) {
  setRoute(choosing ? '#/choose' : '#/home');
  stopAudio(); lang = null;
  const totals = langTotals();
  if (!choosing) {
    const today = new Date();
    const dateStr = today.toLocaleDateString('pt-BR',
      { weekday: 'long', day: 'numeric', month: 'long' });
    const total = totals.en + totals.ja;
    const queue = reviewQueue().length;
    const due = dueReviewCount();
    const learning = allItemContexts().filter(context => !context.record.learned).length;
    const stats = studyStats();
    const continueTarget = META.lastOpened ? findRecordById(META.lastOpened.itemId) : null;
    const dailyWord = wordOfDay();
    const recents = recentAdded(5);
    const languageRow = (lk, name) => {
      const last = lastActivityForLang(lk);
      return `<button class="cover-row" data-cover-lang="${lk}">
        <span class="dot" aria-hidden="true"></span>
        <span class="name">${name}</span>
        <span class="count">${plural(totals[lk], 'item', 'itens')}${last ? ` · última atividade ${fmtDate(last)}` : ' · ainda vazio'}</span>
        <span class="go">${ICON.next}</span>
      </button>`;
    };
    app.innerHTML = `
    <div class="book">
      <section class="cover home-study" id="cover">
        <div class="cover-top">
          <span class="cover-brand">My Lexico</span>
          <span class="cover-actions">
            <button class="cover-plus" id="cover-search" aria-label="Buscar">${ICON.search}</button>
            <button class="cover-plus" id="cover-plus" aria-label="Adicionar palavra ou texto">${ICON.plus}</button>
            ${dataTools()}
          </span>
        </div>
        <p class="cover-date">${dateStr} · <span class="today">hoje</span></p>
        <h1 class="cover-title">Bom estudo.</h1>
        <p class="cover-meta">${total
          ? 'Continue de onde parou.'
          : 'Tua base começa vazia — a primeira palavra é tua.'}</p>

        <section class="home-section home-continue" aria-label="Continuar estudando">
          <h2>Continuar estudando</h2>
          ${continueTarget ? `<button class="continue-row primary-continue" id="home-continue">
              <span><strong>${esc(continueTarget.record.term || continueTarget.record.title)}</strong>
              <small>${continueTarget.lang === 'en' ? 'English' : '日本語'} · ${esc(continueTarget.cat?.title || 'Texto com áudio')}</small></span>
              <span class="go">${ICON.next}</span>
            </button>`
            : `<p class="home-empty">${total
              ? 'Abre uma palavra ou texto e ele fica aqui para continuar depois.'
              : 'Ainda nada por aqui. Adiciona a primeira palavra ou um texto com áudio.'}</p>
               <div class="item-tools">
                 <button id="home-add-first">${ICON.plus} Adicionar primeira palavra</button>
                 <button id="home-add-text">${ICON.phones} Novo texto</button>
               </div>`}
        </section>

        <section class="home-section" aria-label="Hoje">
          <h2>Hoje</h2>
          <div class="today-strip" role="group" aria-label="Resumo de hoje">
            <span><strong>${queue}</strong><small>p/ revisar</small></span>
            <span><strong>${learning}</strong><small>p/ aprender</small></span>
            <span><strong>${stats.currentStreak}</strong><small>${stats.currentStreak === 1 ? 'dia seguido' : 'dias seguidos'}</small></span>
          </div>
          <button class="open-btn" id="home-review">${queue ? 'Revisar manualmente' : 'Abrir revisão do dia'} ${ICON.next}</button>
        </section>

        <section class="home-section" aria-label="Idiomas">
          <h2>Idiomas</h2>
          <div class="cover-list home-languages">
            ${languageRow('en', 'English')}
            ${languageRow('ja', '日本語 · Japonês')}
          </div>
        </section>

        <section class="home-section" aria-label="Dias estudados">
          <div class="home-section-head">
            <h2>Dias estudados</h2>
            <button class="text-link" id="home-history">Histórico ${ICON.next}</button>
          </div>
          <p class="home-note">${stats.currentStreak
            ? `Sequência atual: ${plural(stats.currentStreak, 'dia', 'dias')} · `
            : ''}${plural(stats.totalDays, 'dia estudado', 'dias estudados')} no total.</p>
          ${heatmapHtml(26)}
        </section>

        <section class="home-section" aria-label="Palavra do dia">
          <h2>Palavra do dia</h2>
          ${dailyWord ? `<div class="daily-word">
              <button class="daily-word-main" id="home-word-open">
                <strong>${esc(dailyWord.record.term)}</strong>
                <span>${esc(dailyWord.record.meaning || 'sem significado ainda')}</span>
                <small>${dailyWord.lang === 'en' ? 'English' : '日本語'} · ${esc(dailyWord.cat.title)}</small>
              </button>
              <button class="daily-listen" id="home-word-listen" aria-label="Ouvir ${esc(dailyWord.record.term)}">${ICON.phones} Ouvir</button>
            </div>`
            : `<p class="home-empty">Sem palavra do dia enquanto a base estiver vazia.
               Adiciona a primeira palavra e ela passa a vir da tua própria base.</p>`}
        </section>

        <section class="home-section" aria-label="Recentes">
          <h2>Recentes</h2>
          ${recents.length ? `<div class="recent-added">${recents.map(context => `
            <button data-recent-open="${esc(context.record.id)}">
              <span><strong>${esc(context.record.term || context.record.title)}</strong>
              <small>${context.lang === 'en' ? 'English' : '日本語'} · ${esc(context.cat?.title || 'Texto com áudio')}</small></span>
              <span class="recent-date">${fmtDate(context.at)}</span>
            </button>`).join('')}</div>`
            : '<p class="home-empty">Nada adicionado ainda.</p>'}
        </section>

        <section class="home-section" aria-label="Estudo">
          <h2>Estudo</h2>
          <nav class="study-links home-study-links">
            <button id="home-study-review">${ICON.cards} Revisão de hoje <span>${queue} na fila</span></button>
            <button id="home-study-progress">${ICON.book} Progresso</button>
            <button id="home-study-history">${ICON.book} Histórico</button>
            <button id="home-quickadd">${ICON.plus} Colar texto</button>
          </nav>
        </section>

        ${SETTINGS.backupReminder && META.lastChangeAt &&
          (!META.lastBackupAt || META.lastChangeAt > META.lastBackupAt)
          ? `<p class="backup-reminder">Há alterações sem backup confirmado.
             <button id="cover-backup">Fazer backup</button></p>` : ''}
        <p class="cover-foot"><span>dicionário pessoal</span><span class="sep">·</span>
          <span>v${APP_VERSION}</span><span class="sep">·</span>
          <a href="privacy.html">Privacidade</a></p>
      </section>
      ${bottomNav('home')}
    </div>`;
    bindDataTools(() => showHome());
    bindHeatmap();
    document.getElementById('cover-backup')?.addEventListener('click', () => showSettings(() => showHome()));
    document.getElementById('cover-search').addEventListener('click', () => showSearch());
    document.getElementById('cover-plus').addEventListener('click', () => showQuickAdd());
    document.getElementById('home-continue')?.addEventListener('click', () =>
      openRecordTarget(META.lastOpened));
    document.getElementById('home-add-first')?.addEventListener('click', () => {
      lang = 'en';
      showCategory(categoryById('en', 'palavras-soltas'));
    });
    document.getElementById('home-add-text')?.addEventListener('click', () => {
      lang = 'en'; showTextList();
    });
    document.getElementById('home-review').addEventListener('click', () => showReview());
    document.getElementById('home-history').addEventListener('click', () => showHistory());
    document.getElementById('home-word-open')?.addEventListener('click', () =>
      openRecordTarget({ itemId: dailyWord.record.id }));
    document.getElementById('home-word-listen')?.addEventListener('click', () =>
      speakOnce(dailyWord.record.term, dailyWord.lang));
    document.getElementById('home-study-review').addEventListener('click', () => showReview());
    document.getElementById('home-study-progress').addEventListener('click', () => showProgress());
    document.getElementById('home-study-history').addEventListener('click', () => showHistory());
    document.getElementById('home-quickadd').addEventListener('click', () => showQuickAdd());
    app.querySelectorAll('[data-cover-lang]').forEach(b =>
      b.addEventListener('click', () => { lang = b.dataset.coverLang; textIndex = 0; showMenu(); }));
    app.querySelectorAll('[data-recent-open]').forEach(b =>
      b.addEventListener('click', () => openRecordTarget({ itemId: b.dataset.recentOpen })));
    return;
  }
  app.innerHTML = `
    <div class="book">
      <section class="page">
        <header class="cat-head">
          <button class="back" id="lang-back">${ICON.back} voltar</button>
          <span class="head-brand">My Lexico</span>
          ${dataTools()}
        </header>
        <div class="lang-home">
          <h1 class="page-title">Escolher idioma</h1>
          <p class="page-sub">Cada idioma tem seu próprio dicionário, com categorias e textos. A base começa vazia.</p>
          <div class="lang-grid">
            <button class="lang-card en" data-lang="en">
              <span class="lang-code">EN</span>
              <span class="lang-name">English</span>
              <span class="lang-meta">${plural(totals.en, 'item guardado', 'itens guardados')} · 6 categorias</span>
              <span class="lang-go">Entrar ${ICON.next}</span>
            </button>
            <button class="lang-card ja" data-lang="ja">
              <span class="lang-code">日本語</span>
              <span class="lang-name">Japonês</span>
              <span class="lang-meta">${plural(totals.ja, 'item guardado', 'itens guardados')} · 5 categorias</span>
              <span class="lang-go">Entrar ${ICON.next}</span>
            </button>
          </div>
          <p class="lang-foot">My Lexico v${APP_VERSION} · By Berg</p>
        </div>
      </section>
      ${bottomNav('home')}
    </div>`;
  bindDataTools(() => showHome(true));
  document.getElementById('lang-back').addEventListener('click', () => showHome());
  app.querySelectorAll('[data-lang]').forEach(b =>
    b.addEventListener('click', () => { lang = b.dataset.lang; textIndex = 0; showMenu(); }));
}

/* ícones de linha uniformes das categorias (v6: mesmo traço, peso e tamanho) */
const _ic = inner => `<svg class="cat-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const CAT_ICON = {
  en: {
    'texto-com-audio': _ic('<path d="M4 15v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4.4" height="7" rx="2"/><rect x="16.6" y="14" width="4.4" height="7" rx="2"/>'),
    'palavras-soltas': _ic('<path d="M5 20L12 4l7 16M7.8 14h8.4"/>'),
    'collocations': _ic('<path d="M8 8h8M8 12h5"/><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z"/>'),
    'chunks': _ic('<rect x="3.5" y="5" width="17" height="4.6" rx="1.2"/><rect x="3.5" y="11.7" width="10.5" height="4.6" rx="1.2"/><rect x="3.5" y="18.4" width="14" height="2.6" rx="1.2"/>'),
    'phrasal-verbs': _ic('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="M13 12.5l3.5-3.5M13.8 8.8h2.7v2.7"/>'),
    'idioms': _ic('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 1 3.5 10.9c-.7.5-1 1.2-1.1 2.1h-4.8c-.1-.9-.4-1.6-1.1-2.1A6 6 0 0 1 12 3z"/>')
  },
  ja: {
    'texto-com-audio': _ic('<path d="M4 15v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4.4" height="7" rx="2"/><rect x="16.6" y="14" width="4.4" height="7" rx="2"/>'),
    'hiragana': _ic('<path d="M7 4v16M4.5 8.5h6M14 5c3.5 1 5.5 3.4 5.5 6.4 0 3.6-2.8 6-6.3 6-2.6 0-4.4-1.5-4.4-3.6 0-2.5 2.4-4.1 5.4-3.8"/>'),
    'katakana': _ic('<path d="M5 5h13M12.5 5v14M5.5 12.5c3 .8 5.8 2.8 7 5.5"/>'),
    'kanji': _ic('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8.5h7M12 6v5M9 20.5c1.8-2.6 4.2-2.6 6 0M8.8 13.5h6.4"/>'),
    'expressoes': _ic('<path d="M8 8h8M8 12h5"/><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z"/>')
  }
};

function showMenu() {
  setRoute(`#/${lang}`);
  stopAudio();
  const L = DATA.languages[lang];
  const cats = L.categories;
  const icons = CAT_ICON[lang] || CAT_ICON.en;
  const d = new Date();
  const dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  const items = cats.map(c => {
    const n = c.type === 'texts' ? (L.texts || []).length : (c.items || []).length;
    const learned = c.type === 'texts'
      ? (L.texts || []).filter(t => t.studied).length
      : (c.items || []).filter(i => i.learned).length;
    const countLabel = c.type === 'texts'
      ? `${plural(n, 'texto', 'textos')} · ${learned} ${learned === 1 ? 'concluído' : 'concluídos'}`
      : `${plural(n, 'item', 'itens')} · ${learned} ${learned === 1 ? 'aprendida' : 'aprendidas'}`;
    return `<button class="menu-card" data-cat="${esc(c.id)}" aria-label="${esc(c.title)}, ${countLabel}">
      <span class="menu-card-ic">${icons[c.id] || ''}</span>
      <span class="menu-card-txt"><span class="menu-card-title">${esc(c.title)}</span>
      <span class="menu-count">${countLabel}</span></span>
      <span class="menu-card-go">${ICON.next}</span>
    </button>`;
  }).join('');
  app.innerHTML = `
    <div class="book">
    <section class="page menu-page">
      <header class="cat-head">
        <button class="back" id="back">${ICON.back} idiomas</button>
        <span class="head-brand">My Lexico</span>
        <button class="cover-plus" id="menu-add" aria-label="Adicionar palavra ou texto">${ICON.plus}</button>
        ${dataTools()}
      </header>
      <div class="menu-head library-head">
        <p class="menu-kicker">Biblioteca · ${dateStr}</p>
        <h1 class="page-title">${lang === 'en' ? 'English' : '日本語 · Japonês'}</h1>
        <p class="page-sub">Tudo que você guardou, por categoria.</p>
      </div>
      <button class="library-search" id="search-open" type="button">${ICON.search}<span>Buscar palavra, expressão ou texto</span></button>
      <nav class="menu-grid" aria-label="Categorias">${items}</nav>
      <nav class="study-links library-study" aria-label="Estudo"><button id="menu-review">${ICON.cards} Revisão de hoje <span>${reviewQueue().length} na fila</span></button><button id="menu-progress">${ICON.book} Progresso</button><button id="menu-history">${ICON.book} Histórico</button><button id="menu-quickadd">${ICON.plus} Colar texto</button></nav>
    </section>${bottomNav(lang)}</div>`;
  document.getElementById('back').addEventListener('click', () => showHome(true)); bindSearch();
  document.getElementById('menu-add').addEventListener('click', () => showQuickAdd());
  bindDataTools(showMenu);
  document.getElementById('menu-review')?.addEventListener('click', () => showReview());
  document.getElementById('menu-progress')?.addEventListener('click', () => showProgress());
  document.getElementById('menu-history')?.addEventListener('click', () => showHistory());
  document.getElementById('menu-quickadd')?.addEventListener('click', () => showQuickAdd());
  app.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => {
    const cat = cats.find(c => c.id === b.dataset.cat);
    cat.type === 'texts' ? showTextList() : showCategory(cat);
  }));
}

/* ---------- busca em tudo (categorias + textos do idioma) ---------- */
function searchBtn() {
  return `<button class="back search-open" id="search-open" title="Buscar no dicionário">${ICON.search} Buscar</button>`;
}
function bindSearch() {
  document.getElementById('search-open')?.addEventListener('click', () => showSearch());
}
/* ---------- busca global com filtros e recentes ---------- */
function showSearch(query = '', filters = null) {
  setRoute(`#/search?lang=${encodeURIComponent(filters?.lk || lang || 'all')}&q=${encodeURIComponent(query)}`, true);
  stopAudio();
  filters = filters || { lk: lang || 'en', cat: 'all', state: 'all' };
  const searchLangs = filters.lk === 'all' ? ['en', 'ja'] : [filters.lk];
  const cats = [];
  for (const lk of searchLangs)
    for (const c of DATA.languages[lk].categories)
      if (c.type !== 'texts') cats.push({ lk, cat: c });
  const q = fold(query.trim());
  let hits = [];
  if (q) {
    for (const lk of searchLangs) {
      const L = DATA.languages[lk];
      for (const cat of L.categories) {
        if (filters.cat !== 'all' && `${lk}:${cat.id}` !== filters.cat) continue;
        for (const item of cat.items || []) {
          if (filters.state === 'learned' && !item.learned) continue;
          if (filters.state === 'learning' && item.learned) continue;
          if (filters.state === 'favorite' && !item.favorite) continue;
          const result = Core.searchScore(query, [item.term, item.reading, item.meaning,
            item.definition, item.base, item.headword, item.sentence,
            item.sentenceTranslation, item.sentenceMeaning, ...(item.collocations || []),
            ...(item.chunks || []), ...(item.tags || []), item.note]);
          if (result) hits.push({ lk, cat, item, ...result, kind: 'item' });
        }
      }
      if (filters.cat === 'all' || filters.cat === `${lk}:texto-com-audio`) {
        (L.texts || []).forEach((text, index) => {
          const result = Core.searchScore(query, [text.title, text.text, ...(text.newWords || [])]);
          if (result) hits.push({ lk, cat: { id: 'texto-com-audio', title: 'Texto com áudio' },
            item: { term: text.title, meaning: result.snippet, learned: !!text.studied },
            text, textIndex: index, ...result, kind: 'text' });
        });
      }
    }
    hits.sort((a, b) => b.score - a.score ||
      a.item.term.localeCompare(b.item.term, a.lk === 'ja' ? 'ja' : 'en'));
    hits = hits.slice(0, 100);
  }
  const recents = META.recentSearches || [];
  app.innerHTML = `
    <div class="book">
    <section class="page">
      <header class="cat-head">
        <button class="back" id="search-back">${ICON.back} voltar</button>
        <span class="head-brand">My Lexico</span>
        <span class="head-spacer"></span>
      </header>
      <div class="menu-head">
        <p class="menu-kicker">My Lexico · buscar</p>
        <h1 class="page-title">Buscar</h1>
        <p class="page-sub">Palavra, leitura ou significado — com ou sem acento.</p>
      </div>
      <label class="search-field">
        <span class="search-ic">${ICON.search}</span>
        <input type="search" id="search-input" value="${esc(query)}"
          placeholder="Buscar palavra ou significado…" autocomplete="off"
          aria-label="Buscar palavra ou significado">
      </label>
      <div class="search-filters" aria-label="Filtros da busca">
        <label class="f-field"><span class="f-label">Idioma</span>
          <select id="sf-lang">
            <option value="all" ${filters.lk === 'all' ? 'selected' : ''}>Todos</option>
            <option value="en" ${filters.lk === 'en' ? 'selected' : ''}>English</option>
            <option value="ja" ${filters.lk === 'ja' ? 'selected' : ''}>日本語 · Japonês</option>
          </select></label>
        <label class="f-field"><span class="f-label">Categoria</span>
          <select id="sf-cat">
            <option value="all">Todas</option>
            ${cats.map(({ lk, cat }) => `<option value="${lk}:${esc(cat.id)}"
              ${filters.cat === `${lk}:${cat.id}` ? 'selected' : ''}>${lk === 'en' ? 'EN' : 'JP'} · ${esc(cat.title)}</option>`).join('')}
          </select></label>
        <label class="f-field"><span class="f-label">Estado</span>
          <select id="sf-state">
            <option value="all" ${filters.state === 'all' ? 'selected' : ''}>Todos</option>
            <option value="learned" ${filters.state === 'learned' ? 'selected' : ''}>Aprendidos</option>
            <option value="learning" ${filters.state === 'learning' ? 'selected' : ''}>Não aprendidos</option>
            <option value="favorite" ${filters.state === 'favorite' ? 'selected' : ''}>Favoritos</option>
          </select></label>
        <button class="search-clear" id="sf-clear">Limpar filtros</button>
      </div>
      ${!q && recents.length ? `
      <div class="recent-searches">
        <p class="f-label">Buscas recentes</p>
        <div class="recent-list">${recents.map(r =>
          `<button data-recent="${esc(r)}">${esc(r)}</button>`).join('')}
          <button class="recent-clear" id="recent-clear">Limpar</button>
        </div>
      </div>` : ''}
      <div class="search-results" aria-live="polite">
        ${!q ? '<p class="empty">Digite para buscar em tudo que tu já salvaste.</p>'
          : hits.length ? `<p class="search-count">${plural(hits.length, 'resultado', 'resultados')}</p>` +
            hits.map(({ lk, cat, item, snippet, kind, textIndex }) => `
            <button class="word-row search-row" data-lk="${lk}" data-cat="${esc(cat.id)}"
              data-term="${esc(item.term)}" data-kind="${kind}" data-text-index="${textIndex ?? ''}">
              <span class="search-term" lang="${lk === 'ja' ? 'ja' : 'en'}">${esc(item.term)}${item.reading ? ` <span class="pron">${esc(item.reading)}</span>` : ''}${item.favorite ? ' ★' : ''}</span>
              <span class="search-meta">${lk === 'en' ? 'English' : '日本語'} · ${esc(cat.title)}${item.learned ? ' · aprendido' : ''}${item.tags?.length ? ` · ${item.tags.map(esc).join(', ')}` : ''}</span>
              <span class="search-meaning">${esc(snippet || item.meaning)}</span>
            </button>`).join('')
          : `<p class="empty">Nada encontrado para “${esc(query.trim())}” com esses filtros.</p>`}
      </div>
    </section>
    ${bottomNav('search')}</div>`;
  const input = document.getElementById('search-input');
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  const remember = value => {
    const v = value.trim();
    if (v.length < 2) return;
    META.recentSearches = [v, ...(META.recentSearches || [])
      .filter(r => r.toLowerCase() !== v.toLowerCase())].slice(0, 8);
    saveMeta();
  };
  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { remember(input.value); showSearch(input.value, filters); }, 180);
  });
  const refilter = () => showSearch(input.value, {
    lk: document.getElementById('sf-lang').value,
    cat: document.getElementById('sf-cat').value,
    state: document.getElementById('sf-state').value
  });
  document.getElementById('sf-lang').addEventListener('change', () => {
    filters.cat = 'all'; refilter();
  });
  document.getElementById('sf-cat').addEventListener('change', refilter);
  document.getElementById('sf-state').addEventListener('change', refilter);
  document.getElementById('sf-clear').addEventListener('click', () =>
    showSearch(input.value, { lk: 'all', cat: 'all', state: 'all' }));
  document.querySelectorAll('[data-recent]').forEach(b => b.addEventListener('click', () =>
    showSearch(b.dataset.recent, filters)));
  document.getElementById('recent-clear')?.addEventListener('click', () => {
    META.recentSearches = []; saveMeta(); showSearch('', filters);
  });
  document.getElementById('search-back').addEventListener('click', () =>
    lang ? showMenu() : showHome());
  document.querySelectorAll('.search-row').forEach(b => b.addEventListener('click', () => {
    remember(query);
    lang = b.dataset.lk;
    if (b.dataset.kind === 'text') { textIndex = Number(b.dataset.textIndex || 0); showText(); return; }
    const cat = DATA.languages[lang].categories.find(c => c.id === b.dataset.cat);
    const item = cat.items.find(i => i.term === b.dataset.term);
    if (['collocations','chunks','phrasal-verbs','idioms','expressoes'].includes(cat.id)) {
      const base = item.base || item.term.split(/\s+/)[0];
      showCategory(cat, base.charAt(0).toUpperCase(), base);
    } else showCategory(cat, null, item.term);
  }));
}

/* ---------- tela de categoria ---------- */
const GOJUON_ORDER = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん' +
  'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉゃゅょっゎ';
const kataToHira = s => [...String(s)].map(ch => {
  const c = ch.codePointAt(0);
  return (c >= 0x30A1 && c <= 0x30F6) ? String.fromCodePoint(c - 0x60) : ch;
}).join('');
function sortKeyOf(item) { return lang === 'ja' ? kataToHira(item.reading || item.term) : item.term; }
function compareItems(a, b) {
  if (lang !== 'ja') return a.term.localeCompare(b.term, 'en', { sensitivity: 'base' });
  const ka = sortKeyOf(a), kb = sortKeyOf(b);
  const n = Math.max(ka.length, kb.length);
  for (let i = 0; i < n; i++) {
    const ia = GOJUON_ORDER.indexOf(ka[i]), ib = GOJUON_ORDER.indexOf(kb[i]);
    if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  }
  return ka.localeCompare(kb, 'ja');
}
const GOJUON_KATA = ['ア','カ','サ','タ','ナ','ハ','マ','ヤ','ラ','ワ'];
const hiraToKata = s => [...String(s)].map(ch => {
  const c = ch.codePointAt(0);
  return (c >= 0x3041 && c <= 0x3096) ? String.fromCodePoint(c + 0x60) : ch;
}).join('');
function initialKey(item, cat = null) {
  const term = typeof item === 'string' ? item : (item.reading || item.term);
  if (lang === 'ja') {
    const ch = kataToHira(term)[0] || '';
    const row = GOJUON.find(r => GOJUON_ROWS[r].includes(ch) || GOJUON_ROWS[r].includes(term[0])) || ch;
    return cat?.id === 'katakana' ? hiraToKata(row) : row; // índice em katakana na tela de Katakana
  }
  return (term[0] || '').toUpperCase();
}

function showCategory(cat, letter = null, selected = null) {
  setRoute(`#/${lang}/${cat.id}${letter || selected ? `?${new URLSearchParams({ ...(letter ? {letter} : {}), ...(selected ? {selected} : {}) })}` : ''}`);
  stopAudio();
  if (['collocations','chunks','phrasal-verbs','idioms','expressoes'].includes(cat.id)) return showFlowCategory(cat, letter, selected);
  const items = [...(cat.items || [])].sort(compareItems);
  const allLetters = lang === 'ja' ? (cat.id === 'katakana' ? GOJUON_KATA : GOJUON)
    : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const present = new Set(items.map(i => initialKey(i, cat)));
  const letters = allLetters.filter(l => present.has(l)); // sem alfabeto inútil
  const visible = letter ? items.filter(i => initialKey(i, cat) === letter) : items;
  const current = visible.find(i => i.term === selected) || visible[0] || null;
  if (current) recordLastOpened(lang, cat.id, current, 'item');

  app.innerHTML = `
    <div class="book">${spiral()}${tabsNav(cat.id)}
    <section class="page flip">
    <header class="cat-head">
      <button class="back" id="back">${ICON.back} menu</button>
      <h1>${ransom(cat.title)}</h1>
      ${searchBtn()}
      <button class="add-btn" id="add-item">${ICON.plus} Adicionar</button>
    </header>
    <div class="cat-grid">
      ${items.length ? `<nav class="letters" aria-label="Índice por letra">
        <button data-letter="" class="${letter ? '' : 'sel'}" aria-pressed="${!letter}" title="Todas as letras">todas</button>
        ${letters.map(l => `<button data-letter="${l}" aria-pressed="${letter === l}"
          class="${letter === l ? 'sel' : ''}">${l}</button>`).join('')}
      </nav>
      <ul class="word-list">
        ${visible.length ? '' : '<li class="empty-note">Nada com essa letra ainda.</li>'}
        ${visible.map(i => `<li><label class="batch-check" hidden><input type="checkbox" data-batch-id="${esc(i.id)}" aria-label="Selecionar ${esc(i.term)}"></label><button data-term="${esc(i.term)}" ${current && i.term === current.term ? 'aria-current="true"' : ''}
          class="${current && i.term === current.term ? 'sel' : ''}">${i.favorite ? '★ ' : ''}${esc(i.term)}</button></li>`).join('')}
      </ul>` : ''}
      ${items.length ? `<div class="batch-tools">
        <button id="batch-toggle" aria-pressed="false">Selecionar vários</button>
        <span id="batch-actions" hidden>
          <button data-batch="learned">Marcar aprendidos</button>
          <button data-batch="favorite">Favoritar</button>
          <button data-batch="delete" class="danger">Apagar</button>
        </span></div>` : ''}
      <article class="detail">
        ${current ? `
          <div class="cat-tag">${esc(cat.title)}</div>
          <h2><span class="hl">${current.reading?`<ruby>${esc(current.term)}<rt>${esc(current.reading)}</rt></ruby>`:esc(current.term)}</span></h2>
          ${lang==='ja'?`<p class="ja-tags"><span>${esc(cat.title)}</span>${current.type?`<span>${esc(current.type)}</span>`:''}<span>${current.anki?'no Anki':'fora do Anki'}</span></p>`:''}
          ${(current.type||current.pronunciation)?`<p class="word-type">${esc(current.type||'')} ${current.pronunciation?`<span class="pron">${esc(current.pronunciation)}</span>`:''}</p>`:''}

          ${current.definition?`<div class="dict-sec"><h3>Definição</h3><p>${esc(current.definition)}</p></div>`:''}
          <div class="dict-sec"><h3>Significado</h3><p class="meaning"><span class="hl">${esc(current.meaning)}</span></p></div>
          ${current.sentence ? `<div class="dict-sec"><h3>Exemplo</h3><p class="sentence">“${esc(current.sentence)}”</p>${current.sentenceTranslation?`<p class="sentence-meaning">${esc(current.sentenceTranslation)}</p>`:''}</div>` : ''}
          ${current.sentenceMeaning && !current.sentenceTranslation ? `<p class="sentence-meaning">${esc(current.sentenceMeaning)}</p>` : ''}
          ${current.collocations?.length ? `<div class="dict-sec"><h3>Collocations</h3><p class="collocs">${current.collocations.slice(0,2).map(esc).join('<br>')}</p></div>` : ''}
          ${current.chunks?.length ? `<div class="dict-sec"><h3>Chunks</h3><p class="collocs">${current.chunks.slice(0,2).map(esc).join('<br>')}</p></div>` : ''}
          ${statusHtml(lang, cat.id, current, 'item')}
          <p class="anki">Está no Anki: ${current.anki ? 'Sim' : 'Não'}${current.learned ? ' · <span class="learned-tag">já aprendi ✓</span>' : ''}${current.favorite ? ' · favorito ★' : ''}${current.tags?.length ? ` · etiquetas: ${current.tags.map(esc).join(', ')}` : ''}</p>
          <div class="item-tools">
            <button id="speak-item">${ICON.phones} Ouvir palavra</button>${current.sentence ? `<button id="speak-example">Ouvir exemplo</button>` : ""}<button id="learned-item">${current.learned ? '↩ ainda não aprendi' : '✓ já aprendi'}</button>
            <button id="favorite-item" aria-pressed="${!!current.favorite}">${current.favorite ? '★ favorito' : '☆ favoritar'}</button>
            <button id="edit-item">${ICON.pen} Editar</button>
            <button id="del-item" class="danger">${ICON.trash} Apagar</button>
          </div>`
        : `<p class="empty">Ainda não tem nada em ${esc(cat.title)}. Toca em <strong>Adicionar</strong>
             pra escrever o primeiro item, colar um texto ou importar do Anki em Configurações.</p>
             <div class="item-tools"><button data-empty-quickadd>Colar texto</button>
             <button data-empty-settings>Configurações</button></div>`}
      </article>
    </div>
    </section>
    ${bottomNav(lang)}
    </div>`;
  document.getElementById('back').addEventListener('click', showMenu);
  bindTabs(); bindSearch();
  document.getElementById('add-item').addEventListener('click', () => showItemForm(cat, null));
  if (current) {
    document.getElementById('learned-item').addEventListener('click', () => {
      current.learned = !current.learned;
      stampRecord(current);
      recordActivity(current.learned ? 'learned' : 'edited',
        { lang, categoryId: cat.id, item: current,
          detail: current.learned ? 'Marcada como aprendida' : 'Voltou para p/ aprender',
          study: current.learned });
      saveLocal(); showCategory(cat, letter, current.term);
    });
    document.getElementById('speak-item').addEventListener('click', () => speakOnce(current.term, lang));
    document.getElementById('speak-example')?.addEventListener('click', () => speakOnce(current.sentence, lang));
    document.getElementById('favorite-item').addEventListener('click', () => {
      current.favorite = !current.favorite; saveLocal(); showCategory(cat, letter, current.term);
    });
    document.getElementById('edit-item').addEventListener('click', () => showItemForm(cat, current));
    document.getElementById('del-item').addEventListener('click', () =>
      deleteWithUndo(`Apagar “${current.term}” de ${cat.title}?`,
        () => { cat.items = cat.items.filter(i => i !== current); return { item: current, lang, categoryId: cat.id }; },
        () => showCategory(cat, letter)));
  }
  document.getElementById('batch-toggle')?.addEventListener('click', e => {
    const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
    e.currentTarget.setAttribute('aria-pressed', String(on));
    e.currentTarget.textContent = on ? 'Cancelar seleção' : 'Selecionar vários';
    document.getElementById('batch-actions').hidden = !on;
    app.querySelectorAll('.batch-check').forEach(x => x.hidden = !on);
  });
  app.querySelectorAll('[data-batch]').forEach(b => b.addEventListener('click', async () => {
    const ids = new Set([...app.querySelectorAll('[data-batch-id]:checked')].map(x => x.dataset.batchId));
    const chosen = (cat.items || []).filter(i => ids.has(i.id));
    if (!chosen.length) { showToast('Seleciona pelo menos um item.'); return; }
    if (b.dataset.batch === 'delete') {
      await deleteWithUndo(`Apagar ${chosen.length} itens de ${cat.title}?`, () => {
        cat.items = cat.items.filter(i => !ids.has(i.id));
        return chosen.map(item => ({ item, lang, categoryId: cat.id }));
      }, () => showCategory(cat, letter));
      return;
    }
    snapshotBase('antes de ação em lote');
    chosen.forEach(i => {
      if (b.dataset.batch === 'learned') {
        if (!i.learned) {
          i.learned = true; stampRecord(i);
          recordActivity('learned', { lang, categoryId: cat.id, item: i,
            detail: 'Marcada como aprendida em lote', study: true });
        }
      } else i.favorite = true;
    });
    saveLocal(); showCategory(cat, letter, current?.term || null);
    showToast(`${chosen.length} itens atualizados.`);
  }));
  app.querySelectorAll('[data-letter]').forEach(b =>
    b.addEventListener('click', () => showCategory(cat, b.dataset.letter || null)));
  app.querySelectorAll('[data-term]').forEach(b =>
    b.addEventListener('click', () => showCategory(cat, letter, b.dataset.term)));
}


/* fluxo letra → palavra pura → itens que contêm a palavra
   (Collocations/Chunks/Phrasal/Idioms/Expressões)
   Passo 2 mostra só a palavra pura, nunca o termo inteiro. Clicar na
   palavra pura abre o passo 3 com os itens que contêm essa palavra.
   A palavra pura vem do campo headword, se houver; senão é derivada
   dos tokens do termo (hífen e espaço separam). */
const FLOW_STOPWORDS=new Set(['a','an','the','of','to','in','on','at','for','with','and','or','your','my','his','her','their','it','is','be']);
function flowWordsOf(item){
  const hw=String(item?.headword||'').trim();
  if(hw) return [hw];
  const term=String(item?.term||'').trim();
  if(!term) return [];
  if(lang==='ja'){
    const parts=term.split(/[\s・、，。／/]+/).map(x=>x.trim()).filter(Boolean);
    return parts.length?parts:[term];
  }
  const toks=term.split(/[^A-Za-zÀ-ÿ']+/).filter(Boolean)
    .filter(t=>!FLOW_STOPWORDS.has(t.toLowerCase()));
  return toks.length?toks:[term];
}
function flowHead(item){ return flowWordsOf(item)[0]||''; }
function flowInitial(w){
  if(lang==='ja'){
    const ch=kataToHira(w)[0]||'';
    return GOJUON.find(r=>GOJUON_ROWS[r].includes(ch)||GOJUON_ROWS[r].includes(w[0]))||ch;
  }
  return (w[0]||'').toUpperCase();
}
function showFlowCategory(cat, letter=null, word=null){
  setRoute(`#/${lang}/${cat.id}${letter || word ? `?${new URLSearchParams({ ...(letter ? {letter} : {}), ...(word ? {selected: word} : {}) })}` : ''}`);
  const items=[...(cat.items||[])].sort(compareItems);
  const letters=lang==='ja'?GOJUON:'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  // Se veio o termo inteiro (ex.: voltar do formulário), reduz à palavra pura.
  if(word){
    const exact=items.find(i=>i.term.toLowerCase()===String(word).toLowerCase());
    const pure=exact?flowHead(exact):flowWordsOf({term:word})[0];
    if(pure && pure.toLowerCase()!==String(word).toLowerCase()) word=pure;
    if(!letter && word) letter=flowInitial(word);
  }
  const present=new Set(items.flatMap(i=>flowWordsOf(i).map(flowInitial)));
  const words=letter?[...new Map(items.flatMap(i=>flowWordsOf(i))
    .filter(w=>flowInitial(w)===letter)
    .map(w=>[w.toLowerCase(),w])).values()]
    .sort((a,b)=>lang==='ja'?a.localeCompare(b,'ja'):a.localeCompare(b,'en',{sensitivity:'base'})):[];
  const chosen=word?items.filter(i=>flowWordsOf(i)
    .some(w=>w.toLowerCase()===String(word).toLowerCase())):[];
  if(chosen[0]) recordLastOpened(lang,cat.id,chosen[0],'item');
  app.innerHTML=`<div class="book">${spiral()}${tabsNav(cat.id)}<section class="page flip">
    <header class="cat-head"><button class="back" id="back">${ICON.back} menu</button><h1>${ransom(cat.title)}</h1>${searchBtn()}
    <button class="add-btn" id="add-item">${ICON.plus} Adicionar</button></header>
    ${items.length ? '' : `<p class="empty">Ainda não tem nada em ${esc(cat.title)}. Toca em <strong>Adicionar</strong> pra escrever o primeiro item — primeiro a palavra base, depois o item inteiro — colar um texto ou importar do Anki em Configurações.</p>
    <div class="item-tools"><button data-empty-quickadd>Colar texto</button><button data-empty-settings>Configurações</button></div>`}
    ${items.length ? `<div class="flow">
      <div class="flow-step"><h3>1 · Letra</h3><div class="flow-letters">${letters.filter(l=>present.has(l)).map(l=>`<button data-fl="${l}" aria-pressed="${letter===l}" class="${letter===l?'sel':''}">${l}</button>`).join('')}</div></div>
      ${letter?`<div class="flow-step pop-in"><h3>2 · Palavra</h3><input class="flow-search" id="flow-search" type="search" placeholder="digitar / pesquisar a palavra…" autocomplete="off"><div class="flow-words" id="flow-words">${words.map((w,i)=>`<button data-fw="${esc(w)}" aria-pressed="${!!(word&&w.toLowerCase()===word.toLowerCase())}" style="animation-delay:${i*45}ms" class="${word&&w.toLowerCase()===word.toLowerCase()?'sel':''}">${esc(w)}</button>`).join('')||'<p class="empty">Nada com essa letra ainda.</p>'}<p class="empty flow-none" id="flow-none" hidden>Nenhuma palavra com esse filtro. Limpa a busca ou escolhe outra letra.</p></div></div>`:''}
      ${word?`<div class="flow-step pop-in" id="flow-results"><h3>3 · ${esc(cat.title)} — ${esc(word)}</h3>${chosen.map((i,idx)=>`<article class="flow-item" style="animation-delay:${idx*110}ms"><strong>${esc(i.term)}</strong>${i.reading?`<span class="pron"> ${esc(i.reading)}</span>`:''}<p class="flow-meaning">${esc(i.meaning)}</p>${i.definition?`<p class="flow-def">${esc(i.definition)}</p>`:''}${i.sentence?`<p class="sentence">“${esc(i.sentence)}”</p>`:''}${(i.sentenceTranslation||i.sentenceMeaning)?`<p class="sentence-meaning">${esc(i.sentenceTranslation||i.sentenceMeaning)}</p>`:''}${statusHtml(lang,cat.id,i,'item')}<div class="item-tools small"><button data-speak="${esc(i.term)}">${ICON.phones} Ouvir</button><button data-learned="${esc(i.term)}">${i.learned ? '↩ ainda não aprendi' : '✓ já aprendi'}</button><button data-edit="${esc(i.term)}">${ICON.pen} Editar</button><button data-del="${esc(i.term)}" class="danger">${ICON.trash} Apagar</button></div></article>`).join('')}</div>`:''}
    </div>` : ''}</section>${bottomNav(lang)}</div>`;
  document.getElementById('back').addEventListener('click',showMenu); bindTabs(); bindSearch();
  document.getElementById('add-item').addEventListener('click',()=>showItemForm(cat,null));
  app.querySelectorAll('[data-fl]').forEach(b=>b.addEventListener('click',()=>showFlowCategory(cat,b.dataset.fl)));
  document.getElementById('flow-search')?.addEventListener('input',e=>{
    const q=fold(e.target.value.trim());
    let visibleCount=0, selectedVisible=false;
    app.querySelectorAll('[data-fw]').forEach(b=>{
      const show=!q||fold(b.dataset.fw).includes(q);
      b.style.display=show?'':'none';
      if(show){visibleCount++; if(b.classList.contains('sel')) selectedVisible=true;}
      if(q&&!show){b.classList.remove('sel');b.setAttribute('aria-pressed','false');}
    });
    const none=document.getElementById('flow-none'); if(none) none.hidden=visibleCount>0;
    /* sem resultado (ou palavra escolhida fora do filtro): passo 3 some,
       nada de resultado velho na tela */
    const results=document.getElementById('flow-results');
    if(results) results.hidden = !!q && !selectedVisible;
  });
  app.querySelectorAll('[data-fw]').forEach(b=>b.addEventListener('click',()=>showFlowCategory(cat,letter,b.dataset.fw)));
  app.querySelectorAll('[data-learned]').forEach(b=>b.addEventListener('click',()=>{const it=items.find(i=>i.term===b.dataset.learned); it.learned=!it.learned; stampRecord(it); recordActivity(it.learned?'learned':'edited',{lang,categoryId:cat.id,item:it,detail:it.learned?'Marcada como aprendida':'Voltou para p/ aprender',study:it.learned}); saveLocal(); showFlowCategory(cat,letter,word);}));
  app.querySelectorAll('[data-speak]').forEach(b=>b.addEventListener('click',()=>speakOnce(b.dataset.speak, lang)));
  app.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>showItemForm(cat,items.find(i=>i.term===b.dataset.edit))));
  app.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click',()=>{const it=items.find(i=>i.term===b.dataset.del); deleteWithUndo(`Apagar “${it.term}”?`,()=>{cat.items=cat.items.filter(i=>i!==it);return {item:it,lang,categoryId:cat.id};},()=>showFlowCategory(cat,letter,word));}));
}

/* ---------- texto com áudio ---------- */
function highlight(text, words) {
  /* passada única: regex combinada (mais longa primeiro) sobre o texto cru.
     O jeito antigo substituía palavra por palavra no HTML já marcado e uma
     palavra podia casar dentro do <mark> anterior, aninhando/quebrando o
     HTML e escondendo trecho do texto com as tags ligadas. */
  const list = [...new Set((words || []).map(w => String(w).trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  if (!list.length) return esc(text);
  const re = new RegExp(`(${list.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return String(text).split(re).map((part, i) =>
    i % 2 ? `<mark>${esc(part)}</mark>` : esc(part)).join('');
}

/* ---------- textos com áudio: destaque palavra/frase/parágrafo ---------- */
let textMarkMode = 'word';   // 'word' | 'phrase' | 'paragraph'
let textMarkOpen = false;
let lastReaderRoute = '';
const paragraphsOf = text =>
  String(text || '').split(/\n+/).map(p => p.trim()).filter(Boolean).length
    ? String(text || '').split(/\n+/).map(p => p.trim()).filter(Boolean)
    : [String(text || '')];
const normMark = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
function textHighlights(t) {
  if (!Array.isArray(t.highlights)) t.highlights = [];
  return t.highlights;
}
function toggleTextHighlight(t, kind, text, paraIdx = null) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return false;
  const list = textHighlights(t);
  const at = list.findIndex(h => h.kind === kind && normMark(h.text) === normMark(clean) &&
    (kind !== 'paragraph' || h.paraIdx === paraIdx));
  if (at >= 0) list.splice(at, 1);
  else list.push({ id: `hl-${Date.now().toString(36)}-${list.length}`, kind,
    text: clean, paraIdx });
  saveLocal();
  return at < 0;
}
function markWordsFor(t, unknown) {
  const fromHighlights = textHighlights(t)
    .filter(h => h.kind === 'word')
    .map(h => h.text)
    .filter(text => !(text.split(/\s+/).length === 1 && isLearned(text)));
  const legacy = (t.userMarks || []).filter(text => !isLearned(text));
  return [...unknown, ...fromHighlights, ...legacy];
}
function renderStudySentence(sentence, t, unknown) {
  const phrases = [...new Set(textHighlights(t).filter(h => h.kind === 'phrase')
    .map(h => h.text.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  const words = markWordsFor(t, unknown);
  if (!phrases.length) return highlight(sentence, words);
  const re = new RegExp(`(${phrases.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return String(sentence).split(re).map((part, i) => i % 2
    ? `<span class="user-phrase-mark">${highlight(part, words)}</span>`
    : highlight(part, words)).join('');
}
const meaningOf = (L, term) => {
  for (const hit of findVocabAll(L, term)) {
    const meaning = hit.item.meaning?.trim();
    if (meaning && meaning !== '(significado a preencher)') return meaning;
  }
  return '';
};
const wordRowHtml = (L, w, learned) => `
  <li class="text-word-row">
    <span class="text-word-main"><span class="text-word">${esc(w)}</span>
      <span class="text-word-translation">${esc(meaningOf(L, w) || 'sem tradução ainda')}</span></span>
    ${learned
      ? `<span class="learned-actions"><span class="learned-tag">aprendida</span>
          <button class="learn-btn" data-unlearn="${esc(w)}"
            title="Voltar para Palavra p/ aprender">↩ voltar</button></span>`
      : `<button class="learn-btn" data-learn="${esc(w)}" title="Já aprendi — sai do grifo">✓ já aprendi</button>`}
  </li>`;

function toggleTextStudied(t) {
  t.studied = !t.studied;
  stampRecord(t);
  recordActivity(t.studied ? 'text-studied' : 'edited',
    { lang, categoryId: 'texto-com-audio', text: t,
      detail: t.studied ? 'Marcado como estudado' : 'Voltou para não estudado',
      study: t.studied });
  saveLocal();
}
/* lista dos textos já estudados: grifar/marcar se foi estudado ou não */
function showTextList() {
  setRoute(`#/${lang}/texts`);
  stopAudio();
  const L = DATA.languages[lang];
  const texts = L.texts || [];
  app.innerHTML = `
    <div class="book">${spiral()}${tabsNav('texto-com-audio')}
    <section class="page flip">
    <header class="cat-head">
      <button class="back" id="back">${ICON.back} menu</button>
      <h1 class="texts-title">${ransom('Texto com áudio')}</h1>
      ${searchBtn()}
      <button class="add-btn" id="add-text">${ICON.plus} Novo texto</button>
    </header>
    <p class="text-list-hint">Textos já estudados — toca no título pra abrir.
      Marca como estudado quando terminar de revisar.</p>
    ${texts.length ? `<ul class="text-list">${texts.map((t, i) => `
      <li class="text-row ${t.studied ? 'studied' : ''}">
        <button class="text-open" data-open="${i}">
          <span class="text-title">${ICON.phones} ${esc(t.title)}</span>
          <span class="text-meta">${plural((t.newWords || []).filter(w => !isLearned(w)).length, 'palavra nova', 'palavras novas')}${t.anki ? ' · no Anki' : ''}</span>
        </button>
        <button class="studied-toggle ${t.studied ? 'is-studied' : ''}" data-studied="${i}" aria-pressed="${!!t.studied}"
          title="${t.studied ? 'Estudado — tocar pra desmarcar' : 'Marcar como estudado'}">
          ${t.studied ? 'Estudado ✓' : 'Marcar estudado'}</button>
      </li>`).join('')}</ul>`
    : `<p class="empty">Ainda não tem texto aqui. Toca em <strong>Novo texto</strong> para
       escrever um texto de estudo.</p>`}
    </section>
    ${bottomNav(lang)}
    </div>`;
  document.getElementById('back').addEventListener('click', showMenu);
  bindTabs(); bindSearch();
  document.getElementById('add-text').addEventListener('click', () => showTextForm(null));
  app.querySelectorAll('[data-open]').forEach(b =>
    b.addEventListener('click', () => { textIndex = +b.dataset.open; showText(); }));
  app.querySelectorAll('[data-studied]').forEach(b =>
    b.addEventListener('click', () => {
      const t = texts[+b.dataset.studied];
      toggleTextStudied(t); showTextList();
    }));
}

function showText() {
  const readerRoute = `#/${lang}/texts/${textIndex}`;
  if (readerRoute !== lastReaderRoute) textMarkOpen = false;
  lastReaderRoute = readerRoute;
  setRoute(readerRoute);
  stopAudio();
  const L = DATA.languages[lang];
  const texts = L.texts || [];
  const t = texts[textIndex];
  if (!t) return showTextList();
  recordLastOpened(lang, 'texto-com-audio', t, 'text');
  const unknown = (t.newWords || []).filter(w => !isLearned(w));
  const learnedWords = (t.newWords || []).filter(w => isLearned(w));
  const paras = paragraphsOf(t.text);
  let sentenceCursor = 0;
  const paraHtml = paras.map((para, paraIdx) => {
    const sentences = sentencesOf(para);
    const marked = textHighlights(t).some(h => h.kind === 'paragraph' && h.paraIdx === paraIdx);
    const inner = sentences.map(sentence => {
      const i = sentenceCursor++;
      return `<span class="sentence-span" data-sentence="${i}" data-para="${paraIdx}">${renderStudySentence(sentence, t, unknown)}</span>`;
    }).join(lang === 'ja' ? '' : ' ');
    return `<p class="study-para ${marked ? 'user-para-mark' : ''}" data-para="${paraIdx}">${inner}</p>`;
  }).join('');
  const totalSentences = sentenceCursor;
  const highlights = textHighlights(t);
  app.innerHTML = `
    <div class="book">${spiral()}${tabsNav('texto-com-audio')}
    <section class="page flip">
    <header class="cat-head reader-head">
      <button class="back" id="back">${ICON.back} textos</button>
      <h1 class="texts-title">${ransom('Texto com áudio')}</h1>
      ${searchBtn()}
      <button class="add-btn" id="add-text">${ICON.plus} Novo texto</button>
    </header>
    <p class="reader-eyebrow">Texto com áudio · ${lang === 'en' ? 'English' : '日本語'}</p>
    <h2 class="study-title">${ransom(t.title, 'ransom-text-title')}</h2>
    ${statusHtml(lang, 'texto-com-audio', t, 'text')}
    <div class="reader-mode" role="group" aria-label="Modo do texto">
      <button type="button" id="reader-read" class="sel" aria-pressed="true">Ler</button>
      <button type="button" id="reader-highlight" aria-pressed="false">Destacar</button>
    </div>
    <p class="mark-legend" id="mark-legend" aria-label="Legenda das marcações" hidden>
      <span><mark>palavra p/ aprender</mark></span>
      <span><span class="legend-phrase">frase destacada</span></span>
      <span><span class="legend-paragraph">parágrafo destacado</span></span>
    </p>
    <div class="text-grid">
      <div class="study-text" lang="${lang === 'ja' ? 'ja' : 'en'}">${paraHtml}</div>
      <aside class="new-words vocab-summary">
        <details class="vocab-details" open>
        <summary><span>Vocabulário do texto</span><strong>${unknown.length} p/ aprender · ${learnedWords.length} aprend.</strong></summary>
        <h3>Palavra p/ aprender (${unknown.length})</h3>
        ${unknown.length ? `<ul>${unknown.map(w => wordRowHtml(L, w, false)).join('')}</ul>`
          : '<p class="empty">Nenhuma palavra p/ aprender. Seleciona uma palavra no texto e toca em Adicionar ao dicionário.</p>'}
        <h3 class="learned-head">Palavra aprendida (${learnedWords.length})</h3>
        ${learnedWords.length ? `<ul>${learnedWords.map(w => wordRowHtml(L, w, true)).join('')}</ul>`
          : '<p class="empty">Nenhuma palavra aprendida ainda.</p>'}
        </details>
      </aside>
    </div>
    <div class="player slim">
      <div class="progress" aria-hidden="true"><div id="bar" style="width:0%"></div></div>
      <div class="player-row">
        <button id="prev" title="Texto anterior" aria-label="Texto anterior" ${textIndex === 0 ? 'disabled' : ''}>${ICON.prevTrack}</button>
        <button id="play" class="play-btn" title="Ouvir" aria-label="Ouvir">${ICON.play}</button>
        <button id="restart" title="Ouvir do começo" aria-label="Ouvir do começo">${ICON.phones}</button>
        <button id="back-sentence" title="Frase anterior" aria-label="Frase anterior">${ICON.prev}</button>
        <button id="fwd" title="Avançar frase" aria-label="Avançar frase">${ICON.fwd}</button>
        <button id="next" title="Próximo texto" aria-label="Próximo texto" ${textIndex >= texts.length - 1 ? 'disabled' : ''}>${ICON.nextTrack}</button>
        <button id="repeat" class="player-mini" aria-pressed="false" title="Repetir o texto ao terminar">Repetir</button><button id="rate" class="player-mini" title="Velocidade da voz">${String(SETTINGS.audioRate).replace(".", ",")}×</button><span class="player-sep" aria-hidden="true"></span>
        <span class="player-title">${esc(t.title)}</span>
        <span class="player-time" id="ptime">00:00 / ~${fmtTime(estMsOf(t.text))} estimado</span>
      </div>
      <label class="player-seek"><span>Frase</span>
        <input type="range" id="sentence-seek" min="0" max="${Math.max(0, totalSentences - 1)}"
          step="1" value="0" aria-label="Ir para a frase">
        <span id="sentence-pos">1 de ${totalSentences}</span></label>
      <div class="voice-note" id="voice-note" hidden>
        <p>Sem voz de ${lang === 'en' ? 'inglês' : 'japonês'} neste aparelho/navegador — os botões de ouvir ficam desligados.
        Instala/ativa uma voz ${lang === 'en' ? 'em inglês' : 'em japonês'} nas configurações de
        texto-para-fala do aparelho, ou lê o texto destacado na tela.</p>
        <button id="copy-text" type="button">Copiar o texto</button>
      </div>
    </div>
    <section class="add-dict-guide" aria-label="Adicionar ao dicionário">
      <div>
        <strong>Adicionar ao dicionário</strong>
        <span>1. Seleciona uma palavra ou expressão no texto. 2. Toca no botão. 3. Preenche a tradução e salva.</span>
        <span class="selected-preview" id="selected-preview">Nenhuma seleção ainda.</span>
      </div>
      <button type="button" id="open-add-dict" class="add-dict-main">${ICON.bookPlus} Adicionar ao dicionário</button>
    </section>
    <footer class="text-footer">
      <div class="icon-row" role="toolbar" aria-label="Opções do texto">
        <button class="icon-btn" id="edit-text" title="Editar texto">${ICON.pencil}<span>Editar</span></button>
        <button class="icon-btn danger" id="del-text" title="Excluir texto">${ICON.trash}<span>Excluir</span></button>
        <button class="icon-btn ${t.anki ? 'on' : ''}" id="anki-toggle" aria-pressed="${!!t.anki}"
          title="Está no Anki: ${t.anki ? 'Sim' : 'Não'} (toca pra alternar)">${ICON.cards}<span>Anki${t.anki ? ' ✓' : ''}</span></button>
        <button class="icon-btn" id="mark-menu-btn" aria-expanded="false"
          title="Destacar palavra, frase ou parágrafo">${ICON.marker}<span>Destacar</span></button>
        <button class="icon-btn" id="dict-menu-btn" aria-expanded="false"
          title="Adicionar selecionado ao dicionário">${ICON.bookPlus}<span>Adicionar ao dicionário</span></button>
        <button id="studied-btn" class="studied-toggle ${t.studied ? 'is-studied' : ''}"
          aria-pressed="${!!t.studied}">${t.studied ? 'Estudado ✓' : 'Marcar estudado'}</button>
        <button class="icon-btn on" id="mark-toggle" aria-pressed="true"
          title="Ocultar etiquetas e grifos">${ICON.eye}<span>Tags ✓</span></button>
      </div>
      <div class="foot-pop mark-pop" id="mark-pop" hidden>
        <strong class="mark-label">Destacar:</strong>
        <div class="mark-mode" role="group" aria-label="Destacar palavra, frase ou parágrafo">
          ${[['word', 'Palavra'], ['phrase', 'Frase'], ['paragraph', 'Parágrafo']].map(([v, label]) =>
            `<button type="button" data-mark-mode="${v}" class="${textMarkMode === v ? 'sel' : ''}"
              aria-pressed="${textMarkMode === v}">${label}</button>`).join('')}
        </div>
        <span class="sel-label" id="mark-hint">Agora toca numa palavra do texto. Toca de novo no mesmo trecho para remover.</span>
        <button id="mark-btn">Destacar seleção</button>
        <button id="mark-close" type="button">Fechar destaque</button>
        ${highlights.length ? `<ul class="highlight-list" aria-label="Destaques deste texto">
          ${highlights.map(h => `<li><span class="highlight-kind">${{ word: 'palavra', phrase: 'frase', paragraph: 'parágrafo' }[h.kind] || h.kind}</span>
            <span class="highlight-text">${esc(h.text)}</span>
            <button type="button" data-remove-highlight="${esc(h.id)}"
              aria-label="Remover destaque ${esc(h.text)}">remover</button></li>`).join('')}
        </ul>` : ''}
      </div>
      <div class="foot-pop dict-pop" id="dict-pop" hidden>
        <strong class="dict-form-title">Adicionar ao dicionário</strong>
        <label class="dict-field">Palavra ou expressão
          <input id="dict-term" type="text" autocomplete="off" placeholder="Seleciona no texto ou digita aqui"></label>
        <label class="dict-field">Categoria
          <select id="dict-cat">${L.categories.filter(c => c.type !== 'texts').map(c =>
            `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')}</select></label>
        <label class="dict-field">Tradução (PT) *
          <input id="dict-meaning" type="text" autocomplete="off" required
            placeholder="tradução obrigatória"></label>
        <label class="dict-field">Exemplo (opcional)
          <input id="dict-example" type="text" autocomplete="off" placeholder="frase de exemplo"></label>
        <label class="dict-field">Estado
          <select id="dict-state">
            <option value="learning">Palavra p/ aprender</option>
            <option value="learned">Palavra aprendida</option>
          </select></label>
        <div class="dict-actions">
          <button id="sel-add-dict" type="button">${ICON.plus} Salvar no dicionário</button>
          <button id="dict-cancel" type="button">Cancelar</button>
        </div>
        <span class="dt-msg" id="sel-msg" role="status"></span>
      </div>
    </footer>
    </section>
    ${bottomNav(lang)}
    </div>`;
  document.getElementById('back').addEventListener('click', showTextList);
  bindTabs(); bindSearch();
  document.getElementById('add-text').addEventListener('click', () => showTextForm(null));
  document.getElementById('studied-btn').addEventListener('click', () => {
    toggleTextStudied(t); showText();
  });
  const setTextWordLearned = (term, learned, { feedback = true } = {}) => {
    const cleanTerm = String(term || '').trim();
    if (!cleanTerm) return;
    let hits = findVocabAll(L, cleanTerm);
    if (!hits.length) {
      /* Palavra só em newWords (ex.: verbete apagado/tombstone) não pode
         deixar o botão morto: cria o verbete já no estado escolhido. */
      const catId = textVocabCategoryId(lang, cleanTerm);
      const cat = L.categories.find(c => c.id === catId) ||
        L.categories.find(c => c.type !== 'texts');
      if (!cat) { showToast('Não achei uma categoria para guardar essa palavra.'); return; }
      META.tombstones = (META.tombstones || []).filter(tomb =>
        !(tomb.lang === lang && tomb.categoryId === cat.id &&
          vocabKey(tomb.label) === vocabKey(cleanTerm)));
      const item = stampRecord({ id: Core.stableId('item', lang, cat.id, cleanTerm),
        term: cleanTerm, meaning: '(significado a preencher)', sentence: '',
        anki: false, learned, favorite: false, tags: [], fromText: t.title }, true);
      (cat.items = cat.items || []).push(item);
      hits = [{ cat, item }];
    }
    let changed = false;
    for (const hit of hits) {
      if (!!hit.item.learned !== learned) changed = true;
      hit.item.learned = learned;
      stampRecord(hit.item);
    }
    if (learned) {
      t.highlights = textHighlights(t).filter(h =>
        !(h.kind === 'word' && normMark(h.text) === normMark(cleanTerm)));
      t.userMarks = (t.userMarks || []).filter(m => normMark(m) !== normMark(cleanTerm));
    }
    if (changed) {
      const primary = hits.find(hit => hit.item.meaning?.trim() &&
        hit.item.meaning.trim() !== '(significado a preencher)') || hits[0];
      recordActivity(learned ? 'learned' : 'edited',
        { lang, categoryId: primary.cat.id, item: primary.item,
          detail: learned ? `Aprendida no texto “${t.title}”`
            : `Voltou para p/ aprender no texto “${t.title}”`,
          study: learned });
    }
    saveLocal(); showText();
    if (feedback) {
      showToast(learned ? `“${cleanTerm}” marcada como aprendida ✓`
        : `“${cleanTerm}” voltou para Palavra p/ aprender.`,
        'Desfazer', () => setTextWordLearned(cleanTerm, !learned, { feedback: false }));
    }
  };
  app.querySelectorAll('[data-learn]').forEach(b =>
    b.addEventListener('click', () => setTextWordLearned(b.dataset.learn, true)));
  app.querySelectorAll('[data-unlearn]').forEach(b =>
    b.addEventListener('click', () => setTextWordLearned(b.dataset.unlearn, false)));
  document.getElementById('edit-text').addEventListener('click', () => showTextForm(t));
  document.getElementById('del-text').addEventListener('click', () =>
    deleteWithUndo(`Apagar o texto “${t.title}”?`, () => {
      L.texts = L.texts.filter(x => x !== t);
      textIndex = Math.max(0, Math.min(textIndex, L.texts.length - 1));
      return { text: t, lang, categoryId: 'texto-com-audio' };
    }, showTextList));
  document.getElementById('prev').addEventListener('click', () => { textIndex--; showText(); });
  document.getElementById('next').addEventListener('click', () => { textIndex++; showText(); });
  document.getElementById('play').addEventListener('click', () => togglePlay(t));
  document.getElementById('fwd').addEventListener('click', () => advance(t));
  document.getElementById('back-sentence').addEventListener('click', () =>
    speakFrom(t, Math.max(0, (player?.sentenceIdx || 0) - 1)));
  document.getElementById('sentence-seek').addEventListener('change', e =>
    speakFrom(t, Number(e.target.value)));
  document.getElementById('restart').addEventListener('click', () => speakFrom(t, 0));
  const repBtn = document.getElementById('repeat');
  repBtn.classList.toggle('sel', !!window.__lexicoRepeat);
  repBtn.setAttribute('aria-pressed', String(!!window.__lexicoRepeat));
  repBtn.addEventListener('click', () => { window.__lexicoRepeat = !window.__lexicoRepeat;
    repBtn.classList.toggle('sel', window.__lexicoRepeat);
    repBtn.setAttribute('aria-pressed', String(window.__lexicoRepeat)); });
  document.getElementById('rate').addEventListener('click', e => {
    const rates = [0.75, 1, 1.25, 1.5];
    SETTINGS.audioRate = rates[(rates.indexOf(SETTINGS.audioRate) + 1) % rates.length];
    saveSettings();
    e.currentTarget.textContent = String(SETTINGS.audioRate).replace('.', ',') + '×'; });
  document.getElementById('copy-text')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(t.text); showToast('Texto copiado.'); }
    catch { showToast('Não consegui copiar neste aparelho.'); }
  });
  const updateVoiceUI = () => {
    const hasVoice = useEleven() || nativeTts() || ('speechSynthesis' in window && speechSynthesis.getVoices().length > 0);
    for (const id of ['play', 'restart', 'fwd']) {
      const b = document.getElementById(id);
      if (b) { b.disabled = !hasVoice; b.title = hasVoice ? b.title : 'Sem voz disponível neste aparelho/navegador'; }
    }
    const note = document.getElementById('voice-note');
    if (note) note.hidden = hasVoice;
    if (!hasVoice) {
      const pt = document.getElementById('ptime');
      if (pt) pt.textContent = 'sem voz neste aparelho';
    }
    return hasVoice;
  };
  if (!updateVoiceUI() && 'speechSynthesis' in window) {
    speechSynthesis.addEventListener?.('voiceschanged', updateVoiceUI, { once: true });
    setTimeout(updateVoiceUI, 800);
  }
  let syncMarkMode = null;
  const openPop = (btnId, popId, open = true) => {
    document.querySelectorAll('.foot-pop').forEach(x => x.hidden = true);
    document.querySelectorAll('.icon-btn[aria-expanded]').forEach(x => {
      x.setAttribute('aria-expanded', 'false'); x.classList.remove('on');
    });
    const el = document.getElementById(popId);
    const btn = document.getElementById(btnId);
    el.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.classList.toggle('on', open);
    if (popId === 'mark-pop') textMarkOpen = open;
    const legend = document.getElementById('mark-legend');
    if (legend) legend.hidden = !textMarkOpen;
    const readBtn = document.getElementById('reader-read');
    const highlightBtn = document.getElementById('reader-highlight');
    if (readBtn && highlightBtn) {
      readBtn.classList.toggle('sel', !textMarkOpen);
      readBtn.setAttribute('aria-pressed', String(!textMarkOpen));
      highlightBtn.classList.toggle('sel', textMarkOpen);
      highlightBtn.setAttribute('aria-pressed', String(textMarkOpen));
    }
    if (syncMarkMode) syncMarkMode();
  };
  const pop = (btnId, popId) => document.getElementById(btnId).addEventListener('click', () => {
    const el = document.getElementById(popId);
    openPop(btnId, popId, el.hidden);
  });
  pop('mark-menu-btn', 'mark-pop');
  pop('dict-menu-btn', 'dict-pop');
  document.getElementById('reader-read').addEventListener('click', () =>
    openPop('mark-menu-btn', 'mark-pop', false));
  document.getElementById('reader-highlight').addEventListener('click', () =>
    openPop('mark-menu-btn', 'mark-pop', true));
  if (window.matchMedia('(max-width: 640px)').matches)
    document.querySelector('.vocab-details')?.removeAttribute('open');
  if (textMarkOpen) openPop('mark-menu-btn', 'mark-pop', true);
  const markHints = {
    word: 'Agora toca numa palavra do texto. Toca de novo na mesma palavra para remover.',
    phrase: 'Agora toca numa frase do texto. Toca de novo na mesma frase para remover.',
    paragraph: 'Agora toca num parágrafo do texto. Toca de novo no mesmo parágrafo para remover.'
  };
  syncMarkMode = () => {
    app.querySelectorAll('[data-mark-mode]').forEach(b => {
      const sel = b.dataset.markMode === textMarkMode;
      b.classList.toggle('sel', sel); b.setAttribute('aria-pressed', String(sel));
    });
    document.getElementById('mark-hint').textContent = markHints[textMarkMode];
    document.querySelector('.study-text')?.classList.toggle('marking', textMarkOpen);
    app.querySelectorAll('[data-sentence]').forEach(el => {
      if (textMarkOpen) { el.tabIndex = 0; el.setAttribute('role', 'button');
        el.setAttribute('aria-label', `Destacar ${{ word: 'palavra', phrase: 'frase', paragraph: 'parágrafo' }[textMarkMode]} desta frase`); }
      else { el.removeAttribute('tabindex'); el.removeAttribute('role'); el.removeAttribute('aria-label'); }
    });
  };
  app.querySelectorAll('[data-mark-mode]').forEach(b =>
    b.addEventListener('click', () => { textMarkMode = b.dataset.markMode; syncMarkMode(); }));
  syncMarkMode();
  document.getElementById('mark-close').addEventListener('click', () =>
    openPop('mark-menu-btn', 'mark-pop', false));
  app.querySelectorAll('[data-remove-highlight]').forEach(b =>
    b.addEventListener('click', () => {
      t.highlights = textHighlights(t).filter(h => h.id !== b.dataset.removeHighlight);
      saveLocal(); showText();
    }));
  document.getElementById('anki-toggle').addEventListener('click', () => {
    t.anki = !t.anki; saveLocal(); showText();
  });
  /* seleção guardada: tocar num botão pode desfazer a seleção no celular */
  let lastSelection = '';
  const studyEl = document.querySelector('.study-text');
  const syncSelectionUI = () => {
    const preview = document.getElementById('selected-preview');
    if (preview) preview.textContent = lastSelection
      ? `Selecionado: “${lastSelection}”` : 'Nenhuma seleção ainda.';
    const term = document.getElementById('dict-term');
    if (term && lastSelection && document.activeElement !== term) term.value = lastSelection;
    const msg = document.getElementById('sel-msg');
    if (msg && lastSelection) {
      const hit = findVocab(L, lastSelection);
      msg.textContent = hit
        ? `“${lastSelection}” já está em ${hit.cat.title}; salvar atualiza sem duplicar.` : '';
    }
  };
  if (window.__lexicoSelectionHandler)
    document.removeEventListener('selectionchange', window.__lexicoSelectionHandler);
  window.__lexicoSelectionHandler = () => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && studyEl?.contains(sel.anchorNode)) {
      lastSelection = sel.toString().trim().replace(/\s+/g, ' ');
      syncSelectionUI();
    }
  };
  document.addEventListener('selectionchange', window.__lexicoSelectionHandler);
  const phrase = () => (window.getSelection()?.toString().trim().replace(/\s+/g, ' ') || lastSelection || '');
  const dictTerm = () => document.getElementById('dict-term')?.value.trim().replace(/\s+/g, ' ') || phrase();
  const needPhrase = () => {
    const ph = dictTerm();
    if (!ph) {
      openPop('dict-menu-btn', 'dict-pop', true);
      document.getElementById('sel-msg').textContent =
        'Seleciona uma palavra ou expressão no texto, ou digita no campo acima.';
      document.getElementById('dict-term').focus();
      showToast('Seleciona uma palavra ou trecho do texto primeiro.');
    }
    return ph;
  };
  const chosenCat = () => L.categories.find(c => c.id === document.getElementById('dict-cat').value);
  /* tradução obrigatória ao adicionar a partir do Texto com áudio */
  const requireTranslation = ph => {
    if (meaningOf(L, ph)) return true;
    const input = document.getElementById('dict-meaning');
    if (input.value.trim()) { input.removeAttribute('aria-invalid'); return true; }
    openPop('dict-menu-btn', 'dict-pop', true);
    input.setAttribute('aria-invalid', 'true');
    document.getElementById('sel-msg').textContent =
      `Falta a tradução de “${ph}”: preenche a tradução (PT) para adicionar ao dicionário.`;
    showToast(`Falta a tradução de “${ph}”.`);
    input.focus();
    return false;
  };
  const addToDict = (ph, learned) => {
    const meaning = document.getElementById('dict-meaning')?.value.trim() || '';
    const example = document.getElementById('dict-example')?.value.trim() || '';
    let hit = findVocab(L, ph);
    if (!hit) {
      const cat = chosenCat();
      const item = stampRecord({ id: Core.stableId('item', lang, cat.id, ph), term: ph,
        meaning, sentence: example,
        anki: false, learned, favorite: false, tags: [], fromText: t.title }, true);
      (cat.items = cat.items || []).push(item);
      hit = { cat, item, created: true };
    } else {
      for (const duplicate of findVocabAll(L, ph)) {
        duplicate.item.learned = learned;
        stampRecord(duplicate.item);
      }
      if (meaning) hit.item.meaning = meaning;
      if (example) hit.item.sentence = example;
      stampRecord(hit.item);
      hit.created = false;
    }
    return hit;
  };
  const openAddDict = () => {
    const selected = phrase();
    if (selected) lastSelection = selected;
    openPop('dict-menu-btn', 'dict-pop', true);
    syncSelectionUI();
    const term = document.getElementById('dict-term');
    if (selected) term.value = selected;
    const hit = selected ? findVocab(L, selected) : null;
    if (hit) {
      document.getElementById('dict-cat').value = hit.cat.id;
      document.getElementById('dict-state').value = hit.item.learned ? 'learned' : 'learning';
      if (meaningOf(L, selected)) document.getElementById('dict-meaning').value = meaningOf(L, selected);
    }
    (selected ? document.getElementById('dict-meaning') : term).focus();
  };
  document.getElementById('open-add-dict').addEventListener('click', openAddDict);
  document.getElementById('dict-menu-btn').addEventListener('click', () => {
    if (!document.getElementById('dict-pop').hidden) openAddDict();
  });
  document.getElementById('dict-cancel').addEventListener('click', () =>
    openPop('dict-menu-btn', 'dict-pop', false));
  document.getElementById('dict-term').addEventListener('input', e => {
    lastSelection = e.target.value.trim();
    const hit = lastSelection ? findVocab(L, lastSelection) : null;
    document.getElementById('sel-msg').textContent = hit
      ? `“${lastSelection}” já está em ${hit.cat.title}; salvar atualiza sem duplicar.` : '';
  });
  document.getElementById('sel-add-dict').addEventListener('click', () => {
    const ph = needPhrase(); if (!ph || !requireTranslation(ph)) return;
    const learned = document.getElementById('dict-state').value === 'learned';
    const hit = addToDict(ph, learned);
    if (learned) {
      t.newWords = [...new Set([...(t.newWords || []), ph])];
      t.userMarks = (t.userMarks || []).filter(m => normMark(m) !== normMark(ph));
      t.highlights = textHighlights(t).filter(h =>
        !(h.kind === 'word' && normMark(h.text) === normMark(ph)));
    } else {
      t.newWords = [...new Set([...(t.newWords || []), ph])];
    }
    recordActivity(hit.created ? 'added' : (learned ? 'learned' : 'edited'),
      { lang, categoryId: hit.cat.id, item: hit.item,
        detail: hit.created ? `Adicionada do texto “${t.title}”`
          : learned ? `Aprendida no texto “${t.title}”` : `Atualizada do texto “${t.title}”`,
        study: hit.created || learned });
    saveLocal();
    showText();
    showToast(hit.created ? `“${ph}” adicionada em ${hit.cat.title} ✓`
      : `“${ph}” atualizada em ${hit.cat.title}, sem duplicar ✓`);
  });
  document.getElementById('mark-btn').addEventListener('click', () => {
    const ph = needPhrase(); if (!ph) return;
    if (textMarkMode === 'word' && ph.trim().split(/\s+/).length > 1) {
      showToast('Modo Palavra: seleciona uma palavra só, ou troca para Frase.');
      return;
    }
    if (textMarkMode === 'paragraph') {
      const paraIdx = paras.findIndex(p => normMark(p).includes(normMark(ph)));
      if (paraIdx < 0) { showToast('Não achei o parágrafo da seleção. Toca direto no parágrafo.'); return; }
      toggleTextHighlight(t, 'paragraph', paras[paraIdx], paraIdx);
    } else {
      toggleTextHighlight(t, textMarkMode, ph);
    }
    showText();
  });
  /* Toque no texto nunca toca áudio nem seleciona tudo. Áudio só no player.
     Com Destacar aberto, um toque curto destaca; arrastar para selecionar não dispara. */
  const wordAtPoint = event => {
    let node = null, offset = 0;
    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(event.clientX, event.clientY);
      if (range) { node = range.startContainer; offset = range.startOffset; }
    } else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(event.clientX, event.clientY);
      if (pos) { node = pos.offsetNode; offset = pos.offset; }
    }
    if (!node || node.nodeType !== 3) {
      const sentenceEl = event.target.closest?.('[data-sentence]');
      if (!sentenceEl) return '';
      const walker = document.createTreeWalker(sentenceEl, NodeFilter.SHOW_TEXT);
      let textNode;
      while ((textNode = walker.nextNode())) {
        for (const match of textNode.textContent.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)) {
          const range = document.createRange();
          range.setStart(textNode, match.index);
          range.setEnd(textNode, match.index + match[0].length);
          const rect = range.getBoundingClientRect();
          if (event.clientX >= rect.left && event.clientX <= rect.right &&
              event.clientY >= rect.top && event.clientY <= rect.bottom)
            return match[0].replace(/^['’-]+|['’-]+$/g, '');
        }
      }
      return '';
    }
    const text = node.textContent;
    const isWordChar = ch => /[\p{L}\p{N}'’-]/u.test(ch || '');
    let start = offset, end = offset;
    while (start > 0 && isWordChar(text[start - 1])) start--;
    while (end < text.length && isWordChar(text[end])) end++;
    return text.slice(start, end).replace(/^['’-]+|['’-]+$/g, '');
  };
  let pointerStart = null;
  studyEl?.addEventListener('pointerdown', event => {
    pointerStart = { x: event.clientX, y: event.clientY };
  });
  app.querySelectorAll('[data-sentence]').forEach(el => {
    el.addEventListener('click', event => {
      if (!textMarkOpen) return;
      if (pointerStart && Math.hypot(event.clientX - pointerStart.x,
          event.clientY - pointerStart.y) > 8) return;
      const selected = window.getSelection()?.toString().trim() || '';
      if (selected && selected.split(/\s+/).length > 1 && textMarkMode === 'word') return;
      const paraIdx = Number(el.dataset.para);
      if (textMarkMode === 'word') {
        const word = wordAtPoint(event) || phrase().split(/\s+/)[0] || '';
        if (!word) { showToast('Toca direto numa palavra para destacar.'); return; }
        if (isLearned(word)) { showToast(`“${word}” já está aprendida e não fica grifada.`); return; }
        toggleTextHighlight(t, 'word', word);
      } else if (textMarkMode === 'phrase') {
        toggleTextHighlight(t, 'phrase', el.textContent.trim());
      } else {
        toggleTextHighlight(t, 'paragraph', paras[paraIdx], paraIdx);
      }
      showText();
    });
    el.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (!textMarkOpen) return;
      const paraIdx = Number(el.dataset.para);
      if (textMarkMode === 'paragraph')
        toggleTextHighlight(t, 'paragraph', paras[paraIdx], paraIdx);
      else if (textMarkMode === 'phrase')
        toggleTextHighlight(t, 'phrase', el.textContent.trim());
      else {
        showToast('Modo Palavra: seleciona a palavra no texto e toca em Destacar seleção.');
        return;
      }
      showText();
    });
  });
  document.getElementById('mark-toggle').addEventListener('click', e => {
    const page = document.querySelector('.page');
    const hidden = page.classList.toggle('hide-tags');
    document.querySelector('.study-text')?.classList.toggle('hide-marks', hidden);
    e.currentTarget.classList.toggle('on', !hidden);
    e.currentTarget.title = hidden ? 'Mostrar etiquetas e grifos' : 'Ocultar etiquetas e grifos';
    e.currentTarget.setAttribute('aria-pressed', String(!hidden));
    e.currentTarget.querySelector('span').textContent = hidden ? 'Tags' : 'Tags ✓';
  });
}


function sentencesOf(text) {
  return text.match(/[^.!?。！？]+[.!?。！？]+|\S[^.!?。！？]*$/g)?.map(s => s.trim()).filter(Boolean) || [text];
}

function speakFrom(t, sentenceIdx) {
  const sentences = sentencesOf(t.text);
  const bar = document.getElementById('bar');
  const ptime = document.getElementById('ptime');
  const totalChars = t.text.length;
  const totalMs = estMsOf(t.text);
  const setBar = frac => { if (bar) bar.style.width = `${Math.min(1, Math.max(0, frac)) * 100}%`; };
  const setTime = frac => { if (ptime) ptime.textContent = `${fmtTime(totalMs * frac)} / ~${fmtTime(totalMs)} estimado`; };
  const resetPlayer = msg => {
    if (player?.timer) clearInterval(player.timer);
    player = null;
    setBar(0); setTime(0);
    setPlayBtn('play', 'Ouvir');
    if (msg && ptime) ptime.textContent = msg;
  };
  if (!useEleven() && !nativeTts() && !('speechSynthesis' in window))
    return resetPlayer('áudio não suportado neste aparelho');
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  stopEleven();
  try { window.AndroidLexico?.stopSpeak(); } catch { /* ok */ }
  if (player?.timer) clearInterval(player.timer);
  let doneChars = sentences.slice(0, sentenceIdx).join(' ').length;
  player = { sentenceIdx, paused: false, timer: null, t, gen: ++ttsSeq };
  setBar(totalChars ? doneChars / totalChars : 0);
  setTime(totalChars ? doneChars / totalChars : 0);

  const speakNext = () => {
    if (!player || player.sentenceIdx >= sentences.length) {
      if (player && window.__lexicoRepeat) { speakFrom(t, 0); return; }
      if (player?.timer) clearInterval(player.timer);
      player = null;
      setBar(1); setTime(1);
      setPlayBtn('play', 'Ouvir');
      return;
    }
    const s = sentences[player.sentenceIdx];
    app.querySelectorAll('[data-sentence]').forEach(el =>
      el.classList.toggle('speaking', Number(el.dataset.sentence) === player.sentenceIdx));
    const seek = document.getElementById('sentence-seek');
    if (seek) seek.value = String(player.sentenceIdx);
    const pos = document.getElementById('sentence-pos');
    if (pos) pos.textContent = `${player.sentenceIdx + 1} de ${sentences.length}`;
    const started = Date.now();
    const estMs = Math.max(1200, s.length * 75 / SETTINGS.audioRate);
    clearInterval(player.timer);
    player.timer = setInterval(() => {
      if (!player || player.paused) return;
      const frac = Math.min(1, (Date.now() - started) / estMs);
      const overall = Math.min(1, (doneChars + s.length * frac) / totalChars);
      setBar(overall); setTime(overall);
    }, 200);
    const advanceSentence = () => {
      clearInterval(player?.timer);
      doneChars += s.length + 1;
      if (player) { player.sentenceIdx++; speakNext(); }
    };
    /* Erro de voz NÃO avança: antes, cada frase errava e pulava pra
       seguinte, o player ia direto pro fim (00:48/00:48) sem som. */
    const voiceError = () => {
      resetPlayer('sem voz neste aparelho/navegador');
      for (const id of ['play', 'restart', 'fwd']) {
        const b = document.getElementById(id);
        if (b) { b.disabled = true; b.title = 'Sem voz disponível neste aparelho/navegador'; }
      }
      const note = document.getElementById('voice-note');
      if (note) note.hidden = false;
    };
    if (useEleven()) {
      const gen = player.gen;
      elevenSpeak(s, {
        onDone: () => { if (player && player.gen === gen && !player.paused) advanceSentence(); },
        onError: error => { elevenFallback(error); if (player && player.gen === gen) speakNextSystem(); }
      }).catch(error => {
        elevenFallback(error);
        if (player && player.gen === gen && !player.paused) speakNextSystem();
      });
      return;
    }
    speakNextSystem();
  };
  const speakNextSystem = () => {
    if (!player || player.sentenceIdx >= sentences.length) return;
    const s = sentences[player.sentenceIdx];
    const advanceSentence = () => {
      clearInterval(player?.timer);
      doneChars += s.length + 1;
      if (player) { player.sentenceIdx++; speakNext(); }
    };
    const voiceError = () => {
      resetPlayer('sem voz neste aparelho/navegador');
      for (const id of ['play', 'restart', 'fwd']) {
        const b = document.getElementById(id);
        if (b) { b.disabled = true; b.title = 'Sem voz disponível neste aparelho/navegador'; }
      }
      const note = document.getElementById('voice-note');
      if (note) note.hidden = false;
    };
    if (nativeTts()) {
      const id = ++ttsSeq;
      player.ttsId = id;
      window.__lexicoTtsDone = doneId => {
        if (player && player.ttsId === Number(doneId) && !player.paused) advanceSentence();
      };
      try {
        if (window.AndroidLexico.speakRate)
          window.AndroidLexico.speakRate(id, s, DATA.languages[lang].speechLang, SETTINGS.audioRate, chosenVoiceName(lang));
        else window.AndroidLexico.speak(id, s, DATA.languages[lang].speechLang);
      }
      catch { voiceError(); }
      return;
    }
    const u = new SpeechSynthesisUtterance(s);
    u.lang = DATA.languages[lang].speechLang;
    u.rate = SETTINGS.audioRate; u.pitch = 1;
    const voice = speechSynthesis.getVoices().find(v => v.name === chosenVoiceName(lang))
      || speechSynthesis.getVoices()
        .map(v => ({ v, score: voiceScore({ name: v.name, lang: v.lang, local: v.localService }, u.lang) }))
        .filter(x => x.score >= 0).sort((a, b) => b.score - a.score)[0]?.v;
    if (voice) u.voice = voice;
    let ended = false;
    u.onend = () => { if (!ended) { ended = true; advanceSentence(); } };
    u.onerror = e => {
      if (ended) return;
      ended = true;
      if (e.error === 'interrupted' || e.error === 'canceled') return; // troca de frase/pausa nossa
      voiceError();
    };
    speechSynthesis.speak(u);
  };
  player.resumeSentence = speakNext;
  setPlayBtn('pause', 'Pausar');
  speakNext();
}

function togglePlay(t) {
  if (!player) { speakFrom(t, 0); return; }
  if (player.paused) {
    player.paused = false;
    setPlayBtn('pause', 'Pausar');
    if (elevenAudio) elevenAudio.play().catch(() => player.resumeSentence?.());
    else if (nativeTts() && !useEleven()) player.resumeSentence?.(); // nativo não pausa: relê a frase
    else if ('speechSynthesis' in window && speechSynthesis.paused) speechSynthesis.resume();
    else player.resumeSentence?.();
  } else {
    player.paused = true;
    setPlayBtn('play', 'Continuar');
    if (elevenAudio) elevenAudio.pause();
    else if (nativeTts()) { try { window.AndroidLexico.stopSpeak(); } catch { /* ok */ } }
    else if ('speechSynthesis' in window) speechSynthesis.pause();
  }
}

function advance(t) {
  const next = player ? player.sentenceIdx + 1 : 1;
  if (next < sentencesOf(t.text).length) speakFrom(t, next);
}


/* ---------- inserção manual (formulário em folha pautada) ---------- */
function field(label, inner, hint = '') {
  return `<label class="f-field"><span class="f-label">${label}</span>${inner}
    ${hint ? `<span class="f-hint">${hint}</span>` : ''}</label>`;
}
function formShell(title, backLabel, body) {
  stopAudio();
  app.innerHTML = `
    <div class="book">${spiral()}
    <section class="page flip">
      <header class="cat-head">
        <button class="back" id="f-back">${ICON.back} ${backLabel}</button>
        <h1>${ransom(title)}</h1>
      </header>
      <form class="entry-form" id="entry-form" novalidate>
        ${body}
        <p class="f-error" id="f-error" role="alert" hidden></p>
        <div class="f-actions">
          <button type="submit" class="save-btn">${ICON.save} Salvar</button>
          <button type="button" class="cancel-btn" id="f-cancel">Cancelar</button>
        </div>
      </form>
    </section>
    ${bottomNav(lang || 'home')}
    </div>`;
}
function formError(msg, fieldNames = []) {
  const e = document.getElementById('f-error');
  e.textContent = msg; e.hidden = false; e.tabIndex = -1;
  const form = document.getElementById('entry-form');
  form.querySelectorAll('[aria-invalid="true"]').forEach(x => {
    x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby');
  });
  let first = null;
  for (const name of fieldNames) {
    const f = form.elements[name];
    if (f && !String(f.value || '').trim()) {
      f.setAttribute('aria-invalid', 'true');
      f.setAttribute('aria-describedby', 'f-error');
      f.classList.add('invalid');
      f.addEventListener('input', () => {
        f.removeAttribute('aria-invalid'); f.classList.remove('invalid');
      }, { once: true });
      first = first || f;
    }
  }
  if (!first && fieldNames.length) first = form.elements[fieldNames[0]] || null;
  (first || e).focus({ preventScroll: false });
  (first || e).scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
}
const linesOf = v => v.split(/[\n,]/).map(s => s.trim()).filter(Boolean);

function showItemForm(cat, item) {
  const editing = !!item;
  const ja = lang === 'ja';
  const isFlow = ['collocations','chunks','phrasal-verbs','idioms','expressoes'].includes(cat.id);
  const termLabel = ja ? (cat.id === 'expressoes' ? 'Expressão' : 'Palavra')
    : ({ 'palavras-soltas': 'Palavra (EN)', 'collocations': 'Collocation',
    'chunks': 'Chunk', 'phrasal-verbs': 'Phrasal verb', 'idioms': 'Idiom' }[cat.id] || 'Item');
  formShell(editing ? `Editar em ${cat.title}` : `Novo item em ${cat.title}`, 'voltar', `
    ${isFlow ? field('Palavra base', `<input name="headword" autocomplete="off" value="${esc(item?.headword || '')}" placeholder="${ja ? 'ex.: おはよう' : 'ex.: palavra base'}">`,
      ja ? 'Primeiro a palavra base sozinha (おはよう): é ela que aparece no passo 2. Depois a expressão inteira (おはようございます). Vazio = derivar do item.'
         : 'Primeiro a palavra base sozinha: é ela que aparece no passo 2. Depois o item inteiro, que só aparece no passo 3. Vazio = derivar do item.') : ''}
    ${field(termLabel + ' *', `<input name="term" required autocomplete="off" value="${esc(item?.term || '')}" placeholder="${ja ? ({hiragana:'ex.: ねこ',katakana:'ex.: コーヒー',kanji:'ex.: 猫',expressoes:'ex.: おはようございます'}[cat.id] || 'ex.: ねこ') : (isFlow ? 'ex.: expressão inteira' : 'ex.: palavra em inglês')}">`)}
    ${ja ? field('Leitura / furigana (hiragana)', `<input name="reading" autocomplete="off" value="${esc(item?.reading || '')}" placeholder="ex.: ねこ">`,
      'É pela leitura que entra na ordem gojūon.') : ''}
    ${field('Tipo da palavra',`<input name="type" autocomplete="off" value="${esc(item?.type||'')}" placeholder="${ja ? '名詞、動詞、形容詞… (substantivo, verbo…)' : 'noun, verb, substantivo…'}">`)}
    ${!ja?field('Pronúncia',`<input name="pronunciation" autocomplete="off" value="${esc(item?.pronunciation||'')}" placeholder="/…/">`):''}
    ${!ja?field('Definição (EN)',`<textarea name="definition" rows="2">${esc(item?.definition||'')}</textarea>`):''}
    ${field('Significado (PT) *', `<input name="meaning" required autocomplete="off" value="${esc(item?.meaning || '')}" placeholder="${ja ? 'ex.: gato' : 'significado em português'}">`)}
    ${field(ja ? 'Frase de exemplo' : 'Frase simples',
      `<textarea name="sentence" rows="2" placeholder="${ja ? 'ex.: 猫が好きです。' : 'frase simples em inglês'}">${esc(item?.sentence || '')}</textarea>`)}
    ${ja ? field('Significado da frase', `<textarea name="sentenceMeaning" rows="2" placeholder="ex.: Eu gosto de gatos.">${esc(item?.sentenceMeaning || '')}</textarea>`) : ''}
    ${!ja?field('Tradução da frase',`<textarea name="sentenceTranslation" rows="2">${esc(item?.sentenceTranslation||'')}</textarea>`):''}
    ${!ja?field('Chunks',`<textarea name="chunks" rows="2">${esc((item?.chunks||[]).join('\n'))}</textarea>`,'Um por linha, no máximo 2 aparecem.'):''}
    ${!ja ? field('Collocations', `<textarea name="collocations" rows="2">${esc((item?.collocations || []).join('\n'))}</textarea>`,
      'Uma por linha (ou separadas por vírgula).') : ''}
    <label class="f-check"><input type="checkbox" name="anki" ${item?.anki ? 'checked' : ''}>
      <span>Está no Anki</span></label>
    <label class="f-check"><input type="checkbox" name="learned" ${item?.learned ? 'checked' : ''}>
      <span>Já aprendi (não grifa mais nos textos com áudio)</span></label>
    <label class="f-check"><input type="checkbox" name="favorite" ${item?.favorite ? 'checked' : ''}>
      <span>Favorito</span></label>
    ${field('Etiquetas', `<input name="tags" autocomplete="off" value="${esc((item?.tags || []).join(', '))}" placeholder="prova, viagem, trabalho">`,
      'Separadas por vírgula. Não mudam a categoria oficial.')}`);
  const form = document.getElementById('entry-form');
  const back = () => showCategory(cat, null, item?.term || null);
  document.getElementById('f-back').addEventListener('click', back);
  document.getElementById('f-cancel').addEventListener('click', back);
  (form.elements.headword || form.elements.term).focus();
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const fd = new FormData(form);
    const term = String(fd.get('term') || '').trim();
    const meaning = String(fd.get('meaning') || '').trim();
    if (!term || !meaning) return formError('Preenche pelo menos o item e o significado.', ['term', 'meaning']);
    const dup = (cat.items || []).some(i => i !== item &&
      i.term.toLowerCase() === term.toLowerCase());
    if (dup) return formError(`“${term}” já está em ${cat.title}. Edita o item que já existe.`, ['term']);
    const data = { term, meaning, sentence: String(fd.get('sentence') || '').trim(),
      headword: fd.has('headword') ? String(fd.get('headword') || '').trim() : (item?.headword || ''),
      anki: fd.get('anki') === 'on', learned: fd.get('learned') === 'on',
      favorite: fd.get('favorite') === 'on', tags: linesOf(String(fd.get('tags') || '')) };
    if (ja) {
      data.reading = String(fd.get('reading') || '').trim();
      data.sentenceMeaning = String(fd.get('sentenceMeaning') || '').trim(); data.type=String(fd.get('type')||'').trim();
      data.collocations = item?.collocations || [];
    } else {
      data.collocations = linesOf(String(fd.get('collocations') || '')); data.type=String(fd.get('type')||'').trim(); data.pronunciation=String(fd.get('pronunciation')||'').trim(); data.definition=String(fd.get('definition')||'').trim(); data.sentenceTranslation=String(fd.get('sentenceTranslation')||'').trim(); data.chunks=linesOf(String(fd.get('chunks')||''));
      if (item?.reading) data.reading = item.reading;
      if (item?.sentenceMeaning) data.sentenceMeaning = item.sentenceMeaning;
    }
    const wasLearned = !!item?.learned;
    if (editing) { Object.assign(item, data); stampRecord(item); }
    else {
      data.id = Core.stableId('item', lang, cat.id, term);
      stampRecord(data, true);
      (cat.items = cat.items || []).push(data);
    }
    ensureData(DATA);
    const savedItem = editing ? item : data;
    recordActivity(editing ? (data.learned && !wasLearned ? 'learned' : 'edited') : 'added',
      { lang, categoryId: cat.id, item: savedItem,
        detail: editing ? (data.learned && !wasLearned ? 'Marcada como aprendida' : 'Item editado')
          : 'Item adicionado manualmente',
        study: !editing || (data.learned && !wasLearned) });
    saveLocal();
    showCategory(cat, null, term);
  });
}

function showTextForm(t) {
  const editing = !!t;
  formShell(editing ? 'Editar texto' : 'Novo texto com áudio', 'voltar', `
    ${field('Título *', `<input name="title" required autocomplete="off" value="${esc(t?.title || '')}">`)}
    ${field('Texto *', `<textarea name="text" rows="8" required>${esc(t?.text || '')}</textarea>`,
      (lang === 'ja' ? 'Separa parágrafos com Enter (linha em branco também funciona). ' : 'Separa parágrafos com uma linha em branco. ') + 'O texto novo abre no padrão do app: título, parágrafos, Palavra p/ aprender, Palavra aprendida, destaques e player.')}
    ${field('Palavra p/ aprender', `<textarea name="newWords" rows="3">${esc((t?.newWords || []).join('\n'))}</textarea>`,
      'Uma por linha (ou separadas por vírgula). Ficam grifadas no texto e aparecem em Palavra p/ aprender.')}
    <label class="f-check"><input type="checkbox" name="anki" ${t?.anki ? 'checked' : ''}>
      <span>Está no Anki</span></label>
    <label class="f-check"><input type="checkbox" name="studied" ${t?.studied ? 'checked' : ''}>
      <span>Já estudei este texto (fica grifado na lista)</span></label>`);
  const form = document.getElementById('entry-form');
  document.getElementById('f-back').addEventListener('click', editing ? showText : showTextList);
  document.getElementById('f-cancel').addEventListener('click', editing ? showText : showTextList);
  form.elements.title.focus();
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim().replace(/\s+/g, ' ');
    const text = Core.normalizeStudyText(fd.get('text') || '', lang);
    if (!title || !text) return formError('Preenche pelo menos o título e o texto.', ['title', 'text']);
    const data = { title, text, newWords: linesOf(String(fd.get('newWords') || '')),
      anki: fd.get('anki') === 'on', studied: fd.get('studied') === 'on',
      highlights: editing ? (t.highlights || []) : [], userMarks: editing ? (t.userMarks || []) : [] };
    const paras = paragraphsOf(text);
    data.highlights = data.highlights.flatMap(h => {
      if (h.kind === 'paragraph') {
        const paraIdx = paras.findIndex(p => normMark(p) === normMark(h.text));
        return paraIdx >= 0 ? [{ ...h, text: paras[paraIdx], paraIdx }] : [];
      }
      return normMark(text).includes(normMark(h.text)) ? [h] : [];
    });
    const L = DATA.languages[lang];
    const wasStudied = !!t?.studied;
    if (editing) { Object.assign(t, data); stampRecord(t); }
    else {
      data.id = Core.stableId('text', lang, 'texto-com-audio', title);
      stampRecord(data, true);
      L.texts.push(data); textIndex = L.texts.length - 1;
    }
    Core.normalizeTextRecord(editing ? t : data, lang);
    ensureData(DATA); ensureTextVocab();
    recordActivity(editing ? (data.studied && !wasStudied ? 'text-studied' : 'edited') : 'added',
      { lang, categoryId: 'texto-com-audio', text: editing ? t : data,
        detail: editing ? (data.studied && !wasStudied ? 'Marcado como estudado' : 'Texto editado')
          : 'Texto adicionado',
        study: !editing || (data.studied && !wasStudied) });
    saveLocal();
    showText();
  });
}

/* ---------- início ---------- */
fetch('data.json')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => {
    ORIGINAL = d;
    DATA = mergePublished(loadLocal(), d);  // base do aparelho + estrutura publicada vazia
    migrateLegacySeedOnce();
    migrateHistoryOnce();
    ensureTextVocab(); saveLocal();
    const initial = location.hash || localStorage.getItem(ROUTE_KEY) || '#/home';
    dispatchRoute(initial.startsWith('#/') ? initial : '#/home');
    maybeShowOnboarding();
    handleSharedText();
  })
  .catch(() => {
    const local = loadLocal();
    if (local) {
      DATA = local;
      migrateLegacySeedOnce();
      migrateHistoryOnce();
      ensureTextVocab(); saveLocal();
      dispatchRoute(location.hash || localStorage.getItem(ROUTE_KEY) || '#/home');
      maybeShowOnboarding(); handleSharedText(); return;
    }
    app.innerHTML = `<p class="empty" style="text-align:center;margin-top:35vh">
      Não consegui carregar o <strong>data.json</strong>.<br>
      Rode o site com um servidor estático (veja o README) em vez de abrir o arquivo direto.</p>`;
  });
