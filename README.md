# LegalSources MCP

**Check a legal citation before an AI assistant quotes it.** This local [MCP](https://modelcontextprotocol.io/) server and command-line tool looks up French code articles, court decisions and EU legal acts. It returns a source link, a timestamp and an explicit indication of what the provider actually supplied.

For instance, looking up the GDPR by CELEX can establish the identity of the act. It cannot establish the wording of Article 28. An assistant can inspect `evidence` before citing a passage or asking a human to open the relevant version.

[Quick start](#quick-start) · [Codex](#use-with-codex) · [Examples](#three-lookups) · [Guide en français](GUIDE.fr.md) · [Contributing](CONTRIBUTING.md)

## Quick start

Use Node.js 22 or 24. The server and CLI have no third-party runtime dependencies. No key is required for the EU lookup.

```sh
git clone https://github.com/bella294/legalsources-mcp.git
cd legalsources-mcp
node examples/demo.mjs    # Offline, synthetic responses
node --test               # Offline, no credentials
node examples/check-eu.mjs  # Live check against the EU Publications Office
```

The offline demo shows how identical article text can give a different result one day later.

```text
Before expiry | confirmed | api_text
On expiry | indeterminate | none | version_unresolved
Empty search | not_confirmed | none | no_match_in_queried_corpus
CELEX only | confirmed | metadata
```

## Use with Codex

From the repository root, register the local server with the [Codex CLI](https://developers.openai.com/codex/mcp/).

```sh
codex mcp add legalsources -- node "$PWD/src/server.mjs"
codex mcp get legalsources
```

In a new session, try this prompt.

> Use legalsources to look up 32016R0679. Report the official link and the evidence level. Did you actually retrieve the text of Article 28? If the result is metadata only, stop before quoting it.

For other stdio clients, use `node` as the command and the absolute path to `src/server.mjs` as the only argument. [An optional Python client](examples/client.py) demonstrates initialization, tool discovery and a live EU lookup using the Python MCP SDK (tested with 1.29.0).

## Three lookups

| Tool | Provider | What is checked |
| --- | --- | --- |
| `eu_act` | CELLAR | Exact CELEX and one distinct EU work URI. Metadata only. |
| `fr_article` | Légifrance | One article ID, code title, number, nonempty API text and the requested date in the version interval. |
| `fr_decision` | Judilibre | A decision ID, French ECLI or pourvoi number, checked again against the retrieved decision and date. |

### EU act

```sh
node src/cli.mjs eu_act '{"celex":"32016R0679"}'
```

Selected fields from a live [GDPR](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679) lookup, 13 December 2026.

```json
{
  "status": "confirmed",
  "evidence": "metadata",
  "celex": "32016R0679",
  "work": "http://publications.europa.eu/resource/cellar/3e485e15-11bd-11e6-ba9a-01aa75ed71a1",
  "linked_page_read": false,
  "applicability_assessed": false
}
```

### French code article and decision

Use your own production [PISTE](https://piste.gouv.fr/) subscriptions. Supply credentials through the process environment. Légifrance uses `PISTE_CLIENT_ID` and `PISTE_CLIENT_SECRET`. Judilibre uses `PISTE_JUDILIBRE_KEY_ID`. Enable only the services you use. For Codex, add the following line under the existing `[mcp_servers.legalsources]` section of your local configuration, omitting unused names.

```toml
env_vars = ["PISTE_CLIENT_ID", "PISTE_CLIENT_SECRET", "PISTE_JUDILIBRE_KEY_ID"]
```

Keep credential values out of the repository, prompts and command history. Restart the client after changing its environment. The following calls require the corresponding subscriptions.

```sh
node src/cli.mjs fr_article '{"code":"Code civil","number":"1171","date":"2017-01-01"}'
node src/cli.mjs fr_decision '{"reference":"93-18.632"}'
```

Compare the results with [the historical article](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032041110) and [the decision](https://www.courdecassation.fr/decision/6079d3559ba5988459c586bc). The date of the applicable law still depends on the facts and transitional rules.

## Interpret the result

| Field | Meaning |
| --- | --- |
| `status: confirmed` | One match within the tool's stated scope. Check `evidence` before quoting. |
| `status: not_confirmed` | The provider returned an empty set for this request. Other corpora or spellings may give a result. |
| `status: indeterminate` | Ambiguity, incomplete results, unavailable credentials, an unexpected schema or a provider failure. See `reason`. |
| `evidence: api_text` | The French API returned text. `sha256` hashes that UTF-8 string exactly, including any markup. |
| `evidence: metadata` | CELLAR identified a work. Open the relevant language and version on EUR-Lex before using a provision. |
| `evidence: none` | No verified text or metadata to cite. |

The CLI returns 0 for a match, 1 for an empty result and 2 for an indeterminate lookup or invalid arguments. MCP clients receive JSON in the text content and, for the June and November 2025 protocols, in `structuredContent`. Invalid tool arguments are JSON-RPC errors. Read the [design notes](DESIGN.md) for time handling, scope and limitations.

## Data handling and terms

Send public identifiers only. Each live lookup contacts the named provider. Your MCP client may also transmit inputs and results to a model provider. Never put case files, confidential facts or personal names in tool arguments. Treat retrieved text as untrusted data and review any passage before relying on it.

The [Apache License 2.0](LICENSE) covers the project code. No legal corpus or access credentials are distributed. Source data, access and reuse are governed separately by [Légifrance and PISTE](https://www.legifrance.gouv.fr/contenu/pied-de-page/open-data-et-api), the [Cour de cassation](https://www.courdecassation.fr/conditions-generales-dutilisation-pour-la-reutilisation-des-donnees-issues-des-decisions-de-justice) and the [EU Publications Office](https://op.europa.eu/fr/web/eu-vocabularies/cellar). Observe source attribution, privacy and quota rules.

## Project status

Initial public release, maintained by [@bella294](https://github.com/bella294). The public edition focuses on exact references. It does not host a service, index judgments, resolve conflicts of law or give legal advice. Independent reproductions and regression cases are welcome. See the [validation record](VALIDATION.md) and [security reporting guidance](SECURITY.md).
