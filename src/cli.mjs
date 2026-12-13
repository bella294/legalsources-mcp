#!/usr/bin/env node
import { createLookup } from './lookup.mjs';
import { valid } from './schema.mjs';

const [name, raw, ...extra] = process.argv.slice(2);
let args;
try { args = JSON.parse(raw); } catch { /* Report usage without echoing private input. */ }
if (!valid(name, args) || extra.length) {
  console.error('Usage: node src/cli.mjs <eu_act|fr_article|fr_decision> \'<JSON object>\'');
  process.exitCode = 2;
} else {
  const result = await createLookup()(name, args);
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { confirmed: 0, not_confirmed: 1, indeterminate: 2 }[result.status];
}
