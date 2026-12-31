'use strict';
/* Núcleo puro do My Lexico: IDs, validação, mescla e busca.
   Sem DOM, para poder ser testado em Node e no navegador. */
(function (root) {
  const LANGS = ['en', 'ja'];
  const clone = value => JSON.parse(JSON.stringify(value));
  const fold = value => String(value ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function hash(value) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    const text = String(value ?? '');
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    }
    return h1.toString(36) + h2.toString(36);
  }
  const stableId = (kind, lang, category, label) =>
    `${kind}-${lang}-${category || 'text'}-${hash(`${lang}|${category || ''}|${fold(label).trim()}`)}`;
  function normalizeStudyText(value) {
    return String(value ?? '').replace(/\r\n?/g, '\n')
      .split(/\n[ \t]*\n+/)
      .map(para => para.replace(/\n/g, ' ').replace(/[ \t]+/g, ' ')
        .replace(/\s+([,.;:!?%])/g, '$1').trim())
      .filter(Boolean).join('\n\n');
  }
  function normalizeTextRecord(text) {
    if (!text || typeof text !== 'object') return text;
    text.title = String(text.title || '').trim().replace(/\s+/g, ' ');
    text.text = normalizeStudyText(text.text);
    text.newWords = Array.isArray(text.newWords)
      ? [...new Set(text.newWords.map(w => String(w).trim()).filter(Boolean))] : [];
    text.userMarks = Array.isArray(text.userMarks)
      ? [...new Set(text.userMarks.map(w => String(w).trim()).filter(Boolean))] : [];
    text.highlights = Array.isArray(text.highlights) ? text.highlights.filter(h =>
      h && ['word', 'phrase', 'paragraph'].includes(h.kind) && String(h.text || '').trim()) : [];
    text.anki = !!text.anki;
    text.studied = !!text.studied;
    return text;
  }
  function ensureIds(data) {
    if (!data || typeof data !== 'object') return data;
    data.schemaVersion = Math.max(2, Number(data.schemaVersion) || 0);
    const used = new Set();
    for (const lk of LANGS) {
      const language = data.languages?.[lk];
      if (!language) continue;
      for (const category of language.categories || []) {
        for (const item of category.items || []) {
          if (!item.id || used.has(item.id))
            item.id = stableId('item', lk, category.id, item.term || 'item');
          let base = item.id, suffix = 2;
          while (used.has(item.id)) item.id = `${base}-${suffix++}`;
          used.add(item.id);
          item.tags = Array.isArray(item.tags) ? [...new Set(item.tags.map(String).filter(Boolean))] : [];
          item.favorite = !!item.favorite;
        }
      }
      for (const text of language.texts || []) {
        normalizeTextRecord(text);
        if (!text.id || used.has(text.id)) text.id = stableId('text', lk, 'texto-com-audio', text.title || 'texto');
        let base = text.id, suffix = 2;
        while (used.has(text.id)) text.id = `${base}-${suffix++}`;
        used.add(text.id);
      }
    }
    return data;
  }
  const isText = (value, max = 200000) => typeof value === 'string' && value.length <= max;
  const isTextList = (value, maxItems = 1000) => Array.isArray(value) && value.length <= maxItems &&
    value.every(entry => isText(entry, 5000));
  function validateData(data) {
    const errors = [];
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['A raiz do backup não é um objeto.'];
    if (!data.languages || typeof data.languages !== 'object') return ['Falta o campo languages.'];
    let total = 0;
    const ids = new Set();
    for (const lk of LANGS) {
      const language = data.languages[lk];
      if (!language || !Array.isArray(language.categories) || !Array.isArray(language.texts)) {
        errors.push(`Idioma ${lk} incompleto.`);
        continue;
      }
      if (language.categories.length > 50 || language.texts.length > 5000) errors.push(`Idioma ${lk} excede os limites.`);
      for (const category of language.categories) {
        if (!category || !isText(category.id, 100) || !isText(category.title, 200) ||
            !['words', 'texts'].includes(category.type)) {
          errors.push(`Categoria inválida em ${lk}.`);
          continue;
        }
        if (category.type === 'texts') continue;
        if (!Array.isArray(category.items)) { errors.push(`Categoria ${category.id} sem itens.`); continue; }
        total += category.items.length;
        for (const item of category.items) {
          if (!item || !isText(item.term, 1000) || !item.term.trim() || !isText(item.meaning ?? '', 10000)) {
            errors.push(`Item inválido em ${lk}/${category.id}.`);
            continue;
          }
          for (const field of ['reading', 'type', 'pronunciation', 'definition', 'sentence',
            'sentenceTranslation', 'sentenceMeaning', 'headword', 'base', 'fromText', 'note'])
            if (item[field] != null && !isText(item[field], 20000)) errors.push(`Campo ${field} inválido em ${item.term}.`);
          for (const field of ['collocations', 'chunks', 'tags'])
            if (item[field] != null && !isTextList(item[field])) errors.push(`Lista ${field} inválida em ${item.term}.`);
          if (item.id) {
            if (!isText(item.id, 200) || ids.has(item.id)) errors.push(`ID duplicado ou inválido: ${item.id}.`);
            ids.add(item.id);
          }
        }
      }
      total += language.texts.length;
      for (const text of language.texts) {
        if (!text || !isText(text.title, 1000) || !text.title.trim() || !isText(text.text, 500000))
          errors.push(`Texto inválido em ${lk}.`);
        if (text?.newWords != null && !isTextList(text.newWords)) errors.push(`Palavras novas inválidas em ${text?.title || lk}.`);
        if (text?.userMarks != null && !isTextList(text.userMarks)) errors.push(`Marcações inválidas em ${text?.title || lk}.`);
        if (text?.highlights != null && (!Array.isArray(text.highlights) || text.highlights.length > 2000 ||
            text.highlights.some(h => !h || !['word', 'phrase', 'paragraph'].includes(h.kind) ||
              !isText(h.text, 20000) || !h.text.trim())))
          errors.push(`Destaques inválidos em ${text?.title || lk}.`);
        if (text?.id) {
          if (!isText(text.id, 200) || ids.has(text.id)) errors.push(`ID de texto duplicado ou inválido: ${text.id}.`);
          ids.add(text.id);
        }
      }
    }
    if (total > 100000) errors.push('Backup com itens demais para importar com segurança.');
    return [...new Set(errors)].slice(0, 20);
  }
  const validData = data => validateData(data).length === 0;
  function indexData(data) {
    ensureIds(data);
    const map = new Map();
    for (const lk of LANGS) {
      const language = data.languages[lk];
      for (const category of language.categories || [])
        for (const item of category.items || [])
          map.set(item.id, { kind: 'item', lang: lk, categoryId: category.id, value: item });
      for (const text of language.texts || [])
        map.set(text.id, { kind: 'text', lang: lk, categoryId: 'texto-com-audio', value: text });
    }
    return map;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function compareData(local, incoming) {
    const left = indexData(clone(local)), right = indexData(clone(incoming));
    let added = 0, changed = 0, identical = 0, onlyLocal = 0;
    const conflicts = [];
    for (const [id, entry] of right) {
      if (!left.has(id)) added++;
      else if (same(left.get(id).value, entry.value)) identical++;
      else { changed++; conflicts.push(id); }
    }
    for (const id of left.keys()) if (!right.has(id)) onlyLocal++;
    return { added, changed, identical, onlyLocal, conflicts };
  }
  function mergeData(local, incoming, conflictMode = 'local') {
    const result = ensureIds(clone(local));
    const source = ensureIds(clone(incoming));
    const current = indexData(result);
    for (const lk of LANGS) {
      const targetLanguage = result.languages[lk];
      const sourceLanguage = source.languages[lk];
      for (const sourceCategory of sourceLanguage.categories || []) {
        let targetCategory = targetLanguage.categories.find(c => c.id === sourceCategory.id);
        if (!targetCategory) {
          targetCategory = clone(sourceCategory);
          targetCategory.items = [];
          targetLanguage.categories.push(targetCategory);
        }
        for (const item of sourceCategory.items || []) {
          const existing = current.get(item.id);
          if (!existing) {
            targetCategory.items = targetCategory.items || [];
            targetCategory.items.push(clone(item));
            current.set(item.id, { kind: 'item', lang: lk, categoryId: targetCategory.id, value: item });
          } else if (!same(existing.value, item) && conflictMode === 'incoming') {
            Object.keys(existing.value).forEach(key => delete existing.value[key]);
            Object.assign(existing.value, clone(item));
          }
        }
      }
      for (const text of sourceLanguage.texts || []) {
        const existing = current.get(text.id);
        if (!existing) {
          targetLanguage.texts.push(clone(text));
          current.set(text.id, { kind: 'text', lang: lk, categoryId: 'texto-com-audio', value: text });
        } else if (!same(existing.value, text) && conflictMode === 'incoming') {
          Object.keys(existing.value).forEach(key => delete existing.value[key]);
          Object.assign(existing.value, clone(text));
        }
      }
    }
    return ensureIds(result);
  }
  function editDistance(a, b, limit = 2) {
    a = fold(a); b = fold(b);
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const current = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        current[j] = Math.min(previous[j] + 1, current[j - 1] + 1,
          previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        best = Math.min(best, current[j]);
      }
      if (best > limit) return limit + 1;
      previous = current;
    }
    return previous[b.length];
  }
  function searchScore(query, fields) {
    const q = fold(query).trim();
    if (!q) return -1;
    let score = -1, snippet = '';
    for (const field of fields) {
      const raw = String(field ?? '');
      const value = fold(raw);
      if (!value) continue;
      let candidate = -1;
      if (value === q) candidate = 100;
      else if (value.startsWith(q)) candidate = 85;
      else if (value.split(/[^\p{L}\p{N}]+/u).some(word => word.startsWith(q))) candidate = 70;
      else if (value.includes(q)) candidate = 55;
      else if (q.length >= 4 && value.split(/[^\p{L}\p{N}]+/u)
        .some(word => editDistance(q, word, q.length > 7 ? 2 : 1) <= (q.length > 7 ? 2 : 1))) candidate = 35;
      if (candidate > score) {
        score = candidate;
        const at = value.indexOf(q);
        snippet = at >= 0
          ? `${at > 35 ? '…' : ''}${raw.slice(Math.max(0, at - 35), at + q.length + 55)}${at + q.length + 55 < raw.length ? '…' : ''}`
          : raw.slice(0, 110);
      }
    }
    return score < 0 ? null : { score, snippet };
  }
  const reviewInterval = (grade, reps) => {
    if (grade === 'again') return 1;
    const base = [1, 3, 7, 14, 30, 60][Math.min(Math.max(reps - 1, 0), 5)];
    if (grade === 'hard') return Math.max(1, Math.round(base * 0.6));
    if (grade === 'easy') return Math.round(base * 1.6);
    return base;
  };
  root.LexicoCore = { LANGS, clone, fold, hash, stableId, normalizeStudyText, normalizeTextRecord, ensureIds, validateData,
    validData, indexData, compareData, mergeData, editDistance, searchScore, reviewInterval };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.LexicoCore;
})(typeof window !== 'undefined' ? window : globalThis);
