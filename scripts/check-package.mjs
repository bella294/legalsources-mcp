// Exercise the actual archive from a clean directory, with npm in offline mode.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'legalsources-'));
function run(command, args, { cwd = dir, input, status = 0 } = {}) {
  const result = spawnSync(command, args, {
    cwd, encoding: 'utf8', input, timeout: 30000,
    env: { PATH: process.env.PATH, HOME: dir, npm_config_cache: join(dir, 'cache'),
      npm_config_offline: 'true', npm_config_ignore_scripts: 'true' }
  });
  assert.equal(result.status, status, result.stderr);
  return JSON.parse(result.stdout);
}
try {
  const [archive] = run('npm', ['pack', '--json', '--pack-destination', dir], { cwd: root });
  for (const { path } of archive.files) {
    assert.match(path, /^(?:src\/[a-z]+\.mjs|(?:package|server)\.json|LICENSE|(?:README|GUIDE\.fr|CHANGELOG|DESIGN|SECURITY)\.md)$/);
  }
  const tarball = join(dir, archive.filename);
  const input = JSON.stringify({ jsonrpc: '2.0', method: 'initialize', id: 1, params: {
    protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'package-test', version: '1' }
  } }) + '\n';
  const hello = run('npx', ['--yes', '--package=' + tarball, archive.name], { input });
  assert.deepEqual(hello.result.serverInfo, { name: archive.name, version: archive.version });
  run('npm', ['install', '--json', '--no-audit', '--no-fund', tarball]);
  assert.deepEqual(run('npx', ['--yes', archive.name], { input }), hello);
  const cli = run(join(dir, 'node_modules/.bin/legalsources'), ['fr_decision', '{"reference":"00-00.000"}'], { status: 2 });
  assert.equal(cli.reason, 'missing_credentials');
  console.log(archive.filename, archive.files.length, 'files, npx and CLI OK');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
