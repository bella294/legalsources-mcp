import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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
  const replies = exchange(init('2025-03-26'), ready, call, rpc(3, 'tools/call'), rpc(4, 'unknown'));
  assert.equal(replies[1].result.structuredContent, undefined);
  assert.equal(replies[2].error.code, -32602);
  assert.equal(replies[3].error.code, -32601);
});

test('CLI reports invalid usage without echoing input', () => {
  const p = spawnSync(process.execPath, [path('cli'), 'eu_act', 'sensitive'], { encoding: 'utf8', env: {} });
  assert.equal(p.status, 2);
  assert.doesNotMatch(p.stderr, /sensitive/);
});
