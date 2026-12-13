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

test('timeout covers both request and response stream; cancellation remains separate', async () => {
  for (const stream of [false, true]) {
    const slow = async (_, { signal }) => {
      if (!stream) return new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      });
      return new Response(new ReadableStream({
        start(controller) {
          signal.addEventListener('abort', () => controller.error(signal.reason));
        }
      }), { headers: { 'Content-Type': 'application/json' } });
    };
    // AbortSignal.timeout is unref'ed, unlike a real network socket.
    const handle = setTimeout(() => {}, 2000);
    try {
      const result = await createLookup(transport({}, slow, { timeoutMs: 15 }))('eu_act', input);
      assert.equal(result.reason, 'timeout');
      assert.equal(result.evidence, 'none');
      const controller = new AbortController();
      const pending = createLookup(transport({}, slow))('eu_act', input, controller.signal);
      controller.abort();
      assert.equal((await pending).reason, 'cancelled');
    } finally {
      clearTimeout(handle);
    }
  }
});

test('abort before sending, between calls, and at the overall deadline', async () => {
  const never = transport({}, () => assert.fail('unexpected request'));
  await assert.rejects(never('eu', '', AbortSignal.abort()), /cancelled/);
  const controller = new AbortController();
  let sent = 0;
  const run = createLookup(async () => {
    sent++;
    controller.abort();
    return { total: 0, results: [] };
  });
  const result = await run('fr_decision', { reference: '00-00.000' }, controller.signal);
  assert.equal(result.reason, 'cancelled');
  const late = await run('eu_act', input, AbortSignal.abort(new DOMException('late', 'TimeoutError')));
  assert.equal(late.reason, 'timeout');
  assert.equal(sent, 1);
});

test('Retry-After dates, malformed values, zero and temporary provider outages', async () => {
  for (const [status, retry, expected] of [[429, 'invalid', 60], [429, '-2', 60], [429, '0', 0],
    [503, '37', 37], [429, new Date(Date.now() + 120_000).toUTCString(), 120]]) {
    let count = 0;
    const run = createLookup(transport({}, () => {
      count++;
      return new Response(null, { status, headers: { 'Retry-After': retry } });
    }));
    const r = await run('eu_act', input);
    assert.equal(r.reason, status === 429 ? 'rate_limited' : 'provider_unavailable');
    assert.ok(r.retry_after_seconds <= expected && r.retry_after_seconds >= expected - 1);
    await run('eu_act', input);
    assert.equal(count, expected ? 1 : 2);
  }
});

test('an article quota blocks new token requests even when the previous token expired', async () => {
  let sent = 0;
  const call = transport(credentials, () => {
    sent++;
    if (sent === 1) return Response.json({ access_token: 'test', expires_in: 1 });
    return new Response(null, { status: 429 });
  });
  await assert.rejects(call('articleSearch', {}), /rate_limited/);
  await assert.rejects(call('articleText', {}), /rate_limited/);
  assert.equal(sent, 2);
});

test('reject invalid tokens, clear rejected ones and do not retry failed operations', async () => {
  const invalid = transport(credentials, () => Response.json({ access_token: 'bad token' }));
  await assert.rejects(invalid('articleText', {}), /invalid_response/);
  await assert.rejects(invalid('unknown', {}), /unknown_route/);
  let tokens = 0;
  const call = transport(credentials, url => {
    if (url.hostname.startsWith('oauth.')) return Response.json({ access_token: 'test' + ++tokens, expires_in: 300 });
    return new Response(null, { status: 401 });
  });
  for (let n = 1; n <= 2; n++) {
    await assert.rejects(call('articleText', {}), /access_denied/);
    assert.equal(tokens, n);
  }
});

test('invalid HTTP, truncated bytes, oversized JSON and transport errors must not become empty results', async () => {
  const json = { headers: { 'Content-Type': 'application/json' } };
  const empty = { head: { vars: ['work', 'celex'] }, results: { bindings: [] } };
  for (const [response, reason] of [
    [new Response(JSON.stringify(empty)), 'invalid_response'],
    [Response.json(empty, { status: 206 }), 'invalid_response'],
    [new Response(null, json), 'invalid_response'],
    [new Response(Buffer.from([34, 255, 34]), json), 'invalid_response'],
    [new Response('private response', json), 'invalid_response'],
    [new Response('x'.repeat(1_000_001), json), 'response_too_large'],
    [new Response(null, { status: 404 }), 'provider_unavailable'],
    [new Response(null, { status: 504 }), 'timeout']
  ]) {
    const r = await createLookup(transport({}, () => response))('eu_act', input);
    assert.equal(r.reason, reason);
    assert.equal(r.status, 'indeterminate');
    assert.equal(r.evidence, 'none');
  }
  const exact = transport({}, () => Response.json(empty, { headers: { 'Content-Type': 'application/sparql-results+json; charset=UTF-8' } }));
  assert.equal((await createLookup(exact)('eu_act', input)).status, 'not_confirmed');
});
