# Validation record

## 0.2.0 candidate · 13 December 2026

### Audit before changes

Reviewed the public 0.1.0 tree at [0822eda](https://github.com/bella294/legalsources-mcp/commit/0822eda69c7c4a69c5adfc2419822b59e54689cb), including all source files, tests, examples, documentation, package metadata and CI. The original tests and four demo cases passed. Additional synthetic probes exposed the following gaps.

| Probe | Original observation | 0.2.0 requirement |
| --- | --- | --- |
| HTML tags with a comment, a line break and `&nbsp;`, or zero-width characters alone | Confirmed as article text | Both French tools return indeterminate without text or hash |
| Start value `1672531200` for a 2021 request | Read as 1970-01-20, allowing confirmation | Ambiguous unit rejected |
| `2021-06-02T23:59:59-05:00` for June 2 | String prefix accepted despite the UTC day change | Offset and non-midnight rejected |
| SPARQL without `head` and with empty bindings | Reported a complete empty search | Indeterminate |
| CELEX blank node and work URI pointing at a different CELEX | Confirmed | Reject each malformed term independently |
| `Code ...` with `***`, or `ECLI:FR:.:0000:...` | Passed local validation | Rejected before transport |
| Stdio and distribution review | Serial reader blocked cancellation, no output schemas, private package without executables or registry manifest | Bounded lookup queue, schema validation and local archive smoke test |

The original documentation correctly limited EU evidence to metadata. Its timestamp and serialization rules described behavior that has changed. See [DESIGN.md](DESIGN.md) for the new contract.

### Local comparison

Measured with Node 26.13.1 on macOS ARM64 using `node --test --experimental-test-coverage --test-coverage-include='src/*.mjs'` on both trees. Coverage describes exercised paths, not provider accuracy.

| Check | 0.1.0 | 0.2.0 |
| --- | ---: | ---: |
| Offline tests passed | 36/36 | 71/71 |
| Lines | 96.68% | 99.38% |
| Branches | 89.05% | 99.00% |
| Functions | 97.30% | 98.11% |

- Node 22.24.0, 24.24.0 and 26.13.1 each passed 71 tests. Additional Node 26 runs with `TZ=Pacific/Kiritimati` and `TZ=America/Los_Angeles` passed. The four demo outcomes were unchanged.
- The [schema check](scripts/check-schemas.py) with jsonschema 4.26.0 validated three outcome types on all three tools, including negative assertions. With the two downloaded schemas it also checked [2026-07-28 discovery, list and call replies](https://raw.githubusercontent.com/modelcontextprotocol/modelcontextprotocol/main/schema/2026-07-28/schema.json) and [server.json](https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json). Modern protocol checks used synthetic stdio frames.
- The [JavaScript SDK example](examples/client.mjs) with `@modelcontextprotocol/sdk` 1.32.2 and the [Python SDK example](examples/client.py) with `mcp` 1.29.0 listed three tools and returned structured missing-credential errors offline. Live EU calls returned metadata only for `32024R1689` and `32016R0679` respectively. The Python SDK negotiated 2025-11-25.
- Codex CLI 0.177.4 registered and read back the stdio command in a disposable profile. No model session or VS Code client was tested.
- npm 11.20.0 packed a local tarball. The [package smoke test](scripts/check-package.mjs) launched the packaged server with offline npx, installed the tarball locally and checked the CLI exit code and missing-credential response. No npm or registry submission, name reservation or ownership check was performed.
- French API behavior was tested only with synthetic data. No authenticated French requests were made. Handling real-world timestamp conventions and uncommon article spellings remains subject to provider verification.
- The [EU feasibility check](docs/eu-article-0.3.0.md) covered expression and format metadata only. No passage extraction is claimed.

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
