const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const index = read('index.html');
assert.ok(index.indexOf('core.js') < index.indexOf('app.js'));
assert.ok(index.indexOf('drive-config.js') < index.indexOf('app.js'));
assert.match(index, /Content-Security-Policy/);
const manifest = JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.display, 'standalone');
assert.ok(manifest.shortcuts.length >= 2);
const sw = read('sw.js');
assert.match(sw, /my-lexico-v9\.2\.0/);
assert.match(sw, /SKIP_WAITING/);
const installBlock = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('message'"));
assert.ok(!installBlock.includes('skipWaiting'), 'service worker não ativa sozinho no install');
const css = read('style.css');
assert.ok(!css.includes('--faint:#a8a8a8'), 'cinza antigo sem contraste removido');
console.log('static tests ok');

const driveConfig = read('drive-config.js');
assert.match(driveConfig, /1086062267962-l8tqk9l2f5tnj45avqolno59qpedb8pl/);
assert.match(driveConfig, /1086062267962-c3547meuth2bspt6hbjchl1ft6smepis/);
assert.match(driveConfig, /drive\.file/);
assert.ok(!/clientSecret|client_secret/.test(driveConfig));
const privacy = read('privacy.html');
assert.match(privacy, /drive\.file/);
assert.match(privacy, /claudeberguy-ops\.github\.io\/my-lexico\/privacy\.html/);

assert.match(driveConfig, /oauthStatus: 'production'/);
assert.match(index, /api\.elevenlabs\.io/);
const appJs = read('app.js');
assert.match(appJs, /APP_VERSION = '9\.2\.0'/);
assert.match(appJs, /textMarkMode/);
assert.match(appJs, /requireTranslation/);
assert.match(appJs, /resetAllLocal/);
assert.match(appJs, /ELEVEN_KEY = 'my-lexico-elevenlabs-v1'/);
const envelopeBlock = appJs.slice(appJs.indexOf('async function buildBackupEnvelope'),
  appJs.indexOf('async function backupContent'));
assert.ok(!/eleven/i.test(envelopeBlock), 'backup não carrega chave ElevenLabs');

assert.match(appJs, /Palavra p\/ aprender \(\$\{unknown\.length\}\)/);
assert.match(appJs, /Palavra aprendida \(\$\{learnedWords\.length\}\)/);
assert.match(appJs, /user-phrase-mark/);
assert.match(appJs, /Adicionar ao dicionário/);
assert.ok(!appJs.includes("if (!textMarkOpen) { speakFrom(t, Number(el.dataset.sentence))"),
  'clique no texto não toca áudio');
assert.match(css, /\.user-phrase-mark\{[^}]*text-decoration:underline/);
assert.match(css, /\.user-para-mark\{[^}]*text-decoration:underline/);
