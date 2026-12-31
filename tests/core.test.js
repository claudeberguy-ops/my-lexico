const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../core.js');

const base = () => ({
  languages: {
    en: { categories: [
      { id: 'palavras-soltas', title: 'Palavras soltas', type: 'words', items: [
        { term: 'realm', meaning: 'reino', sentence: 'Welcome to the realm.' },
        { term: 'kitchen table', base: 'kitchen', meaning: 'mesa de cozinha' },
      ] },
      { id: 'collocations', title: 'Collocations', type: 'words', items: [] },
    ], texts: [{ title: 'Welcome', text: 'Welcome to the realm.', newWords: ['realm'] }] },
    ja: { categories: [{ id: 'hiragana', title: 'Hiragana', type: 'words', items: [
      { term: 'ねこ', reading: 'neko', meaning: 'gato' }] }], texts: [] },
  },
});

const data = Core.ensureIds(base());
assert.equal(data.schemaVersion, 2);
const realm = data.languages.en.categories[0].items[0];
assert.ok(realm.id.startsWith('item-en-palavras-soltas-'));
assert.deepEqual(realm.tags, []);
assert.deepEqual(Core.validateData(data), []);
assert.ok(Core.validateData({ languages: {} }).length > 0);
assert.ok(Array.isArray(Core.validateData({ languages: { en: { categories: [
  { id: 'x', type: 'words', items: [{ term: '<script>alert(1)</script>', meaning: 'x' }] }], texts: [] },
  ja: { categories: [], texts: [] } } })),
  'texto perigoso é dado válido; a renderização deve escapar');

const incoming = Core.ensureIds(base());
incoming.languages.en.categories[0].items[0].meaning = 'domínio';
incoming.languages.en.categories[0].items.push(
  { term: 'nerve', meaning: 'coragem', learned: false });
Core.ensureIds(incoming);
const comparison = Core.compareData(data, incoming);
assert.equal(comparison.added, 1);
assert.equal(comparison.conflicts.length, 1);
const mergedLocal = Core.mergeData(data, incoming, 'local');
assert.equal(mergedLocal.languages.en.categories[0].items[0].meaning, 'reino');
assert.equal(mergedLocal.languages.en.categories[0].items.length, 3);
const mergedIncoming = Core.mergeData(data, incoming, 'incoming');
assert.equal(mergedIncoming.languages.en.categories[0].items[0].meaning, 'domínio');

assert.ok(Core.searchScore('realm', ['realm', 'reino']).score > 90);
assert.ok(Core.searchScore('kitchen', ['kitchen table']).score > 70);
assert.ok(Core.searchScore('relm', ['realm']), 'fuzzy leve encontra realm');
assert.equal(Core.searchScore('xyz', ['realm']), null);
assert.equal(Core.reviewInterval('again', 0), 1);
assert.ok(Core.reviewInterval('good', 2) >= 3);
assert.ok(Core.reviewInterval('easy', 4) > Core.reviewInterval('hard', 4));

const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
assert.match(app, /APP_VERSION = '9\.2\.0'/);
assert.ok(!app.includes('innerHTML = item.term'), 'não injeta termo cru');
const driveConfig = fs.readFileSync(path.join(__dirname, '..', 'drive-config.js'), 'utf8');
assert.match(driveConfig, /drive\.file/);
const published = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data.json'), 'utf8'));
assert.deepEqual(Core.validateData(Core.ensureIds(published)), []);
console.log('core tests ok');

const withMarks = Core.ensureIds(base());
withMarks.languages.en.texts[0].highlights = [
  { id: 'h1', kind: 'word', text: 'realm' },
  { id: 'h2', kind: 'phrase', text: 'Welcome to the realm.' },
  { id: 'h3', kind: 'paragraph', text: 'Welcome to the realm.', paraIdx: 0 },
];
assert.deepEqual(Core.validateData(withMarks), []);
withMarks.languages.en.texts[0].highlights.push({ kind: 'bogus', text: 'x' });
assert.ok(Core.validateData(withMarks).length > 0, 'destaque inválido é recusado');

assert.equal(Core.normalizeStudyText('First  line.\r\ncontinued here.\n\n\nSecond   para !'),
  'First line. continued here.\n\nSecond para!');
const normalized = Core.ensureIds(base());
normalized.languages.en.texts[0].text = 'One.\nTwo.\n\nThree.';
Core.ensureIds(normalized);
assert.equal(normalized.languages.en.texts[0].text, 'One. Two.\n\nThree.');
assert.deepEqual(normalized.languages.en.texts[0].highlights, []);
