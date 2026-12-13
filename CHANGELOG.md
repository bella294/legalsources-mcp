# Changelog

## [0.2.0](https://github.com/bella294/legalsources-mcp/releases/tag/v0.2.0) · 2026-12-13

- French lookups now reject empty text, hidden HTML and nested templates without visible content. The SHA-256 digest still covers the original API string.
- Judilibre cross-checks identifiers across search and detail records, including joined appeals. Légifrance checks unambiguous day boundaries and treats integer and decimal-string timestamps consistently.
- CELLAR metadata requires a valid SELECT envelope, a typed matching CELEX and one canonical work URI. Malformed empty replies remain indeterminate.
- Added per-tool output schemas from MCP 2025-06-18 onward and per-request discovery for 2026-07-28. Kept the three 2025 handshakes, text content, CLI commands and exit codes.
- Added active and queued cancellation, bounded stdio work, timeout reporting, strict HTTP decoding and provider cooldowns.
- Added npm executables, an MCP Registry manifest, SDK examples, package checks and a three-version Node CI matrix. The GitHub Release includes a local npm archive and SHA-256 checksum.
- Added optional local integration checks for Légifrance and Judilibre. The offline suite now includes 86 tests.
- Stricter input grammars and ambiguous timestamps may reject previous matches. Match responses by request ID. From November 2025 invalid field values on known tools return a structured tool error. See [DESIGN.md](DESIGN.md).
- Deferred EU passage retrieval to the [0.3.0 proposal](docs/eu-article-0.3.0.md).

## 0.1.0 · 2026-12-13

- Initial public stdio server and CLI for exact French article, decision and EU work lookups.
