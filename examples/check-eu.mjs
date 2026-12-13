// Optional live integration check. Uses a public reference and no credentials.
import { createLookup } from '../src/lookup.mjs';
const result = await createLookup()('eu_act', { celex: '32016R0679' });
console.log(JSON.stringify(result, null, 2));
if (result.status !== 'confirmed' || result.evidence !== 'metadata'
    || result.celex !== '32016R0679' || result.text !== undefined) process.exitCode = 1;
