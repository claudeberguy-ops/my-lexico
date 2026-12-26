'use strict';
const app = document.getElementById('app');
let DATA = null;
let ORIGINAL = null;      // data.json original (para restaurar)
let lang = null;          // 'en' | 'ja'
const LS_KEY = 'my-lexico-data-v4';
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
function exportData() {
  const blob = new Blob([JSON.stringify(DATA, null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'data.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function importData(file, onDone) {
  file.text().then(txt => {
    const d = JSON.parse(txt);
    if (!validData(d)) throw new Error('formato');
    DATA = d; saveLocal(); textIndex = 0;
    onDone(null);
  }).catch(() => onDone('Esse arquivo não é um data.json válido do My Lexico.'));
}
function restoreData() {
  if (!ORIGINAL) return false;
  DATA = JSON.parse(JSON.stringify(ORIGINAL));
  try { localStorage.removeItem(LS_KEY); } catch { /* ok */ }
  textIndex = 0;
  return true;
}
/* barra de ferramentas de dados (exportar / importar / restaurar) */
function dataTools() {
  return `<div class="data-tools" role="group" aria-label="Dados do caderno">
    <button id="dt-export">${ICON.download} Exportar data.json</button>
    <button id="dt-import">${ICON.upload} Importar data.json</button>
    <button id="dt-restore">${ICON.restore} Restaurar original</button>
    <input type="file" id="dt-file" accept="application/json,.json" hidden>
    <span class="dt-msg" id="dt-msg" role="status"></span>
  </div>`;
}
function bindDataTools(rerender) {
  const msg = document.getElementById('dt-msg');
  document.getElementById('dt-export')?.addEventListener('click', exportData);
  const file = document.getElementById('dt-file');
  document.getElementById('dt-import')?.addEventListener('click', () => file.click());
  file?.addEventListener('change', () => {
    if (!file.files[0]) return;
    importData(file.files[0], err => {
      if (err) { if (msg) msg.textContent = err; return; }
      rerender();
    });
  });
  document.getElementById('dt-restore')?.addEventListener('click', () => {
    if (!confirm('Restaurar os dados originais do data.json? As inserções manuais salvas neste aparelho serão apagadas.')) return;
    if (restoreData()) rerender();
    else if (msg) msg.textContent = 'Não consegui carregar o data.json original para restaurar.';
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
  save: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-7h8v7"/></svg>'
};
const TAB_COLORS = ['#1f5fa8', '#e06c1f', '#1e7d4f', '#c0392b', '#0f766e', '#5b3a8e'];

function spiral() { return '<div class="spiral" aria-hidden="true"></div>'; }

/* sticky tabs coloridas de navegação entre as categorias */
function tabsNav(activeId) {
  const cats = DATA.languages[lang].categories;
  return `<nav class="tabs" aria-label="Categorias">${cats.map((c, i) =>
    `<button data-tab="${esc(c.id)}" class="${c.id === activeId ? 'sel' : ''}"
       style="background:${TAB_COLORS[i % TAB_COLORS.length]}">${esc(c.title)}</button>`).join('')}</nav>`;
}
function bindTabs() {
  app.querySelectorAll('[data-tab]').forEach(b =>
    b.addEventListener('click', () => {
      const cat = DATA.languages[lang].categories.find(c => c.id === b.dataset.tab);
      cat.type === 'texts' ? showText() : showCategory(cat);
    }));
}
function setPlayBtn(icon, label) {
  const btn = document.getElementById('play');
  if (btn) btn.innerHTML = `${ICON[icon]} ${label}`;
}

function stopAudio() {
  if (player?.timer) clearInterval(player.timer);
  player = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/* ---------- primeira tela: capa do caderno ---------- */
function showHome(choosing = false) {
  stopAudio(); lang = null;
  if (!choosing) {
    app.innerHTML = `
    <div class="book">${spiral()}
      <section class="cover" id="cover">
        <div class="cover-inner">
          <div class="cover-kicker">Caderno de estudos</div>
          <div class="cover-label">
            <h1>My Lexico</h1>
            <div class="sub">meu dicionário pessoal</div>
          </div>
          <div class="by">By Berg</div>
          <p class="about">Um dicionário pessoal, um caderno de estudos de inglês e japonês:
          palavras, collocations, chunks, phrasal verbs, idioms e textos com áudio —
          tudo que eu vou aprendendo, guardado num lugar só.</p>
          <button class="open-btn" id="open">${ICON.book} Abrir o caderno</button>
          <div class="cover-stripes" aria-hidden="true"><span></span><span></span><span></span></div>
        </div>
      </section>
    </div>`;
    document.getElementById('open').addEventListener('click', () => {
      document.getElementById('cover').classList.add('opening');
      setTimeout(() => showHome(true), 660);
    });
    return;
  }
  app.innerHTML = `
    <div class="book">${spiral()}
      <section class="page flip">
        <div class="home">
          <h1>My Lexico</h1>
          <div class="by">By Berg</div>
          <p class="about">Escolhe o idioma pra começar a folhear:</p>
          <div class="lang-choice" role="group" aria-label="Escolher idioma">
            <button data-lang="en">${ICON.pen} Inglês</button>
            <button data-lang="ja">${ICON.pen} Japonês</button>
          </div>
        </div>
      </section>
    </div>`;
  app.querySelectorAll('[data-lang]').forEach(b =>
    b.addEventListener('click', () => { lang = b.dataset.lang; textIndex = 0; showMenu(); }));
}

/* ---------- segunda tela: bolinha + setinhas ---------- */
function showMenu() {
  stopAudio();
  const L = DATA.languages[lang];
  const cats = L.categories;
  const items = cats.map((c, i) => {
    // distribui as opções em volta da bolinha (duas colunas)
    const side = i % 2 === 0 ? 'left' : 'right';
    const row = Math.floor(i / 2), rows = Math.ceil(cats.length / 2);
    const top = rows === 1 ? 50 : 22 + row * (56 / (rows - 1 || 1));
    const left = side === 'left' ? 26 : 74;
    return `<button class="menu-item ${side}" data-cat="${esc(c.id)}"
      style="left:${left}%;top:${top}%;animation-delay:${i * 70}ms;color:${TAB_COLORS[i % TAB_COLORS.length]}">${esc(c.title)}</button>`;
  }).join('');
  app.innerHTML = `
    <div class="book">${spiral()}
    <section class="page flip">
      <button class="back" id="back">${ICON.back} voltar</button>
      <div class="menu">
        <div class="menu-title">${esc(L.label)}</div>
        <div class="dot" aria-hidden="true"></div>
        <nav class="menu-list" aria-label="Categorias">${items}</nav>
      </div>
      ${dataTools()}
    </section>
    </div>`;
  document.getElementById('back').addEventListener('click', () => showHome(true));
  bindDataTools(showMenu);
  app.querySelectorAll('[data-cat]').forEach(b =>
    b.addEventListener('click', () => {
      const cat = cats.find(c => c.id === b.dataset.cat);
      cat.type === 'texts' ? showText() : showCategory(cat);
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
function initialKey(item) {
  const term = typeof item === 'string' ? item : (item.reading || item.term);
  if (lang === 'ja') {
    const ch = kataToHira(term)[0] || '';
    return GOJUON.find(r => GOJUON_ROWS[r].includes(ch) || GOJUON_ROWS[r].includes(term[0])) || ch;
  }
  return (term[0] || '').toUpperCase();
}

function showCategory(cat, letter = null, selected = null) {
  stopAudio();
  const items = [...(cat.items || [])].sort(compareItems);
  const letters = lang === 'ja' ? GOJUON : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const present = new Set(items.map(i => initialKey(i)));
  const visible = letter ? items.filter(i => initialKey(i) === letter) : items;
  const current = visible.find(i => i.term === selected) || visible[0] || null;

  app.innerHTML = `
    <div class="book">${spiral()}${tabsNav(cat.id)}
    <section class="page flip">
    <header class="cat-head">
      <button class="back" id="back">${ICON.back} menu</button>
      <h1>${esc(cat.title)}</h1>
      <button class="add-btn" id="add-item">${ICON.plus} Adicionar</button>
    </header>
    <div class="cat-grid">
      <nav class="letters" aria-label="Índice">
        <button data-letter="" class="${letter ? '' : 'sel'}" title="Todas">•</button>
        ${letters.map(l => `<button data-letter="${l}" ${present.has(l) ? '' : 'disabled'}
          class="${letter === l ? 'sel' : ''}">${l}</button>`).join('')}
      </nav>
      <ul class="word-list">
        ${visible.map(i => `<li><button data-term="${esc(i.term)}"
          class="${current && i.term === current.term ? 'sel' : ''}">${esc(i.term)}</button></li>`).join('')}
      </ul>
      <article class="detail">
        ${current ? `
          <div class="cat-tag">${esc(cat.title)}</div>
          <h2><span class="hl">${esc(current.term)}</span></h2>
          ${current.reading ? `<p class="sentence">${esc(current.reading)}</p>` : ''}
          <p class="meaning"><span class="hl">${esc(current.meaning)}</span></p>
          ${current.sentence ? `<p class="sentence">“${esc(current.sentence)}”</p>` : ''}
          ${current.sentenceMeaning ? `<p class="sentence-meaning">${esc(current.sentenceMeaning)}</p>` : ''}
          ${current.collocations?.length ? `<p class="collocs"><strong>Collocations:</strong><br>
            ${current.collocations.map(esc).join('<br>')}</p>` : ''}
          <p class="anki">Está no Anki: ${current.anki ? 'Sim' : 'Não'}</p>
          <div class="item-tools">
            <button id="edit-item">${ICON.pen} Editar</button>
            <button id="del-item" class="danger">${ICON.trash} Apagar</button>
          </div>`
        : `<p class="empty">Ainda não tem nada aqui. Toca em <strong>Adicionar</strong> para
             escrever o primeiro item direto no caderno.</p>`}
      </article>
    </div>
    </section>
    </div>`;
  document.getElementById('back').addEventListener('click', showMenu);
  bindTabs();
  document.getElementById('add-item').addEventListener('click', () => showItemForm(cat, null));
  if (current) {
    document.getElementById('edit-item').addEventListener('click', () => showItemForm(cat, current));
    document.getElementById('del-item').addEventListener('click', () => {
      if (!confirm(`Apagar “${current.term}” de ${cat.title}?`)) return;
      cat.items = cat.items.filter(i => i !== current);
      saveLocal(); showCategory(cat, letter);
    });
  }
  app.querySelectorAll('[data-letter]').forEach(b =>
    b.addEventListener('click', () => showCategory(cat, b.dataset.letter || null)));
  app.querySelectorAll('[data-term]').forEach(b =>
    b.addEventListener('click', () => showCategory(cat, letter, b.dataset.term)));
}

/* ---------- texto com áudio ---------- */
function highlight(text, words) {
  let out = esc(text);
  [...words].sort((a, b) => b.length - a.length).forEach(w => {
    const re = new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    out = out.replace(re, '<mark>$1</mark>');
  });
  return out;
}

function showText() {
  stopAudio();
  const L = DATA.languages[lang];
  const texts = L.texts || [];
  const t = texts[textIndex];
  app.innerHTML = `
    <div class="book">${spiral()}${tabsNav('texto-com-audio')}
    <section class="page flip">
    <header class="cat-head">
      <button class="back" id="back">${ICON.back} menu</button>
      <h1>Texto com áudio</h1>
      <button class="add-btn" id="add-text">${ICON.plus} Novo texto</button>
    </header>
    ${t ? `
    <div class="text-grid">
      <p class="study-text">${highlight(t.text, t.newWords || [])}</p>
      <aside class="new-words">
        <h3>Palavras que eu não sabia</h3>
        <ul>${(t.newWords || []).map(w => `<li>${esc(w)}</li>`).join('')}</ul>
      </aside>
    </div>
    <div class="player">
      <div class="player-title">${ICON.phones} ${esc(t.title)}</div>
      <div class="progress" aria-hidden="true"><div id="bar"></div></div>
      <div class="player-btns">
        <button id="prev" ${textIndex === 0 ? 'disabled' : ''}>${ICON.prev} ant.</button>
        <button id="play" class="play-btn">${ICON.play} Ouvir</button>
        <button id="fwd">avançar ${ICON.fwd}</button>
        <button id="next" ${textIndex >= texts.length - 1 ? 'disabled' : ''}>próx. ${ICON.next}</button>
      </div>
    </div>
    <div class="item-tools">
      <button id="edit-text">${ICON.pen} Editar texto</button>
      <button id="del-text" class="danger">${ICON.trash} Apagar texto</button>
      <span class="anki">Está no Anki: ${t.anki ? 'Sim' : 'Não'}</span>
    </div>`
    : `<p class="empty">Ainda não tem texto aqui. Toca em <strong>Novo texto</strong> para
       escrever um texto de estudo direto no caderno.</p>`}
    </section>
    </div>`;
  document.getElementById('back').addEventListener('click', showMenu);
  bindTabs();
  document.getElementById('add-text').addEventListener('click', () => showTextForm(null));
  if (!t) return;
  document.getElementById('edit-text').addEventListener('click', () => showTextForm(t));
  document.getElementById('del-text').addEventListener('click', () => {
    if (!confirm(`Apagar o texto “${t.title}”?`)) return;
    L.texts = L.texts.filter(x => x !== t);
    textIndex = Math.max(0, Math.min(textIndex, L.texts.length - 1));
    saveLocal(); showText();
  });
  document.getElementById('prev').addEventListener('click', () => { textIndex--; showText(); });
  document.getElementById('next').addEventListener('click', () => { textIndex++; showText(); });
  document.getElementById('play').addEventListener('click', () => togglePlay(t));
  document.getElementById('fwd').addEventListener('click', () => advance(t));
}

function sentencesOf(text) {
  return text.match(/[^.!?]+[.!?]+|\S[^.!?]*$/g)?.map(s => s.trim()).filter(Boolean) || [text];
}

function speakFrom(t, sentenceIdx) {
  const sentences = sentencesOf(t.text);
  const bar = document.getElementById('bar');
  const btn = document.getElementById('play');
  if (!('speechSynthesis' in window)) { btn.textContent = 'áudio não suportado'; return; }
  speechSynthesis.cancel();
  if (player?.timer) clearInterval(player.timer);
  const totalChars = t.text.length;
  let doneChars = sentences.slice(0, sentenceIdx).join(' ').length;
  player = { sentenceIdx, paused: false, timer: null };

  const speakNext = () => {
    if (!player || player.sentenceIdx >= sentences.length) {
      if (bar) bar.style.width = '100%';
      setPlayBtn('play', 'Ouvir');
      player = null; return;
    }
    const s = sentences[player.sentenceIdx];
    const u = new SpeechSynthesisUtterance(s);
    u.lang = DATA.languages[lang].speechLang;
    const started = Date.now();
    const estMs = Math.max(1200, s.length * 75);
    player.timer = setInterval(() => {
      if (!player || player.paused) return;
      const frac = Math.min(1, (Date.now() - started) / estMs);
      if (bar) bar.style.width = `${Math.min(100, (doneChars + s.length * frac) / totalChars * 100)}%`;
    }, 200);
    u.onend = u.onerror = () => {
      clearInterval(player?.timer);
      doneChars += s.length + 1;
      if (player) { player.sentenceIdx++; speakNext(); }
    };
    speechSynthesis.speak(u);
  };
  setPlayBtn('pause', 'Pausar');
  speakNext();
}

function togglePlay(t) {
  const btn = document.getElementById('play');
  if (!player) { speakFrom(t, 0); return; }
  if (player.paused) { speechSynthesis.resume(); player.paused = false; setPlayBtn('pause', 'Pausar'); }
  else { speechSynthesis.pause(); player.paused = true; setPlayBtn('play', 'Continuar'); }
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
        <h1>${esc(title)}</h1>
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
function formError(msg) {
  const e = document.getElementById('f-error');
  e.textContent = msg; e.hidden = false;
  e.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
const linesOf = v => v.split(/[\n,]/).map(s => s.trim()).filter(Boolean);

function showItemForm(cat, item) {
  const editing = !!item;
  const ja = lang === 'ja';
  const termLabel = ja ? 'Palavra' : ({ 'palavras-soltas': 'Palavra (EN)', 'collocations': 'Collocation',
    'chunks': 'Chunk', 'phrasal-verbs': 'Phrasal verb', 'idioms': 'Idiom' }[cat.id] || 'Item');
  formShell(editing ? `Editar em ${cat.title}` : `Novo item em ${cat.title}`, 'voltar', `
    ${field(termLabel + ' *', `<input name="term" required autocomplete="off" value="${esc(item?.term || '')}">`)}
    ${cat.id === 'kanji' ? field('Leitura (hiragana)', `<input name="reading" autocomplete="off" value="${esc(item?.reading || '')}">`,
      'É pela leitura que o kanji entra na ordem gojūon.') : ''}
    ${field('Significado (PT) *', `<input name="meaning" required autocomplete="off" value="${esc(item?.meaning || '')}">`)}
    ${field(ja ? 'Frase de exemplo' : 'Frase simples',
      `<textarea name="sentence" rows="2">${esc(item?.sentence || '')}</textarea>`)}
    ${ja ? field('Significado da frase', `<textarea name="sentenceMeaning" rows="2">${esc(item?.sentenceMeaning || '')}</textarea>`) : ''}
    ${!ja ? field('Collocations', `<textarea name="collocations" rows="2">${esc((item?.collocations || []).join('\n'))}</textarea>`,
      'Uma por linha (ou separadas por vírgula).') : ''}
    <label class="f-check"><input type="checkbox" name="anki" ${item?.anki ? 'checked' : ''}>
      <span>Está no Anki</span></label>`);
  const form = document.getElementById('entry-form');
  const back = () => showCategory(cat, null, item?.term || null);
  document.getElementById('f-back').addEventListener('click', back);
  document.getElementById('f-cancel').addEventListener('click', back);
  form.elements.term.focus();
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const fd = new FormData(form);
    const term = String(fd.get('term') || '').trim();
    const meaning = String(fd.get('meaning') || '').trim();
    if (!term || !meaning) return formError('Preenche pelo menos o item e o significado.');
    const dup = (cat.items || []).some(i => i !== item &&
      i.term.toLowerCase() === term.toLowerCase());
    if (dup) return formError(`“${term}” já está em ${cat.title}. Edita o item que já existe.`);
    const data = { term, meaning, sentence: String(fd.get('sentence') || '').trim(),
      anki: fd.get('anki') === 'on' };
    if (ja) {
      if (cat.id === 'kanji') data.reading = String(fd.get('reading') || '').trim();
      data.sentenceMeaning = String(fd.get('sentenceMeaning') || '').trim();
      data.collocations = item?.collocations || [];
    } else {
      data.collocations = linesOf(String(fd.get('collocations') || ''));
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
      <span>Está no Anki</span></label>`);
  const form = document.getElementById('entry-form');
  document.getElementById('f-back').addEventListener('click', showText);
  document.getElementById('f-cancel').addEventListener('click', showText);
  form.elements.title.focus();
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    const text = String(fd.get('text') || '').trim();
    if (!title || !text) return formError('Preenche pelo menos o título e o texto.');
    const data = { title, text, newWords: linesOf(String(fd.get('newWords') || '')),
      anki: fd.get('anki') === 'on' };
    const L = DATA.languages[lang];
    if (editing) Object.assign(t, data);
    else { L.texts.push(data); textIndex = L.texts.length - 1; }
    saveLocal();
    showText();
  });
}

/* ---------- início ---------- */
fetch('data.json')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => {
    ORIGINAL = d;
    DATA = loadLocal() || JSON.parse(JSON.stringify(d));  // inserções manuais têm prioridade
    showHome();
  })
  .catch(() => {
    const local = loadLocal();
    if (local) { DATA = local; showHome(); return; }
    app.innerHTML = `<p class="empty" style="text-align:center;margin-top:35vh">
      Não consegui carregar o <strong>data.json</strong>.<br>
      Rode o site com um servidor estático (veja o README) em vez de abrir o arquivo direto.</p>`;
  });
