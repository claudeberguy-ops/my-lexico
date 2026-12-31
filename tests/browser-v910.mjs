import fs from 'node:fs';
import path from 'node:path';

const outDir = process.argv[2];
fs.mkdirSync(outDir, { recursive: true });
const targets = await (await fetch('http://127.0.0.1:9223/json')).json();
const target = targets.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = event => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    errors.push(JSON.stringify(msg.params.exceptionDetails));
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    errors.push(msg.params.entry.text);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id;
  pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true,
  });
  if (result.exceptionDetails)
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'));
}
async function viewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: width < 600,
  });
}
const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: !!ok, detail: String(detail ?? '') });
  if (!ok) console.error('FAIL', name, detail);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await viewport(390, 844);
await send('Page.navigate', { url: 'http://127.0.0.1:8123/#/home' });
await sleep(1200);
await evaluate(`(() => { localStorage.clear(); location.hash = '#/home'; location.reload(); })()`);
await sleep(1200);
await evaluate(`[...document.querySelectorAll('button')]
  .find(b => /Começar|Entendi/.test(b.textContent))?.click()`);
await sleep(300);
check('version 9.1.0', await evaluate(`APP_VERSION === '9.1.0'`));

/* lista de textos: título menor + botão estudado com contorno */
await evaluate(`location.hash = '#/en/texts'`);
await sleep(600);
const listInfo = await evaluate(`(() => {
  const h1 = document.querySelector('h1.texts-title');
  const btn = document.querySelector('.studied-toggle');
  const cs = getComputedStyle(btn);
  return { titlePx: parseFloat(getComputedStyle(h1).fontSize),
    border: cs.borderTopWidth, radius: cs.borderRadius, btnText: btn.textContent.trim() };
})()`);
check('texts title smaller', listInfo.titlePx <= 24, JSON.stringify(listInfo));
check('studied button outlined', listInfo.border === '1px' && /Marcar estudado|Estudado/.test(listInfo.btnText),
  JSON.stringify(listInfo));
await shot('01-lista-textos-390.png');

/* tela do texto */
await evaluate(`location.hash = '#/en/texts/0'`);
await sleep(600);
const textInfo = await evaluate(`(() => {
  const tr = document.querySelector('.text-word-translation');
  const word = document.querySelector('.text-word');
  const play = document.querySelector('#play').getBoundingClientRect();
  const prev = document.querySelector('#prev').getBoundingClientRect();
  return {
    studyTitlePx: parseFloat(getComputedStyle(document.querySelector('.study-title')).fontSize),
    translation: tr?.textContent.trim(), translationColor: getComputedStyle(tr).color,
    translationPx: parseFloat(getComputedStyle(tr).fontSize),
    wordPx: parseFloat(getComputedStyle(word).fontSize),
    play: play.width, prev: prev.width,
    paras: document.querySelectorAll('.study-para').length,
  };
})()`);
check('study title smaller', textInfo.studyTitlePx <= 27, JSON.stringify(textInfo));
check('translation below word red smaller',
  !!textInfo.translation && textInfo.translationPx < textInfo.wordPx &&
  /rgb\(179, 38, 30\)/.test(textInfo.translationColor), JSON.stringify(textInfo));
check('player buttons smaller', textInfo.play <= 50 && textInfo.prev <= 44, JSON.stringify(textInfo));
await shot('02-texto-com-audio-390.png');

/* destaque palavra/frase/parágrafo por toque + remoção */
await evaluate(`document.querySelector('#mark-menu-btn').click()`);
await sleep(250);
const wordClick = await evaluate(`(() => {
  const walker = document.createTreeWalker(document.querySelector('.study-text'), NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const at = node.textContent.toLowerCase().indexOf('imagination');
    if (at >= 0) {
      const range = document.createRange();
      range.setStart(node, at); range.setEnd(node, at + 'imagination'.length);
      const r = range.getBoundingClientRect();
      const el = node.parentElement.closest('[data-sentence]');
      el.dispatchEvent(new MouseEvent('click', { bubbles: true,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      return true;
    }
  }
  return false;
})()`);
await sleep(400);
check('highlight word by tap', wordClick && await evaluate(
  `DATA.languages.en.texts[0].highlights?.some(h => h.kind === 'word' && h.text.toLowerCase() === 'imagination')`));
await evaluate(`document.querySelector('[data-mark-mode="phrase"]').click();
  document.querySelector('[data-sentence="1"]').click()`);
await sleep(400);
check('highlight phrase by tap', await evaluate(
  `DATA.languages.en.texts[0].highlights?.some(h => h.kind === 'phrase')`));
await evaluate(`document.querySelector('[data-mark-mode="paragraph"]').click();
  document.querySelector('[data-sentence="0"]').click()`);
await sleep(400);
check('highlight paragraph by tap', await evaluate(
  `DATA.languages.en.texts[0].highlights?.some(h => h.kind === 'paragraph') &&
   !!document.querySelector('.user-para-mark')`));
await shot('03-destaques-390.png');
await evaluate(`document.querySelector('[data-remove-highlight]')?.click()`);
await sleep(400);
check('remove highlight from list', await evaluate(
  `DATA.languages.en.texts[0].highlights.length === 2`));

/* adicionar sem tradução bloqueado; com tradução salva */
const blocked = await evaluate(`(async () => {
  document.querySelector('#mark-menu-btn')?.click();
  await new Promise(r => setTimeout(r, 200));
  const walker = document.createTreeWalker(document.querySelector('.study-text'), NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const at = node.textContent.toLowerCase().indexOf('imagination');
    if (at >= 0) {
      const range = document.createRange();
      range.setStart(node, at); range.setEnd(node, at + 'imagination'.length);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      break;
    }
  }
  document.querySelector('#dict-meaning').value = '';
  document.querySelector('#sel-unknown').click();
  await new Promise(r => setTimeout(r, 300));
  return {
    dictOpen: !document.querySelector('#dict-pop').hidden,
    focused: document.activeElement?.id === 'dict-meaning',
    invalid: document.querySelector('#dict-meaning').getAttribute('aria-invalid'),
    msg: document.querySelector('#sel-msg').textContent,
    added: DATA.languages.en.texts[0].newWords.includes('imagination'),
  };
})()`);
check('add without translation blocked',
  blocked.dictOpen && blocked.focused && blocked.invalid === 'true' && !blocked.added &&
  /tradução/i.test(blocked.msg), JSON.stringify(blocked));
await shot('04-traducao-obrigatoria-390.png');
const saved = await evaluate(`(async () => {
  document.querySelector('#dict-meaning').value = 'imaginação';
  document.querySelector('#sel-add-dict').click();
  await new Promise(r => setTimeout(r, 400));
  const hit = findVocab(DATA.languages.en, 'imagination');
  return { meaning: hit?.item.meaning, inNew: DATA.languages.en.texts[0].newWords.includes('imagination') };
})()`);
check('add with translation saved', saved.meaning === 'imaginação' && saved.inNew,
  JSON.stringify(saved));

/* Drive: erro com código acionável */
const driveErr = await evaluate(`(() => {
  const info = driveErrorInfo(new Error('redirect_uri_mismatch: bad'));
  driveFail(new Error('access_denied'), null);
  return { code: info.code, msg: info.message, state: META.drive.state,
    lastCode: META.drive.lastError?.code, status: DRIVE_CONFIG.oauthStatus };
})()`);
check('drive error code actionable',
  driveErr.code === 'redirect_uri_mismatch' && /código/.test(driveErr.msg) &&
  driveErr.lastCode === 'access_denied' && driveErr.status === 'production',
  JSON.stringify(driveErr));

/* ElevenLabs: campos, chave fora do backup, inválida mockada com fallback */
await evaluate(`location.hash = '#/settings'`);
await sleep(600);
check('eleven settings fields', await evaluate(
  `!!document.querySelector('#set-eleven-key') && !!document.querySelector('#set-eleven-voice') &&
   /ElevenLabs/.test(document.body.innerText)`));
await shot('05-configuracoes-audio-390.png');
const eleven = await evaluate(`(async () => {
  saveElevenConfig({ apiKey: 'chave-falsa-de-teste', voiceId: 'voice-falsa', model: 'eleven_multilingual_v2' });
  SETTINGS.audioProvider = 'elevenlabs'; saveSettings();
  const backup = await backupContent();
  const realFetch = window.fetch;
  let called = '';
  window.fetch = async (url, opts) => {
    called = String(url);
    return new Response(JSON.stringify({ detail: 'invalid' }), { status: 401 });
  };
  let fallbackToast = '';
  speakOnce('Hello realm.', 'en');
  await new Promise(r => setTimeout(r, 600));
  fallbackToast = document.querySelector('.toast')?.textContent || '';
  window.fetch = realFetch;
  return { called, backupHasKey: backup.includes('chave-falsa-de-teste'),
    toast: fallbackToast, ready: elevenReady() };
})()`);
check('eleven invalid key mocked fallback, key out of backup',
  eleven.called.includes('api.elevenlabs.io') && !eleven.backupHasKey &&
  /ElevenLabs|voz do aparelho/.test(eleven.toast), JSON.stringify(eleven));

/* voz automática prefere Google/natural */
check('best voice scoring', await evaluate(`(() => {
  const google = voiceScore({ name: 'Google US English', lang: 'en-US' }, 'en-US');
  const robot = voiceScore({ name: 'eSpeak English', lang: 'en-US' }, 'en-US');
  const wrong = voiceScore({ name: 'Google português', lang: 'pt-BR' }, 'en-US');
  return google > robot && wrong === -1;
})()`));

/* escuro + fonte grande + tamanhos sem overflow */
await evaluate(`SETTINGS.theme = 'dark'; SETTINGS.font = 'large'; saveSettings();
  location.hash = '#/en/texts/0'`);
await sleep(600);
check('dark large translation readable', await evaluate(`(() => {
  const tr = document.querySelector('.text-word-translation');
  return document.documentElement.dataset.theme === 'dark' &&
    /rgb\\(242, 139, 130\\)/.test(getComputedStyle(tr).color);
})()`));
await shot('06-texto-escuro-fonte-grande-390.png');
for (const width of [360, 390, 768, 1280]) {
  await viewport(width, width < 600 ? 844 : 900);
  await evaluate(`location.hash = '#/en/texts/0'`);
  await sleep(350);
  const overflow = await evaluate(`document.documentElement.scrollWidth > innerWidth + 1`);
  check(`no overflow ${width}`, !overflow);
  if (width === 1280) await shot('07-texto-desktop-1280.png');
  if (width === 768) await shot('08-texto-tablet-768.png');
}

/* zerar tudo sem arquivo residual */
await viewport(390, 844);
const reset = await evaluate(`(async () => {
  snapshotBase('teste'); recordBackup('teste', true);
  localStorage.setItem('my-lexico-scroll:#/home', '120');
  await resetAllLocal();
  const keys = Object.keys(localStorage).filter(k => k.startsWith('my-lexico'));
  return { keys, snapshot: META.snapshot, history: META.backupHistory.length,
    eleven: elevenConfig().apiKey, drive: META.drive.connected,
    provider: SETTINGS.audioProvider,
    items: countItems(DATA) };
})()`);
check('reset leaves no residual file',
  reset.keys.length === 1 && reset.keys[0] === 'my-lexico-data-v4' &&
  !reset.snapshot && reset.history === 0 && !reset.eleven && !reset.drive &&
  reset.provider === 'system', JSON.stringify(reset));
await evaluate(`location.hash = '#/home'`);
await sleep(500);
await shot('09-apos-zerar-390.png');

check('no JS errors', errors.length === 0, errors.join(' | '));
fs.writeFileSync(path.join(outDir, 'testes-v910.json'),
  JSON.stringify({ checks, errors }, null, 2));
console.log(JSON.stringify({ checks, errors }, null, 2));
ws.close();
if (checks.some(c => !c.ok)) process.exit(1);
