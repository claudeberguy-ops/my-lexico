import fs from 'node:fs';
import path from 'node:path';
const outDir = process.argv[2];
fs.mkdirSync(outDir, { recursive: true });
const targets = await (await fetch('http://127.0.0.1:9223/json')).json();
const target = targets.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = event => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(msg.params.exceptionDetails));
  else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') errors.push(msg.params.entry.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id; pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'));
}
async function viewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
}
const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: !!ok, detail: String(detail ?? '') });
  if (!ok) console.error('FAIL', name, detail);
}
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Network.enable'); await send('Network.clearBrowserCache'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await viewport(390, 844);
await send('Page.navigate', { url: 'http://127.0.0.1:8123/#/home' });
await sleep(1200);
await evaluate(`(async () => {
  localStorage.clear(); sessionStorage.clear();
  if ('serviceWorker' in navigator)
    for (const reg of await navigator.serviceWorker.getRegistrations()) await reg.unregister();
  if ('caches' in window)
    for (const key of await caches.keys()) await caches.delete(key);
  location.hash = '#/home'; location.reload();
})()`);
await sleep(1300);
await evaluate(`[...document.querySelectorAll('button')].find(b => /Começar|Entendi/.test(b.textContent))?.click()`);
await sleep(350);
check('version 9.4.0', await evaluate(`APP_VERSION === '9.4.0'`));
const homeEmpty = await evaluate(`({
  text: document.body.innerText,
  gear: (() => { const r = document.querySelector('.settings-gear').getBoundingClientRect();
    return { right: innerWidth - r.right, top: r.top, width: r.width, height: r.height }; })(),
  heatCells: document.querySelectorAll('.heat-cell').length,
  counts: langTotals(),
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
})`);
check('home empty study page', /Continuar estudando/i.test(homeEmpty.text) &&
  /Hoje/i.test(homeEmpty.text) && /Dias estudados/i.test(homeEmpty.text) &&
  /Palavra do dia/i.test(homeEmpty.text) && /Recentes/i.test(homeEmpty.text) &&
  /base começa vazia/.test(homeEmpty.text) && homeEmpty.counts.en === 0 && homeEmpty.counts.ja === 0 &&
  homeEmpty.heatCells === 182 && !homeEmpty.overflow, JSON.stringify(homeEmpty));
check('home gear top right touch target', homeEmpty.gear.right < 40 && homeEmpty.gear.top < 70 &&
  homeEmpty.gear.width >= 44 && homeEmpty.gear.height >= 44, JSON.stringify(homeEmpty.gear));
check('v940 home hierarchy', await evaluate(`(() => {
  const primary=document.querySelector('.home-continue').getBoundingClientRect();
  const today=document.querySelector('.today-strip').getBoundingClientRect();
  const langs=document.querySelector('.home-languages').getBoundingClientRect();
  return /Bom estudo/.test(document.body.innerText) && primary.top < today.top && today.top < langs.top &&
    !!document.querySelector('#cover-search') && !!document.querySelector('#cover-plus');
})()`));
await shot('01-inicio-v940-390.png');

/* English/Japanese vazios + engrenagem no menu */
await evaluate(`document.querySelector('[data-cover-lang="en"]').click()`);
await sleep(600);
const enMenu = await evaluate(`({
  text: document.body.innerText,
  gear: !!document.querySelector('.menu-page .settings-gear'),
  history: !!document.querySelector('#menu-history'),
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
})`);
check('english menu empty gear history', /English/.test(enMenu.text) && /0 itens/.test(enMenu.text) &&
  /0 textos/.test(enMenu.text) && enMenu.gear && enMenu.history && !enMenu.overflow,
  JSON.stringify(enMenu));
check('v940 library compact search counts', await evaluate(`!!document.querySelector('.library-search') &&
  /Texto com áudio/.test(document.body.innerText) && /0 aprendidas/.test(document.body.innerText) &&
  document.querySelector('.menu-grid').getBoundingClientRect().top <
  document.querySelector('.library-study').getBoundingClientRect().top`));
await shot('02-biblioteca-english-v940-390.png');
await evaluate(`document.querySelector('[data-cat="palavras-soltas"]').click()`);
await sleep(600);
check('english category empty state', await evaluate(
  `/Ainda não tem nada em Palavras soltas/.test(document.body.innerText)`));
await evaluate(`location.hash = '#/ja'`);
await sleep(600);
check('japanese menu empty gear', await evaluate(
  `!!document.querySelector('.menu-page .settings-gear') && /0 itens/.test(document.body.innerText)`));

/* Migração seed: exato sai, editado/usuário fica, histórico antigo sem inventar */
await evaluate(`(() => {
  const data = JSON.parse(JSON.stringify(DATA));
  delete data.seedMigration;
  const words = data.languages.en.categories.find(c => c.id === 'palavras-soltas');
  words.items = [
    { term: 'Atlas', type: 'noun', pronunciation: '/ˈætləs/',
      meaning: 'Atlas (no jogo: o mapa/livro a partir do qual o mundo é moldado)',
      definition: 'a book of maps; in the game, the book from which the world is shaped',
      sentence: 'They shape the world from their Atlas.',
      sentenceTranslation: 'Eles moldam o mundo a partir do Atlas deles.',
      collocations: ['from their Atlas', 'Atlas cards'], chunks: [], learned: true },
    { term: 'realm', meaning: 'meu significado editado', sentence: 'My realm.' },
    { term: 'serendipity', meaning: 'descoberta feliz', sentence: 'Pure serendipity.' },
    { term: 'nerve', meaning: '(significado a preencher)', sentence: '',
      fromText: 'Welcome to the Realm — Sorcery: Contested Realm' },
  ];
  data.languages.en.texts = [
    { title: 'Welcome to the Realm — Sorcery: Contested Realm',
      text: 'Texto editado pela pessoa.', newWords: ['realm'] },
    { title: 'Meu texto', text: 'Hello world.', newWords: [] },
  ];
  localStorage.setItem(LS_KEY, JSON.stringify(data));
  const meta = JSON.parse(localStorage.getItem(META_KEY) || '{}');
  meta.studyDays = { '2026-12-28': 2, '2026-12-29': 3 };
  meta.progressHistory = { '2026-12-29': { total: 3, again: 0, hard: 1, good: 2, easy: 0 } };
  meta.review = { 'en|palavras-soltas|serendipity':
    { last: '2026-12-29', next: '2027-01-01', reps: 1, grade: 'good' } };
  delete meta.activity; delete meta.legacyStudyCounts; delete meta.historyMigrationDone;
  localStorage.setItem(META_KEY, JSON.stringify(meta));
  const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  settings.onboardingSeen = true;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  location.hash = '#/home'; location.reload();
})()`);
await sleep(1400);
const migration = await evaluate(`({
  terms: DATA.languages.en.categories.find(c => c.id === 'palavras-soltas').items.map(i => i.term),
  texts: DATA.languages.en.texts.map(t => t.title),
  marker: DATA.seedMigration,
  legacy: META.legacyStudyCounts,
  migrated: META.activity.filter(e => e.migrated).map(e => [e.day, e.label, e.study]),
  counts: studyCounts(),
})`);
check('seed migration safe', JSON.stringify(migration.terms) === JSON.stringify(['realm', 'serendipity']) &&
  migration.texts.length === 2 && migration.marker === 'empty-base-v9.3.0' &&
  migration.legacy['2026-12-29'] === 3 && migration.migrated.length === 1 &&
  migration.migrated[0][2] === false && migration.counts['2026-12-29'] === 3,
  JSON.stringify(migration));

/* Adicionar item/texto temporários pela interface */
await evaluate(`location.hash = '#/en/palavras-soltas'`);
await sleep(600);
await evaluate(`document.querySelector('#add-item').click()`);
await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.term.value = 'brave';
  form.elements.meaning.value = 'corajoso';
  form.elements.sentence.value = 'A brave explorer smiles.';
  form.requestSubmit();
})()`);
await sleep(700);
const added = await evaluate(`({
  status: document.querySelector('.record-status')?.textContent || '',
  history: META.activity.slice(0, 3).map(e => [e.type, e.label, e.study]),
  lastOpened: META.lastOpened?.label,
})`);
check('add item history status continue', /Palavra p\/ aprender/.test(added.status) &&
  /criado em/.test(added.status) && added.history.some(e => e[0] === 'added' && e[1] === 'brave' && e[2]) &&
  added.lastOpened === 'brave', JSON.stringify(added));

/* Fluxo collocation: palavra pura primeiro */
await evaluate(`location.hash = '#/en/collocations'`);
await sleep(600);
await evaluate(`document.querySelector('#add-item').click()`);
await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.headword.value = 'hand';
  form.elements.term.value = 'hand-painted art';
  form.elements.meaning.value = 'arte pintada à mão (teste)';
  form.requestSubmit();
})()`);
await sleep(700);
const flow = await evaluate(`({
  text: document.body.innerText,
  pureButtons: [...document.querySelectorAll('[data-fw]')].map(b => b.textContent.trim()),
  status: document.querySelector('.record-status')?.textContent || '',
})`);
check('flow pure word and status', flow.pureButtons.includes('hand') &&
  /hand-painted art/.test(flow.text) && /Palavra p\/ aprender/.test(flow.status),
  JSON.stringify(flow));

/* Texto EN: clique, seleção, tradução obrigatória, destaques, estudado */
await evaluate(`location.hash = '#/en/texts'`);
await sleep(600);
await evaluate(`document.querySelector('#add-text').click()`);
await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.title.value = 'Temporary Study Text';
  form.elements.text.value = 'A brave explorer finds a hidden valley.\\nThe valley is quiet.\\n\\nShe smiles at the bright river.';
  form.elements.newWords.value = 'brave\\nvalley';
  form.requestSubmit();
})()`);
await sleep(800);
const textInfo = await evaluate(`({
  paras: document.querySelectorAll('.study-para').length,
  heads: [...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim()),
  status: document.querySelector('.record-status')?.textContent || '',
  history: META.activity.slice(0, 4).map(e => [e.type, e.label]),
})`);
check('new text standard status history', textInfo.paras === 2 &&
  /^Palavra p\/ aprender/.test(textInfo.heads[0]) && /Não estudado/.test(textInfo.status) &&
  textInfo.history.some(e => e[0] === 'added' && e[1] === 'Temporary Study Text'),
  JSON.stringify(textInfo));
const clickBug = await evaluate(`(async () => {
  document.querySelector('[data-sentence="0"]').click();
  await new Promise(r => setTimeout(r, 250));
  return { selected: getSelection().toString(), player: !!player,
    speaking: document.querySelectorAll('.speaking').length };
})()`);
check('text click does not select or play', clickBug.selected.length < 20 &&
  !clickBug.player && clickBug.speaking === 0, JSON.stringify(clickBug));
await evaluate(`(() => {
  const walker = document.createTreeWalker(document.querySelector('.study-text'), NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const at = node.textContent.toLowerCase().indexOf('hidden');
    if (at >= 0) {
      const range = document.createRange();
      range.setStart(node, at); range.setEnd(node, at + 6);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      break;
    }
  }
})()`);
await sleep(250);
await evaluate(`document.querySelector('#open-add-dict').click()`);
await sleep(250);
await evaluate(`document.querySelector('#dict-meaning').value = '';
  document.querySelector('#sel-add-dict').click()`);
await sleep(300);
check('add from text requires translation', await evaluate(
  `document.querySelector('#dict-meaning').getAttribute('aria-invalid') === 'true' &&
   !findVocab(DATA.languages.en, 'hidden')`));
await evaluate(`document.querySelector('#dict-meaning').value = 'escondido';
  document.querySelector('#sel-add-dict').click()`);
await sleep(600);
check('add from text with translation history', await evaluate(
  `findVocab(DATA.languages.en, 'hidden')?.item.meaning === 'escondido' &&
   META.activity.some(e => e.type === 'added' && e.label === 'hidden')`));
await evaluate(`document.querySelector('#mark-menu-btn').click()`);
await sleep(250);
await evaluate(`document.querySelector('[data-mark-mode="phrase"]').click();
  document.querySelector('[data-sentence="0"]').click()`);
await sleep(500);
await evaluate(`document.querySelector('[data-mark-mode="paragraph"]').click();
  document.querySelector('[data-sentence="0"]').click()`);
await sleep(500);
const highlights = await evaluate(`({
  phrase: !!document.querySelector('.user-phrase-mark'),
  para: !!document.querySelector('.user-para-mark'),
  stored: DATA.languages.en.texts.at(-1).highlights.map(h => h.kind),
})`);
check('phrase paragraph highlights', highlights.phrase && highlights.para &&
  highlights.stored.includes('phrase') && highlights.stored.includes('paragraph'),
  JSON.stringify(highlights));
const playerCheck = await evaluate(`(async () => {
  const button = document.querySelector('#play');
  if (button.disabled) return { disabled: true, note: !document.querySelector('#voice-note').hidden };
  button.click();
  await new Promise(r => setTimeout(r, 350));
  const active = !!player || document.querySelectorAll('.speaking').length > 0;
  if (player) stopAudio();
  return { disabled: false, active };
})()`);
check('explicit player or clear no-voice state',
  playerCheck.disabled ? playerCheck.note : playerCheck.active, JSON.stringify(playerCheck));
await evaluate(`document.querySelector('#studied-btn').click()`);
await sleep(600);
check('text studied history status', await evaluate(
  `DATA.languages.en.texts.at(-1).studied &&
   META.activity.some(e => e.type === 'text-studied' && e.label === 'Temporary Study Text') &&
   /Estudado/.test(document.querySelector('.record-status').textContent)`));

/* JP parágrafos + categoria */
await evaluate(`location.hash = '#/ja/texts'`);
await sleep(600);
await evaluate(`document.querySelector('#add-text').click()`);
await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.title.value = '春のテスト';
  form.elements.text.value = 'さくらが咲きます。春です！\\nねこが走ります。たのしいですか？';
  form.elements.newWords.value = 'さくら';
  form.requestSubmit();
})()`);
await sleep(800);
const jp = await evaluate(`({
  paras: document.querySelectorAll('.study-para').length,
  stored: DATA.languages.ja.texts.at(-1).text,
  status: document.querySelector('.record-status')?.textContent || '',
})`);
check('jp paragraphs preserved', jp.paras === 2 &&
  jp.stored.includes('さくらが咲きます。春です！\n\nねこが走ります。') &&
  /Não estudado/.test(jp.status), JSON.stringify(jp));
await shot('07-texto-jp-paragrafos-390.png');

/* Categoria sem sobreposição em larguras */
await evaluate(`(() => {
  const cat = DATA.languages.en.categories.find(c => c.id === 'palavras-soltas');
  for (const term of ['alpha','bravo','charlie','delta','echo','foxtrot','golf','hotel'])
    if (!cat.items.some(i => i.term === term))
      cat.items.push({ id: Core.stableId('item','en',cat.id,term), term,
        meaning: 'teste ' + term, sentence: 'Temporary ' + term + '.', learned: false });
  ensureData(DATA); saveLocal(); location.hash = '#/en/palavras-soltas';
})()`);
await sleep(700);
for (const width of [360, 390, 768, 1280]) {
  await viewport(width, width < 600 ? 844 : 900);
  await sleep(350);
  await evaluate(`window.scrollTo(0, 600)`);
  await sleep(250);
  const geo = await evaluate(`(() => {
    const r = sel => { const el = document.querySelector(sel); if (!el) return null;
      const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width }; };
    const letters = r('.letters'), detail = r('.detail'), list = r('.word-list');
    const overlap = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    return { letters, detail, list, overlapLettersDetail: overlap(letters, detail),
      overlapListDetail: overlap(list, detail),
      overflow: document.documentElement.scrollWidth > innerWidth + 1 };
  })()`);
  check(`category no overlap ${width}`, geo.detail && !geo.overlapLettersDetail &&
    !geo.overlapListDetail && !geo.overflow, JSON.stringify(geo));
  if (width === 768) {
    await evaluate(`window.scrollTo(0,0)`); await sleep(250);
    await shot('06-categoria-sem-sobreposicao-768.png');
  }
}
await viewport(390, 844); await sleep(300);

/* Busca, revisão, progresso, histórico */
await evaluate(`location.hash = '#/search?q=brave'`);
await sleep(700);
check('search finds temporary item', await evaluate(`/brave/i.test(document.body.innerText)`));
await evaluate(`location.hash = '#/review'`);
await sleep(700);
await evaluate(`document.querySelector('#rev-reveal')?.click()`);
await sleep(250);
await evaluate(`document.querySelector('[data-grade="good"]')?.click()`);
await sleep(700);
check('review grade history', await evaluate(
  `META.activity.some(e => e.type === 'reviewed' && e.study)`));
await evaluate(`location.hash = '#/progress'`);
await sleep(700);
const progress = await evaluate(`({
  text: document.body.innerText,
  cells: document.querySelectorAll('.heat-cell').length,
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
})`);
check('progress heatmap stats', /Dias estudados/i.test(progress.text) &&
  /maior sequência/.test(progress.text) && progress.cells === 364 && !progress.overflow,
  JSON.stringify(progress));
await evaluate(`location.hash = '#/history'`);
await sleep(700);
const history = await evaluate(`({
  text: document.body.innerText,
  rows: document.querySelectorAll('.history-row').length,
  cells: document.querySelectorAll('.heat-cell').length,
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
})`);
check('history list filters heatmap', /Histórico/.test(history.text) &&
  /Adicionado/.test(history.text) && /Revisado/.test(history.text) &&
  history.rows > 3 && history.cells === 364 && !history.overflow, JSON.stringify(history));
await shot('05-historico-heatmap-390.png');
await evaluate(`(() => {
  const select = document.querySelector('#hist-type');
  select.value = 'added';
  select.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
await sleep(600);
check('history type filter', await evaluate(
  `location.hash.includes('type=added') && [...document.querySelectorAll('.history-row')]
    .every(row => /Adicionado/.test(row.textContent))`));
await evaluate(`document.querySelector('[data-heat-day="${await evaluate(`todayKey()`)}"]')?.click()`);
await sleep(700);
check('heatmap day detail', await evaluate(
  `location.hash.includes('day=') && /registro/.test(document.body.innerText)`));
await evaluate(`document.querySelector('[data-history-open]')?.click()`);
await sleep(700);
check('history row opens record', await evaluate(
  `!location.hash.startsWith('#/history') && document.body.innerText.length > 50`));

/* Início populado claro/escuro/fonte grande + larguras */
await evaluate(`SETTINGS.theme = 'light'; SETTINGS.font = 'normal'; saveSettings(); location.hash = '#/home'`);
await sleep(700);
const homePopulated = await evaluate(`({
  text: document.body.innerText,
  continueLabel: document.querySelector('#home-continue')?.textContent || '',
  word: document.querySelector('#home-word-open strong')?.textContent || '',
  recents: document.querySelectorAll('[data-recent-open]').length,
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
})`);
check('home populated continue word recents', homePopulated.continueLabel.length > 0 &&
  homePopulated.word.length > 0 && homePopulated.recents > 0 && !homePopulated.overflow,
  JSON.stringify(homePopulated));
await shot('03-inicio-estudo-claro-390.png');
await evaluate(`SETTINGS.theme = 'dark'; SETTINGS.font = 'large'; saveSettings(); showHome()`);
await sleep(600);
check('home dark large readable', await evaluate(
  `document.documentElement.dataset.theme === 'dark' &&
   document.documentElement.dataset.font === 'large' &&
   document.documentElement.scrollWidth <= innerWidth + 1`));
await shot('04-inicio-estudo-escuro-fonte-grande-390.png');
for (const width of [360, 390, 768, 1280]) {
  await viewport(width, width < 600 ? 844 : 900);
  await sleep(300);
  check(`home no overflow ${width}`, await evaluate(
    `document.documentElement.scrollWidth <= innerWidth + 1`));
}
await viewport(390, 844); await sleep(300);
await evaluate(`SETTINGS.theme = 'light'; SETTINGS.font = 'normal'; saveSettings(); showHome()`);
await sleep(600);

/* Engrenagem volta à origem; configurações Drive/ElevenLabs; info volta */
await evaluate(`document.querySelector('.settings-gear').click()`);
await sleep(700);
const settings = await evaluate(`document.body.innerText`);
check('settings from home drive elevenlabs no key', /Configurações/.test(settings) &&
  /Google Drive/.test(settings) && /ElevenLabs/.test(settings) &&
  !(await evaluate(`elevenConfig().apiKey`)), settings.slice(0, 200));
await shot('08-configuracoes-390.png');
await evaluate(`document.querySelector('#set-back').click()`);
await sleep(700);
check('settings back returns home', await evaluate(`location.hash === '#/home'`));
await evaluate(`location.hash = '#/en'`);
await sleep(600);
await evaluate(`document.querySelector('.menu-page .settings-gear').click()`);
await sleep(700);
await evaluate(`document.querySelector('#set-back').click()`);
await sleep(700);
check('settings back returns english menu', await evaluate(`location.hash === '#/en'`));
await evaluate(`location.hash = '#/settings'`);
await sleep(700);
await evaluate(`document.querySelector('#set-news').click()`);
await sleep(600);
check('news v9.4.0', await evaluate(
  `location.hash === '#/info/news' && /Novidades da v9.4.0/.test(document.body.innerText) &&
   /Experiência redistribuída/.test(document.body.innerText)`));
await evaluate(`history.back()`);
await sleep(700);
check('browser back news to settings', await evaluate(
  `location.hash === '#/settings' && !!document.querySelector('#set-news')`));

/* v9.3.1 regressões do teste profundo real */
await evaluate(`location.hash = '#/en/texts'`);
await sleep(600);
await evaluate(`document.querySelector('#add-text').click()`);
await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.title.value = 'TESTE explorer title';
  form.elements.text.value = 'A brave explorer finds a hidden valley. The explorer smiles.';
  form.elements.newWords.value = 'explorer\\nvalley';
  form.requestSubmit();
})()`);
await sleep(800);
await evaluate(`(() => {
  const chunks = DATA.languages.en.categories.find(c => c.id === 'chunks');
  chunks.items.push({ id: Core.stableId('item','en','chunks','explorer'), term: 'explorer',
    meaning: 'explorador duplicado antigo', sentence: '', learned: false, tags: [] });
  ensureData(DATA); saveLocal(); showText();
})()`);
await sleep(500);
const learnBefore = await evaluate(`[...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim())`);
await evaluate(`document.querySelector('[data-learn="explorer"]').click()`);
await sleep(600);
const learnAfter = await evaluate(`({
  heads: [...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim()),
  hits: findVocabAll(DATA.languages.en, 'explorer').map(h => [h.cat.id, h.item.learned]),
  toast: document.querySelector('.toast')?.textContent || '',
  history: META.activity.some(e => e.type === 'learned' && e.label === 'explorer' && e.study),
  titleMarks: document.querySelectorAll('.study-title mark,.study-title .hl').length,
  bodyMarks: [...document.querySelectorAll('.study-text mark')].map(x => x.textContent),
})`);
check('learn button moves duplicate explorer with feedback history',
  /\(2\)/.test(learnBefore[0]) && /\(1\)/.test(learnAfter.heads[0]) &&
  /\(1\)/.test(learnAfter.heads[1]) && learnAfter.hits.length === 2 &&
  learnAfter.hits.every(h => h[1]) && /aprendida/.test(learnAfter.toast) &&
  learnAfter.history, JSON.stringify({ learnBefore, learnAfter }));
check('title never highlighted body still highlighted',
  learnAfter.titleMarks === 0 && learnAfter.bodyMarks.includes('valley') &&
  !learnAfter.bodyMarks.includes('explorer'), JSON.stringify(learnAfter));
const readerUx = await evaluate(`(async () => {
  const legendBefore = document.querySelector('#mark-legend').hidden;
  document.querySelector('#reader-highlight').click();
  await new Promise(r=>setTimeout(r,150));
  const legendAfter = !document.querySelector('#mark-legend').hidden;
  const highlightPressed = document.querySelector('#reader-highlight').getAttribute('aria-pressed');
  document.querySelector('#reader-read').click();
  await new Promise(r=>setTimeout(r,150));
  const playerTop=document.querySelector('.player').getBoundingClientRect().top;
  const guideTop=document.querySelector('.add-dict-guide').getBoundingClientRect().top;
  document.querySelector('.vocab-details').open=true;
  return {legendBefore,legendAfter,highlightPressed,playerBeforeGuide:playerTop<guideTop,
    readPressed:document.querySelector('#reader-read').getAttribute('aria-pressed'),
    overflow:document.documentElement.scrollWidth>innerWidth+1};
})()`);
check('v940 reader modes legend player order', readerUx.legendBefore && readerUx.legendAfter &&
  readerUx.highlightPressed==='true' && readerUx.readPressed==='true' &&
  readerUx.playerBeforeGuide && !readerUx.overflow, JSON.stringify(readerUx));
await evaluate(`document.querySelector('.toast')?.remove()`);
await shot('03-texto-audio-v940-390.png');
await evaluate(`location.reload()`);
await sleep(1400);
const reloadState = await evaluate(`({
  hash: location.hash,
  hits: findVocabAll(DATA.languages.en, 'explorer').map(h => [h.cat.id, h.item.learned]),
  heads: [...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim()),
  title: document.querySelector('.study-title')?.textContent || '',
})`);
check('learned persists reload', reloadState.hits.length === 2 &&
  reloadState.hits.every(h => h[1]) && /\(1\)/.test(reloadState.heads[1] || ''),
  JSON.stringify(reloadState));
await evaluate(`document.querySelector('[data-unlearn="explorer"]').click()`);
await sleep(600);
const unlearnState = await evaluate(`({
  hits: findVocabAll(DATA.languages.en, 'explorer').map(h => [h.cat.id, h.item.learned]),
  heads: [...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim()),
  toast: document.querySelector('.toast')?.textContent || '',
})`);
check('unlearn returns to learning', unlearnState.hits.every(h => !h[1]) &&
  /\(2\)/.test(unlearnState.heads[0] || '') && /voltou para Palavra/.test(unlearnState.toast),
  JSON.stringify(unlearnState));
await evaluate(`document.querySelector('[data-learn="explorer"]').click()`);
await sleep(600);
/* palavra só em newWords + tombstone: botão não pode ficar morto */
await evaluate(`(() => {
  const t = DATA.languages.en.texts.at(-1);
  t.newWords.push('ghostword');
  addTombstone({ lang: 'en', categoryId: 'palavras-soltas',
    item: { id: Core.stableId('item','en','palavras-soltas','ghostword'), term: 'ghostword' } });
  saveLocal(); showText();
})()`);
await sleep(500);
await evaluate(`document.querySelector('[data-learn="ghostword"]').click()`);
await sleep(600);
const ghostState = await evaluate(`({
  hit: findVocab(DATA.languages.en, 'ghostword')?.item.learned,
  heads: [...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim()),
  toast: document.querySelector('.toast')?.textContent || '',
})`);
check('learn creates missing vocab despite tombstone', ghostState.hit === true &&
  /\(2\)/.test(ghostState.heads[1] || ''), JSON.stringify(ghostState));
/* JP reprodução exata + edição com \\n literal */
await evaluate(`location.hash = '#/ja/texts'`);
await sleep(600);
await evaluate(`document.querySelector('#add-text').click()`);
await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.title.value = 'てすと';
  form.elements.text.value = 'これはてすとです。さくらがさきます。\\nかわがながれます。とりがうたいます。';
  form.elements.newWords.value = 'さくら';
  form.requestSubmit();
})()`);
await sleep(800);
const jpExact = await evaluate(`({
  paras: document.querySelectorAll('.study-para').length,
  stored: DATA.languages.ja.texts.at(-1).text,
})`);
check('jp exact reproduction two paragraphs', jpExact.paras === 2 &&
  jpExact.stored === 'これはてすとです。さくらがさきます。\n\nかわがながれます。とりがうたいます。',
  JSON.stringify(jpExact));
await evaluate(`document.querySelector('#edit-text').click()`);
await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.text.value = 'これはてすとです。さくらがさきます。\\\\nかわがながれます。とりがうたいます。';
  form.requestSubmit();
})()`);
await sleep(800);
check('jp literal backslash-n edit two paragraphs', await evaluate(
  `document.querySelectorAll('.study-para').length === 2 &&
   DATA.languages.ja.texts.at(-1).text.includes('さきます。\\n\\nかわ')`));
await evaluate(`document.querySelector('[data-learn="さくら"]').click()`);
await sleep(600);
const jpLearnState = await evaluate(`({
  hit: findVocab(DATA.languages.ja, 'さくら')?.item.learned,
  heads: [...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim()),
  toast: document.querySelector('.toast')?.textContent || '',
})`);
check('jp learn button moves word', jpLearnState.hit === true &&
  /\(1\)/.test(jpLearnState.heads[1] || ''), JSON.stringify(jpLearnState));
await shot('10-jp-paragrafos-aprendida-390.png');


/* v9.4 responsivo, escuro e fontes */
for (const width of [360,390,768,1280]) {
  await viewport(width, width < 600 ? 844 : 900);
  await evaluate(`SETTINGS.theme='dark'; SETTINGS.font='large'; saveSettings(); showHome()`);
  await sleep(350);
  check(`v940 responsive dark large ${width}`, await evaluate(
    `document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.dataset.theme==='dark'`));
  if (width===390) await shot('04-inicio-escuro-fonte-grande-390.png');
  await evaluate(`lang='en'; showMenu()`);
  await sleep(300);
  check(`v940 library responsive ${width}`, await evaluate(
    `document.documentElement.scrollWidth <= innerWidth + 1 && !!document.querySelector('.library-search')`));
}
await viewport(390,844);
await evaluate(`SETTINGS.theme='light'; SETTINGS.font='small'; saveSettings(); lang='en'; textIndex=0; showText()`);
await sleep(500);
check('v940 reader small font no overflow', await evaluate(
  `document.documentElement.scrollWidth <= innerWidth + 1 && !!document.querySelector('.reader-mode')`));

/* Backup completo com histórico; backup antigo deliberado não é apagado */
const envelope = await evaluate(`buildBackupEnvelope().then(env => ({
  activity: env.meta.activity.length,
  legacy: env.meta.legacyStudyCounts,
  hasEleven: JSON.stringify(env).toLowerCase().includes('elevenlabskey'),
}))`);
check('backup envelope history no eleven key', envelope.activity > 3 &&
  envelope.legacy['2026-12-29'] === 3 && !envelope.hasEleven, JSON.stringify(envelope));
await evaluate(`(() => {
  const old = JSON.parse(JSON.stringify(DATA));
  delete old.seedMigration;
  const words = old.languages.en.categories.find(c => c.id === 'palavras-soltas');
  words.items = [{ term: 'Atlas', type: 'noun', pronunciation: '/ˈætləs/',
    meaning: 'Atlas (no jogo: o mapa/livro a partir do qual o mundo é moldado)',
    definition: 'a book of maps; in the game, the book from which the world is shaped',
    sentence: 'They shape the world from their Atlas.',
    sentenceTranslation: 'Eles moldam o mundo a partir do Atlas deles.',
    collocations: ['from their Atlas', 'Atlas cards'], chunks: [] }];
  old.languages.en.texts = [];
  window.__oldBackupImport = importBackupText(JSON.stringify(old), () => {}, () => showHome());
})()`);
await sleep(700);
await evaluate(`document.querySelector('[data-choice="replace"]').click()`);
await sleep(900);
const deliberate = await evaluate(`({
  terms: DATA.languages.en.categories.find(c => c.id === 'palavras-soltas').items.map(i => i.term),
  marker: DATA.seedMigration,
  activity: META.activity.length,
})`);
check('old backup deliberate restore kept', deliberate.terms.includes('Atlas') &&
  deliberate.marker === 'empty-base-v9.3.0' && deliberate.activity > 3,
  JSON.stringify(deliberate));
await evaluate(`location.reload()`);
await sleep(1400);
check('deliberate old backup survives reload migration', await evaluate(
  `DATA.languages.en.categories.find(c => c.id === 'palavras-soltas')
    .items.some(i => i.term === 'Atlas')`));

/* Reset sem residual */
await evaluate(`resetAllLocal().then(() => showHome())`);
await sleep(700);
const reset = await evaluate(`({
  keys: Object.keys(localStorage).filter(k => k.startsWith('my-lexico')),
  counts: langTotals(),
  activity: META.activity.length,
  text: document.body.innerText,
})`);
check('reset empty no residual history', reset.keys.every(k => k === 'my-lexico-data-v4' || k === 'my-lexico-route-v1') && reset.counts.en === 0 && reset.counts.ja === 0 &&
  reset.activity === 0 && /base começa vazia/.test(reset.text), JSON.stringify(reset));

check('no JS errors', errors.length === 0, errors.join(' | '));
fs.writeFileSync(path.join(outDir, 'testes-v940.json'), JSON.stringify({ checks, errors }, null, 2));
console.log(JSON.stringify({ checks, errors }, null, 2));
ws.close();
if (checks.some(c => !c.ok)) process.exit(1);
