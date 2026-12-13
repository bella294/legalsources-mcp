import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const path = name => fileURLToPath(new URL('../src/' + name + '.mjs', import.meta.url));
const rpc = (id, method, params = {}) => ({ jsonrpc: '2.0', id, method, params });
const init = (protocolVersion = '2025-11-25') => rpc(0, 'initialize', {
  protocolVersion, capabilities: {}, clientInfo: { name: 'test', version: '1' }
});
const ready = rpc(undefined, 'notifications/initialized');
const call = rpc(2, 'tools/call', { name: 'fr_decision', arguments: { reference: '00-00.000' } });

function exchange(...frames) {
  const input = frames.map(v => typeof v === 'string' ? v : JSON.stringify(v)).join('\n') + '\n';
  const p = spawnSync(process.execPath, [path('server')], { input, encoding: 'utf8', env: {}, timeout: 5000 });
  assert.equal(p.status, 0, p.stderr);
  assert.equal(p.stderr, '');
  return p.stdout.trim().split('\n').map(line => JSON.parse(line));
}

test('stdio handshake, discovery and structured failure without credentials', () => {
  const messages = exchange(init(), ready, rpc(1, 'tools/list'), call);
  assert.equal(messages.length, 3);
  assert.equal(messages[0].result.protocolVersion, '2025-11-25');
  assert.deepEqual(messages[1].result.tools.map(t => t.name), ['eu_act', 'fr_article', 'fr_decision']);
  const result = messages[2].result;
  assert.equal(result.structuredContent.reason, 'missing_credentials');
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  assert.equal(result.isError, true);
});

test('recover from malformed frames and reject premature calls', () => {
  const messages = exchange('x'.repeat(66000), '{', call, init(), ready, rpc('ping', 'ping'));
  assert.deepEqual(messages.slice(0, 3).map(m => m.error.code), [-32600, -32700, -32002]);
  assert.equal(messages.at(-1).id, 'ping');
});

test('legacy protocol, invalid tool and method', () => {
  const replies = exchange(init('2025-03-26'), ready, call, rpc(3, 'tools/call'), rpc(4, 'unknown'))
    .sort((a, b) => a.id - b.id);
  assert.equal(replies[1].result.structuredContent, undefined);
  assert.equal(replies[2].error.code, -32602);
  assert.equal(replies[3].error.code, -32601);
});

test('CLI reports invalid usage without echoing input', () => {
  const p = spawnSync(process.execPath, [path('cli'), 'eu_act', 'sensitive'], { encoding: 'utf8', env: {} });
  assert.equal(p.status, 2);
  assert.doesNotMatch(p.stderr, /sensitive/);
});

const modern = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {}
};
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version;

for (const v of ['2025-03-26', '2025-06-18', '2025-11-25']) {
  test('advertise matching schemas and results for ' + v, () => {
    const [hello, list, reply] = exchange(init(v), ready, rpc(1, 'tools/list'), call);
    assert.equal(hello.result.serverInfo.version, version);
    for (const t of list.result.tools) {
      if (v === '2025-03-26') assert.ok(!('outputSchema' in t));
      else {
        assert.equal(t.outputSchema.type, 'object');
        assert.equal(t.outputSchema.oneOf.length, 3);
      }
    }
    const data = JSON.parse(reply.result.content[0].text);
    assert.equal(data.reason, 'missing_credentials');
    if (v !== '2025-03-26') assert.deepEqual(reply.result.structuredContent, data);
    else assert.ok(!('structuredContent' in reply.result));
  });
}

test('modern discovery is optional and requires per-request metadata', () => {
  const [discovery, list, wrong, missing, legacy, result] = exchange(
    rpc(0, 'server/discover', { _meta: modern }), rpc(1, 'tools/list', { _meta: modern }),
    rpc(2, 'server/discover', { _meta: { ...modern, 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } }),
    rpc(3, 'tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } }),
    rpc(4, 'tools/list'), rpc(5, 'tools/call', { ...call.params, _meta: modern })
  );
  for (const response of [discovery, list, result]) {
    assert.equal(response.result.resultType, 'complete');
    assert.equal(response.result._meta['io.modelcontextprotocol/serverInfo'].version, version);
  }
  for (const response of [discovery, list]) {
    assert.equal(response.result.cacheScope, 'private');
    assert.equal(response.result.ttlMs, 0);
  }
  assert.ok(discovery.result.supportedVersions.includes('2026-07-28'));
  assert.ok(list.result.tools.every(t => t.outputSchema));
  assert.equal(wrong.error.code, -32022);
  assert.deepEqual(wrong.error.data.supported, discovery.result.supportedVersions);
  assert.equal(missing.error.code, -32602);
  assert.equal(legacy.error.code, -32002);
  assert.equal(result.result.structuredContent.reason, 'missing_credentials');
  assert.equal(exchange(rpc(1, 'tools/list', { _meta: modern }))[0].result.tools.length, 3);
});

test('bad envelopes and initialization recover, known invalid input yields a tool error', () => {
  const replies = exchange(null, [], rpc(null, 'ping'), rpc(1, 'ping', []), rpc(2, 'initialize'),
    init('2099-01-01'), ready, init(), rpc(3, 'tools/call', { name: 'unknown' }),
    rpc(4, 'tools/call', { name: 'fr_decision', arguments: { reference: 'sensitive' } }));
  assert.deepEqual(replies.slice(0, 5).map(r => r.error.code), [-32600, -32600, -32600, -32602, -32602]);
  assert.equal(replies[5].result.protocolVersion, '2025-11-25');
  assert.equal(replies[6].error.code, -32602);
  assert.equal(replies[7].error.code, -32602);
  assert.equal(replies[8].result.isError, true);
  assert.equal(replies[8].result.structuredContent.reason, 'invalid_arguments');
  assert.doesNotMatch(JSON.stringify(replies), /sensitive/);
});

test('cancel active and queued calls, keep ping responsive, isolate IDs and bound backlog', () => {
  // A local fetch stub can only finish on abort. No provider is contacted.
  const eu = id => rpc(id, 'tools/call', { name: 'eu_act', arguments: { celex: '32016R0679' } });
  const cancel = requestId => rpc(undefined, 'notifications/cancelled', { requestId });
  const frames = [init(), ready, ...Array.from({ length: 9 }, (_, i) => eu(i + 1)), eu(2),
    rpc('ping', 'ping'), cancel('1'), cancel(500), ...[2,3,4,5,6,7,8,1].map(cancel), { ...call, id: 11 }];
  const mock = [
    'globalThis.fetch = (_, {signal}) => new Promise((resolve, reject) => {',
    '  const timer = setTimeout(() => reject(Error()), 10000);',
    '  signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason) });',
    '});'
  ].join('\n');
  const p = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(mock), path('server')], {
    input: frames.map(f => JSON.stringify(f)).join('\n') + '\n', encoding: 'utf8', env: {}, timeout: 5000
  });
  assert.equal(p.status, 0, p.stderr);
  const responses = p.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(responses.map(r => r.id), [0, 9, null, 'ping', 11]);
  assert.equal(responses[1].error.code, -32000);
  assert.equal(responses[2].error.code, -32600);
  assert.equal(responses[4].result.structuredContent.reason, 'missing_credentials');
});

test('frame limit is in UTF-8 bytes and parsing resumes on the next line', () => {
  const [error, pong] = exchange('é'.repeat(33000), rpc('ok', 'ping'));
  assert.equal(error.error.code, -32600);
  assert.equal(pong.id, 'ok');
});

test('CLI reports no evidence without credentials and maps match/empty/error to 0/1/2', () => {
  for (const [status, args, mock] of [
    [0, ['fr_decision', { reference: 'a'.repeat(24) }], { id: 'a'.repeat(24), decision_date: '2021-01-01', text: 'Example.' }],
    [1, ['fr_decision', { reference: '00-00.000' }], { results: [], total: 0 }],
    [2, ['fr_decision', { reference: '00-00.000' }], null]
  ]) {
    const stub = 'globalThis.fetch = async () => Response.json(' + JSON.stringify(mock) + ')';
    const p = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(stub),
      path('cli'), args[0], JSON.stringify(args[1])], {
      encoding: 'utf8', env: mock ? { PISTE_JUDILIBRE_KEY_ID: 'test' } : {}
    });
    assert.equal(p.status, status, p.stderr);
    assert.equal(JSON.parse(p.stdout).status, ['confirmed', 'not_confirmed', 'indeterminate'][status]);
  }
});
