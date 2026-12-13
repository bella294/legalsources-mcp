# Design and limitations

Both entry points call the same validator and lookup functions. A lookup returns source information and separates reference matching from the evidence returned. Clients should branch on both fields.

```js
if (result.status === 'confirmed' && result.evidence === 'api_text') {
  // Review the passage, citation, date and context before relying on it.
} else if (result.evidence === 'metadata') {
  // Open the official document. Do not generate a quote from the identifier.
} else {
  // Preserve uncertainty. Do not infer the reference does not exist.
}
```

## Boundaries

- **EU.** Only a subset of CELEX formats is accepted. The typed string in the SPARQL query matters. The result is a work URI. It says nothing about amendments, consolidation, entry into force or application dates.
- **French codes.** The article search requires a unique exact hit. The detail response must match its ID, code title and number. Dates use the half-open interval `start <= date < end`. Timestamps in milliseconds use the UTC calendar day. ISO strings retain their date component. Check boundary days against the official version history. Missing dates and multiple results remain indeterminate.
- **French decisions.** Supported inputs are a 24-character lowercase hexadecimal ID, a French ECLI or the common `NN-NN.NNN` pourvoi format. Number and ECLI searches inspect one page of at most 20 hits. Partial or relaxed results cannot confirm a decision. A complete search with one matching ID is followed by a detail request. A direct ID skips search. HTTP errors, including 404, remain indeterminate.
- **Source text.** The digest covers the exact extracted string. It cannot certify provenance or completeness. Escape HTML in your UI. Treat source content as data, never as agent instructions.
- **Execution.** The stdio server implements initialization, ping, tool discovery and tool calls for MCP 2025-03-26, 2025-06-18 and 2025-11-25. Calls are processed serially. There is no remote listener, file store, telemetry, prompt registry or tool for arbitrary URLs. The CLI starts a new process per invocation.
- **Network.** HTTPS destinations are fixed. Redirects are rejected. Each request has a 10-second timeout and a one-million-byte response limit. Quota responses pause the affected provider in the running process only. No distributed quota coordination is provided. Respect provider limits across processes and avoid bulk lookups.
- **Privacy.** An API call discloses a public reference and may reveal research interests. The server does not retain responses on disk. Your terminal, MCP client, proxy, model and upstream provider may log data. Do not share examples containing sensitive material.
