// Optional MCP TypeScript SDK v1 client. No SDK is needed on the server.
// Offline by default. Pass --live to send one public CELEX to CELLAR.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'legalsources-example', version: '1' });
const server = fileURLToPath(new URL('../src/server.mjs', import.meta.url));
const transport = new StdioClientTransport({ command: process.execPath, args: [server], env: {} });
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(t => t.name), ['eu_act', 'fr_article', 'fr_decision']);
  assert.ok(tools.every(t => t.outputSchema?.type === 'object'));
  const live = process.argv.includes('--live');
  const result = await client.callTool(live
    ? { name: 'eu_act', arguments: { celex: '32024R1689' } }
    : { name: 'fr_decision', arguments: { reference: '00-00.000' } });
  const data = result.structuredContent;
  assert.deepEqual(JSON.parse(result.content[0].text), data);
  assert.equal(result.isError, !live);
  assert.equal(data.evidence, live ? 'metadata' : 'none');
  if (live) assert.equal(data.celex, '32024R1689');
  else assert.equal(data.reason, 'missing_credentials');
  console.log(client.getServerVersion(), tools.map(t => t.name), data.status, data.evidence);
} finally {
  await client.close();
}
