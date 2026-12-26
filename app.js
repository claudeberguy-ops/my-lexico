'use strict';
const app = document.getElementById('app');
let DATA = null;
let lang = null;          // 'en' | 'ja'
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


const ICON = {
  back: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  book: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
  play: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.4" height="15" rx="1"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1"/></svg>',
  fwd: '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5v13l9-6.5z"/><rect x="15.5" y="5" width="3.4" height="14" rx="1"/></svg>',
  prev: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg>',
  next: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6l6 6-6 6"/></svg>',
  phones: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4.4" height="7" rx="2"/><rect x="16.6" y="14" width="4.4" height="7" rx="2"/></svg>',
  pen: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/></svg>'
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
    </section>
    </div>`;
  document.getElementById('back').addEventListener('click', () => showHome(true));
  app.querySelectorAll('[data-cat]').forEach(b =>
    b.addEventListener('click', () => {
      const cat = cats.find(c => c.id === b.dataset.cat);
      cat.type === 'texts' ? showText() : showCategory(cat);
    }));
}

/* ---------- tela de categoria ---------- */
function initialKey(term) {
  if (lang === 'ja') {
    const ch = [...term][0] || '';
    return GOJUON.find(r => GOJUON_ROWS[r].includes(ch)) || ch;
  }
  return (term[0] || '').toUpperCase();
}

function showCategory(cat, letter = null, selected = null) {
  stopAudio();
  const items = [...(cat.items || [])].sort((a, b) => a.term.localeCompare(b.term));
  const letters = lang === 'ja' ? GOJUON : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const present = new Set(items.map(i => initialKey(i.term)));
  const visible = letter ? items.filter(i => initialKey(i.term) === letter) : items;
  const current = visible.find(i => i.term === selected) || visible[0] || null;

  app.innerHTML = `
    <div class="book">${spiral()}${tabsNav(cat.id)}
    <section class="page flip">
    <header class="cat-head">
      <button class="back" id="back">${ICON.back} menu</button>
      <h1>${esc(cat.title)}</h1>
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
          ${current.collocations?.length ? `<p class="collocs"><strong>Collocations:</strong><br>
            ${current.collocations.map(esc).join('<br>')}</p>` : ''}
          <p class="anki">Está no Anki: ${current.anki ? 'Sim' : 'Não'}</p>`
        : `<p class="empty">Ainda não tem nada aqui. Quando eu estudar e guardar
             ${lang === 'ja' ? 'palavras novas' : 'itens novos'} nas planilhas, eles aparecem nesta tela.</p>`}
      </article>
    </div>
    </section>
    </div>`;
  document.getElementById('back').addEventListener('click', showMenu);
  bindTabs();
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
    </div>`
    : `<p class="empty">Ainda não tem texto aqui. Quando eu estudar um texto novo
       e guardar na planilha, ele aparece nesta tela com o áudio.</p>`}
    </section>
    </div>`;
  document.getElementById('back').addEventListener('click', showMenu);
  bindTabs();
  if (!t) return;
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

/* ---------- início ---------- */
fetch('data.json')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => { DATA = d; showHome(); })
  .catch(() => {
    app.innerHTML = `<p class="empty" style="text-align:center;margin-top:35vh">
      Não consegui carregar o <strong>data.json</strong>.<br>
      Rode o site com um servidor estático (veja o README) em vez de abrir o arquivo direto.</p>`;
  });
