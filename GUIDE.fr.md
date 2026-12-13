# Vérifier une référence avec LegalSources MCP

Pour citer un passage, commence par regarder `evidence`. Une réponse `confirmed` sur le CELEX du RGPD identifie le document. Elle ne contient aucune phrase de son article 28.

## Essayer la version 0.2.0

Le serveur fonctionne en local avec Node.js 22 ou plus récent. La version 0.2.0 est en revue. Les commandes suivantes utilisent le dépôt public. Aucune clé n’est nécessaire pour CELLAR.

```sh
git clone https://github.com/bella294/legalsources-mcp.git
cd legalsources-mcp
git switch release/0.2.0
node examples/demo.mjs
node src/cli.mjs eu_act '{"celex":"32024R1689"}'
```

La démonstration utilise des réponses fictives. La dernière commande interroge réellement CELLAR. Pour essayer l’archive locale avec npm et npx sans publication, lance ces commandes depuis le dépôt.

```sh
npm pack
npx --offline --yes --package="$PWD/legalsources-mcp-0.2.0.tgz" legalsources-mcp
```

Le serveur attend les messages du client sur l’entrée standard. Tu peux l’arrêter avec Ctrl+C. La commande courte `npx --yes legalsources-mcp@0.2.0` est prévue après validation et publication effective du paquet.

## Dans Codex

Depuis la racine du dépôt, enregistre le serveur puis ouvre une nouvelle session.

```sh
codex mcp add legalsources -- node "$PWD/src/server.mjs"
codex mcp get legalsources
```

> Vérifie le CELEX 32024R1689 avec LegalSources. Donne le lien officiel, précise si tu as reçu le texte ou seulement des métadonnées et indique ce qu’il reste à vérifier avant de citer une disposition.

Pour un autre client, utilise `node` avec le chemin absolu de `src/server.mjs` comme argument. Le [README](README.md#connect-a-client) donne des exemples pour VS Code, Python et JavaScript.

## Pour les sources françaises

Configure tes propres accès [PISTE](https://piste.gouv.fr/) dans l’environnement du serveur. Légifrance utilise `PISTE_CLIENT_ID` et `PISTE_CLIENT_SECRET`. Judilibre utilise `PISTE_JUDILIBRE_KEY_ID`. Dans Codex, transmets uniquement les [noms de variables nécessaires](README.md#french-code-article-and-decision). Garde les valeurs hors des prompts, des fichiers versionnés et de l’historique du terminal.

```sh
node src/cli.mjs fr_article '{"code":"Code civil","number":"1171","date":"2017-01-01"}'
node src/cli.mjs fr_decision '{"reference":"93-18.632"}'
```

- **Article de code** — Vérifie le numéro, l’identifiant et la période. Le premier jour est inclus et le dernier est exclu. Une date ambiguë produit `version_unresolved`. Vérifie séparément le droit transitoire et la date du contrat.
- **Décision** — Si plusieurs décisions correspondent au numéro de pourvoi, précise l’identifiant Judilibre ou l’ECLI. Compare la date de la décision et le passage avec la source officielle.

Ces exemples supposent un abonnement à l’API concernée. Les tests français de cette version utilisent des données fictives.

## Interpréter la réponse

| Résultat | Ce que tu peux en déduire |
| --- | --- |
| `confirmed` et `api_text` | L’API française a fourni le texte. Lis le passage avant de le citer. L’empreinte porte sur la chaîne reçue, balises comprises. |
| `confirmed` et `metadata` | CELLAR a identifié le document. Ouvre la bonne version sur EUR-Lex, dans la langue souhaitée. |
| `not_confirmed` et `none` | La recherche complète est vide dans le corpus interrogé. Cela ne démontre pas l’inexistence de la référence. |
| `indeterminate` et `none` | La vérification n’a pas abouti. Consulte `reason`. En cas de quota, respecte `retry_after_seconds`. |

Le terminal renvoie respectivement le code 0 pour les deux premières lignes, 1 pour la troisième et 2 pour la dernière ou une commande invalide. Le serveur n’ouvre pas la page liée et ne tranche pas l’applicabilité du texte. N’envoie que des références publiques. Les textes reçus peuvent comporter des balises ou des instructions à ignorer.

[Limites techniques](DESIGN.md) · [Essais réalisés](VALIDATION.md) · [Projet de récupération d’un article européen](docs/eu-article-0.3.0.md)
