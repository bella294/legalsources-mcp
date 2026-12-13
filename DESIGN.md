# Design and limitations

Both entry points share validation, lookup and transport. A confirmed match is scoped to the requested reference. The server never determines applicability, legal effect or whether a quotation supports a proposition.

```js
if (result.status === 'confirmed' && result.evidence === 'api_text') {
  // Review the passage, citation, date and context before relying on it.
} else if (result.evidence === 'metadata') {
  // Open the official document. Do not generate a quote from the identifier.
} else if (result.status === 'not_confirmed') {
  // Empty only in this corpus for this request.
} else {
  // Keep the uncertainty and check result.reason.
}
```

## Evidence boundaries

- **EU.** Only a subset of CELEX formats is accepted. The typed SELECT binds the exact CELEX as `xsd:string`. We check the [SPARQL JSON envelope](https://www.w3.org/TR/sparql11-results-json/), projected variables, CELLAR's explicit string datatype, matching value and a single work URI under `publications.europa.eu/resource/cellar/` with a UUID. An expression suffix, different namespace, language-tagged literal, untyped term, unexpected binding or incomplete envelope fails closed. Even an empty result requires a valid envelope. The EUR-Lex URL is generated from the CELEX. No language, version history, entry into force or article text is verified.
- **French codes.** The supported grammar includes numbered articles, common prefixes such as `L.`, `LO`, `R*`, `D` and `A`, and a subset of suffixes. Use the exact indexed spelling. One search result and one extract must agree with the requested number. The detail record must match the LEGIARTI ID, code title and number. Conflicting titles, missing dates or multiple candidates remain indeterminate.
- **Version boundaries.** The requested day must satisfy `valid_from <= as_of < valid_until_exclusive`. Accept real Gregorian days from 0001 to 9999, UTC midnight strings with seconds and `Z` or `+00:00`, and integer epoch milliseconds at UTC midnight. Reject nonzero offsets, zone-free timestamps and nonzero time components. Reject integers that could also be Unix seconds for any year in the supported range, including zero. This deliberately excludes some genuine millisecond dates around 1970. A provider returning Paris-local midnight as the previous UTC evening will require independent checking. No timezone is inferred from the host.
- **French decisions.** Supported inputs are a lowercase 24-hex ID, a French ECLI or an `NN-NN.NNN` pourvoi number. Direct ID lookup skips search. Otherwise inspect one complete, unrelaxed page of up to 20 results. Require one exact match and recheck the reference, ID, date and available identity fields on the detail. Compare the union of `number` and `numbers` on each side. Joined decisions may list a different lead number or fewer numbers. The smaller set must be contained in the larger one. A missing list alone cannot contradict an exact ECLI and ID. A requested pourvoi must still appear on both sides. The ECLI year must agree with the decision year when both are supplied. An HTTP 404 is indeterminate.
- **Source text.** Both French tools require a letter or number outside markup, comments, character references and common non-content elements. Ignore subtrees marked with the HTML `hidden` attribute and nested `template` elements. Visible siblings count toward the presence check. Ignore Unicode default-ignorable characters for that check. Reject invalid UTF-8 and unpaired surrogates. This conservative presence test can reject entity-only content. It does not evaluate CSS, render HTML or prove completeness. The digest covers the unchanged UTF-8 string. Treat it as data, escape markup, and ignore embedded instructions.

## MCP stdio

| Revision | Discovery | Tool results |
| --- | --- | --- |
| 2025-03-26 | `initialize` then `notifications/initialized` | JSON text |
| [2025-06-18](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) and [2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) | Same handshake plus `outputSchema` on `tools/list` | JSON text and identical `structuredContent` |
| [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning) | Per-request `_meta` with version and client capabilities, optional `server/discover` | Both representations, `resultType` and server metadata |

All three tools have closed outcome variants. Only confirmed French results carry `text` and `sha256`. An indeterminate result sets `isError`. A valid empty result is a successful tool call. Unknown tools and malformed parameters remain JSON-RPC errors. The March and June revisions retain `-32602` for invalid inputs. Starting with November, a known tool with invalid field values returns `invalid_arguments` as a tool error. A legacy handshake requesting an unknown revision offers November 2025. An unsupported modern version returns `-32022` with the supported list.

Correlate replies by ID. One provider lookup runs at a time with up to seven waiting calls. Further calls fail with `-32000`. Pings and [cancellations](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio) remain responsive. Cancelling by request ID removes queued work or aborts the active fetch and suppresses its reply. Input frames are limited to 65,536 UTF-8 bytes.

## Network and privacy

Destinations are fixed HTTPS endpoints. Redirects are rejected. Only full HTTP 200 JSON responses are eligible. The decoded body limit is 1,000,000 bytes. Each HTTP operation including its body has a 10-second timeout. Stdio lookups have a 20-second overall deadline including queue time. HTTP 408 and 504 map to `timeout`. A 401 or 403 clears the affected Légifrance bearer and yields `access_denied`.

A 429 or a 503 with `Retry-After` pauses that service for the running process. Accept delay seconds or an HTTP date in IMF-fixdate form. A missing or malformed delay on a 429 defaults to 60 seconds. There are no automatic retries or distributed quotas. CLI processes do not share cooldowns. Avoid bulk queries.

There is no network listener, persistent store or telemetry. A lookup discloses a public reference and may reveal research interests. Your terminal, MCP client, proxy, model and provider may log data.
