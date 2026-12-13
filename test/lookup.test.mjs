import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createLookup } from '../src/lookup.mjs';

const reference = { code: 'Code fictif', number: '42', date: '2021-06-02' };
const article = {
  id: 'LEGIARTI000000000001', num: '42', texte: 'Énoncé de test.',
  dateDebut: '2021-06-02', dateFin: '2023-02-01', textTitles: [{ titre: 'Code fictif' }]
};
const search = {
  totalArticleResultNumber: 1,
  results: [{ sections: [{ extracts: [{ id: article.id, num: article.num }] }] }]
};
const law = (changes = {}, results = search) => createLookup(async route =>
  route === 'articleSearch' ? results : { article: { ...article, ...changes } });
const record = {
  id: 'a'.repeat(24), ecli: 'ECLI:FR:TEST:2021:AB01', numbers: ['00-00.000'],
  decision_date: '2021-01-01', text: 'Example decision.'
};
const cases = (data = {}, changes = {}) => createLookup(async route =>
  route === 'caseSearch' ? { total: 1, results: [record], ...data } : { ...record, ...changes });
const cell = {
  work: { type: 'uri', value: 'http://publications.europa.eu/resource/cellar/example' },
  celex: { value: '32016R0679' }
};
const eu = bindings => createLookup(async () => ({ results: { bindings } }))('eu_act', { celex: '32016R0679' });

test('first valid day and exact UTF-8 digest', async () => {
  const r = await law()('fr_article', reference);
  assert.equal(r.status, 'confirmed');
  assert.equal(r.evidence, 'api_text');
  assert.equal(r.linked_page_read, false);
  assert.equal(r.applicability_assessed, false);
  assert.equal(r.sha256, createHash('sha256').update(article.texte).digest('hex'));
});

for (const date of ['2021-06-01', '2023-02-01', '2025-01-01']) {
  test('out of range ' + date, async () => {
    const r = await law()('fr_article', { ...reference, date });
    assert.equal(r.reason, 'version_unresolved');
    assert.equal(r.text, undefined);
  });
}

test('timestamps in milliseconds are handled as UTC', async () => {
  const r = await law({ dateDebut: Date.parse(article.dateDebut), dateFin: String(Date.parse(article.dateFin)) })('fr_article', reference);
  assert.equal(r.valid_until_exclusive, '2023-02-01');
});

for (const [field, value] of Object.entries({
  id: 'LEGIARTI000000000002', num: '96', textTitles: [{ titre: 'Code voisin' }],
  texte: ' ', dateFin: null, dateDebut: '2021-02-29'
})) {
  test('unresolved article field ' + field, async () => {
    const r = await law({ [field]: value })('fr_article', reference);
    assert.equal(r.status, 'indeterminate');
    assert.equal(r.evidence, 'none');
  });
}

test('multiple articles prevent confirmation', async () => {
  const r = await law({}, { ...search, totalArticleResultNumber: 2 })('fr_article', reference);
  assert.equal(r.status, 'indeterminate');
});

test('zero results apply only to the queried corpus', async () => {
  const r = await law({}, { totalArticleResultNumber: 0, results: [] })('fr_article', reference);
  assert.equal(r.status, 'not_confirmed');
  assert.equal(r.reason, 'no_match_in_queried_corpus');
});

for (const ref of [record.id, record.ecli, record.numbers[0]]) {
  test('exact decision via ' + ref, async () => {
    const r = await cases()('fr_decision', { reference: ref });
    assert.equal(r.id, record.id);
    assert.equal(r.evidence, 'api_text');
  });
}

for (const [label, change] of Object.entries({
  incomplete: { total: 2 }, relaxed: { relaxed: true }, next: { next_page: 'more' },
  duplicate: { total: 2, results: [record, { ...record, id: 'b'.repeat(24) }] }
})) {
  test('do not select a decision from ' + label + ' hits', async () => {
    const r = await cases(change)('fr_decision', { reference: record.ecli });
    assert.equal(r.status, 'indeterminate');
  });
}

test('recheck the identifier on the retrieved decision', async () => {
  const r = await cases({}, { ecli: 'ECLI:FR:TEST:2021:ZZ99' })('fr_decision', { reference: record.ecli });
  assert.equal(r.evidence, 'none');
});

test('CELLAR requires the typed string and yields metadata alone', async () => {
  let sparql;
  const r = await createLookup(async (_, q) => {
    sparql = q;
    return { results: { bindings: [cell] } };
  })('eu_act', { celex: cell.celex.value });
  assert.match(sparql, /"32016R0679"\^\^<http:\/\/www.w3.org\/2001\/XMLSchema#string>/);
  assert.equal(r.evidence, 'metadata');
  assert.equal(r.text, undefined);
  assert.equal(r.linked_page_read, false);
});

test('empty, ambiguous, malformed and mismatched CELEX results', async () => {
  assert.equal((await eu([])).status, 'not_confirmed');
  for (const rows of [[cell, cell], undefined, [{}], [{ ...cell, celex: { value: '32024R1689' } }]]) {
    assert.equal((await eu(rows)).status, 'indeterminate');
  }
});

test('reject invalid input locally without echo or provider calls', async () => {
  let count = 0;
  const run = createLookup(() => { count++; });
  for (const [name, args] of [
    ['eu_act', { celex: '32016R0679" }' }], ['eu_act', { celex: '32016R0679', extra: 'sensitive' }],
    ['fr_article', { ...reference, date: '2021-02-29' }], ['fr_decision', { reference: 'sensitive' }],
    ['fr_article', null], ['constructor', {}]
  ]) {
    const r = await run(name, args);
    assert.equal(r.reason, 'invalid_arguments');
    assert.doesNotMatch(JSON.stringify(r), /sensitive/);
  }
  assert.equal(count, 0);
});
