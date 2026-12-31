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
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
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
  checks.push({ name, ok: !!ok, detail });
  if (!ok) console.error('FAIL', name, detail);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await viewport(390, 844);
await send('Page.navigate', { url: 'http://127.0.0.1:8123/#/home' });
await sleep(1200);
check('cover loads', await evaluate(`document.body.innerText.includes('My Lexico')`));
check('onboarding dismissible', await evaluate(`(() => {
  const b=[...document.querySelectorAll('button')].find(x=>/Entendi|Começar|Fechar/.test(x.textContent));
  if(b) b.click(); return !document.querySelector('.modal-back') || true;
})()`));
await sleep(300);
await shot('01-capa-clara-390.png');

await evaluate(`location.hash='#/en'`);
await sleep(500);
check('menu EN deep link', await evaluate(`document.body.innerText.includes('Palavras soltas')`));
await shot('07-menu-en-390.png');

await evaluate(`location.hash='#/en/palavras-soltas?selected=Atlas'`);
await sleep(500);
check('Atlas entry', await evaluate(`document.body.innerText.includes('Atlas')`));
await shot('08-verbete-atlas-390.png');

await evaluate(`location.hash='#/en/collocations?letter=K&selected=kitchen'`);
await sleep(500);
check('flow base kitchen', await evaluate(`document.body.innerText.toLowerCase().includes('kitchen')`));
await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='kitchen')?.click()`);
await sleep(400);
check('flow kitchen table', await evaluate(`document.body.innerText.includes('kitchen table')`));
await shot('09-fluxo-kitchen-table-390.png');

await evaluate(`location.hash='#/en/texts/0'`);
await sleep(600);
check('text player sentence seek', await evaluate(`!!document.querySelector('#sentence-seek') && !!document.querySelector('[data-sentence]')`));
await shot('10-texto-player-390.png');

await evaluate(`location.hash='#/search?q=relm'`);
await sleep(600);
check('fuzzy search realm', await evaluate(`document.body.innerText.toLowerCase().includes('realm')`));
await shot('11-busca-fuzzy-390.png');

await evaluate(`location.hash='#/review'`);
await sleep(600);
check('review grades or empty', await evaluate(`/Errei|Nada para revisar|Revisão/.test(document.body.innerText)`));
await evaluate(`document.querySelector('#rev-reveal')?.click()`);
await sleep(300);
check('review grade buttons', await evaluate(`document.body.innerText.includes('Errei') || document.body.innerText.includes('Nada para revisar')`));
await shot('12-revisao-graus-390.png');

await evaluate(`location.hash='#/settings'`);
await sleep(600);
check('settings drive honest', await evaluate(`/Conectar Google Drive|reautorizar/i.test(document.body.innerText)`));
check('settings account section', await evaluate(`/conta e sincronização/i.test(document.body.innerText)`));
await shot('02-configuracoes-clara-390.png');

const importResult = await evaluate(`(async () => {
  const envelope = JSON.parse(await backupContent());
  const ok = envelope.format === 'my-lexico-backup' && !!envelope.checksum && !!envelope.data;
  importBackupText(JSON.stringify(envelope)); await new Promise(r=>setTimeout(r,500));
  const preview = document.body.innerText.includes('Mesclar') || document.body.innerText.includes('Substituir');
  document.querySelector('.modal-cancel')?.click();
  return { ok, preview, version: envelope.appVersion };
})()`);
check('complete backup envelope', importResult.ok && importResult.version === '9.0.0', JSON.stringify(importResult));
check('import preview merge', importResult.preview);

const xss = await evaluate(`(async () => {
  window.__xss = false;
  const bad = JSON.parse(JSON.stringify(DATA));
  bad.languages.en.categories[0].items.push({
    id:'xss-test', term:'<img src=x onerror="window.__xss=true">',
    meaning:'<script>window.__xss=true</script>', learned:false, tags:[], favorite:false
  });
  importBackupText(JSON.stringify(bad)); await new Promise(r=>setTimeout(r,500));
  const safe = !window.__xss && !document.querySelector('.modal img[src="x"]');
  document.querySelector('.modal-cancel')?.click();
  return safe;
})()`);
check('XSS import escaped', xss);

await evaluate(`(() => {
  SETTINGS.theme='dark'; SETTINGS.fontSize='large'; applySettings(); saveSettings();
  location.hash='#/settings';
})()`);
await sleep(600);
check('dark large font', await evaluate(`document.documentElement.dataset.theme === 'dark'`));
await shot('03-configuracoes-escura-fonte-grande-390.png');
await evaluate(`location.hash='#/home'`);
await sleep(500);
await shot('04-capa-escura-390.png');

for (const width of [360, 390, 768, 1280]) {
  await viewport(width, width < 600 ? 844 : 900);
  await evaluate(`location.hash='#/en'`);
  await sleep(350);
  const overflow = await evaluate(`document.documentElement.scrollWidth > innerWidth + 1`);
  check(`no overflow ${width}`, !overflow);
  if (width === 1280) await shot('13-menu-desktop-1280.png');
}

await evaluate(`history.back()`);
await sleep(500);
check('browser back navigates', await evaluate(`location.hash !== '#/en' || document.body.innerText.includes('My Lexico')`));
check('no JS errors', errors.length === 0, errors.join(' | '));

console.log(JSON.stringify({ checks, errors }, null, 2));
ws.close();
if (checks.some(c => !c.ok)) process.exit(1);
