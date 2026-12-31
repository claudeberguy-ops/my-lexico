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
assert.match(sw, /my-lexico-v9\.4\.0/);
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
assert.match(appJs, /APP_VERSION = '9\.4\.0'/);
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

/* v9.2.1: grid da categoria, rota info */
assert.match(css, /\.cat-grid>\.detail\{grid-column:3/);
assert.match(css, /\.cat-grid>\.letters\{grid-column:1/);
assert.match(appJs, /#\/info\//);
assert.match(appJs, /parts\[0\] === 'info'/);
assert.match(css, /\.batch-check\[hidden\]\{display:none\}/);


/* v9.3.0: base vazia, histórico/heatmap, Início e engrenagem */
const published930 = JSON.parse(read('data.json'));
assert.equal(published930.seedMigration, 'empty-base-v9.3.0');
for (const lk of ['en', 'ja']) {
  assert.equal(published930.languages[lk].texts.length, 0);
  assert.equal(published930.languages[lk].categories
    .reduce((sum, cat) => sum + (cat.items || []).length, 0), 0);
}
assert.match(appJs, /function showHistory/);
assert.match(appJs, /parts\[0\] === 'history'/);
assert.match(appJs, /heatmapHtml\(26\)/);
assert.match(appJs, /Continuar estudando/);
assert.match(appJs, /Palavra do dia/);
assert.match(appJs, /settings-gear/);
assert.match(appJs, /activity: activityList\(\)/);
assert.match(appJs, /migrateLegacySeedOnce/);
assert.ok(!appJs.includes('cover-settings'), 'sem duplicação de Configurações no rodapé');
assert.match(css, /\.heat-cell\.level-3/);
assert.match(css, /\.history-row/);
assert.match(css, /\.settings-gear/);

/* v9.4.0: teste profundo — aprendida, JP e título */
assert.match(appJs, /findVocabAll/);
assert.match(appJs, /data-unlearn/);
assert.match(appJs, /marcada como aprendida/);
assert.ok(!/study-title.*studied \? 'hl'/.test(appJs), 'titulo sem grifo');
assert.ok(!/text-title.*studied \? 'hl'/.test(appJs), 'lista sem grifo no titulo');

/* v9.4.0: UX/UI redistribuída */
assert.match(appJs, /Bom estudo\./);
assert.match(appJs, /today-strip/);
assert.match(appJs, /library-search/);
assert.match(appJs, /reader-mode/);
assert.match(appJs, /vocab-details/);
assert.match(css, /--teal:#0b5d56/);
assert.match(css, /\.primary-continue/);
assert.match(css, /\.reader-mode/);
