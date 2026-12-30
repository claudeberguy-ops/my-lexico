'use strict';
const app = document.getElementById('app');
let DATA = null;
let ORIGINAL = null;      // data.json original (para restaurar)
let lang = null;          // 'en' | 'ja'
const LS_KEY = 'my-lexico-data-v4';
const APP_VERSION = '7.0.0';
let textIndex = 0;
let player = null;        // estado do player de áudio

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
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/* título em letras recortadas de jornal (só títulos): cada letra um recorte
   com fonte/fundo/rotação variados, legível; layout não muda */
/* v7.0.0: tipografia editorial limpa — sem letras de recorte */
function ransom(text, cls = '') {
  return `<span class="plain-title ${cls}">${esc(String(text ?? '').trim())}</span>`;
}
/* confirmação própria em papel pautado (sem confirm() nativo) + desfazer */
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
    const done = v => { back.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') done(false); };
    document.addEventListener('keydown', onKey);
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
  const snapshot = JSON.stringify(DATA);
  applyDelete(); saveLocal(); rerender();
  showToast('Apagado.', 'Desfazer', () => { DATA = JSON.parse(snapshot); saveLocal(); rerender(); });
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
function validData(d) {
  return !!(d && d.languages && ['en', 'ja'].every(k => {
    const L = d.languages[k];
    return L && Array.isArray(L.categories) && Array.isArray(L.texts) &&
      L.categories.every(c => c && c.id && c.title && (c.type === 'texts' || Array.isArray(c.items)));
  }));
}
function loadLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return validData(d) ? d : null;
  } catch { return null; }
}
function saveLocal() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(DATA)); } catch { /* aparelho sem espaço/permissão */ }
}
/* Mescla a base publicada nos dados do aparelho: campos novos do data.json
   (tipo, pronúncia, definição, tradução, chunks) entram nos itens que já
   existiam, sem apagar inserções/edições manuais do usuário. Sem isso, quem
   abriu a v4 ficava preso nos dados antigos e não via as mudanças da v5. */
function mergePublished(local, published) {
  if (!local) return JSON.parse(JSON.stringify(published));
  for (const lk of ['en', 'ja']) {
    const L = local.languages[lk], P = published.languages[lk];
    if (!L || !P) continue;
    for (const pc of P.categories) {
      const lc = L.categories.find(c => c.id === pc.id);
      if (!lc || !Array.isArray(pc.items)) continue;
      lc.items = lc.items || [];
      for (const pi of pc.items) {
        const li = lc.items.find(i => i.term.toLowerCase() === pi.term.toLowerCase());
        if (!li) { lc.items.push(JSON.parse(JSON.stringify(pi))); continue; }
        for (const [k, v] of Object.entries(pi))
          if (li[k] === undefined || li[k] === '' || (Array.isArray(li[k]) && !li[k].length && Array.isArray(v) && v.length))
            li[k] = JSON.parse(JSON.stringify(v));
      }
    }
    for (const pt of P.texts || []) {
      const lt = (L.texts || []).find(t => t.title === pt.title);
      if (!lt) (L.texts = L.texts || []).push(JSON.parse(JSON.stringify(pt)));
      else for (const [k, v] of Object.entries(pt))
        if (lt[k] === undefined) lt[k] = JSON.parse(JSON.stringify(v)); // studied/userMarks locais ficam
    }
  }
  return local;
}
/* Vocabulário do texto com áudio tem que existir nas categorias:
   palavra nova de um texto que ainda não está em nenhuma categoria entra
   (palavras soltas no EN; hiragana/katakana/kanji/expressões no JP). */
function findVocab(L, term) {
  const q = String(term).toLowerCase();
  for (const c of L.categories) for (const i of c.items || [])
    if (i.term.toLowerCase() === q) return { cat: c, item: i };
  return null;
}
function ensureTextVocab() {
  for (const lk of ['en', 'ja']) {
    const L = DATA?.languages?.[lk]; if (!L) continue;
    for (const t of L.texts || []) for (const w of t.newWords || []) {
      if (!w || findVocab(L, w)) continue;
      let catId = 'palavras-soltas';
      if (lk === 'ja') catId = /[\u30a0-\u30ff]/.test(w) ? 'katakana'
        : /[\u4e00-\u9fff]/.test(w) ? (w.length > 1 ? 'expressoes' : 'kanji') : (w.length > 4 ? 'expressoes' : 'hiragana');
      const cat = L.categories.find(c => c.id === catId);
      if (cat) (cat.items = cat.items || []).push(
        { term: w, meaning: '(significado a preencher)', sentence: '', anki: false, learned: false, fromText: t.title });
    }
  }
}
/* já aprendeu? (marcado no item da categoria) — palavra aprendida NÃO grifa no texto */
function isLearned(term) {
  const hit = findVocab(DATA.languages[lang], term);
  return !!hit?.item.learned;
}
/* download que funciona no navegador E no APK: no WebView o clique num
   link blob: não baixa nada (sem DownloadListener), então no app quem
   salva em Downloads é a ponte AndroidLexico.saveFile */
function downloadText(name, content, mime) {
  try {
    if (window.AndroidLexico?.saveTextFile) {
      window.AndroidLexico.saveTextFile(name, content, mime);
      return 'android';
    }
    if (window.AndroidLexico?.saveFile) {
      window.AndroidLexico.saveFile(name, content);
      return 'android';
    }
  } catch { /* cai pro download do navegador */ }
  const blob = new Blob([content], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'browser';
}
function exportData(msg) {
  const where = downloadText('data.json', JSON.stringify(DATA, null, 2) + '\n', 'application/json');
  const text = where === 'android'
    ? 'data.json salvando em Downloads do aparelho…'
    : 'data.json baixado — guarda ele, é a tua base.';
  if (msg) msg.textContent = text;
  showToast(text);
}
function exportAnki(msg) {
  if (!window.LexicoAnki) { if (msg) msg.textContent = 'Módulo do Anki não carregou. Recarrega a página.'; return; }
  const { text, count } = window.LexicoAnki.buildAnkiTsv(DATA);
  if (!count) { if (msg) msg.textContent = 'Ainda não tem item pra exportar pro Anki.'; return; }
  const where = downloadText('my-lexico-anki.txt', text, 'text/plain');
  const done = where === 'android'
    ? `my-lexico-anki.txt salvando em Downloads (${count} cartões) — importa ele no Anki.`
    : `my-lexico-anki.txt baixado (${count} cartões) — importa ele no Anki.`;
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
async function importData(file, onDone, rerender) {
  try {
    const txt = (await readFileText(file)).replace(/^\uFEFF/, '');
    const d = JSON.parse(txt);
    if (!validData(d)) throw new Error('formato');
    const ok = await confirmDialog(
      `Importar esse data.json (${countItems(d)} itens/textos)? ATENÇÃO: ele SUBSTITUI toda a base deste aparelho (${countItems(DATA)} itens/textos) — não mescla. Se quiser guardar a atual, cancela e exporta o data.json antes. Dá pra desfazer logo depois.`,
      'Importar');
    if (!ok) { onDone(null); return; }
    const snapshot = JSON.stringify(DATA);
    DATA = d; ensureTextVocab(); saveLocal(); textIndex = 0;
    onDone(null);
    rerender?.();
    showToast('data.json importado.', 'Desfazer', () => {
      DATA = JSON.parse(snapshot); saveLocal(); rerender?.();
    });
  } catch {
    onDone('Esse arquivo não é um data.json válido do My Lexico.');
  }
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
  const snapshot = JSON.stringify(DATA);
  const added = window.LexicoAnki.applyImport(DATA, plan);
  saveLocal();
  if (msg) msg.textContent = `Anki importado: ${added} itens novos.`;
  rerender?.();
  showToast(`Anki importado: ${added} itens novos.`, 'Desfazer', () => {
    DATA = JSON.parse(snapshot); saveLocal(); rerender?.();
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
    const done = v => { back.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') done(false); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', e => { if (e.target === back) done(false); });
    back.querySelector('.modal-cancel').addEventListener('click', () => done(false));
    back.querySelector('.modal-ok').addEventListener('click', () => done(true));
    back.querySelector('.modal-ok').focus();
  });
}
function restoreData() {
  if (!ORIGINAL) return false;
  DATA = JSON.parse(JSON.stringify(ORIGINAL));
  try { localStorage.removeItem(LS_KEY); } catch { /* ok */ }
  textIndex = 0;
  return true;
}
/* menu de opções do app (exportar / importar / restaurar) — botão discreto
   de engrenagem no canto da página; as opções não ficam mais no rodapé */
function dataTools() {
  return `<div class="options-menu">
    <button class="options-btn" id="options-btn" aria-label="Opções do app"
      aria-haspopup="true" aria-expanded="false" title="Opções">${ICON.gear}</button>
    <div class="options-panel" id="options-panel" role="menu" aria-label="Opções do app" hidden>
      <p class="options-title">Opções</p>
      <p class="options-label">Backup — baixar uma cópia</p>
      <button role="menuitem" id="dt-export">${ICON.download} Exportar data.json</button>
      <span class="options-hint">Baixa a base deste aparelho. Não apaga nada.</span>
      <button role="menuitem" id="dt-anki-export">${ICON.cards} Exportar Anki (.txt)</button>
      <span class="options-hint">Baixa cartões pra importar no Anki. Não apaga nada.</span>
      <p class="options-label">Importar — entra na base deste aparelho</p>
      <button role="menuitem" id="dt-import">${ICON.upload} Importar data.json</button>
      <span class="options-hint warn">Substitui toda a base atual (não mescla). Exporta um backup antes.</span>
      <button role="menuitem" id="dt-anki-import">${ICON.upload} Importar Anki (.apkg)</button>
      <span class="options-hint">Mescla os cartões nas categorias, sem apagar o que já tem.</span>
      <p class="options-label danger-label">Zona de perigo</p>
      <button role="menuitem" id="dt-restore" class="danger-btn">${ICON.restore} Restaurar original</button>
      <span class="options-hint warn">Apaga as inserções manuais deste aparelho e volta ao data.json publicado.</span>
      <input type="file" id="dt-file" accept="application/json,.json" hidden>
      <input type="file" id="dt-anki-file" accept=".apkg,.colpkg,application/octet-stream" hidden>
      <span class="dt-msg" id="dt-msg" role="status"></span>
      <p class="options-version">My Lexico v${APP_VERSION} · By Berg</p>
    </div>
  </div>`;
}
function bindDataTools(rerender) {
  const btn = document.getElementById('options-btn');
  const panel = document.getElementById('options-panel');
  const close = () => { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn?.addEventListener('click', e => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    btn.setAttribute('aria-expanded', String(!panel.hidden));
  });
  panel?.addEventListener('click', e => e.stopPropagation());
  document.onclick = close;
  panel?.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); btn.focus(); } });
  const msg = document.getElementById('dt-msg');
  document.getElementById('dt-export')?.addEventListener('click', () => exportData(msg));
  document.getElementById('dt-anki-export')?.addEventListener('click', () => exportAnki(msg));
  const file = document.getElementById('dt-file');
  document.getElementById('dt-import')?.addEventListener('click', () => file.click());
  file?.addEventListener('change', () => {
    const chosen = file.files[0];
    file.value = '';
    if (!chosen) return;
    importData(chosen, err => { if (err && msg) msg.textContent = err; }, rerender);
  });
  const ankiFile = document.getElementById('dt-anki-file');
  document.getElementById('dt-anki-import')?.addEventListener('click', () => ankiFile.click());
  ankiFile?.addEventListener('change', () => {
    const chosen = ankiFile.files[0];
    ankiFile.value = '';
    if (chosen) importAnki(chosen, msg, rerender);
  });
  document.getElementById('dt-restore')?.addEventListener('click', async () => {
    if (!await confirmDialog('Restaurar os dados originais? ATENÇÃO: as inserções manuais e importações deste aparelho serão APAGADAS. Se quiser guardar, cancela e exporta o data.json antes. Dá pra desfazer logo depois.', 'Apagar e restaurar')) return;
    const snapshot = JSON.stringify(DATA);
    if (restoreData()) {
      rerender();
      showToast('Dados originais restaurados.', 'Desfazer', () => { DATA = JSON.parse(snapshot); saveLocal(); rerender(); });
    } else if (msg) msg.textContent = 'Não consegui carregar o data.json original para restaurar.';
  });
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
  gear: '<svg class=\"ic\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1\"/><circle cx=\"15\" cy=\"7\" r=\"2.2\"/><circle cx=\"9\" cy=\"12\" r=\"2.2\"/><circle cx=\"17\" cy=\"17\" r=\"2.2\"/></svg>',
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
  else if (nav === 'search') { lang ? showSearch() : showHome(true); }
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
function showHome(choosing = false) {
  stopAudio(); lang = null;
  const totals = langTotals();
  if (!choosing) {
    const today = new Date();
    const dateStr = today.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
    const weekday = today.toLocaleDateString('pt-BR', { weekday: 'long' });
    const total = totals.en + totals.ja;
    app.innerHTML = `
    <div class="book">
      <section class="cover" id="cover">
        <div class="cover-top">
          <span class="cover-brand">By Berg</span>
          <button class="cover-plus" id="cover-plus" aria-label="Abrir o dicionário">${ICON.plus}</button>
        </div>
        <p class="cover-date">${dateStr}</p>
        <h1 class="cover-title">My Lexico</h1>
        <p class="cover-meta"># ${total} ${total === 1 ? 'item' : 'itens'} guardados / ${weekday} · <span class="today">hoje</span></p>
        <div class="cover-list">
          <button class="cover-row" data-cover-lang="en">
            <span class="dot" aria-hidden="true"></span>
            <span class="name">English</span>
            <span class="count">${plural(totals.en, 'item', 'itens')}</span>
            <span class="go">${ICON.next}</span>
          </button>
          <button class="cover-row" data-cover-lang="ja">
            <span class="dot" aria-hidden="true"></span>
            <span class="name">日本語 · Japonês</span>
            <span class="count">${plural(totals.ja, 'item', 'itens')}</span>
            <span class="go">${ICON.next}</span>
          </button>
        </div>
        <p class="about">Palavras, collocations, chunks, phrasal verbs, idioms e textos
        com áudio — tudo que eu vou aprendendo, guardado num lugar só.</p>
        <button class="open-btn" id="open">Abrir o dicionário ${ICON.next}</button>
        <p class="cover-foot"><span>dicionário pessoal</span><span class="sep">·</span><span>v${APP_VERSION}</span></p>
      </section>
      ${bottomNav('home')}
    </div>`;
    document.getElementById('open').addEventListener('click', () => showHome(true));
    document.getElementById('cover-plus').addEventListener('click', () => showHome(true));
    app.querySelectorAll('[data-cover-lang]').forEach(b =>
      b.addEventListener('click', () => { lang = b.dataset.coverLang; textIndex = 0; showMenu(); }));
    return;
  }
  app.innerHTML = `
    <div class="book">
      <section class="page">
        <header class="cat-head">
          <button class="back" id="lang-back">${ICON.back} voltar</button>
          <span class="head-brand">My Lexico</span>
          <span class="head-spacer"></span>
        </header>
        <div class="lang-home">
          <h1 class="page-title">Escolher idioma</h1>
          <p class="page-sub">Cada idioma tem seu próprio dicionário, com categorias e textos.</p>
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
  stopAudio();
  const L = DATA.languages[lang];
  const cats = L.categories;
  const icons = CAT_ICON[lang] || CAT_ICON.en;
  const d = new Date();
  const dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  const items = cats.map(c => {
    const n = c.type === 'texts' ? (L.texts || []).length : (c.items || []).length;
    const countLabel = c.type === 'texts' ? plural(n, 'texto', 'textos') : plural(n, 'item', 'itens');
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
        ${searchBtn()}
      </header>
      <div class="menu-head">
        <p class="menu-kicker">${dateStr} · <span class="today">hoje</span></p>
        <h1 class="page-title">${lang === 'en' ? 'English' : '日本語 · Japonês'}</h1>
        <p class="page-sub">Escolhe uma categoria para estudar ou revisar.</p>
      </div>
      <nav class="menu-grid" aria-label="Categorias">${items}</nav>
      ${dataTools()}
    </section>${bottomNav(lang)}</div>`;
  document.getElementById('back').addEventListener('click', () => showHome(true)); bindSearch();
  bindDataTools(showMenu);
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
function showSearch(query = '') {
  stopAudio();
  const L = DATA.languages[lang];
  const q = fold(query.trim());
  const hits = [];
  const fieldOf = (pairs) => {
    for (const [label, v] of pairs) if (v && fold(v).includes(q)) {
      const raw = String(v), at = fold(raw).indexOf(q);
      const from = Math.max(0, at - 28), to = Math.min(raw.length, at + q.length + 42);
      return { label, snippet: (from ? '…' : '') + raw.slice(from, to) + (to < raw.length ? '…' : '') };
    }
    return null;
  };
  if (q) {
    const rank = name => { const n = fold(name); return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3; };
    for (const c of L.categories) for (const i of c.items || []) {
      const m = fieldOf([['palavra', i.term], ['palavra base', i.headword], ['leitura', i.reading],
        ['significado', i.meaning], ['definição', i.definition], ['exemplo', i.sentence]]);
      if (m) hits.push({ cat: c, item: i, rank: rank(i.term), ...m });
    }
    (L.texts || []).forEach((t, idx) => {
      const m = fieldOf([['título', t.title], ['texto', t.text]]);
      if (m) hits.push({ text: t, idx, rank: rank(t.title), ...m });
    });
    hits.sort((a, b) => a.rank - b.rank);
  }
  app.innerHTML = `
    <div class="book">${spiral()}
    <section class="page flip">
    <header class="cat-head">
      <button class="back" id="back">${ICON.back} menu</button>
      <h1>${ransom('Buscar')}</h1>
    </header>
    <div class="search-row">
      <input class="global-search" id="global-search" type="search" autocomplete="off"
        placeholder="palavra, significado, texto…" value="${esc(query)}"
        aria-label="Buscar no dicionário">
      ${query ? '<button class="back" id="search-clear">limpar ✕</button>' : ''}
    </div>
    ${q ? `<p class="search-count" role="status">${hits.length
        ? `${plural(hits.length, 'resultado', 'resultados')} para “${esc(query.trim())}”`
        : `Nenhum resultado para “${esc(query.trim())}”.`}</p>` : ''}
    ${q ? (hits.length ? `<ul class="search-results">${hits.map((h, n) => `
      <li><button data-hit="${n}">
        <strong>${esc(h.text ? h.text.title : h.item.term)}</strong>
        <span>${h.text ? 'Texto com áudio' : esc(h.cat.title)} · achou em <em>${esc(h.label)}</em>: ${esc(h.snippet)}</span>
      </button></li>`).join('')}</ul>`
      : `<p class="empty">Nada com “${esc(query.trim())}” no dicionário ainda. Quer guardar?</p>
         <div class="item-tools">
           <button id="search-add-word">${ICON.plus} Adicionar como palavra</button>
           <button id="search-add-text">${ICON.plus} Novo texto</button>
         </div>`)
    : '<p class="empty">Digita uma palavra ou significado pra achar em todas as categorias e textos.</p>'}
    </section>
    ${bottomNav('search')}
    </div>`;
  document.getElementById('back').addEventListener('click', showMenu);
  document.getElementById('search-clear')?.addEventListener('click', () => showSearch(''));
  document.getElementById('search-add-word')?.addEventListener('click', () => {
    const cat = L.categories.find(c => c.type !== 'texts');
    showItemForm(cat, null);
    const term = document.querySelector('[name="term"]');
    if (term) term.value = query.trim();
  });
  document.getElementById('search-add-text')?.addEventListener('click', () => showTextForm(null));
  const input = document.getElementById('global-search');
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  let debounce = null;
  input.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => showSearch(input.value), 250);
  });
  app.querySelectorAll('[data-hit]').forEach(b =>
    b.addEventListener('click', () => {
      const h = hits[+b.dataset.hit];
      if (h.text) { textIndex = h.idx; showText(); }
      else showCategory(h.cat, null, h.item.term);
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
  stopAudio();
  if (['collocations','chunks','phrasal-verbs','idioms','expressoes'].includes(cat.id)) return showFlowCategory(cat, letter, selected);
  const items = [...(cat.items || [])].sort(compareItems);
  const allLetters = lang === 'ja' ? (cat.id === 'katakana' ? GOJUON_KATA : GOJUON)
    : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const present = new Set(items.map(i => initialKey(i, cat)));
  const letters = allLetters.filter(l => present.has(l)); // sem alfabeto inútil
  const visible = letter ? items.filter(i => initialKey(i, cat) === letter) : items;
  const current = visible.find(i => i.term === selected) || visible[0] || null;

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
        ${visible.map(i => `<li><button data-term="${esc(i.term)}" ${current && i.term === current.term ? 'aria-current="true"' : ''}
          class="${current && i.term === current.term ? 'sel' : ''}">${esc(i.term)}</button></li>`).join('')}
      </ul>` : ''}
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
          <p class="anki">Está no Anki: ${current.anki ? 'Sim' : 'Não'}${current.learned ? ' · <span class="learned-tag">já aprendi ✓</span>' : ''}</p>
          <div class="item-tools">
            <button id="learned-item">${current.learned ? '↩ ainda não aprendi' : '✓ já aprendi'}</button>
            <button id="edit-item">${ICON.pen} Editar</button>
            <button id="del-item" class="danger">${ICON.trash} Apagar</button>
          </div>`
        : `<p class="empty">Ainda não tem nada em ${esc(cat.title)}. Toca em <strong>Adicionar</strong>
             pra escrever o primeiro item, ou importa do Anki nas Opções do menu.</p>`}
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
      current.learned = !current.learned; saveLocal(); showCategory(cat, letter, current.term);
    });
    document.getElementById('edit-item').addEventListener('click', () => showItemForm(cat, current));
    document.getElementById('del-item').addEventListener('click', () =>
      deleteWithUndo(`Apagar “${current.term}” de ${cat.title}?`,
        () => { cat.items = cat.items.filter(i => i !== current); },
        () => showCategory(cat, letter)));
  }
  app.querySelectorAll('[data-letter]').forEach(b =>
    b.addEventListener('click', () => showCategory(cat, b.dataset.letter || null)));
  app.querySelectorAll('[data-term]').forEach(b =>
    b.addEventListener('click', () => showCategory(cat, letter, b.dataset.term)));
}


/* fluxo letra → palavra pura → itens que contêm a palavra
   (Collocations/Chunks/Phrasal/Idioms/Expressões)
   Passo 2 mostra só a palavra pura: hand, kitchen — nunca o termo
   inteiro (hand-painted, hand-painted art). Clicar na palavra pura
   abre o passo 3 com os itens que contêm essa palavra.
   A palavra pura vem do campo headword, se houver; senão é derivada
   dos tokens do termo (hífen e espaço separam: hand-painted art →
   hand, painted, art; kitchen table → kitchen, table). */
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
  app.innerHTML=`<div class="book">${spiral()}${tabsNav(cat.id)}<section class="page flip">
    <header class="cat-head"><button class="back" id="back">${ICON.back} menu</button><h1>${ransom(cat.title)}</h1>${searchBtn()}
    <button class="add-btn" id="add-item">${ICON.plus} Adicionar</button></header>
    ${items.length ? '' : `<p class="empty">Ainda não tem nada em ${esc(cat.title)}. Toca em <strong>Adicionar</strong> pra escrever o primeiro item — primeiro a palavra base, depois o item inteiro — ou importa do Anki nas Opções do menu.</p>`}
    ${items.length ? `<div class="flow">
      <div class="flow-step"><h3>1 · Letra</h3><div class="flow-letters">${letters.filter(l=>present.has(l)).map(l=>`<button data-fl="${l}" aria-pressed="${letter===l}" class="${letter===l?'sel':''}">${l}</button>`).join('')}</div></div>
      ${letter?`<div class="flow-step pop-in"><h3>2 · Palavra</h3><input class="flow-search" id="flow-search" type="search" placeholder="digitar / pesquisar a palavra…" autocomplete="off"><div class="flow-words" id="flow-words">${words.map((w,i)=>`<button data-fw="${esc(w)}" aria-pressed="${!!(word&&w.toLowerCase()===word.toLowerCase())}" style="animation-delay:${i*45}ms" class="${word&&w.toLowerCase()===word.toLowerCase()?'sel':''}">${esc(w)}</button>`).join('')||'<p class="empty">Nada com essa letra ainda.</p>'}<p class="empty flow-none" id="flow-none" hidden>Nenhuma palavra com esse filtro. Limpa a busca ou escolhe outra letra.</p></div></div>`:''}
      ${word?`<div class="flow-step pop-in" id="flow-results"><h3>3 · ${esc(cat.title)} — ${esc(word)}</h3>${chosen.map((i,idx)=>`<article class="flow-item" style="animation-delay:${idx*110}ms"><strong>${esc(i.term)}</strong>${i.reading?`<span class="pron"> ${esc(i.reading)}</span>`:''}<p class="flow-meaning">${esc(i.meaning)}</p>${i.definition?`<p class="flow-def">${esc(i.definition)}</p>`:''}${i.sentence?`<p class="sentence">“${esc(i.sentence)}”</p>`:''}${(i.sentenceTranslation||i.sentenceMeaning)?`<p class="sentence-meaning">${esc(i.sentenceTranslation||i.sentenceMeaning)}</p>`:''}<div class="item-tools small"><button data-learned="${esc(i.term)}">${i.learned ? '↩ ainda não aprendi' : '✓ já aprendi'}</button><button data-edit="${esc(i.term)}">${ICON.pen} Editar</button><button data-del="${esc(i.term)}" class="danger">${ICON.trash} Apagar</button></div></article>`).join('')}</div>`:''}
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
  app.querySelectorAll('[data-learned]').forEach(b=>b.addEventListener('click',()=>{const it=items.find(i=>i.term===b.dataset.learned); it.learned=!it.learned; saveLocal(); showFlowCategory(cat,letter,word);}));
  app.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>showItemForm(cat,items.find(i=>i.term===b.dataset.edit))));
  app.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click',()=>{const it=items.find(i=>i.term===b.dataset.del); deleteWithUndo(`Apagar “${it.term}”?`,()=>{cat.items=cat.items.filter(i=>i!==it);},()=>showFlowCategory(cat,letter,word));}));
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

/* lista dos textos já estudados: grifar/marcar se foi estudado ou não */
function showTextList() {
  stopAudio();
  const L = DATA.languages[lang];
  const texts = L.texts || [];
  app.innerHTML = `
    <div class="book">${spiral()}${tabsNav('texto-com-audio')}
    <section class="page flip">
    <header class="cat-head">
      <button class="back" id="back">${ICON.back} menu</button>
      <h1>${ransom('Texto com áudio')}</h1>
      ${searchBtn()}
      <button class="add-btn" id="add-text">${ICON.plus} Novo texto</button>
    </header>
    <p class="text-list-hint">Textos já estudados — toca no título pra abrir.
      Marca como estudado quando terminar de revisar.</p>
    ${texts.length ? `<ul class="text-list">${texts.map((t, i) => `
      <li class="text-row ${t.studied ? 'studied' : ''}">
        <button class="text-open" data-open="${i}">
          <span class="text-title ${t.studied ? 'hl' : ''}">${ICON.phones} ${esc(t.title)}</span>
          <span class="text-meta">${plural((t.newWords || []).filter(w => !isLearned(w)).length, 'palavra nova', 'palavras novas')}${t.anki ? ' · no Anki' : ''}</span>
        </button>
        <button class="studied-toggle" data-studied="${i}" aria-pressed="${!!t.studied}"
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
      t.studied = !t.studied; saveLocal(); showTextList();
    }));
}

function showText() {
  stopAudio();
  const L = DATA.languages[lang];
  const texts = L.texts || [];
  const t = texts[textIndex];
  if (!t) return showTextList();
  const unknown = (t.newWords || []).filter(w => !isLearned(w));
  const learnedWords = (t.newWords || []).filter(w => isLearned(w));
  app.innerHTML = `
    <div class="book">${spiral()}${tabsNav('texto-com-audio')}
    <section class="page flip">
    <header class="cat-head">
      <button class="back" id="back">${ICON.back} textos</button>
      <h1>${ransom('Texto com áudio')}</h1>
      ${searchBtn()}
      <button class="add-btn" id="add-text">${ICON.plus} Novo texto</button>
    </header>
    <h2 class="study-title"><span class="${t.studied ? 'hl' : ''}">${ransom(t.title, 'ransom-text-title')}</span></h2>
    <div class="text-grid">
      <p class="study-text">${highlight(t.text, [...unknown, ...(t.userMarks || [])])}</p>
      <aside class="new-words">
        <h3>Palavras que eu não sabia</h3>
        ${unknown.length ? `<ul>${unknown.map(w =>
          `<li>${esc(w)} <button class="learn-btn" data-learn="${esc(w)}" title="Já aprendi — sai do grifo">✓ já aprendi</button></li>`).join('')}</ul>`
          : '<p class="empty">Nenhuma — já aprendeu todas.</p>'}
        ${learnedWords.length ? `<p class="learned-words">já aprendidas (sem grifo): ${learnedWords.map(esc).join(', ')}</p>` : ''}
      </aside>
    </div>
    <footer class="text-footer">
      <div class="icon-row" role="toolbar" aria-label="Opções do texto">
        <button class="icon-btn" id="edit-text" title="Editar texto">${ICON.pencil}<span>Editar</span></button>
        <button class="icon-btn danger" id="del-text" title="Excluir texto">${ICON.trash}<span>Excluir</span></button>
        <button class="icon-btn ${t.anki ? 'on' : ''}" id="anki-toggle" aria-pressed="${!!t.anki}"
          title="Está no Anki: ${t.anki ? 'Sim' : 'Não'} (toca pra alternar)">${ICON.cards}<span>Anki${t.anki ? ' ✓' : ''}</span></button>
        <button class="icon-btn" id="mark-menu-btn" aria-expanded="false"
          title="Destacar seleção do texto">${ICON.marker}<span>Destacar</span></button>
        <button class="icon-btn" id="dict-menu-btn" aria-expanded="false"
          title="Adicionar selecionado ao dicionário">${ICON.bookPlus}<span>Dicionário</span></button>
        <button class="icon-btn on" id="mark-toggle" aria-pressed="true"
          title="Ocultar etiquetas e grifos">${ICON.eye}<span>Tags ✓</span></button>
      </div>
      <div class="foot-pop" id="mark-pop" hidden>
        <span class="sel-label">seleciona no texto:</span>
        <button id="sel-unknown">Não sei</button>
        <button id="sel-known">Já sabia</button>
        <button id="mark-btn">Destacar seleção</button>
        <button id="studied-btn" aria-pressed="${!!t.studied}">${t.studied ? 'Estudado ✓' : 'Marcar como estudado'}</button>
      </div>
      <div class="foot-pop" id="dict-pop" hidden>
        <label class="sel-label" for="dict-cat">adicionar selecionado em</label>
        <select id="dict-cat">${L.categories.filter(c => c.type !== 'texts').map(c =>
          `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')}</select>
        <input id="dict-meaning" type="text" autocomplete="off" placeholder="significado (PT) — completa agora ou depois">
        <button id="sel-add-dict">${ICON.plus} adicionar</button>
        <span class="dt-msg" id="sel-msg" role="status"></span>
      </div>
    </footer>
    <div class="player slim">
      <div class="progress" aria-hidden="true"><div id="bar" style="width:0%"></div></div>
      <div class="player-row">
        <button id="prev" title="Texto anterior" aria-label="Texto anterior" ${textIndex === 0 ? 'disabled' : ''}>${ICON.prevTrack}</button>
        <button id="play" class="play-btn" title="Ouvir" aria-label="Ouvir">${ICON.play}</button>
        <button id="restart" title="Ouvir do começo" aria-label="Ouvir do começo">${ICON.phones}</button>
        <button id="fwd" title="Avançar frase" aria-label="Avançar frase">${ICON.fwd}</button>
        <button id="next" title="Próximo texto" aria-label="Próximo texto" ${textIndex >= texts.length - 1 ? 'disabled' : ''}>${ICON.nextTrack}</button>
        <span class="player-sep" aria-hidden="true"></span>
        <span class="player-title">${esc(t.title)}</span>
        <span class="player-time" id="ptime">00:00 / ${fmtTime(estMsOf(t.text))}</span>
      </div>
      <div class="voice-note" id="voice-note" hidden>
        <p>Sem voz de ${lang === 'en' ? 'inglês' : 'japonês'} neste aparelho/navegador — os botões de ouvir ficam desligados.
        Instala/ativa uma voz ${lang === 'en' ? 'em inglês' : 'em japonês'} nas configurações de
        texto-para-fala do aparelho, ou lê o texto destacado na tela.</p>
        <button id="copy-text" type="button">Copiar o texto</button>
      </div>
    </div>
    </section>
    ${bottomNav(lang)}
    </div>`;
  document.getElementById('back').addEventListener('click', showTextList);
  bindTabs(); bindSearch();
  document.getElementById('add-text').addEventListener('click', () => showTextForm(null));
  document.getElementById('studied-btn').addEventListener('click', () => {
    t.studied = !t.studied; saveLocal(); showText();
  });
  app.querySelectorAll('[data-learn]').forEach(b =>
    b.addEventListener('click', () => {
      const hit = findVocab(L, b.dataset.learn);
      if (hit) { hit.item.learned = true; saveLocal(); }
      showText();
    }));
  document.getElementById('edit-text').addEventListener('click', () => showTextForm(t));
  document.getElementById('del-text').addEventListener('click', () =>
    deleteWithUndo(`Apagar o texto “${t.title}”?`, () => {
      L.texts = L.texts.filter(x => x !== t);
      textIndex = Math.max(0, Math.min(textIndex, L.texts.length - 1));
    }, showTextList));
  document.getElementById('prev').addEventListener('click', () => { textIndex--; showText(); });
  document.getElementById('next').addEventListener('click', () => { textIndex++; showText(); });
  document.getElementById('play').addEventListener('click', () => togglePlay(t));
  document.getElementById('fwd').addEventListener('click', () => advance(t));
  document.getElementById('restart').addEventListener('click', () => speakFrom(t, 0));
  document.getElementById('copy-text')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(t.text); showToast('Texto copiado.'); }
    catch { showToast('Não consegui copiar neste aparelho.'); }
  });
  /* sem voz no aparelho: desabilita e explica, em vez de botão morto */
  const updateVoiceUI = () => {
    const hasVoice = nativeTts() || ('speechSynthesis' in window && speechSynthesis.getVoices().length > 0);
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
  const pop = (btnId, popId) => document.getElementById(btnId).addEventListener('click', e => {
    const el = document.getElementById(popId);
    const open = el.hidden;
    document.querySelectorAll('.foot-pop').forEach(x => x.hidden = true);
    document.querySelectorAll('.icon-btn[aria-expanded]').forEach(x => x.setAttribute('aria-expanded', 'false'));
    el.hidden = !open;
    e.currentTarget.setAttribute('aria-expanded', String(open));
    e.currentTarget.classList.toggle('on', open);
  });
  pop('mark-menu-btn', 'mark-pop');
  pop('dict-menu-btn', 'dict-pop');
  document.getElementById('anki-toggle').addEventListener('click', () => {
    t.anki = !t.anki; saveLocal(); showText();
  });
  /* seleção guardada: tocar num botão pode desfazer a seleção no celular */
  let lastSelection = '';
  const studyEl = document.querySelector('.study-text');
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && studyEl?.contains(sel.anchorNode))
      lastSelection = sel.toString().trim();
  });
  const phrase = () => (window.getSelection()?.toString().trim() || lastSelection || '');
  const needPhrase = () => {
    const ph = phrase();
    if (!ph) showToast('Seleciona uma palavra ou trecho do texto primeiro.');
    return ph;
  };
  const chosenCat = () => L.categories.find(c => c.id === document.getElementById('dict-cat').value);
  const addToDict = (ph, learned) => {
    const meaning = document.getElementById('dict-meaning')?.value.trim() || '';
    let hit = findVocab(L, ph);
    if (!hit) {
      const cat = chosenCat();
      const item = { term: ph, meaning: meaning || '(significado a preencher)', sentence: '',
        anki: false, learned, fromText: t.title };
      (cat.items = cat.items || []).push(item);
      hit = { cat, item };
    } else {
      hit.item.learned = learned;
      if (meaning && (!hit.item.meaning || hit.item.meaning === '(significado a preencher)'))
        hit.item.meaning = meaning;
    }
    return hit;
  };
  const offerComplete = hit => {
    if (hit.item.meaning && hit.item.meaning !== '(significado a preencher)') return;
    showToast(`“${hit.item.term}” entrou sem significado.`, 'Completar agora',
      () => showItemForm(hit.cat, hit.item));
  };
  document.getElementById('sel-unknown').addEventListener('click', () => {
    const ph = needPhrase(); if (!ph) return;
    t.newWords = [...new Set([...(t.newWords || []), ph])];
    const hit = addToDict(ph, false); saveLocal(); showText(); offerComplete(hit);
  });
  document.getElementById('sel-known').addEventListener('click', () => {
    const ph = needPhrase(); if (!ph) return;
    addToDict(ph, true);
    t.userMarks = (t.userMarks || []).filter(m => m.toLowerCase() !== ph.toLowerCase());
    saveLocal(); showText();
  });
  document.getElementById('sel-add-dict').addEventListener('click', () => {
    const ph = needPhrase(); if (!ph) return;
    const hit = addToDict(ph, isLearned(ph));
    if (!hit.item.learned)
      t.newWords = [...new Set([...(t.newWords || []), ph])];
    saveLocal();
    document.getElementById('sel-msg').textContent = `“${ph}” em ${hit.cat.title} ✓`;
    offerComplete(hit);
  });
  document.getElementById('mark-btn').addEventListener('click', () => {
    const ph = needPhrase(); if (!ph) return;
    t.userMarks = [...new Set([...(t.userMarks || []), ph])]; saveLocal(); showText();
  });
  document.getElementById('mark-toggle').addEventListener('click', e => {
    const page = document.querySelector('.page');
    const hidden = page.classList.toggle('hide-tags');
    document.querySelector('.study-text')?.classList.toggle('hide-marks', hidden);
    e.currentTarget.classList.toggle('on', !hidden);
    e.currentTarget.title = hidden ? 'Mostrar etiquetas e grifos' : 'Ocultar etiquetas e grifos';
    e.currentTarget.setAttribute('aria-pressed', String(!hidden)); // pressionado = tags visíveis
    e.currentTarget.querySelector('span').textContent = hidden ? 'Tags' : 'Tags ✓';
  });
}

function sentencesOf(text) {
  return text.match(/[^.!?]+[.!?]+|\S[^.!?]*$/g)?.map(s => s.trim()).filter(Boolean) || [text];
}

function speakFrom(t, sentenceIdx) {
  const sentences = sentencesOf(t.text);
  const bar = document.getElementById('bar');
  const ptime = document.getElementById('ptime');
  const totalChars = t.text.length;
  const totalMs = estMsOf(t.text);
  const setBar = frac => { if (bar) bar.style.width = `${Math.min(1, Math.max(0, frac)) * 100}%`; };
  const setTime = frac => { if (ptime) ptime.textContent = `${fmtTime(totalMs * frac)} / ${fmtTime(totalMs)}`; };
  const resetPlayer = msg => {
    if (player?.timer) clearInterval(player.timer);
    player = null;
    setBar(0); setTime(0);
    setPlayBtn('play', 'Ouvir');
    if (msg && ptime) ptime.textContent = msg;
  };
  if (!nativeTts() && !('speechSynthesis' in window))
    return resetPlayer('áudio não suportado neste aparelho');
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  try { window.AndroidLexico?.stopSpeak(); } catch { /* ok */ }
  if (player?.timer) clearInterval(player.timer);
  let doneChars = sentences.slice(0, sentenceIdx).join(' ').length;
  player = { sentenceIdx, paused: false, timer: null, t, gen: ++ttsSeq };
  setBar(totalChars ? doneChars / totalChars : 0);
  setTime(totalChars ? doneChars / totalChars : 0);

  const speakNext = () => {
    if (!player || player.sentenceIdx >= sentences.length) {
      if (player?.timer) clearInterval(player.timer);
      player = null;
      setBar(1); setTime(1);
      setPlayBtn('play', 'Ouvir');
      return;
    }
    const s = sentences[player.sentenceIdx];
    const started = Date.now();
    const estMs = Math.max(1200, s.length * 75);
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
    if (nativeTts()) {
      const id = ++ttsSeq;
      player.ttsId = id;
      window.__lexicoTtsDone = doneId => {
        if (player && player.ttsId === Number(doneId) && !player.paused) advanceSentence();
      };
      try { window.AndroidLexico.speak(id, s, DATA.languages[lang].speechLang); }
      catch { voiceError(); }
      return;
    }
    const u = new SpeechSynthesisUtterance(s);
    u.lang = DATA.languages[lang].speechLang;
    const voice = speechSynthesis.getVoices()
      .find(v => v.lang && v.lang.toLowerCase().startsWith(u.lang.slice(0, 2).toLowerCase()));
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
    if (nativeTts()) player.resumeSentence?.();       // nativo não pausa: relê a frase
    else speechSynthesis.resume();
  } else {
    player.paused = true;
    setPlayBtn('play', 'Continuar');
    if (nativeTts()) { try { window.AndroidLexico.stopSpeak(); } catch { /* ok */ } }
    else speechSynthesis.pause();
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
    ${isFlow ? field('Palavra base', `<input name="headword" autocomplete="off" value="${esc(item?.headword || '')}" placeholder="${ja ? 'ex.: おはよう' : 'ex.: hand, kitchen'}">`,
      ja ? 'Primeiro a palavra base sozinha (おはよう): é ela que aparece no passo 2. Depois a expressão inteira (おはようございます). Vazio = derivar do item.'
         : 'Primeiro a palavra base sozinha (hand): é ela que aparece no passo 2. Depois o item inteiro (hand-painted art), que só aparece no passo 3. Vazio = derivar do item.') : ''}
    ${field(termLabel + ' *', `<input name="term" required autocomplete="off" value="${esc(item?.term || '')}" placeholder="${ja ? ({hiragana:'ex.: ねこ',katakana:'ex.: コーヒー',kanji:'ex.: 猫',expressoes:'ex.: おはようございます'}[cat.id] || 'ex.: ねこ') : (isFlow ? 'ex.: hand-painted art' : 'ex.: realm')}">`)}
    ${ja ? field('Leitura / furigana (hiragana)', `<input name="reading" autocomplete="off" value="${esc(item?.reading || '')}" placeholder="ex.: ねこ">`,
      'É pela leitura que entra na ordem gojūon.') : ''}
    ${field('Tipo da palavra',`<input name="type" autocomplete="off" value="${esc(item?.type||'')}" placeholder="${ja ? '名詞、動詞、形容詞… (substantivo, verbo…)' : 'noun, verb, substantivo…'}">`)}
    ${!ja?field('Pronúncia',`<input name="pronunciation" autocomplete="off" value="${esc(item?.pronunciation||'')}" placeholder="/…/">`):''}
    ${!ja?field('Definição (EN)',`<textarea name="definition" rows="2">${esc(item?.definition||'')}</textarea>`):''}
    ${field('Significado (PT) *', `<input name="meaning" required autocomplete="off" value="${esc(item?.meaning || '')}" placeholder="${ja ? 'ex.: gato' : 'ex.: reino, domínio'}">`)}
    ${field(ja ? 'Frase de exemplo' : 'Frase simples',
      `<textarea name="sentence" rows="2" placeholder="${ja ? 'ex.: 猫が好きです。' : 'ex.: The realm is vast.'}">${esc(item?.sentence || '')}</textarea>`)}
    ${ja ? field('Significado da frase', `<textarea name="sentenceMeaning" rows="2" placeholder="ex.: Eu gosto de gatos.">${esc(item?.sentenceMeaning || '')}</textarea>`) : ''}
    ${!ja?field('Tradução da frase',`<textarea name="sentenceTranslation" rows="2">${esc(item?.sentenceTranslation||'')}</textarea>`):''}
    ${!ja?field('Chunks',`<textarea name="chunks" rows="2">${esc((item?.chunks||[]).join('\n'))}</textarea>`,'Um por linha, no máximo 2 aparecem.'):''}
    ${!ja ? field('Collocations', `<textarea name="collocations" rows="2">${esc((item?.collocations || []).join('\n'))}</textarea>`,
      'Uma por linha (ou separadas por vírgula).') : ''}
    <label class="f-check"><input type="checkbox" name="anki" ${item?.anki ? 'checked' : ''}>
      <span>Está no Anki</span></label>
    <label class="f-check"><input type="checkbox" name="learned" ${item?.learned ? 'checked' : ''}>
      <span>Já aprendi (não grifa mais nos textos com áudio)</span></label>`);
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
      anki: fd.get('anki') === 'on', learned: fd.get('learned') === 'on' };
    if (ja) {
      data.reading = String(fd.get('reading') || '').trim();
      data.sentenceMeaning = String(fd.get('sentenceMeaning') || '').trim(); data.type=String(fd.get('type')||'').trim();
      data.collocations = item?.collocations || [];
    } else {
      data.collocations = linesOf(String(fd.get('collocations') || '')); data.type=String(fd.get('type')||'').trim(); data.pronunciation=String(fd.get('pronunciation')||'').trim(); data.definition=String(fd.get('definition')||'').trim(); data.sentenceTranslation=String(fd.get('sentenceTranslation')||'').trim(); data.chunks=linesOf(String(fd.get('chunks')||''));
      if (item?.reading) data.reading = item.reading;
      if (item?.sentenceMeaning) data.sentenceMeaning = item.sentenceMeaning;
    }
    if (editing) Object.assign(item, data);
    else (cat.items = cat.items || []).push(data);
    saveLocal();
    showCategory(cat, null, term);
  });
}

function showTextForm(t) {
  const editing = !!t;
  formShell(editing ? 'Editar texto' : 'Novo texto com áudio', 'voltar', `
    ${field('Título *', `<input name="title" required autocomplete="off" value="${esc(t?.title || '')}">`)}
    ${field('Texto *', `<textarea name="text" rows="8" required>${esc(t?.text || '')}</textarea>`,
      'O áudio é a leitura deste texto pelo aparelho.')}
    ${field('Palavras novas', `<textarea name="newWords" rows="3">${esc((t?.newWords || []).join('\n'))}</textarea>`,
      'Uma por linha (ou separadas por vírgula). Ficam grifadas no texto.')}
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
    const title = String(fd.get('title') || '').trim();
    const text = String(fd.get('text') || '').trim();
    if (!title || !text) return formError('Preenche pelo menos o título e o texto.', ['title', 'text']);
    const data = { title, text, newWords: linesOf(String(fd.get('newWords') || '')),
      anki: fd.get('anki') === 'on', studied: fd.get('studied') === 'on' };
    const L = DATA.languages[lang];
    if (editing) Object.assign(t, data);
    else { L.texts.push(data); textIndex = L.texts.length - 1; }
    ensureTextVocab(); saveLocal();
    showText();
  });
}

/* ---------- início ---------- */
fetch('data.json')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => {
    ORIGINAL = d;
    DATA = mergePublished(loadLocal(), d);  // base do aparelho + campos novos publicados
    ensureTextVocab(); saveLocal();
    showHome();
  })
  .catch(() => {
    const local = loadLocal();
    if (local) { DATA = local; ensureTextVocab(); saveLocal(); showHome(); return; }
    app.innerHTML = `<p class="empty" style="text-align:center;margin-top:35vh">
      Não consegui carregar o <strong>data.json</strong>.<br>
      Rode o site com um servidor estático (veja o README) em vez de abrir o arquivo direto.</p>`;
  });
