import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { calendarDay } from '../src/evidence.mjs';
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
  work: { type: 'uri', value: 'http://publications.europa.eu/resource/cellar/00000000-0000-4000-8000-000000000001' },
  celex: { type: 'literal', datatype: 'http://www.w3.org/2001/XMLSchema#string', value: '32016R0679' }
};
const eu = bindings => createLookup(async () => ({ head: { vars: ['work', 'celex'] }, results: { bindings } }))('eu_act', { celex: '32016R0679' });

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
    return { head: { vars: ['work', 'celex'] }, results: { bindings: [cell] } };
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

function uncertain(result) {
  assert.equal(result.status, 'indeterminate');
  assert.equal(result.evidence, 'none');
  for (const key of ['text', 'sha256', 'url', 'work']) assert.ok(!(key in result));
}

for (const [label, text] of Object.entries({
  empty: '', whitespace: ' \t\u00a0\n', controls: '\0\u200b\u200d\u2060\ufeff\ufe0f\u3164\u034f',
  combining: '\u0301\u20dd', tags: '<p class="a>b"><br/></p>', comment: '<!-- > example -->',
  entities: '<p>&nbsp;&#160;&#x200B;&ZeroWidthSpace;&shy;&ensp;</p>',
  hidden: '<script>text()</script><STYLE>body{}</STYLE><template>test</template>',
  hiddenDocument: '<!doctype html><head><title>Titre</title></head><body hidden>Réservé</body>',
  unfinishedScript: '<template><script></template>Réservé',
  hiddenAttribute: '<p hidden>Réservé</p>',
  hiddenNested: '<div title=">" HIDDEN="hidden"><div>A</div>B</div>',
  hiddenValue: '<p hidden = "until-found">Réservé</p>',
  nestedTemplates: '<template><template>A</template>B</template>',
  hiddenClosers: '<template><!-- </template> --><script>"</template>"</script>B</template>',
  unterminated: '<div hidden><div>Réservé</div>Suite',
  malformed: '<div title="example', unfinished: '<!-- example', surrogate: 'word\ud800'
})) {
  test('both French tools refuse text without reliable content: ' + label, async () => {
    uncertain(await law({ texte: text })('fr_article', reference));
    uncertain(await cases({}, { text })('fr_decision', { reference: record.id }));
  });
}

test('markup around real content survives unchanged, including in the digest', async () => {
  const text = '<p title=">">&nbsp;Énoncé.\n</p>\u200b';
  for (const r of [await law({ texte: text })('fr_article', reference),
    await cases({}, { text })('fr_decision', { reference: record.id })]) {
    assert.equal(r.text, text);
    assert.equal(r.sha256, createHash('sha256').update(text).digest('hex'));
  }
});

test('visible siblings and ordinary attributes preserve exact French API strings and hashes', async () => {
  for (const text of [
    '<p hidden>Réservé</p><p>Publié.</p>',
    '<template><template>A</template>B</template>Publié.',
    '<span hidden><span>Réservé</span></span><br hidden>Publié.',
    '<p data-hidden="true" title="un mot hidden ici">Publié.</p>',
    '<p class=hidden>Publié.</p>',
    '<input hidden>Publié.<template>Réservé</template>'
  ]) {
    for (const r of [await law({ texte: text })('fr_article', reference),
      await cases({}, { text })('fr_decision', { reference: record.id })]) {
      assert.equal(r.evidence, 'api_text');
      assert.equal(r.text, text);
      assert.equal(r.sha256, createHash('sha256').update(text, 'utf8').digest('hex'));
    }
  }
});

test('early UTC milliseconds agree as integers and decimal strings without accepting ambiguous units', async () => {
  for (const dateDebut of [-94694400000, '-94694400000']) {
    assert.equal(calendarDay(dateDebut), '1967-01-01');
    const result = await law({ dateDebut })('fr_article', reference);
    assert.equal(result.valid_from, '1967-01-01');
  }
  for (const value of [-62121600000, -1728000000, 0, 94694400000, 253324800000, -94694400001]) {
    assert.equal(calendarDay(value), null);
    assert.equal(calendarDay(String(value)), null);
  }
  for (const value of ['-094694400000', '-94694400000.0', ' -94694400000', '-946944e5']) {
    assert.equal(calendarDay(value), null);
  }
});

test('reject seconds, ambiguous epochs, overflow, fractional and non-boundary instants', async () => {
  for (const dateDebut of [1672531200, '1672531200', 1728000000, -1728000000, 0,
    '0001672531200', 123.45, 8640000000000000, 253402300800000, -62135683200000,
    Date.parse('2021-06-02T00:01Z'), '0000-01-01', '2020-02-30T00:00:00Z',
    '2021-06-02T23:59:59-05:00', '2021-06-02T00:00:00+02:00',
    '2021-06-02T00:00:00', '2021-06-02T00:00:00.001Z', '2021-06-01T24:00:00Z']) {
    uncertain(await law({ dateDebut })('fr_article', reference));
  }
  uncertain(await law({ dateFin: '2021-06-03T00:00:00+02:00' })('fr_article', reference));
});

test('leap days and unambiguous UTC midnights preserve half-open intervals', async () => {
  const run = law({ dateDebut: '2020-02-29T00:00:00.000Z', dateFin: '2020-03-01T00:00:00+00:00' });
  assert.equal((await run('fr_article', { ...reference, date: '2020-02-29' })).valid_from, '2020-02-29');
  uncertain(await run('fr_article', { ...reference, date: '2020-03-01' }));
  assert.equal((await law({ dateDebut: -2208988800000 })('fr_article', reference)).valid_from, '1900-01-01');
});

test('invalid article search structure, competing hits or titles cannot confirm', async () => {
  const hit = search.results[0].sections[0].extracts[0];
  for (const results of [null, [], [null], [{ sections: [{}] }], [...search.results, {}],
    ...[[null], [hit, hit], [hit, { ...hit, num: '43' }], [{ ...hit, id: 'LEGIARTI1' }]]
      .map(extracts => [{ sections: [{ extracts }] }])]) {
    uncertain(await law({}, { ...search, results })('fr_article', reference));
  }
  uncertain(await law({ textTitles: [...article.textTitles, { titre: 'Code voisin' }] })('fr_article', reference));
});

test('Judilibre rejects malformed pages, duplicates and conflicting identifiers', async () => {
  for (const data of [{ relaxed: 0 }, { next_page: '' }, { results: [null] },
    { results: [record, record], total: 2 }, { results: [{ ...record, id: 'x' }] },
    { results: [{ ...record, numbers: [record.numbers[0], {}] }] },
    { results: Array(21).fill(record), total: 21 }]) {
    uncertain(await cases(data)('fr_decision', { reference: record.ecli }));
  }
  for (const changes of [{ decision_date: '2021-01-02' }, { ecli: 'ECLI:FR:TEST:2021:AB02' },
    { ecli: 'ECLI:FR:TEST:2022:AB01' }, { number: {} }, { number: 'garbage' }, { decision_date: '2021-02-29' }]) {
    uncertain(await cases({}, changes)('fr_decision', { reference: record.numbers[0] }));
  }
  const empty = await cases({ results: [], total: 0 })('fr_decision', { reference: record.ecli });
  assert.equal(empty.status, 'not_confirmed');
});

const [first, second, third] = ['00-00.000', '11-11.111', '22-22.222'];
const byEcli = (hit, detail) => cases({ results: [{ ...record, ...hit }] }, detail)(
  'fr_decision', { reference: record.ecli }
);

test('matching ECLI and ID do not override conflicting Judilibre numbers', async () => {
  for (const [hit, detail] of [
    [{ numbers: [first] }, { numbers: [second] }],
    [{ number: first, numbers: [] }, { numbers: [second] }],
    [{ numbers: [first] }, { number: second, numbers: null }],
    [{ number: first, numbers: [third] }, { number: second, numbers: [third] }],
    [{ numbers: [first, second] }, { numbers: [first, third] }]
  ]) uncertain(await byEcli(hit, detail));
});

test('Judilibre allows reordered, joined and abbreviated number sets with an exact ECLI', async () => {
  for (const [hit, detail] of [
    [{ number: first, numbers: [second] }, { number: second, numbers: [first] }],
    [{ number: first, numbers: undefined }, { numbers: [second, first, first] }],
    [{ numbers: [first, second] }, { number: second, numbers: [] }],
    [{ numbers: null }, { numbers: [second] }],
    [{ numbers: [first] }, { numbers: [] }]
  ]) assert.equal((await byEcli(hit, detail)).evidence, 'api_text');
});

test('a joined pourvoi must still match the requested reference on the detail', async () => {
  const page = { results: [{ ...record, numbers: [first, second] }] };
  uncertain(await cases(page, { numbers: [second] })('fr_decision', { reference: first }));
  const r = await cases(page, { numbers: [second] })('fr_decision', { reference: second });
  assert.equal(r.evidence, 'api_text');
});

test('CELLAR requires the projected variables and complete SELECT envelope even on empty sets', async () => {
  const run = data => createLookup(async () => data)('eu_act', { celex: cell.celex.value });
  const head = { vars: ['work', 'celex'], link: [] };
  const results = { bindings: [], ordered: true, distinct: false };
  assert.equal((await run({ head, results })).status, 'not_confirmed');
  for (const data of [{ results }, { head, results, error: 'failure' }, { head, results, boolean: false },
    { head: { vars: ['work', 'work'] }, results }, { head: { ...head, link: ['bad'] }, results },
    { head, results: { ...results, ordered: 1 } }, { head, results: { ...results, partial: true } }]) {
    uncertain(await run(data));
  }
});

test('CELLAR rejects mistyped or mismatched RDF terms and non-work identifiers', async () => {
  for (const patch of [{ type: 'bnode' }, { type: 'typed-literal' }, { type: 'uri' }, { type: undefined },
    { datatype: undefined }, { datatype: 'http://www.w3.org/2001/XMLSchema#integer' },
    { 'xml:lang': 'fr' }, { value: '32024R1689' }]) {
    uncertain(await eu([{ ...cell, celex: { ...cell.celex, ...patch } }]));
  }
  for (const patch of [{ type: 'literal' }, { datatype: cell.celex.datatype }, { value: [cell.work.value] },
    { value: cell.work.value + '.0001' }, { value: cell.work.value + '/..' },
    { value: 'https://publications.europa.eu/resource/celex/32024R1689' },
    { value: 'https://publications.europa.eu/resource/cellar/%2e%2e' }]) {
    uncertain(await eu([{ ...cell, work: { ...cell.work, ...patch } }]));
  }
  uncertain(await eu([{ ...cell, extra: cell.work }]));
});

test('bad French references and impossible consolidation dates never reach a provider', async () => {
  let calls = 0;
  const run = createLookup(() => { calls++; });
  for (const args of [{ number: '***' }, { number: 'ABC' }, { number: 'L..12' }, { number: '1--2' },
    { number: '1 ...' }, { code: 'Code ...' }, { code: 'Code  test' }, { date: '0000-01-01' }]) {
    assert.equal((await run('fr_article', { ...reference, ...args })).reason, 'invalid_arguments');
  }
  for (const ref of ['ECLI:FR:.:0000:...', 'ECLI:FR:CASS:2021:.1', 'ECLI:FR:CASS:2021:A..1',
    'ECLI:FR:CASS:2021:' + 'X'.repeat(26), '21-11x000', 'A'.repeat(24)]) {
    assert.equal((await run('fr_decision', { reference: ref })).reason, 'invalid_arguments');
  }
  assert.equal((await run('eu_act', { celex: '02016R0679-20210229' })).reason, 'invalid_arguments');
  assert.equal(calls, 0);
});

test('common DILA forms are passed unchanged with the UTC day filter', async () => {
  for (const number of ['L. 123-1', 'R*123-4', 'D. 42', '1er', '42 bis', '42 A', '123-4-1', 'LO111-1', 'L.O. 111-1', '39 duodecies']) {
    let query;
    const run = createLookup(async (_, data) => {
      query = data.recherche;
      return { results: [], totalArticleResultNumber: 0 };
    });
    await run('fr_article', { ...reference, number });
    assert.equal(query.champs[0].criteres[0].valeur, number);
    assert.equal(query.filtres[1].singleDate, Date.parse(reference.date + 'T00:00:00Z'));
  }
});
