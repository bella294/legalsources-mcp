# Contributing

Run `node --test` and `node examples/demo.mjs` with Node.js 22 or 24. Tests must run offline without API credentials. Keep a test for every bug fix. Use invented text in fixtures, including when a public identifier is used.

For an independent reproduction, open an issue with the release or commit, operating system, Node version, client and protocol version, tool name, expected result and observed evidence level. Include a reference only if it is public and safe to share. A description of a failure is enough. Never paste court documents, credentials, personal information or raw request logs.

Changes to source matching should cover at least a valid match, a near match, an ambiguous or truncated reply and a provider failure. Explain any change in what a client may infer. For security concerns, see [SECURITY.md](SECURITY.md).
