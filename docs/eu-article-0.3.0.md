# Proposed eu_article for 0.3.0

**Decision for 0.2.0** — Keep `eu_act` metadata-only. Do not advertise `eu_article` until the version, language and complete passage have been verified together.

## What was observed

On 13 December 2026 a read-only [CELLAR SPARQL](https://publications.europa.eu/webapi/rdf/sparql) query returned two distinct French expressions. Both listed `fmx4`, `xhtml` and `pdfa1a` manifestations.

| CELEX | CELLAR expression identifier | Requested document |
| --- | --- | --- |
| [32016R0679](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679) | `3e485e15-11bd-11e6-ba9a-01aa75ed71a1.0009` | Original act |
| [02016R0679-20160504](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:02016R0679-20160504) | `5f2552c2-cc45-11e6-ad7c-01aa75ed71a1.0021` | Dated consolidation |

Reproduce the metadata check with this query.

```sparql
PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
SELECT DISTINCT ?celex ?work ?exp ?format WHERE {
  VALUES ?celex {
    "32016R0679"^^<http://www.w3.org/2001/XMLSchema#string>
    "02016R0679-20160504"^^<http://www.w3.org/2001/XMLSchema#string>
  }
  ?work cdm:resource_legal_id_celex ?celex .
  ?exp cdm:expression_belongs_to_work ?work ;
       cdm:expression_uses_language <http://publications.europa.eu/resource/authority/language/FRA> .
  ?m cdm:manifestation_manifests_expression ?exp ;
     cdm:manifestation_type ?format .
} LIMIT 12
```

This establishes a discovery route through the [Publications Office data model](https://op.europa.eu/en/web/cellar/cellar-data). It does not establish a stable item URL, a complete download or the boundaries of Article 28. No extraction was validated. [EUR-Lex describes consolidated texts](https://eur-lex.europa.eu/collection/eu-law/consleg.html?locale=en) as documentation without independent legal effect.

## Proposed contract

```json
{"celex":"02016R0679-20160504","version":"consolidated","language":"FRA","article":"28"}
```

Require an explicit original or dated consolidated CELEX, consistent `version`, an allowlisted EU language code and one exact article label. Start with whole numbered articles in supported regulations. Reject `latest`, inferred consolidation dates, free text, URLs, recitals, annexes and paragraph requests. Never substitute another language, version or act.

1. Resolve exactly one work, matching language expression, supported manifestation and main document item on official hosts. Verify the consolidation-to-original relationship and date from source metadata. Reject conflicting or incomplete graphs.
2. Start with structured Formex XML. Establish a bounded fetch and parser policy. Disable network entity resolution, external resources and DTD expansion. Reject unsupported encodings, incomplete multi-item documents, error pages and truncated bodies. Validate the downloaded identity, version and language against the graph.
3. Locate one article node in the operative body. Exclude the table of contents, recital references, quoted amendments, annexes and adjacent articles. Include the heading, paragraphs, nested lists, tables and attached notes in document order or return `indeterminate` if fidelity is uncertain. Require a substantive body.
4. Return `confirmed/api_text` only with the common flags, CELEX, base CELEX, version kind and date, language, work, expression, manifestation, item URI, official URL, article label, stable node locator, exact extracted passage, retrieval timestamp and separate SHA-256 values for downloaded bytes and UTF-8 passage. Name and version the extraction rules. Record the role of the document and keep `applicability_assessed: false`.
5. Reserve `not_confirmed/none` for a complete authoritative empty search or an exhaustively inspected supported document with no article. Unavailable language, ambiguity, unsupported structure, mismatch or transport failure yields `indeterminate/none` and a reason. Never return fragments as proof or silently downgrade to a metadata success.

## Acceptance gate

Require reproducible, human-reviewed comparisons against official passages for originals and dated consolidations in French and another language, including an amended article. Include at least two acts, an absent article, a repeated number in an annex, a quoted replacement, nested enumeration, footnotes, a table, wrong language/version, multiple files, malformed XML and truncation. Verify exact boundaries and both hashes, record retrieval details and review reuse terms. Use synthetic fixtures in normal CI and separate opt-in live checks. Any unresolved false confirmation blocks activation.
