# LegalSources MCP

**Check a French or European legal reference before quoting it.** This local stdio server and CLI query official providers. Each result says what was actually retrieved. A match for the GDPR on CELLAR can identify the act. It gives you no words to quote from Article 28.

[Guide en français](GUIDE.fr.md) · [Client examples](#connect-a-client) · [Evidence](#read-the-result) · [Validation](VALIDATION.md) · [Changes](CHANGELOG.md)

| Tool | Public input | Strongest result |
| --- | --- | --- |
| `eu_act` | Exact CELEX | CELLAR work metadata and a link to EUR-Lex |
| `fr_article` | Code name, article number and calendar date | Légifrance API text, version interval and SHA-256 |
| `fr_decision` | Judilibre ID, French ECLI or pourvoi number | Judilibre API text, decision date and SHA-256 |

## Quick start

[LegalSources MCP 0.2.0](https://github.com/bella294/legalsources-mcp/releases/tag/v0.2.0) is available on GitHub. Use Node.js 22 or later. The server has no third-party runtime dependencies. CELLAR requires no API key.

### Run from main

Clone the public repository and run the offline demo and tests. The last command sends one public CELEX to CELLAR.

```sh
git clone https://github.com/bella294/legalsources-mcp.git
cd legalsources-mcp
node examples/demo.mjs           # Offline, invented responses
node --test                      # Offline, no credentials
node src/cli.mjs eu_act '{"celex":"32016R0679"}'  # Live CELLAR request
```

The offline demo prints four cases. The first two use the same article on consecutive days.

```text
Before expiry | confirmed | api_text
On expiry | indeterminate | none | version_unresolved
Empty search | not_confirmed | none | no_match_in_queried_corpus
CELEX only | confirmed | metadata
```

### Run the packaged release

Download the [0.2.0 tarball](https://github.com/bella294/legalsources-mcp/releases/download/v0.2.0/legalsources-mcp-0.2.0.tgz) and [SHA256SUMS](https://github.com/bella294/legalsources-mcp/releases/download/v0.2.0/SHA256SUMS) into the same directory. With npm installed, verify the archive and start the stdio server from that directory.

```sh
shasum -a 256 -c SHA256SUMS &&
npx --offline --yes --package="$PWD/legalsources-mcp-0.2.0.tgz" legalsources-mcp
```

The server waits for JSON-RPC on stdin. Stop it with Ctrl+C. To build a local copy from source, run `npm pack` in the checkout. The GitHub archive works without a public npm package. Version 0.2.0 has not been published to npm or listed in the MCP Registry. The [manifest](server.json) describes the intended distribution.

## Connect a client

### Codex

Run these commands from the checkout, then start a new session.

```sh
codex mcp add legalsources -- node "$PWD/src/server.mjs"
codex mcp get legalsources
```

> Look up CELEX 32016R0679 with LegalSources. Give the official link and evidence level. Did you retrieve Article 28? If you only received metadata, stop before quoting it.

### VS Code and other stdio clients

In `.vscode/mcp.json` set the absolute path to the checkout. For clients that use a top-level `mcpServers` key, copy the `legalsources` entry under that key and omit `type` if required.

```json
{
  "servers": {
    "legalsources": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/legalsources-mcp/src/server.mjs"]
    }
  }
}
```

### SDK examples

[JavaScript](examples/client.mjs) and [Python](examples/client.py) demonstrate discovery and a tool call. Install the optional clients in a development checkout and a virtual environment. The two offline calls expect a structured `missing_credentials` result. The live calls send only a public CELEX.

```sh
npm install --no-save --package-lock=false --ignore-scripts @modelcontextprotocol/sdk@1.32.2
node examples/client.mjs
node examples/client.mjs --live
python3 -m venv .venv
.venv/bin/python -m pip install mcp==1.29.0
.venv/bin/python examples/client.py --offline
.venv/bin/python examples/client.py
```

## French code article and decision

Use your own production [PISTE](https://piste.gouv.fr/) subscriptions. Supply credentials through the server environment. Légifrance requires `PISTE_CLIENT_ID` and `PISTE_CLIENT_SECRET` together. Judilibre requires `PISTE_JUDILIBRE_KEY_ID`. For Codex, add this line under the existing `[mcp_servers.legalsources]` section of your local configuration, omitting unused names.

```toml
env_vars = ["PISTE_CLIENT_ID", "PISTE_CLIENT_SECRET", "PISTE_JUDILIBRE_KEY_ID"]
```

Keep values out of the repository, prompts and command history. Restart the client after changing its environment. With the corresponding subscriptions, try these public references.

```sh
node src/cli.mjs fr_article '{"code":"Code civil","number":"1171","date":"2017-01-01"}'
node src/cli.mjs fr_decision '{"reference":"21-16.940"}'
```

Compare with [the historical article](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032041110/2017-01-01) and [the decision](https://www.courdecassation.fr/decision/649be066a10c4805db86fa9d). The offline suite uses synthetic responses. See the [optional French API checks](VALIDATION.md#optional-french-api-checks) to test your own access.

## Read the result

| `status` | `evidence` | Next step |
| --- | --- | --- |
| `confirmed` | `api_text` | Read the exact French `text`. Check the citation, version, passage and factual context. `sha256` covers the original UTF-8 string including markup. |
| `confirmed` | `metadata` | Check `celex` and `work`. Open the relevant language and version on EUR-Lex before quoting. |
| `not_confirmed` | `none` | Only this complete search was empty. Try another identifier or corpus. |
| `indeterminate` | `none` | Read `reason`. Resolve ambiguity, credentials or provider issues. Respect `retry_after_seconds` when present. |

The CLI exits with 0 for a match, 1 for an empty result and 2 for an indeterminate lookup or invalid arguments. MCP returns JSON in `content[0].text`. Supported revisions from June 2025 onward also advertise `outputSchema` and return equivalent `structuredContent`. See the [design notes](DESIGN.md) for compatibility, time handling and errors.

Each lookup includes `source`, `checked_at`, `linked_page_read: false` and `applicability_assessed: false`. Check transitional rules and applicability independently. [EU provision retrieval](docs/eu-article-0.3.0.md) remains a proposal.

## Data handling and terms

Send public identifiers only. Each live lookup contacts the named provider. Your client may also transmit inputs and results to a model provider. Keep case files, confidential facts and personal names out of tool arguments. Treat retrieved text as untrusted data and escape markup when displaying it.

The [Apache License 2.0](LICENSE) covers the project code. No legal corpus or credentials are distributed. Source data, access and reuse are governed separately by [Légifrance and PISTE](https://www.legifrance.gouv.fr/contenu/pied-de-page/open-data-et-api), the [Cour de cassation](https://www.courdecassation.fr/conditions-generales-dutilisation-pour-la-reutilisation-des-donnees-issues-des-decisions-de-justice) and the [EU Publications Office](https://op.europa.eu/fr/web/eu-vocabularies/cellar). Observe source attribution, privacy and quota rules.

Maintained by [@bella294](https://github.com/bella294). [Contribute a regression case](CONTRIBUTING.md) or [report a security issue](SECURITY.md).
