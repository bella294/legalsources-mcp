// Each response below is synthetic. This example never calls a provider.
import { createLookup } from '../src/lookup.mjs';

const id = 'LEGIARTI000000000001';
const example = { code: 'Code fictif', number: '42', date: '2024-12-31' };
const fake = {
  articleSearch: {
    totalArticleResultNumber: 1,
    results: [{ sections: [{ extracts: [{ id, num: '42' }] }] }]
  },
  articleText: {
    article: {
      id, num: '42', textTitles: [{ titre: 'Code fictif' }],
      dateDebut: '2024-01-01', dateFin: '2025-01-01', texte: 'Invented test provision.'
    }
  },
  caseSearch: { total: 0, results: [] },
  eu: { head: { vars: ['work', 'celex'] }, results: { bindings: [{
    work: { type: 'uri', value: 'http://publications.europa.eu/resource/cellar/00000000-0000-4000-8000-000000000001' },
    celex: { type: 'literal', datatype: 'http://www.w3.org/2001/XMLSchema#string', value: '32016R0679' }
  }] } }
};
const lookup = createLookup(async route => fake[route]);
console.log('Offline examples with synthetic responses');
for (const [label, name, args] of [
  ['Before expiry', 'fr_article', example],
  ['On expiry', 'fr_article', { ...example, date: '2025-01-01' }],
  ['Empty search', 'fr_decision', { reference: '00-00.000' }],
  ['CELEX only', 'eu_act', { celex: '32016R0679' }]
]) {
  const { status, evidence, reason } = await lookup(name, args);
  console.log([label, status, evidence, reason].filter(Boolean).join(' | '));
}
