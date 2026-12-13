# Validation record

## 0.1.0 · 13 December 2026

| Check | Observation | Boundary |
| --- | --- | --- |
| `node --test` | 36 tests passed on Node 24.24.0 | Synthetic inputs, local subprocesses, no provider account |
| `node examples/demo.mjs` | Four scenarios reproduced | All data invented |
| CLI and CELLAR | CELEX `32016R0679` and `32024R1689` each matched a single work | Metadata only |
| Python MCP SDK 1.29.0 | Negotiated 2025-11-25, listed three tools and retrieved GDPR metadata via stdio | Live EU request |
| Codex CLI | Registered the server and read back its configuration in an isolated profile | No claim about model behavior |
| French providers | Tested request construction, credential isolation and matching with fixtures | Live authenticated French calls remain to be tested on this edition |

The first EU query used an untyped string and returned an empty set for the GDPR. Using an explicit XML Schema string restored the match. The regression test checks the typed expression. A fresh live test can be run with `node examples/check-eu.mjs`.

These are maintainer checks. No external adoption figures are claimed. To report an independent run, follow [the contribution guide](CONTRIBUTING.md). Please include the version and only public, non-sensitive details.
