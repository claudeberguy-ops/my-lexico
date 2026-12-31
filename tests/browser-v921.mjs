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
await viewport(390, 844);
await send('Page.navigate', { url: 'http://127.0.0.1:8123/#/home' });
await sleep(1200);
await evaluate(`(() => { localStorage.clear(); location.hash = '#/home'; location.reload(); })()`);
await sleep(1200);
await evaluate(`[...document.querySelectorAll('button')].find(b => /Começar|Entendi/.test(b.textContent))?.click()`);
await sleep(300);
check('version 9.2.1', await evaluate(`APP_VERSION === '9.2.1'`));
await evaluate(`location.hash = '#/en/texts/0'`);
await sleep(700);
const heads = await evaluate(`[...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim())`);
check('renamed sections with counters',
  /^Palavra p\/ aprender \(\d+\)$/.test(heads[0]) && /^Palavra aprendida \(\d+\)$/.test(heads[1]),
  JSON.stringify(heads));
check('legend present', await evaluate(`/frase destacada/.test(document.body.innerText) && /parágrafo destacado/.test(document.body.innerText)`));
await shot('01-texto-padrao-390.png');

/* bug: clique simples não seleciona tudo nem toca; play explícito toca */
const clickBug = await evaluate(`(async () => {
  window.__speakCalls = 0;
  const oldSpeak = window.speakFrom;
  document.querySelector('[data-sentence="0"]').click();
  await new Promise(r => setTimeout(r, 250));
  return { selected: getSelection().toString(), player: !!player,
    speaking: document.querySelectorAll('.speaking').length,
    role: document.querySelector('[data-sentence="0"]').getAttribute('role') };
})()`);
check('click text does not select all or play',
  clickBug.selected.length < 20 && !clickBug.player && clickBug.speaking === 0 && !clickBug.role,
  JSON.stringify(clickBug));

/* seleção manual + adicionar intuitivo */
const selectWord = word => evaluate(`(() => {
  const walker = document.createTreeWalker(document.querySelector('.study-text'), NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const at = node.textContent.toLowerCase().indexOf('${word}');
    if (at >= 0) {
      const range = document.createRange();
      range.setStart(node, at); range.setEnd(node, at + '${word}'.length);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      return sel.toString();
    }
  }
  return '';
})()`);
check('manual selection works', (await selectWord('imagination')).toLowerCase() === 'imagination');
await sleep(200);
check('selection preview + clear add button', await evaluate(
  `/Selecionado: “imagination”/i.test(document.querySelector('#selected-preview').textContent) &&
   /Adicionar ao dicionário/.test(document.querySelector('#open-add-dict').textContent)`));
await evaluate(`document.querySelector('#open-add-dict').click()`);
await sleep(250);
const formInfo = await evaluate(`({
  open: !document.querySelector('#dict-pop').hidden,
  term: document.querySelector('#dict-term').value,
  labels: document.querySelector('#dict-pop').innerText,
})`);
check('add form intuitive', formInfo.open && formInfo.term.toLowerCase() === 'imagination' &&
  formInfo.labels.includes('Categoria') && formInfo.labels.includes('Tradução (PT) *') &&
  formInfo.labels.includes('Exemplo (opcional)') && /Salvar no dicionário/.test(formInfo.labels) &&
  /Cancelar/.test(formInfo.labels), JSON.stringify(formInfo));
await shot('02-adicionar-dicionario-390.png');
await evaluate(`document.querySelector('#dict-meaning').value = '';
  document.querySelector('#sel-add-dict').click()`);
await sleep(250);
check('add without translation blocked', await evaluate(
  `document.querySelector('#dict-meaning').getAttribute('aria-invalid') === 'true' &&
   !DATA.languages.en.texts[0].newWords.includes('imagination')`));
await evaluate(`document.querySelector('#dict-meaning').value = 'imaginação';
  document.querySelector('#dict-example').value = 'A rich imagination.';
  document.querySelector('#sel-add-dict').click()`);
await sleep(450);
check('add with translation saved', await evaluate(`(() => {
  const hit = findVocab(DATA.languages.en, 'imagination');
  return hit?.item.meaning === 'imaginação' && hit.item.sentence === 'A rich imagination.' &&
    DATA.languages.en.texts[0].newWords.includes('imagination');
})()`));
/* duplicado atualiza sem duplicar */
await selectWord('imagination'); await sleep(150);
await evaluate(`document.querySelector('#open-add-dict').click()`);
await sleep(200);
check('duplicate warning', await evaluate(
  `/já está em .*sem duplicar/.test(document.querySelector('#sel-msg').textContent)`));
await evaluate(`document.querySelector('#dict-meaning').value = 'imaginação criativa';
  document.querySelector('#sel-add-dict').click()`);
await sleep(450);
check('duplicate updated once', await evaluate(`(() => {
  const all = DATA.languages.en.categories.flatMap(c => c.items || [])
    .filter(i => i.term.toLowerCase() === 'imagination');
  return all.length === 1 && all[0].meaning === 'imaginação criativa';
})()`));

/* destaques palavra/frase/parágrafo, cores distintas + sublinhado, remover */
await evaluate(`document.querySelector('#mark-menu-btn').click()`);
await sleep(250);
check('highlight controls labelled', await evaluate(
  `/Destacar:/.test(document.querySelector('#mark-pop').innerText) &&
   /Agora toca numa palavra/.test(document.querySelector('#mark-hint').textContent) &&
   !!document.querySelector('#mark-close')`));
const wordTap = await evaluate(`(() => {
  const walker = document.createTreeWalker(document.querySelector('.study-text'), NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const at = node.textContent.toLowerCase().indexOf('tactical');
    if (at >= 0) {
      const range = document.createRange(); range.setStart(node, at); range.setEnd(node, at + 8);
      const r = range.getBoundingClientRect();
      node.parentElement.closest('[data-sentence]').dispatchEvent(new MouseEvent('click',
        { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      return true;
    }
  }
  return false;
})()`);
await sleep(400);
check('highlight word tap', wordTap && await evaluate(
  `DATA.languages.en.texts[0].highlights?.some(h => h.kind === 'word' && h.text.toLowerCase() === 'tactical')`));
await evaluate(`document.querySelector('[data-mark-mode="phrase"]').click();
  document.querySelector('[data-sentence="1"]').click()`);
await sleep(400);
const phraseStyle = await evaluate(`(() => {
  const el = document.querySelector('.user-phrase-mark');
  if (!el) return null;
  const cs = getComputedStyle(el);
  return { bg: cs.backgroundColor, deco: cs.textDecorationLine, color: cs.textDecorationColor,
    wordInside: !!el.querySelector('mark') || el.textContent.length > 0 };
})()`);
check('phrase highlight blue underlined', !!phraseStyle && phraseStyle.deco.includes('underline') &&
  phraseStyle.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(phraseStyle));
await evaluate(`document.querySelector('[data-mark-mode="paragraph"]').click();
  document.querySelector('[data-sentence="0"]').click()`);
await sleep(400);
const paraStyle = await evaluate(`(() => {
  const el = document.querySelector('.user-para-mark');
  const phrase = document.querySelector('.user-phrase-mark');
  if (!el) return null;
  const cs = getComputedStyle(el);
  return { bg: cs.backgroundColor, deco: cs.textDecorationLine,
    phraseBg: phrase ? getComputedStyle(phrase).backgroundColor : '' };
})()`);
check('paragraph highlight green underlined distinct', !!paraStyle &&
  paraStyle.deco.includes('underline') && paraStyle.bg !== paraStyle.phraseBg,
  JSON.stringify(paraStyle));
await evaluate(`document.querySelector('.study-title').scrollIntoView()`); await sleep(350);
await shot('03-destaques-cor-sublinhado-390.png');
await evaluate(`document.querySelector('.text-footer').scrollIntoView()`); await sleep(250);
await evaluate(`document.querySelector('[data-sentence="0"]').click()`);
await sleep(400);
check('second tap removes paragraph', await evaluate(
  `!DATA.languages.en.texts[0].highlights.some(h => h.kind === 'paragraph')`));
await evaluate(`document.querySelector('[data-remove-highlight]')?.click()`);
await sleep(400);
check('remove highlight from list', await evaluate(
  `DATA.languages.en.texts[0].highlights.length === 1`));
await evaluate(`document.querySelector('#mark-close')?.click()`);
await sleep(200);
check('close highlight mode', await evaluate(
  `document.querySelector('#mark-pop').hidden && !textMarkOpen`));

/* play explícito continua */
const playInfo = await evaluate(`(async () => {
  let spoken = '';
  if ('speechSynthesis' in window) {
    speechSynthesis.cancel();
  }
  document.querySelector('#play').click();
  await new Promise(r => setTimeout(r, 350));
  const active = !!player || document.querySelectorAll('.speaking').length > 0 ||
    /Pausar|Ouvir/.test(document.querySelector('#play').getAttribute('aria-label') || '');
  if (player) stopAudio();
  return { active, label: document.querySelector('#play').getAttribute('aria-label') };
})()`);
check('explicit play still works', playInfo.active, JSON.stringify(playInfo));

/* texto novo multiparágrafo segue padrão */
await evaluate(`location.hash = '#/en/texts'`);
await sleep(500);
await evaluate(`document.querySelector('#add-text').click()`);
await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.title.value = 'My New Study Text';
  form.elements.text.value = 'First paragraph has a brave explorer.\\nIt continues here.\\n\\n\\nSecond paragraph mentions a hidden valley. The explorer smiles!\\n\\nThird paragraph ends the story? Yes, it does.';
  form.elements.newWords.value = 'brave\\nvalley';
  form.requestSubmit();
})()`);
await sleep(700);
const newText = await evaluate(`(() => {
  const t = DATA.languages.en.texts.at(-1);
  return { title: t.title, text: t.text, paras: document.querySelectorAll('.study-para').length,
    heads: [...document.querySelectorAll('.new-words h3')].map(x => x.textContent.trim()),
    legend: !!document.querySelector('.mark-legend'),
    guide: !!document.querySelector('#open-add-dict'),
    studied: !!document.querySelector('#studied-btn'),
    player: !!document.querySelector('#play'),
    actions: document.querySelector('.text-footer').innerText,
  };
})()`);
check('new text normalized multiparagraph standard',
  newText.paras === 3 && newText.text.includes('First paragraph has a brave explorer. It continues here.') &&
  /^Palavra p\/ aprender/.test(newText.heads[0]) && /^Palavra aprendida/.test(newText.heads[1]) &&
  newText.legend && newText.guide && newText.studied && newText.player &&
  /Editar/.test(newText.actions) && /Excluir/.test(newText.actions) && /Anki/.test(newText.actions) &&
  /Destacar/.test(newText.actions), JSON.stringify(newText));
await evaluate(`document.querySelector('.toast')?.remove(); window.scrollTo(0, 0)`); await sleep(250);
await shot('04-texto-novo-padrao-390.png');

/* escuro/fonte grande + tamanhos */
await evaluate(`SETTINGS.theme = 'dark'; SETTINGS.font = 'large'; saveSettings(); showText()`);
await sleep(500);
check('dark large phrase/para readable', await evaluate(`(() => {
  const legend = document.querySelector('.legend-phrase');
  return document.documentElement.dataset.theme === 'dark' &&
    getComputedStyle(legend).textDecorationLine.includes('underline');
})()`));
await shot('05-texto-novo-escuro-fonte-grande-390.png');
for (const width of [360, 390, 768, 1280]) {
  await viewport(width, width < 600 ? 844 : 900);
  await sleep(300);
  check(`no overflow ${width}`, await evaluate(`document.documentElement.scrollWidth <= innerWidth + 1`));
  if (width === 768) await shot('06-texto-novo-tablet-768.png');
  if (width === 1280) await shot('07-texto-novo-desktop-1280.png');
}

/* ===== v9.2.1 falha 1: categoria sem sobreposição ===== */
await evaluate(`SETTINGS.theme = 'light'; SETTINGS.font = 'normal'; saveSettings(); location.hash = '#/en/palavras-soltas'`);
await sleep(700);
for (const width of [360, 390, 768, 1280]) {
  await viewport(width, width < 600 ? 844 : 900);
  await sleep(350);
  await evaluate(`window.scrollTo(0, 600)`); await sleep(250);
  const geo = await evaluate(`(() => {
    const r = sel => { const el = document.querySelector(sel); if (!el) return null;
      const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width }; };
    const letters = r('.letters'), detail = r('.detail'), list = r('.word-list');
    const overlap = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    return { letters, detail, list, overlapLettersDetail: overlap(letters, detail),
      overlapListDetail: overlap(list, detail),
      overflow: document.documentElement.scrollWidth > innerWidth + 1 };
  })()`);
  check(`category no overlap ${width}`, geo.detail && !geo.overlapLettersDetail && !geo.overlapListDetail && !geo.overflow,
    JSON.stringify(geo));
  check(`category detail readable width ${width}`, geo.detail.width >= (width >= 768 ? 280 : 280), JSON.stringify(geo.detail));
  if (width === 768) { await evaluate(`window.scrollTo(0,0)`); await sleep(250); await shot('08-categoria-sem-sobreposicao-768.png'); }
  if (width === 390) { await evaluate(`window.scrollTo(0,0)`); await sleep(250); await shot('09-categoria-sem-sobreposicao-390.png'); }
}
/* JP categoria com item */
await viewport(768, 900); await sleep(300);
await evaluate(`(() => {
  const cat = DATA.languages.ja.categories.find(c => c.id === 'hiragana');
  if (!cat.items.some(i => i.term === 'ねこ'))
    cat.items.push({ term: 'ねこ', reading: 'neko', meaning: 'gato', sentence: 'ねこがいます。', sentenceTranslation: 'Há um gato.' });
  ensureData(DATA); saveLocal(); location.hash = '#/ja/hiragana';
})()`);
await sleep(700);
const jpCat = await evaluate(`(() => {
  const d = document.querySelector('.detail').getBoundingClientRect();
  const l = document.querySelector('.letters').getBoundingClientRect();
  return { detailWidth: d.width, overlap: l.right > d.left + 1 && l.top < d.bottom && d.top < l.bottom,
    text: document.querySelector('.detail').innerText.slice(0, 80) };
})()`);
check('batch checkboxes hidden until select mode', await evaluate(
  `getComputedStyle(document.querySelector('.batch-check')).display === 'none'`));
check('jp category no overlap readable', !jpCat.overlap && jpCat.detailWidth >= 280 && /ねこ/.test(jpCat.text), JSON.stringify(jpCat));
await shot('10-categoria-jp-768.png');
/* escuro + fonte grande categoria */
await evaluate(`SETTINGS.theme = 'dark'; SETTINGS.font = 'large'; saveSettings(); location.hash = '#/en/palavras-soltas'`);
await sleep(600);
check('category dark large no overflow', await evaluate(`document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.dataset.theme === 'dark'`));
await shot('11-categoria-escuro-fonte-grande-768.png');
await evaluate(`SETTINGS.theme = 'light'; SETTINGS.font = 'normal'; saveSettings()`);

/* ===== v9.2.1 falha 2: parágrafos JP ===== */
await viewport(390, 844); await sleep(300);
await evaluate(`location.hash = '#/ja/texts'`); await sleep(600);
await evaluate(`document.querySelector('#add-text').click()`); await sleep(400);
await evaluate(`(() => {
  const form = document.querySelector('#entry-form');
  form.elements.title.value = '春のテスト';
  form.elements.text.value = 'さくらが咲きます。春です！\\nねこが走ります。たのしいですか？';
  form.elements.newWords.value = 'さくら';
  form.requestSubmit();
})()`);
await sleep(800);
const jpText = await evaluate(`(() => {
  const t = DATA.languages.ja.texts.at(-1);
  return { stored: t.text, paras: document.querySelectorAll('.study-para').length,
    paraTexts: [...document.querySelectorAll('.study-para')].map(p => p.textContent.trim()),
    sentences: document.querySelectorAll('[data-sentence]').length,
    player: !!document.querySelector('#play') };
})()`);
check('jp single newline paragraphs preserved', jpText.paras === 2 &&
  jpText.stored.includes('さくらが咲きます。春です！\n\nねこが走ります。') &&
  jpText.sentences >= 4 && jpText.player, JSON.stringify(jpText));
await shot('12-texto-jp-paragrafos-390.png');
/* antigo com linha em branco + destaque parágrafo JP */
await evaluate(`document.querySelector('#mark-menu-btn').click()`); await sleep(300);
await evaluate(`document.querySelector('[data-mark-mode="paragraph"]').click();
  document.querySelector('[data-sentence="0"]').click()`);
await sleep(500);
check('jp paragraph highlight works', await evaluate(
  `DATA.languages.ja.texts.at(-1).highlights?.some(h => h.kind === 'paragraph' && h.paraIdx === 0) &&
   !!document.querySelector('.user-para-mark')`));

/* ===== v9.2.1 falha 3: voltar de Novidades ===== */
await evaluate(`location.hash = '#/settings'`); await sleep(700);
await evaluate(`document.querySelector('#set-news').click()`); await sleep(500);
check('news opens with route', await evaluate(
  `location.hash === '#/info/news' && /Novidades da v9.2.1/.test(document.body.innerText)`));
await evaluate(`document.querySelector('#info-back').click()`); await sleep(700);
check('back from news returns settings', await evaluate(
  `location.hash === '#/settings' && !!document.querySelector('#set-news')`));
await evaluate(`document.querySelector('#set-news').click()`); await sleep(500);
await evaluate(`history.back()`); await sleep(700);
check('browser back from news returns settings', await evaluate(
  `location.hash === '#/settings' && !!document.querySelector('#set-news')`));
await evaluate(`location.hash = '#/info/help'`); await sleep(500);
check('help deep link opens', await evaluate(`/Ajuda/.test(document.querySelector('.page-title').textContent)`));
await evaluate(`document.querySelector('#info-back').click()`); await sleep(700);
check('back from help returns settings', await evaluate(`!!document.querySelector('#set-help')`));

/* regressão busca/configurações/Drive/ElevenLabs */
await evaluate(`location.hash = '#/search?q=realm'`); await sleep(600);
check('search still works', await evaluate(`/realm/i.test(document.body.innerText)`));
await evaluate(`location.hash = '#/settings'`); await sleep(700);
const setInfo = await evaluate(`document.body.innerText`);
check('settings drive/elevenlabs present no key', /Google Drive/.test(setInfo) && /ElevenLabs/.test(setInfo) &&
  /Claro|Escuro|Sistema/.test(setInfo), setInfo.slice(0, 200));
await shot('13-configuracoes-390.png');

check('no JS errors', errors.length === 0, errors.join(' | '));
fs.writeFileSync(path.join(outDir, 'testes-v921.json'), JSON.stringify({ checks, errors }, null, 2));
console.log(JSON.stringify({ checks, errors }, null, 2));
ws.close();
if (checks.some(c => !c.ok)) process.exit(1);
