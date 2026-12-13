import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Regression tests for the opt-in boundary. Never inherit provider credentials
// and replace fetch before loading the integration file.
const path = fileURLToPath(new URL('../integration/french.mjs', import.meta.url));
const fixture = {
  PISTE_CLIENT_ID: 'synthetic-id', PISTE_CLIENT_SECRET: 'synthetic-secret',
  PISTE_JUDILIBRE_KEY_ID: 'synthetic-key'
};
function exercise(env) {
  const mock = 'globalThis.fetch = async () => new Response("synthetic-body", {status: 403})';
  const child = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(mock),
    '--test', '--test-reporter=tap', path], { env, encoding: 'utf8', timeout: 5000 });
  const output = child.stdout + child.stderr;
  assert.ok(!output.includes('synthetic-'), 'Unexpected credential or response in output');
  return { status: child.status, output };
}

test('live French tests skip without explicit selection, credentials or a local context', () => {
  for (const env of [
    fixture,
    { LEGALSOURCES_LIVE_FR: 'legifrance', PISTE_CLIENT_ID: fixture.PISTE_CLIENT_ID },
    { LEGALSOURCES_LIVE_FR: 'judilibre', PISTE_JUDILIBRE_KEY_ID: ' ' },
    { ...fixture, LEGALSOURCES_LIVE_FR: 'legifrance', CI: 'true' },
    { ...fixture, LEGALSOURCES_LIVE_FR: 'judilibre', GITHUB_ACTIONS: 'true' }
  ]) {
    const { status, output } = exercise(env);
    assert.equal(status, 0);
    assert.match(output, /# skipped 2\b/);
  }
});

test('each selected French check fails safely on a simulated access denial', () => {
  for (const provider of ['legifrance', 'judilibre']) {
    const { status, output } = exercise({ ...fixture, LEGALSOURCES_LIVE_FR: provider });
    assert.equal(status, 1);
    assert.match(output, /# skipped 1\b/);
    assert.match(output, /Expected confirmed API text/);
  }
});
