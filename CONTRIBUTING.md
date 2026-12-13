# Contributing

Run `node --test` and `node examples/demo.mjs` with Node.js 22 or 24. Tests must run offline without API credentials. Keep a test for every bug fix. Use invented text in fixtures, including when a public identifier is used.

For an independent reproduction, open an issue with the release or commit, operating system, Node version, client and protocol version, tool name, expected result and observed evidence level. Include a reference only if it is public and safe to share. A description of a failure is enough. Never paste court documents, credentials, personal information or raw request logs.

Changes to source matching should cover at least a valid match, a near match, an ambiguous or truncated reply and a provider failure. Explain any change in what a client may infer. For security concerns, see [SECURITY.md](SECURITY.md).

## Release checks

Use a current Node 22, 24 or 26. Run `npm run coverage` and `node scripts/check-package.mjs` to test a clean offline install and both executables. Client examples are optional. For JSON Schema checks use a Python virtual environment with `jsonschema==4.26.0` and run `python scripts/check-schemas.py`. Pass local copies of the [registry schema](https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json) and [protocol schema](https://raw.githubusercontent.com/modelcontextprotocol/modelcontextprotocol/main/schema/2026-07-28/schema.json), in that order, to also validate the manifest and modern responses.

Inspect `npm pack --dry-run` and check that versions, npm identifier, repository and `mcpName` agree. Confirm namespace ownership and review the [registry instructions](https://modelcontextprotocol.io/registry/quickstart) before any publication. Publishing the npm package and submitting the registry manifest require separate maintainer approval. Registry validation of npm ownership requires an actual published package. CI has read-only repository permissions and no publishing step.
