'use strict';
const app = document.getElementById('app');
let DATA = null;
let ORIGINAL = null;      // data.json original (para restaurar)
let lang = null;          // 'en' | 'ja'
const LS_KEY = 'my-lexico-data-v4';
const APP_VERSION = '5.1.2';
const COVER_STYLE_KEY = 'my-lexico-cover-style'; // 'caderno' (padrão) | 'paisagem'
function getCoverStyle() {
  try { return localStorage.getItem(COVER_STYLE_KEY) === 'paisagem' ? 'paisagem' : 'caderno'; }
  catch { return 'caderno'; }
}
function setCoverStyle(style) {
  try { localStorage.setItem(COVER_STYLE_KEY, style === 'paisagem' ? 'paisagem' : 'caderno'); } catch { /* ok */ }
}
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
function ransom(text, cls = '') {
  const t = String(text ?? '');
  const letters = [...t].map((ch, i) => {
    if (ch === ' ') return '<span class="rl-sp" aria-hidden="true"></span>';
    const seed = (ch.codePointAt(0) * 7 + i * 13) % 12;
    const rot = ((seed % 5) - 2) * 1.6;
    const size = 0.92 + (seed % 3) * 0.07;
    return `<span class="rl rl-${seed % 6}" aria-hidden="true" style="--r:${rot}deg;--s:${size}em">${esc(ch)}</span>`;
  }).join('');
  return `<span class="ransom ${cls}" role="text" aria-label="${esc(t)}">${letters}</span>`;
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
      <p class="options-title">${ransom('Opções', 'ransom-sm')}</p>
      <p class="options-label">Papel de parede da capa</p>
      <div class="cover-style-row" role="group" aria-label="Papel de parede da capa">
        <button id="cover-style-caderno" aria-pressed="${getCoverStyle() === 'caderno'}"
          class="${getCoverStyle() === 'caderno' ? 'sel' : ''}">📓 Caderno</button>
        <button id="cover-style-paisagem" aria-pressed="${getCoverStyle() === 'paisagem'}"
          class="${getCoverStyle() === 'paisagem' ? 'sel' : ''}">🏞 Paisagem</button>
      </div>
      <p class="options-label">Backup — baixar uma cópia</p>
      <button role="menuitem" id="dt-export">${ICON.download} Exportar data.json</button>
      <span class="options-hint">Baixa a base deste aparelho. Não apaga nada.</span>
      <button role="menuitem" id="dt-anki-export">${ICON.cards} Exportar Anki (.txt)</button>
      <span class="options-hint">Baixa cartões pra importar no Anki. Não apaga nada.</span>
      <p class="options-label">Importar — entra na base deste aparelho</p>
      <button role="menuitem" id="dt-import">${ICON.upload} Importar data.json</button>
      <span class="options-hint warn">⚠ Substitui toda a base atual (não mescla). Exporta um backup antes.</span>
      <button role="menuitem" id="dt-anki-import">${ICON.upload} Importar Anki (.apkg)</button>
      <span class="options-hint">Mescla os cartões nas categorias, sem apagar o que já tem.</span>
      <p class="options-label danger-label">Zona de perigo</p>
      <button role="menuitem" id="dt-restore" class="danger-btn">${ICON.restore} Restaurar original</button>
      <span class="options-hint warn">⚠ Apaga as inserções manuais deste aparelho e volta ao data.json publicado.</span>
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
  const styleBtns = { caderno: document.getElementById('cover-style-caderno'),
                      paisagem: document.getElementById('cover-style-paisagem') };
  for (const [style, b] of Object.entries(styleBtns)) b?.addEventListener('click', () => {
    setCoverStyle(style);
    for (const [s, bb] of Object.entries(styleBtns)) {
      bb?.classList.toggle('sel', s === style);
      bb?.setAttribute('aria-pressed', String(s === style));
    }
    if (msg) msg.textContent = style === 'paisagem'
      ? 'Capa em paisagem: 31 paisagens, uma por dia. Vale ao voltar pra capa.'
      : 'Capa de caderno: 31 capas, uma por dia. Vale ao voltar pra capa.';
  });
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
  gear: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="M10.6 2.4h2.8l.5 2.9c.7.25 1.35.6 1.95 1.05l2.75-1.15 2 2-1.15 2.75c.45.6.8 1.25 1.05 1.95l2.9.5v2.8l-2.9.5c-.25.7-.6 1.35-1.05 1.95l1.15 2.75-2 2-2.75-1.15c-.6.45-1.25.8-1.95 1.05l-.5 2.9h-2.8l-.5-2.9c-.7-.25-1.35-.6-1.95-1.05l-2.75 1.15-2-2 1.15-2.75c-.45-.6-.8-1.25-1.05-1.95l-2.9-.5v-2.8l2.9-.5c.25-.7.6-1.35 1.05-1.95L3.4 7.2l2-2 2.75 1.15c.6-.45 1.25-.8 1.95-1.05zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"/></svg>',
  search: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.3 15.3L21 21"/></svg>',
  save: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-7h8v7"/></svg>',
  pencil: '<svg class="ic hd" viewBox="0 0 24 24" aria-hidden="true"><path class="acc" d="M5.2 18.6 6.4 14 15.8 4.7a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L9.9 17.6z"/><path d="M14.6 6l3.4 3.4M4 20.4c3.8.6 8.4.4 12.6-.8" class="acc-line"/></svg>',
  cards: '<svg class="ic hd" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.2" y="6" width="13" height="14" rx="1.6" transform="rotate(-5 10 13)"/><path d="M7 3.6h11.5a1.6 1.6 0 0 1 1.6 1.6v11"/><path class="acc-line" d="m6.8 13.4 2.6 2.6 4.8-5.6"/></svg>',
  marker: '<svg class="ic hd" viewBox="0 0 24 24" aria-hidden="true"><path class="acc" d="M13.8 3.8l6.4 6.4-8.6 8.6H5.2v-6.4z"/><path d="M11.6 6l6.4 6.4M3.6 20.6c4.6.7 9.8.5 14.6-.7" class="acc-line"/></svg>',
  bookPlus: '<svg class="ic hd" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.2C10 4.6 6.8 4.2 3.8 4.8v13.4c3-.6 6.2-.2 8.2 1.4 2-1.6 5.2-2 8.2-1.4V4.8c-3-.6-6.2-.2-8.2 1.4z"/><path d="M12 6.2v13.4"/><path class="acc-line" d="M17.8 1.8v4.4M15.6 4h4.4"/></svg>',
  eye: '<svg class="ic hd" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 12S6 5.4 12 5.4 21.2 12 21.2 12 18 18.6 12 18.6 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="3.4"/><circle class="acc" cx="12" cy="12" r="1.3"/></svg>',
  prevTrack: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="3" height="14" rx="1"/><path d="M20 5.5v13L9.5 12z"/></svg>',
  nextTrack: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5v13L14.5 12z"/><rect x="17" y="5" width="3" height="14" rx="1"/></svg>'
};
const TAB_COLORS = ['#1f5fa8', '#e06c1f', '#1e7d4f', '#c0392b', '#0f766e', '#5b3a8e'];

function spiral() { return '<div class="spiral" aria-hidden="true"></div>'; }

/* sticky tabs coloridas de navegação entre as categorias */
function tabsNav(activeId) {
  const cats = DATA.languages[lang].categories;
  return `<nav class="tabs" aria-label="Categorias">${cats.map((c, i) =>
    `<button data-tab="${esc(c.id)}" class="${c.id === activeId ? 'sel' : ''}" ${c.id === activeId ? 'aria-current="page"' : ''}
       title="${esc(c.title)}${c.id === activeId ? ' (categoria atual)' : ''}"
       style="background:${TAB_COLORS[i % TAB_COLORS.length]}">${esc(c.title)}</button>`).join('')}</nav>`;
}
function bindTabs() {
  app.querySelectorAll('[data-tab]').forEach(b =>
    b.addEventListener('click', () => {
      const cat = DATA.languages[lang].categories.find(c => c.id === b.dataset.tab);
      cat.type === 'texts' ? showTextList() : showCategory(cat);
    }));
}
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

/* ---------- capas do dia (v5.0): 31 capas anos 90 em CSS/SVG ---------- */
/* padrões desenhados só com gradientes CSS (sem imagens) */
const PAT = {
  triangles: (a,b,c) => `conic-gradient(from 45deg at 20% 30%, ${a} 0 25%, transparent 0 50%, ${b} 0 75%, transparent 0), conic-gradient(from 225deg at 80% 70%, ${c} 0 25%, transparent 0 50%, ${a} 0 75%, transparent 0)`,
  stars: (a,b) => `radial-gradient(circle at 18% 22%, ${b} 0 2px, transparent 3px), radial-gradient(circle at 72% 14%, ${b} 0 1.6px, transparent 2.6px), radial-gradient(circle at 44% 38%, ${a} 0 1.4px, transparent 2.4px), radial-gradient(circle at 86% 52%, ${b} 0 2px, transparent 3px), radial-gradient(circle at 28% 66%, ${a} 0 1.6px, transparent 2.6px), radial-gradient(circle at 62% 84%, ${b} 0 1.8px, transparent 2.8px), radial-gradient(circle at 10% 88%, ${a} 0 1.4px, transparent 2.4px)`,
  checker: (a,b) => `repeating-conic-gradient(${a} 0% 25%, ${b} 0% 50%) 0 0/56px 56px`,
  spray: (a,b,c) => `radial-gradient(circle at 15% 80%, ${a}55 0 90px, transparent 130px), radial-gradient(circle at 85% 18%, ${b}55 0 80px, transparent 120px), radial-gradient(circle at 60% 90%, ${c}44 0 70px, transparent 110px)`,
  waves: (a,b) => `radial-gradient(circle at 50% 120%, transparent 62%, ${a} 63% 68%, transparent 69%), radial-gradient(circle at 10% 115%, transparent 55%, ${b} 56% 61%, transparent 62%), radial-gradient(circle at 90% 118%, transparent 58%, ${a} 59% 64%, transparent 65%)`,
  dots: (a,b) => `radial-gradient(${a} 3px, transparent 3.6px) 0 0/34px 34px, radial-gradient(${b} 3px, transparent 3.6px) 17px 17px/34px 34px`,
  grid: (a) => `repeating-linear-gradient(0deg, ${a} 0 1.5px, transparent 1.5px 30px), repeating-linear-gradient(90deg, ${a} 0 1.5px, transparent 1.5px 30px)`,
  stripes: (a,b,c) => `repeating-linear-gradient(115deg, ${a} 0 26px, ${b} 26px 52px, ${c} 52px 60px, ${b} 60px 86px)`,
  synth: (a,b) => `repeating-linear-gradient(0deg, transparent 0 34px, ${a}66 34px 36px), repeating-linear-gradient(90deg, transparent 0 34px, ${b}55 34px 36px)`,
  camo: (a,b,c) => `radial-gradient(ellipse 130px 60px at 20% 30%, ${a} 60%, transparent 61%), radial-gradient(ellipse 110px 70px at 78% 22%, ${b} 60%, transparent 61%), radial-gradient(ellipse 150px 65px at 55% 68%, ${c} 60%, transparent 61%), radial-gradient(ellipse 100px 55px at 12% 85%, ${b} 60%, transparent 61%), radial-gradient(ellipse 120px 60px at 90% 88%, ${a} 60%, transparent 61%)`,
  pixels: (a,b,c) => `repeating-conic-gradient(${a} 0% 25%, transparent 0% 50%) 0 0/44px 44px, repeating-conic-gradient(transparent 0% 25%, ${b} 0% 50%) 22px 22px/44px 44px, linear-gradient(${c}, ${c})`,
  seigaiha: (a,b) => `radial-gradient(circle at 50% 100%, transparent 58%, ${a} 59% 66%, transparent 67%), radial-gradient(circle at 0% 100%, transparent 58%, ${b} 59% 66%, transparent 67%), radial-gradient(circle at 100% 100%, transparent 58%, ${b} 59% 66%, transparent 67%)`,
  rays: (a,b) => `repeating-conic-gradient(from -90deg at 50% 115%, ${a} 0 9deg, ${b} 9deg 18deg)`,
  diag: (a,b) => `repeating-linear-gradient(45deg, ${a} 0 18px, ${b} 18px 36px)`,
  circuit: (a,b) => `repeating-linear-gradient(0deg, transparent 0 46px, ${a}55 46px 48px), repeating-linear-gradient(90deg, transparent 0 46px, ${a}55 46px 48px), radial-gradient(circle at 24% 30%, ${b} 0 4px, transparent 5px), radial-gradient(circle at 74% 58%, ${b} 0 4px, transparent 5px), radial-gradient(circle at 46% 82%, ${b} 0 4px, transparent 5px)`,
};
/* motivos SVG simples (traço, sem emoji) */
const MOTIF = {
  planet: '<circle cx="50" cy="46" r="20"/><ellipse cx="50" cy="50" rx="38" ry="10" transform="rotate(-16 50 50)"/>',
  bolt: '<path d="M56 6 L26 54 h18 L38 94 L74 40 H54 Z"/>',
  wave: '<path d="M4 62 Q 26 34 48 56 T 96 50"/><path d="M4 78 Q 26 54 48 72 T 96 68"/>',
  mountain: '<path d="M4 88 L36 34 L52 58 L66 40 L96 88 Z"/><path d="M30 46 L36 34 L43 46 L38 42 L34 47 Z"/>',
  ball: '<circle cx="50" cy="50" r="38"/><path d="M50 34 L64 44 L59 60 L41 60 L36 44 Z"/><path d="M50 34 V14 M64 44 L84 36 M59 60 L72 78 M41 60 L28 78 M36 44 L16 36"/>',
  rocket: '<path d="M50 6 C64 22 66 44 58 62 L42 62 C34 44 36 22 50 6 Z"/><circle cx="50" cy="34" r="8"/><path d="M42 56 L28 76 L42 70 M58 56 L72 76 L58 70 M44 72 Q50 88 56 72"/>',
  guitar: '<path d="M64 10 L78 24 L52 50"/><circle cx="38" cy="66" r="24"/><circle cx="38" cy="66" r="9"/>',
  skull: '<path d="M28 44 a22 20 0 1 1 44 0 v14 h-10 v10 h-8 v-8 h-8 v8 h-8 v-10 H28 Z"/><circle cx="40" cy="46" r="5"/><circle cx="60" cy="46" r="5"/>',
  crown: '<path d="M14 74 L20 34 L38 54 L50 26 L62 54 L80 34 L86 74 Z"/><path d="M14 84 H86"/>',
  dino: '<path d="M14 82 Q10 52 34 44 L62 30 Q76 22 84 30 L78 40 Q88 48 80 56 L58 58 L56 82 L44 82 L42 64 L30 66 L28 82 Z"/>',
  skate: '<path d="M8 66 Q50 78 92 62 L92 72 Q50 88 8 76 Z"/><circle cx="30" cy="84" r="6"/><circle cx="70" cy="82" r="6"/>',
  plane: '<path d="M6 54 L94 22 L62 82 L48 62 Z"/><path d="M48 62 L94 22"/>',
  train: '<rect x="24" y="18" width="52" height="44" rx="8"/><path d="M24 44 H76 M36 62 L24 84 M64 62 L76 84"/><circle cx="38" cy="54" r="4"/><circle cx="62" cy="54" r="4"/>',
  pine: '<path d="M50 8 L70 40 H58 L76 66 H24 L42 40 H30 Z"/><path d="M50 66 V88"/>',
  cactus: '<path d="M46 90 V30 a6 6 0 0 1 12 0 V90 M46 52 H34 a6 6 0 0 1-6-6 V34 M58 62 h12 a6 6 0 0 0 6-6 V44"/>',
  volcano: '<path d="M14 88 L40 40 H60 L86 88 Z"/><path d="M44 40 Q50 26 44 16 M56 40 Q62 24 54 12"/>',
  globe: '<circle cx="50" cy="50" r="38"/><ellipse cx="50" cy="50" rx="17" ry="38"/><path d="M12 50 H88 M20 30 H80 M20 70 H80"/>',
  flag: '<path d="M26 92 V10"/><path d="M26 14 Q50 4 78 14 V40 Q50 30 26 40"/>',
  sun: '<circle cx="50" cy="50" r="18"/><path d="M50 12 V24 M50 76 V88 M12 50 H24 M76 50 H88 M23 23 L31 31 M69 69 L77 77 M77 23 L69 31 M31 69 L23 77"/>',
  snow: '<path d="M50 10 V90 M16 30 L84 70 M84 30 L16 70 M50 10 L40 22 M50 10 L60 22 M50 90 L40 78 M50 90 L60 78"/>',
  bike: '<circle cx="28" cy="68" r="17"/><circle cx="74" cy="68" r="17"/><path d="M28 68 L48 40 H68 L74 68 M48 40 L42 68 M62 32 H74"/>',
  star: '<path d="M50 8 L61 38 L93 39 L67 59 L76 90 L50 71 L24 90 L33 59 L7 39 L39 38 Z"/>',
  moon: '<path d="M68 12 A40 40 0 1 0 68 88 A32 32 0 1 1 68 12 Z"/>',
};
const FONT = {
  hand: "'Segoe Print','Bradley Hand','Comic Sans MS',cursive",
  black: "'Arial Black','Archivo Black',Arial,sans-serif",
  serif: "Georgia,'Times New Roman',serif",
  mono: "'Courier New',Courier,monospace",
  round: "Verdana,Geneva,sans-serif",
  impact: "Impact,'Arial Narrow Bold',sans-serif",
};
/* 31 temas: um por dia do mês (dia 1 = COVERS[0] ... dia 31 = COVERS[30]) */
const COVERS = [
  { name:'capa atual', base:'#131a2a', ink:'#eef1f7', accent:'#e06c1f', font:'hand', motif:'star', pat:'linear-gradient(160deg,#1c2740,#131a2a 55%,#0c111e)', dark:true },
  { name:'geométrico 90s', base:'#0f2a4a', ink:'#ffffff', accent:'#ff7a1a', font:'black', motif:'star', pat:PAT.triangles('#1463a8','#e06c1f','#1e7d4f') },
  { name:'espaço e planetas', base:'#0a1026', ink:'#eaf0ff', accent:'#ffd23e', font:'round', motif:'planet', pat:PAT.stars('#9fc2ff','#ffffff') },
  { name:'corrida xadrez', base:'#181818', ink:'#ffffff', accent:'#e02b20', font:'impact', motif:'flag', pat:`linear-gradient(180deg,transparent 62%,rgba(0,0,0,.55)), ${PAT.checker('#f2f2f2','#161616')}` },
  { name:'grafite urbano', base:'#23272f', ink:'#ffffff', accent:'#37d67a', font:'hand', motif:'bolt', pat:PAT.spray('#37d67a','#ff7a1a','#2ea8ff') },
  { name:'oceano e surf', base:'#075e75', ink:'#ffffff', accent:'#ffd23e', font:'hand', motif:'wave', pat:PAT.waves('#0aa2c0','#7fd8e8') },
  { name:'dinossauro', base:'#3a2c18', ink:'#f5e9d0', accent:'#8fbf3f', font:'serif', motif:'dino', pat:PAT.dots('#5a4626','#2c2110') },
  { name:'futebol', base:'#0d5c2e', ink:'#ffffff', accent:'#ffd23e', font:'black', motif:'ball', pat:PAT.stripes('#0d5c2e','#0a4a24','#ffffff') },
  { name:'neon synthwave', base:'#160a2e', ink:'#ffffff', accent:'#ff2e88', font:'round', motif:'sun', pat:`radial-gradient(circle at 50% 30%, #ff2e8866 0 90px, transparent 150px), ${PAT.synth('#2ea8ff','#ff2e88')}` },
  { name:'skate street', base:'#20242c', ink:'#ffffff', accent:'#ff7a1a', font:'black', motif:'skate', pat:PAT.diag('#262c36','#1a1e26') },
  { name:'mapa-múndi', base:'#d8c49a', ink:'#3a2c18', accent:'#8a5a1e', font:'serif', motif:'globe', pat:PAT.grid('#b89a68') },
  { name:'raios de tempestade', base:'#101623', ink:'#ffffff', accent:'#ffd23e', font:'impact', motif:'bolt', pat:PAT.stars('#5a6f96','#cfe0ff') },
  { name:'camuflagem', base:'#44512e', ink:'#ffffff', accent:'#ffd23e', font:'black', motif:'star', pat:PAT.camo('#5a6b3a','#2e3a1e','#6e7d45') },
  { name:'quadriculado', base:'#eef4fb', ink:'#14406e', accent:'#e02b20', font:'mono', motif:'plane', pat:PAT.grid('#9fc2e8') },
  { name:'listras colegiais', base:'#1c2740', ink:'#ffffff', accent:'#c9a227', font:'serif', motif:'crown', pat:PAT.stripes('#1c2740','#141d30','#c9a227') },
  { name:'bolinhas retrô', base:'#f4ead2', ink:'#26303c', accent:'#d1495b', font:'round', motif:'sun', pat:PAT.dots('#d1495b','#2a6cb8') },
  { name:'montanhas aventura', base:'#16324a', ink:'#ffffff', accent:'#ff7a1a', font:'black', motif:'mountain', pat:PAT.stars('#7fa8c9','#ffffff') },
  { name:'foguete retrô', base:'#7a1e14', ink:'#fff3e0', accent:'#ffd23e', font:'round', motif:'rocket', pat:PAT.rays('#8f2618','#6b190f') },
  { name:'guitarra rock', base:'#141414', ink:'#ffffff', accent:'#e02b20', font:'hand', motif:'guitar', pat:PAT.diag('#1c1c1c','#101010') },
  { name:'pixel game 8-bit', base:'#101a3a', ink:'#ffffff', accent:'#37d67a', font:'mono', motif:'star', pat:PAT.pixels('#1c2c5e','#16224a','#101a3a') },
  { name:'ondas japonesas', base:'#123a6e', ink:'#ffffff', accent:'#ffd23e', font:'serif', motif:'wave', pat:`${PAT.seigaiha('#2a6cb8','#1d5296')} 0 0/120px 60px` },
  { name:'deserto faroeste', base:'#c98a3d', ink:'#3a2410', accent:'#7a1e14', font:'serif', motif:'cactus', pat:PAT.rays('#d99c4c','#bd7c30') },
  { name:'gelo ártico', base:'#cfe8f5', ink:'#14406e', accent:'#2ea8ff', font:'round', motif:'snow', pat:PAT.stars('#ffffff','#8fc8e8') },
  { name:'vulcão lava', base:'#1a0f0d', ink:'#ffffff', accent:'#ff5a1f', font:'impact', motif:'volcano', pat:PAT.spray('#ff5a1f','#c22e12','#ffd23e') },
  { name:'floresta de pinheiros', base:'#123524', ink:'#eaf5ec', accent:'#8fbf3f', font:'serif', motif:'pine', pat:PAT.dots('#1a4a32','#0c2a1a') },
  { name:'trem e ferrovia', base:'#2c3440', ink:'#ffffff', accent:'#ffd23e', font:'mono', motif:'train', pat:PAT.stripes('#2c3440','#232a34','#8a93a5') },
  { name:'avião nas nuvens', base:'#7db8dd', ink:'#123a5e', accent:'#e02b20', font:'round', motif:'plane', pat:PAT.waves('#a8d4ef','#e8f4fb') },
  { name:'BMX radical', base:'#f2b705', ink:'#1d2129', accent:'#14406e', font:'black', motif:'bike', pat:PAT.diag('#f2b705','#e0a504') },
  { name:'pirata caveira', base:'#191410', ink:'#f0e6d2', accent:'#c9a227', font:'serif', motif:'skull', pat:PAT.dots('#2a2118','#120e0a') },
  { name:'realeza clássica', base:'#3a1440', ink:'#f5e9ff', accent:'#c9a227', font:'serif', motif:'crown', pat:PAT.dots('#4c1d54','#2c0f32') },
  { name:'circuitos tech', base:'#0a1a1c', ink:'#d8fff4', accent:'#19d3b4', font:'mono', motif:'bolt', pat:PAT.circuit('#19d3b4','#ffd23e') },
];
const coverForDay = day => COVERS[(Math.min(Math.max(day, 1), 31)) - 1];

/* ---------- paisagens do dia: 31 cenários em gradiente + SVG (sem imagens) ----------
   Mesmo layout da capa (etiqueta, botão, figurinhas, setinhas); só troca o
   papel de parede. Escolha no menu de opções, salva no aparelho. */
const LANDSCAPES = [
  { name:'amanhecer na praia', sky:['#2a6cb8','#f7c873'], ground:'#e8d29a', accent:'#ffd23e', ink:'#ffffff', font:'hand', scene:'sea' },
  { name:'montanhas azuis', sky:['#7db8dd','#e8f4fb'], ground:'#2c5f7c', accent:'#ff7a1a', ink:'#123a5e', font:'black', scene:'mountains' },
  { name:'floresta de pinheiros', sky:['#bfe3d8','#eef7ee'], ground:'#14532d', accent:'#ffd23e', ink:'#123524', font:'serif', scene:'forest' },
  { name:'deserto dourado', sky:['#f2b705','#f7e3b0'], ground:'#c98a3d', accent:'#7a1e14', ink:'#3a2410', font:'serif', scene:'desert' },
  { name:'lago espelhado', sky:['#5a8fc9','#d8ecf7'], ground:'#2a6cb8', accent:'#ffd23e', ink:'#ffffff', font:'round', scene:'lake' },
  { name:'pôr do sol no campo', sky:['#7a2e6e','#ff8a3d'], ground:'#3a5c2e', accent:'#ffd23e', ink:'#ffffff', font:'hand', scene:'field' },
  { name:'noite estrelada', sky:['#0a1026','#1c2c5e'], ground:'#101a3a', accent:'#ffd23e', ink:'#eaf0ff', font:'round', scene:'night' },
  { name:'neve no vale', sky:['#a8d4ef','#ffffff'], ground:'#eef6fb', accent:'#2ea8ff', ink:'#14406e', font:'round', scene:'snow' },
  { name:'cachoeira', sky:['#8fd0c9','#e6f7f2'], ground:'#1e6e5c', accent:'#ffd23e', ink:'#0d3a30', font:'hand', scene:'waterfall' },
  { name:'cânion vermelho', sky:['#f7c873','#fdeeda'], ground:'#a83c1e', accent:'#ffd23e', ink:'#4a1e0d', font:'impact', scene:'canyon' },
  { name:'mar turquesa', sky:['#37b6c9','#d8f7f2'], ground:'#0a7d8c', accent:'#ffd23e', ink:'#ffffff', font:'hand', scene:'sea' },
  { name:'colinas verdes', sky:['#a8d8f0','#f2fae8'], ground:'#5a9e3f', accent:'#ff7a1a', ink:'#1e4620', font:'round', scene:'field' },
  { name:'aurora boreal', sky:['#081226','#123a4a'], ground:'#d8ecf5', accent:'#37d67a', ink:'#eafcff', font:'round', scene:'aurora' },
  { name:'rio na mata', sky:['#bfe8c9','#f4fbef'], ground:'#1e7d4f', accent:'#ffd23e', ink:'#0d3a24', font:'serif', scene:'forest' },
  { name:'dunas ao entardecer', sky:['#c94a3a','#f7b267'], ground:'#d99c4c', accent:'#fff3e0', ink:'#ffffff', font:'serif', scene:'desert' },
  { name:'pico nevado', sky:['#5a8fc9','#e8f4fb'], ground:'#7fa8c9', accent:'#ff7a1a', ink:'#ffffff', font:'black', scene:'snow' },
  { name:'praia de coqueiros', sky:['#37b6e0','#e0f7fa'], ground:'#f2e2ac', accent:'#1e9e6e', ink:'#0d4a5e', font:'hand', scene:'beach' },
  { name:'savana', sky:['#f7b267','#fdeeda'], ground:'#c9a23d', accent:'#7a4b00', ink:'#4a2e0d', font:'serif', scene:'field' },
  { name:'penhasco no mar', sky:['#7db8dd','#e8f4fb'], ground:'#5a6274', accent:'#ffd23e', ink:'#ffffff', font:'black', scene:'sea' },
  { name:'vale florido', sky:['#a8d8f0','#fff7e0'], ground:'#7db85a', accent:'#d1495b', ink:'#2e4a1e', font:'hand', scene:'field' },
  { name:'lua cheia no lago', sky:['#101a3a','#2c3e6e'], ground:'#16294a', accent:'#f5e9c9', ink:'#eaf0ff', font:'serif', scene:'night' },
  { name:'montanha roxa', sky:['#5b3a8e','#d8c9f2'], ground:'#3a2456', accent:'#ffd23e', ink:'#ffffff', font:'serif', scene:'mountains' },
  { name:'floresta de bambu', sky:['#d8f2d8','#f4fbef'], ground:'#2e7d4f', accent:'#ffd23e', ink:'#123a24', font:'serif', scene:'forest' },
  { name:'ilha tropical', sky:['#2ea8dd','#d8f7f2'], ground:'#0a8c7d', accent:'#ffd23e', ink:'#ffffff', font:'hand', scene:'beach' },
  { name:'campo de girassóis', sky:['#7db8dd','#f7e8b0'], ground:'#e0a504', accent:'#7a4b00', ink:'#4a3200', font:'hand', scene:'field' },
  { name:'geleira', sky:['#a8d4ef','#ffffff'], ground:'#cfe8f5', accent:'#2ea8ff', ink:'#14406e', font:'round', scene:'snow' },
  { name:'farol na costa', sky:['#2c4a7c','#f7c873'], ground:'#1c344a', accent:'#ffd23e', ink:'#ffffff', font:'serif', scene:'sea' },
  { name:'serra verde', sky:['#8fd0a8','#eef7ee'], ground:'#1e6e46', accent:'#ffd23e', ink:'#ffffff', font:'black', scene:'mountains' },
  { name:'céu de outono', sky:['#c96a2e','#f7d8a8'], ground:'#7a3a1e', accent:'#ffd23e', ink:'#ffffff', font:'serif', scene:'forest' },
  { name:'oásis', sky:['#37b6c9','#f7e3b0'], ground:'#d9b45c', accent:'#1e9e6e', ink:'#4a3200', font:'hand', scene:'lake' },
  { name:'arco-íris no vale', sky:['#7db8dd','#e8f4fb'], ground:'#5a9e3f', accent:'#d1495b', ink:'#123a5e', font:'hand', scene:'rainbow' },
];
const landscapeForDay = day => LANDSCAPES[(Math.min(Math.max(day, 1), 31)) - 1];
/* cenário SVG de fundo (sol/lua, montanhas, mar, mata...) nas cores do dia */
function sceneSVG(cv) {
  const g = cv.ground, a = cv.accent;
  const sun = `<circle cx="78" cy="24" r="11" fill="${a}" opacity=".9"/>`;
  const moon = `<circle cx="78" cy="22" r="10" fill="${a}"/><circle cx="83" cy="19" r="8.5" fill="${cv.sky[0]}"/>`;
  const hills = `<path d="M0 78 Q 25 60 50 74 T 100 70 V100 H0 Z" fill="${g}"/>`;
  const mounts = `<path d="M0 100 L26 52 L42 76 L58 44 L82 78 L100 58 V100 Z" fill="${g}"/><path d="M52 56 L58 44 L65 56 L60 52 L56 57 Z" fill="#ffffff" opacity=".9"/>`;
  const sea = `<path d="M0 72 Q 16 66 33 72 T 66 72 T 100 72 V100 H0 Z" fill="${g}"/><path d="M0 84 Q 16 78 33 84 T 66 84 T 100 84" fill="none" stroke="#ffffff" stroke-width="1.6" opacity=".7"/>`;
  const pines = [8,24,42,62,82].map((x,i)=>`<path d="M${x} ${66+(i%2)*8} l7 -20 l7 20 Z" fill="${g}"/><rect x="${x+5.6}" y="${66+(i%2)*8}" width="2.8" height="7" fill="#4a3200"/>`).join('');
  const dunes = `<path d="M0 80 Q 30 62 58 76 T 100 72 V100 H0 Z" fill="${g}"/><path d="M0 92 Q 34 78 66 88 T 100 86 V100 H0 Z" fill="${g}" opacity=".65"/>`;
  const scenes = {
    sea: sun + sea,
    beach: sun + sea + `<path d="M12 100 Q 14 74 24 62 M24 62 Q 14 54 6 58 M24 62 Q 26 50 36 50 M24 62 Q 34 56 40 62" stroke="${g}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    mountains: sun + mounts,
    snow: sun + mounts + hills.replace(g, '#ffffff'),
    forest: sun + hills + pines,
    desert: sun + dunes + `<path d="M82 92 V68 M82 78 H74 V70 M82 84 h8 v-8" stroke="#2e7d4f" stroke-width="3.4" fill="none" stroke-linecap="round"/>`,
    lake: sun + mounts.replace(g, g + '99') + sea,
    field: sun + hills + `<circle cx="18" cy="86" r="2.4" fill="${a}"/><circle cx="38" cy="92" r="2.4" fill="#ffffff"/><circle cx="64" cy="88" r="2.4" fill="${a}"/><circle cx="86" cy="93" r="2.4" fill="#ffffff"/>`,
    night: moon + `<circle cx="16" cy="18" r="1.4" fill="#fff"/><circle cx="34" cy="30" r="1.1" fill="#fff"/><circle cx="52" cy="14" r="1.5" fill="#fff"/><circle cx="64" cy="38" r="1.1" fill="#fff"/><circle cx="90" cy="44" r="1.3" fill="#fff"/>` + hills,
    aurora: `<path d="M0 34 Q 30 12 58 28 T 100 20 V40 Q 66 30 34 42 T 0 48 Z" fill="${a}" opacity=".45"/><path d="M0 44 Q 34 24 64 38 T 100 32 V48 Q 62 40 30 50 T 0 56 Z" fill="#2ea8ff" opacity=".35"/>` + hills,
    waterfall: sun + `<path d="M0 100 V44 L34 44 L40 100 Z M100 100 V44 L66 44 L60 100 Z" fill="${g}"/><path d="M42 44 H58 L56 100 H44 Z" fill="#bfe8f7" opacity=".92"/>`,
    canyon: sun + `<path d="M0 100 V52 H30 L38 72 H62 L70 52 H100 V100 Z" fill="${g}"/><path d="M0 66 H34 M66 66 H100" stroke="#7a2e14" stroke-width="2.4"/>`,
    rainbow: `<path d="M14 84 A40 40 0 0 1 86 84" fill="none" stroke="#e02b20" stroke-width="4"/><path d="M20 84 A34 34 0 0 1 80 84" fill="none" stroke="#f2b705" stroke-width="4"/><path d="M26 84 A28 28 0 0 1 74 84" fill="none" stroke="#37d67a" stroke-width="4"/><path d="M32 84 A22 22 0 0 1 68 84" fill="none" stroke="#2ea8ff" stroke-width="4"/>` + hills,
  };
  return `<svg class="cover-scene" viewBox="0 0 100 100" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${scenes[cv.scene] || (sun + hills)}</svg>`;
}
let coverDay = new Date().getDate();   // capa de hoje; setinhas só folheiam (recarregar volta pra hoje)

/* ---------- primeira tela: capa do caderno ---------- */
function showHome(choosing = false) {
  stopAudio(); lang = null;
  if (!choosing) {
    const today = new Date().getDate();
    const paisagem = getCoverStyle() === 'paisagem';
    const cv = paisagem ? landscapeForDay(coverDay) : coverForDay(coverDay);
    const isToday = coverDay === today;
    const bg = paisagem
      ? `linear-gradient(180deg, ${cv.sky[0]}, ${cv.sky[1]} 72%)`
      : `${cv.pat}, ${cv.base}`;
    app.innerHTML = `
    <div class="book">${spiral()}
      <section class="cover themed${paisagem ? ' landscape' : ''}" id="cover"
        style="background:${bg};--cover-ink:${cv.ink};--cover-accent:${cv.accent}">
        <div class="stickers" aria-hidden="true"><span class="sticker s1">★</span><span class="sticker s2">⚡</span><span class="sticker s3">✎</span><span class="sticker s4">あ</span></div>${paisagem ? sceneSVG(cv) : `<svg class="cover-deco" viewBox="0 0 100 100" aria-hidden="true">${MOTIF[cv.motif]}</svg>`}
        <div class="cover-inner">
          <div class="cover-kicker">${paisagem ? 'Paisagem do dia' : 'Caderno de estudos'}</div>
          <div class="cover-label"><h1>${ransom('My Lexico', 'ransom-cover')}</h1>
          <div class="sub">${ransom('meu dicionário pessoal', 'ransom-sub')}</div></div>
          <div class="by">${ransom('By Berg', 'ransom-by')}</div>
          <p class="about">Inglês e japonês: palavras, collocations, chunks, phrasal verbs,
          idioms e textos com áudio — tudo que eu vou aprendendo, guardado num lugar só.</p>
          <button class="open-btn" id="open">${ICON.book} Abrir o caderno</button>
          <div class="cover-stripes" aria-hidden="true"><span></span><span></span><span></span></div>
          <div class="cover-nav">
            <button id="cover-prev" aria-label="Capa anterior">‹</button>
            <span class="cover-badge">${isToday ? `${paisagem ? 'paisagem' : 'capa'} do dia ${today}` : `${paisagem ? 'paisagem' : 'capa'} ${coverDay}/31 · hoje é dia ${today}`} · ${esc(cv.name)}</span>
            <button id="cover-next" aria-label="Próxima capa">›</button>
          </div>
        </div>
      </section>
    </div>`;
    document.getElementById('open').addEventListener('click', () => {
      document.getElementById('cover').classList.add('opening');
      setTimeout(() => showHome(true), reducedMotion() ? 0 : 660);
    });
    document.getElementById('cover-prev').addEventListener('click', () => {
      coverDay = coverDay === 1 ? 31 : coverDay - 1; showHome();
    });
    document.getElementById('cover-next').addEventListener('click', () => {
      coverDay = coverDay === 31 ? 1 : coverDay + 1; showHome();
    });
    return;
  }
  app.innerHTML = `
    <div class="book">${spiral()}
      <section class="page flip book-bg">
        <button class="back lang-back" id="lang-back">${ICON.back} voltar</button>
        <div class="home yin-wrap">
          <h1>${ransom('My Lexico')}</h1><div class="by">${ransom('By Berg', 'ransom-by')}</div>
          <div class="yinyang" role="group" aria-label="Escolher idioma">
            <svg class="yy-svg" viewBox="0 0 100 100" aria-hidden="true">
              <path d="M50 2 A48 48 0 0 0 50 98 A24 24 0 0 1 50 50 A24 24 0 0 0 50 2 Z" fill="#1f5fa8"/>
              <path d="M50 2 A48 48 0 0 1 50 98 A24 24 0 0 1 50 50 A24 24 0 0 0 50 2 Z" fill="#c0392b"/>
              <circle cx="50" cy="26" r="6" fill="#c0392b"/><circle cx="50" cy="74" r="6" fill="#1f5fa8"/>
              <circle cx="50" cy="50" r="48" fill="none" stroke="#1d2129" stroke-width="2.5"/>
            </svg>
            <button class="yy yy-en" data-lang="en" aria-label="English"><span>${'ENGLISH'.split('').join('<br>')}</span></button>
            <button class="yy yy-ja" data-lang="ja" aria-label="Japonês"><span>日<br>本<br>語</span></button>
          </div>
          <p class="about">Toca num lado pra entrar naquele idioma: <strong>English</strong> (azul) ou <strong>Japonês 日本語</strong> (vermelho).</p>
        </div>
      </section>
    </div>`;
  document.getElementById('lang-back').addEventListener('click', () => showHome());
  app.querySelectorAll('[data-lang]').forEach(b =>
    b.addEventListener('click', () => {
      const yy=app.querySelector('.yinyang'); yy.classList.add(b.dataset.lang==='en'?'expand-en':'expand-ja');
      setTimeout(()=>{ lang = b.dataset.lang; textIndex = 0; showMenu(); }, reducedMotion() ? 0 : 820);
    }));
}

/* ---------- segunda tela: menu à mão (modelo aprovado) ---------- */

/* ícones nostálgicos das categorias (SVG inline, traço à mão) — só o ícone muda, layout igual */
const _svg=(inner)=>`<svg viewBox="0 0 56 42" aria-hidden="true" fill="none" stroke="#14206b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const _cassette=(acc)=>_svg(`<path d="M10 8.5c-4 2-6 6-5.6 11" stroke="${acc}"/><path d="M46 8.5c4 2 6 6 5.6 11" stroke="${acc}"/><rect x="3" y="17" width="6" height="10" rx="3" fill="${acc}"/><rect x="47" y="17" width="6" height="10" rx="3" fill="${acc}"/><rect x="11" y="6" width="34" height="29" rx="3" fill="#fffdf4" transform="rotate(-2 28 21)"/><rect x="16" y="11" width="24" height="11" rx="2" fill="#f6c177"/><circle cx="22" cy="16.5" r="3.4" fill="#fffdf4"/><circle cx="34" cy="16.5" r="3.4" fill="#fffdf4"/><path d="M22 13.5v6M19.5 16.5h5M34 13.5v6M31.5 16.5h5" stroke-width="1.6"/><path d="M17 35l4-7h14l4 7" fill="#dbeafe"/><circle cx="17" cy="31" r="1.4" fill="#14206b"/><circle cx="39" cy="31" r="1.4" fill="#14206b"/>`);
const _block=(x,y,letter,fill,rot)=>`<g transform="rotate(${rot} ${x+9} ${y+9})"><rect x="${x}" y="${y}" width="18" height="18" rx="2.5" fill="${fill}"/><rect x="${x+2.6}" y="${y+2.6}" width="12.8" height="12.8" rx="1.5" stroke-width="1.5"/><text x="${x+9}" y="${y+14.5}" text-anchor="middle" font-size="12" font-weight="800" fill="#14206b" stroke="none" font-family="'Segoe Print','Bradley Hand',cursive">${letter}</text></g>`;
const CAT_ICON = {
  en: {
    'texto-com-audio': _cassette('#1c2f7a'),
    'palavras-soltas': _svg(_block(3,16,'A','#f6c177',-6)+_block(19,6,'B','#a8e6a1',4)+_block(35,16,'C','#f9a8a8',-3)),
    'collocations': _svg(`<path d="M8 8h27a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H20l-8 7v-7H8a5 5 0 0 1-5-5V13a5 5 0 0 1 5-5z" fill="#fffdf4" transform="rotate(-2 22 20)"/><circle cx="14" cy="18" r="2" fill="#e06c1f" stroke="none"/><circle cx="22" cy="18" r="2" fill="#1c2f7a" stroke="none"/><circle cx="30" cy="18" r="2" fill="#e06c1f" stroke="none"/><path d="M34 26h12a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-2v5l-7-5h-3" fill="#f6c177"/>`),
    'chunks': _svg(`<g fill="#c96f4a"><rect x="5" y="8" width="21" height="9" rx="1.5"/><rect x="28" y="8" width="21" height="9" rx="1.5" fill="#b85c38"/><rect x="5" y="19" width="12" height="9" rx="1.5" fill="#b85c38"/><rect x="19" y="19" width="21" height="9" rx="1.5"/><rect x="42" y="19" width="9" height="9" rx="1.5" fill="#b85c38"/><rect x="5" y="30" width="21" height="9" rx="1.5" fill="#b85c38"/><rect x="28" y="30" width="21" height="9" rx="1.5"/></g><path d="M10 12.5h11M33 23.5h11M10 34.5h11" stroke="#fff3e0" stroke-width="1.6"/>`),
    'phrasal-verbs': _svg(`<path d="M28 13c-5-4-13-5-20-3v24c7-2 15-1 20 3 5-4 13-5 20-3V10c-7-2-15-1-20 3z" fill="#fffdf4"/><path d="M28 13v24"/><path d="M13 16c4-1 8-.6 11 1M13 22c4-1 8-.6 11 1M32 17c3-1.6 7-2 11-1M32 23c3-1.6 7-2 11-1" stroke-width="1.6" stroke="#8a93a5"/><path d="M38 24c6-1 9-6 9-13" stroke="#e06c1f" stroke-width="3"/><path d="M41 8l6 2-2 6" stroke="#e06c1f" stroke-width="3"/>`),
    'idioms': _svg(`<path d="M28 4a13 13 0 0 1 7.6 23.6c-1.8 1.4-2.6 3-2.8 5.4H23.2c-.2-2.4-1-4-2.8-5.4A13 13 0 0 1 28 4z" fill="#ffe58a"/><path d="M23 22l3-8 3 6 3-6 2 8" stroke="#e06c1f" stroke-width="2"/><path d="M23.5 37h9M24.5 41h7" stroke-width="3"/><path d="M10 10l-3-3M46 10l3-3M28 1V-1" stroke="#e06c1f"/>`)
  },
  ja: {
    'texto-com-audio': _cassette('#b03a2e'),
    'hiragana': _svg(_block(19,10,'あ','#f9c6d3',-4)),
    'katakana': _svg(_block(19,10,'ア','#a9d6f5',4)),
    'kanji': _svg(`<g transform="rotate(-5 28 21)"><rect x="15" y="4" width="26" height="34" rx="4" fill="#c0392b"/><rect x="18.5" y="7.5" width="19" height="27" rx="2.5" stroke="#fff3e0" stroke-width="1.6"/><text x="28" y="30" text-anchor="middle" font-size="21" font-weight="800" fill="#fff8ee" stroke="none">漢</text></g>`),
    'expressoes': _svg(`<path d="M6 9c8 3 36 3 44 0l-3 6H9z" fill="#c0392b"/><path d="M11 15h34" stroke="#c0392b" stroke-width="3.4"/><path d="M16 15v23M40 15v23" stroke="#c0392b" stroke-width="4"/><path d="M16 26h24" stroke="#c0392b" stroke-width="3"/><path d="M36 30h11a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4h-1v4l-6-4h-4" fill="#fffdf4"/>`)
  }
};

function showMenu() {
  stopAudio();
  const L = DATA.languages[lang];
  const cats = L.categories;
  const POS = [[23,27],[77,29],[17,52],[83,52],[24,76],[76,76]];
  const DOODLE = CAT_ICON[lang] || CAT_ICON.en;
  const items = cats.map((c,i)=>{
    const [x,y]=POS[i%POS.length];
    const words=c.title.split(' ');
    const label=words.length>1?`<span class="brush">${ransom(words[0],'ransom-menu')}</span><span class="brush-sub">${ransom(words.slice(1).join(' '),'ransom-menu-sub')}</span>`:`<span class="brush">${ransom(words[0],'ransom-menu')}</span>`;
    const n = c.type === 'texts' ? (L.texts || []).length : (c.items || []).length;
    const countLabel = c.type === 'texts' ? plural(n, 'texto', 'textos') : plural(n, 'item', 'itens');
    return `<button class="menu-item hand ${x<50?'left':'right'}" data-cat="${esc(c.id)}" aria-label="${esc(c.title)}, ${countLabel}" style="left:${x}%;top:${y}%;animation-delay:${i*45}ms">${label}<span class="doodle" aria-hidden="true">${DOODLE[c.id]||'★'}</span><span class="menu-count">${countLabel}</span></button>`;
  }).join('');
  const arrows = cats.map((c,i)=>{
    const [x,y]=POS[i%POS.length];
    const sx=50+(x-50)*.42, sy=52+(y-52)*.42;
    const mx=(sx+x)/2+(y<52?-4:4), my=(sy+y)/2+(x<50?-5:5);
    const col=i%2?'#e06c1f':'#1c2f7a';
    return `<path d="M ${sx} ${sy} Q ${mx} ${my} ${x+(x<50?7:-7)} ${y}" fill="none" stroke="${col}" stroke-width=".9" stroke-linecap="round" marker-end="url(#ah${i%2})"/>`;
  }).join('');
  const d=new Date();
  const dateStr=d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'});
  app.innerHTML=`
    <div class="book">${spiral()}
    <section class="page flip hand-menu-page">
      <button class="back" id="back">${ICON.back} voltar</button> ${searchBtn()}
      <div class="menu hand-menu">
        <div class="hand-head"><span class="hand-lang">${esc(L.label)}</span>
        <span class="hand-date">Data: ${dateStr} ☆</span></div>
        <span class="page-sticker rocket" aria-hidden="true">🚀</span>
        <span class="page-sticker dino" aria-hidden="true">🦖</span>
        <span class="page-sticker soccer" aria-hidden="true">⚽</span>
        <span class="page-sticker bolt" aria-hidden="true">⚡</span>
        <svg class="hand-arrows" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><marker id="ah0" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="none" stroke="#1c2f7a" stroke-width="1.2"/></marker>
          <marker id="ah1" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="none" stroke="#e06c1f" stroke-width="1.2"/></marker></defs>
          ${arrows}</svg>
        <div class="dot stamp hand-center" aria-hidden="true"><span class="hc-lang">${lang==='en'?'English':'日本語'}</span><span class="hc-menu">MENU</span><span class="hc-star">★</span></div>
        <nav class="menu-list" aria-label="Categorias">${items}</nav>
        <div class="hand-foot"><span>meu plano de estudos</span><span>estudar um pouquinho todo dia!</span></div>
      </div>
      ${dataTools()}
    </section></div>`;
  document.getElementById('back').addEventListener('click',()=>showHome(true)); bindSearch();
  bindDataTools(showMenu);
  app.querySelectorAll('[data-cat]').forEach(b=>b.addEventListener('click',()=>{
    const cat=cats.find(c=>c.id===b.dataset.cat);
    cat.type==='texts'?showTextList():showCategory(cat);
  }));
}

/* ---------- busca em tudo (categorias + textos do idioma) ---------- */
function searchBtn() {
  return `<button class="back search-open" id="search-open" title="Buscar no caderno">${ICON.search} buscar</button>`;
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
        aria-label="Buscar no caderno">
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
      : `<p class="empty">Nada com “${esc(query.trim())}” no caderno ainda. Quer guardar?</p>
         <div class="item-tools">
           <button id="search-add-word">${ICON.plus} Adicionar como palavra</button>
           <button id="search-add-text">${ICON.plus} Novo texto</button>
         </div>`)
    : '<p class="empty">Digita uma palavra ou significado pra achar em todas as categorias e textos.</p>'}
    </section>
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
          class="${current && i.term === current.term ? 'sel' : ''}">${current && i.term === current.term ? '▸ ' : ''}${esc(i.term)}</button></li>`).join('')}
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
    </div>` : ''}</section></div>`;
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
      Grifa com o marcador quando já tiver estudado.</p>
    ${texts.length ? `<ul class="text-list">${texts.map((t, i) => `
      <li class="text-row ${t.studied ? 'studied' : ''}">
        <button class="text-open" data-open="${i}">
          <span class="text-title ${t.studied ? 'hl' : ''}">${ICON.phones} ${esc(t.title)}</span>
          <span class="text-meta">${plural((t.newWords || []).filter(w => !isLearned(w)).length, 'palavra nova', 'palavras novas')}${t.anki ? ' · no Anki' : ''}</span>
        </button>
        <button class="studied-toggle" data-studied="${i}" aria-pressed="${!!t.studied}"
          title="${t.studied ? 'Estudado — tocar pra desmarcar' : 'Marcar como estudado'}">
          ${t.studied ? '🖍 estudado ✓' : '🖍 grifar: estudado?'}</button>
      </li>`).join('')}</ul>`
    : `<p class="empty">Ainda não tem texto aqui. Toca em <strong>Novo texto</strong> para
       escrever um texto de estudo direto no caderno.</p>`}
    </section>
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
          : '<p class="empty">Nenhuma — já aprendeu todas. 🎉</p>'}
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
        <button id="sel-unknown">✎ não sei</button>
        <button id="sel-known">✓ já sabia</button>
        <button id="mark-btn">grifar seleção</button>
        <button id="studied-btn" aria-pressed="${!!t.studied}">${t.studied ? '🖍 estudado ✓' : '🖍 grifar: já estudei'}</button>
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
        <p>🔇 Sem voz de ${lang === 'en' ? 'inglês' : 'japonês'} neste aparelho/navegador — os botões de ouvir ficam desligados.
        Instala/ativa uma voz ${lang === 'en' ? 'em inglês' : 'em japonês'} nas configurações de
        texto-para-fala do aparelho, ou lê o texto destacado na tela.</p>
        <button id="copy-text" type="button">Copiar o texto</button>
      </div>
    </div>
    </section>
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
          <button type="submit" class="save-btn">${ICON.save} Salvar no caderno</button>
          <button type="button" class="cancel-btn" id="f-cancel">Cancelar</button>
        </div>
      </form>
    </section>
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
