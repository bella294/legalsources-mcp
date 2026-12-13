import test from 'node:test';
import assert from 'node:assert/strict';
import { transport } from '../src/transport.mjs';
import { createLookup } from '../src/lookup.mjs';

const credentials = {
  PISTE_CLIENT_ID: 'test-client', PISTE_CLIENT_SECRET: 'test-secret',
  PISTE_JUDILIBRE_KEY_ID: 'test-judilibre'
};
const input = { celex: '32016R0679' };
test('credentials are confined to the intended services, with no redirects', async () => {
  const calls = [];
  const send = async (url, opts) => {
    calls.push({ host: url.hostname, path: url.pathname, ...opts });
    return Response.json({ access_token: 'test-bearer', expires_in: 300 });
  };
  const run = transport(credentials, send);
  await run('articleSearch', {});
  await run('articleText', {});
  await run('caseSearch', { query: '00-00.000' });
  await run('eu', 'example');
  assert.equal(calls.length, 5);
  assert.ok(calls.every(c => c.redirect === 'error'));
  assert.equal(calls[0].host, 'oauth.piste.gouv.fr');
  assert.equal(calls[0].body.get('client_secret'), 'test-secret');
  for (const c of calls.slice(1, 3)) {
    assert.equal(c.host, 'api.piste.gouv.fr');
    assert.match(c.path, /legifrance/);
    assert.equal(c.headers.Authorization, 'Bearer test-bearer');
    assert.equal(c.headers.KeyId, undefined);
  }
  assert.equal(calls[3].headers.KeyId, 'test-judilibre');
  assert.equal(calls[3].headers.Authorization, undefined);
  assert.equal(calls[4].host, 'publications.europa.eu');
  assert.deepEqual(calls[4].headers, { Accept: 'application/sparql-results+json' });
  assert.doesNotMatch(calls[4].body.toString(), /test-/);
});

test('missing keys block French requests before sending anything', async () => {
  let sent = 0;
  const run = transport({}, () => { sent++; });
  for (const route of ['articleText', 'caseText', 'caseSearch', 'articleSearch']) {
    await assert.rejects(run(route, {}), /missing_credentials/);
  }
  assert.equal(sent, 0);
});

test('rate limiting pauses the affected provider in this process only', async () => {
  let sent = 0;
  const call = transport(credentials, async () => {
    sent++;
    return sent === 1 ? new Response('', { status: 429, headers: { 'Retry-After': '60' } }) : Response.json({});
  });
  const result = await createLookup(call)('eu_act', input);
  assert.equal(result.retry_after_seconds, 60);
  await assert.rejects(call('eu', 'example'), /rate_limited/);
  await call('caseText', {});
  assert.equal(sent, 2);
});

for (const [label, send] of [
  ['malformed JSON', () => new Response('private response')],
  ['oversized body', () => new Response('x'.repeat(1_000_001))],
  ['failed authentication', () => new Response('private data', { status: 403 })],
  ['network error', () => { throw Error('private data'); }],
  ['provider outage', () => new Response('private data', { status: 503 })]
]) {
  test(label + ' gives no evidence or raw error', async () => {
    const r = await createLookup(transport(credentials, send))('eu_act', input);
    assert.equal(r.status, 'indeterminate');
    assert.equal(r.evidence, 'none');
    assert.doesNotMatch(JSON.stringify(r), /private|test-secret/);
  });
}
