// Explicit local runs only. This file is outside Node's default test discovery.
// Never attach an API result, credential or returned passage to a failure.
import test from 'node:test';
import { createHash } from 'node:crypto';
import { createLookup } from '../src/lookup.mjs';

function skip(provider, keys) {
  const env = process.env;
  if ('CI' in env || 'GITHUB_ACTIONS' in env) return 'Local runs only';
  if (env.LEGALSOURCES_LIVE_FR !== provider) return 'Provider not selected';
  if (env.NODE_DEBUG || env.NODE_DEBUG_NATIVE) return 'Disable debug logging';
  if (!keys.every(key => env[key]?.trim())) return 'Missing local credentials';
  return false;
}

async function verify(tool, args, expected) {
  const result = await createLookup()(tool, args);
  if (result.status !== 'confirmed' || result.evidence !== 'api_text'
      || result.linked_page_read !== false || result.applicability_assessed !== false) {
    throw new Error('Expected confirmed API text');
  }
  if (!Object.entries(expected).every(([key, value]) => result[key] === value)) {
    throw new Error('Unexpected public reference or date');
  }
  if (typeof result.text !== 'string' || !result.text.trim()
      || result.sha256 !== createHash('sha256').update(result.text, 'utf8').digest('hex')) {
    throw new Error('Missing text or inconsistent digest');
  }
}

test('Légifrance returns the historical article and its version interval', {
  skip: skip('legifrance', ['PISTE_CLIENT_ID', 'PISTE_CLIENT_SECRET'])
}, async () => {
  const args = { code: 'Code civil', number: '1171', date: '2017-01-01' };
  await verify('fr_article', args, {
    id: 'LEGIARTI000032041110', code: args.code, number: args.number, as_of: args.date,
    valid_from: '2016-10-01', valid_until_exclusive: '2018-10-01'
  });
});

test('Judilibre resolves an ECLI to the expected decision and date', {
  skip: skip('judilibre', ['PISTE_JUDILIBRE_KEY_ID'])
}, async () => {
  const reference = 'ECLI:FR:CCASS:2023:CO00469';
  await verify('fr_decision', { reference }, {
    id: '649be066a10c4805db86fa9d', reference, ecli: reference, date: '2023-06-28'
  });
});
