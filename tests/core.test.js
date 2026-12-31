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
assert.match(app, /APP_VERSION = '9\.3\.1'/);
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

/* v9.2.1: parágrafos japoneses preservados */
assert.equal(Core.normalizeStudyText('さくらが咲きます。\n春です。', 'ja'),
  'さくらが咲きます。\n\n春です。');
assert.equal(Core.normalizeStudyText('一行目です。\n\n\n二行目です。', 'ja'),
  '一行目です。\n\n二行目です。');
const jaData = Core.ensureIds({ languages: {
  en: { categories: [], texts: [] },
  ja: { categories: [], texts: [{ title: '春', text: 'さくらです。\n春です。', newWords: [] }] },
} });
assert.equal(jaData.languages.ja.texts[0].text, 'さくらです。\n\n春です。');
/* v9.3.1: reprodução real JP, \n literal e texto JP na aba errada */
assert.equal(Core.normalizeStudyText(
  'これはてすとです。さくらがさきます。\nかわがながれます。とりがうたいます。', 'ja'),
  'これはてすとです。さくらがさきます。\n\nかわがながれます。とりがうたいます。');
assert.equal(Core.normalizeStudyText(
  'これはてすとです。さくらがさきます。\\nかわがながれます。とりがうたいます。', 'ja'),
  'これはてすとです。さくらがさきます。\n\nかわがながれます。とりがうたいます。');
assert.equal(Core.normalizeStudyText(
  'これはてすとです。さくらがさきます。\nかわがながれます。とりがうたいます。', 'en'),
  'これはてすとです。さくらがさきます。\n\nかわがながれます。とりがうたいます。');
assert.equal(Core.normalizeStudyText('First paragraph.\\n\\nSecond paragraph.', 'en'),
  'First paragraph.\n\nSecond paragraph.');


/* v9.3.0: base publicada vazia + migração segura do seed antigo */
const emptyPublished = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data.json'), 'utf8'));
assert.equal(emptyPublished.seedMigration, Core.SEED_MIGRATION);
for (const lk of ['en', 'ja']) {
  assert.equal(emptyPublished.languages[lk].texts.length, 0, `${lk} sem textos seed`);
  assert.equal(emptyPublished.languages[lk].categories
    .reduce((sum, cat) => sum + (cat.items || []).length, 0), 0, `${lk} sem verbetes seed`);
}
const legacy = Core.ensureIds({ languages: {
  en: { categories: [
    { id: 'palavras-soltas', title: 'Palavras soltas', type: 'words', items: [
      { term: 'Atlas', type: 'noun', pronunciation: '/ˈætləs/',
        meaning: 'Atlas (no jogo: o mapa/livro a partir do qual o mundo é moldado)',
        definition: 'a book of maps; in the game, the book from which the world is shaped',
        sentence: 'They shape the world from their Atlas.',
        sentenceTranslation: 'Eles moldam o mundo a partir do Atlas deles.',
        collocations: ['from their Atlas', 'Atlas cards'], chunks: [],
        learned: true, favorite: true, anki: true, tags: ['estado'] },
      { term: 'realm', meaning: 'meu significado editado', sentence: 'My realm.' },
      { term: 'serendipity', meaning: 'descoberta feliz', sentence: 'Pure serendipity.' },
      { term: 'nerve', meaning: '(significado a preencher)', sentence: '',
        fromText: Core.SEED_TEXT_TITLE },
    ] },
    { id: 'collocations', title: 'Collocations', type: 'words', items: [] },
  ], texts: [
    { title: Core.SEED_TEXT_TITLE, text: 'Texto editado pela pessoa.', newWords: ['realm'] },
    { title: 'Meu texto', text: 'Hello world.', newWords: [] },
  ] },
  ja: { categories: [], texts: [] },
} });
const migrated = Core.removeLegacySeed(legacy);
const migratedItems = migrated.data.languages.en.categories[0].items.map(i => i.term);
assert.deepEqual(migratedItems, ['realm', 'serendipity'],
  'remove seed exato/placeholder e preserva editado + item da pessoa');
assert.deepEqual(migrated.data.languages.en.texts.map(t => t.title),
  [Core.SEED_TEXT_TITLE, 'Meu texto'], 'texto seed editado é preservado');
assert.equal(migrated.removed.length, 2);
assert.ok(migrated.preservedEdited.some(x => x.label === 'realm'));
assert.equal(migrated.data.seedMigration, Core.SEED_MIGRATION);
const deliberateRestore = Core.removeLegacySeed(migrated.data);
assert.equal(deliberateRestore.alreadyMigrated, true);
assert.deepEqual(deliberateRestore.data.languages.en.categories[0].items.map(i => i.term),
  migratedItems, 'migração não roda de novo sobre restauração deliberada');

/* v9.3.0: histórico/heatmap sem inventar dias */
const activity = Core.sanitizeActivity([
  { id: 'a1', at: '2026-12-30T10:00:00.000Z', day: '2026-12-30', type: 'added', study: true },
  { id: 'a2', at: '2026-12-30T11:00:00.000Z', day: '2026-12-30', type: 'edited', study: false },
  { id: 'a3', at: null, day: '2026-12-29', type: 'reviewed', study: false, migrated: true },
  { id: 'bad', at: 'não é data', day: 'x', type: 'bogus', study: true },
]);
assert.equal(activity.length, 3);
const counts = Core.studyCountsByDay(activity, { '2026-12-29': 2, '2026-12-28': 1 });
assert.deepEqual(counts, { '2026-12-29': 2, '2026-12-28': 1, '2026-12-30': 1 });
const stats = Core.heatmapStats(counts, new Date(2026, 11, 30, 12));
assert.deepEqual(stats, { totalDays: 3, currentStreak: 3, longestStreak: 3 });
