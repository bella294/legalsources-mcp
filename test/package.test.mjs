import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));
const server = JSON.parse(read('server.json'));

test('registry, npm and both executables describe the same public package', () => {
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.name, 'io.github.bella294/legalsources-mcp');
  assert.equal(server.version, pkg.version);
  assert.equal(pkg.license, 'Apache-2.0');
  assert.equal(pkg.repository.url, 'git+' + server.repository.url + '.git');
  assert.ok(!pkg.private && !pkg.scripts.publish && !pkg.scripts.postinstall);
  assert.equal(server.packages.length, 1);
  const [entry] = server.packages;
  assert.equal(entry.registryType, 'npm');
  assert.equal(entry.transport.type, 'stdio');
  assert.equal(entry.identifier, pkg.name);
  assert.equal(entry.version, pkg.version);
  assert.equal(pkg.bin[pkg.name], 'src/server.mjs');
  for (const file of Object.values(pkg.bin)) {
    assert.ok(read(file).startsWith('#!/usr/bin/env node\n'));
    if (process.platform !== 'win32') assert.ok(statSync(new URL('../' + file, import.meta.url)).mode & 0o111);
  }
  assert.deepEqual(entry.environmentVariables.map(v => v.name),
    ['PISTE_CLIENT_ID', 'PISTE_CLIENT_SECRET', 'PISTE_JUDILIBRE_KEY_ID']);
  for (const variable of entry.environmentVariables) {
    assert.ok(variable.isSecret && !variable.isRequired && !('value' in variable) && !('default' in variable));
  }
});
