# Vérifier une référence avec LegalSources MCP

Le serveur s’exécute sur ta machine. Il interroge directement la source officielle choisie. Pour essayer l’outil depuis un terminal avec Node.js 22 ou 24, aucune installation de dépendances n’est nécessaire.

```sh
git clone https://github.com/bella294/legalsources-mcp.git
cd legalsources-mcp
node examples/demo.mjs
node src/cli.mjs eu_act '{"celex":"32024R1689"}'
```

La démonstration utilise des réponses fictives. La dernière commande interroge réellement CELLAR. Si tu obtiens `confirmed` et `metadata`, tu as identifié l’acte. Pour en citer une disposition, ouvre la version pertinente sur EUR-Lex et lis le passage.

## Dans Codex

Depuis la racine du dépôt, lance la commande suivante puis ouvre une nouvelle session.

```sh
codex mcp add legalsources -- node "$PWD/src/server.mjs"
```

Exemple de demande à l’agent.

> Vérifie le CELEX 32024R1689 avec LegalSources. Donne le lien officiel, précise si tu as reçu le texte ou seulement des métadonnées et indique ce qu’il reste à vérifier avant de citer une disposition.

## Pour les sources françaises

Configure tes propres accès [PISTE](https://piste.gouv.fr/) comme indiqué dans le [guide de configuration](README.md#french-code-article-and-decision). Seules les références publiques sont utiles. N’envoie aucune pièce du dossier.

- **Légifrance**. Essaie `fr_article` avec `{"code":"Code civil","number":"1171","date":"2017-01-01"}`. Vérifie la date de début et la date de fin exclue. Il reste à examiner le droit transitoire et la date du contrat.
- **Judilibre**. Essaie `fr_decision` avec `{"reference":"93-18.632"}`. Si plusieurs décisions correspondent, recherche leur identifiant ou leur ECLI avant de retenir un arrêt.

## Avant de citer

1. Vérifie le champ `evidence`. Seul `api_text` indique la récupération du texte par l’API française. Le serveur n’ouvre jamais la page liée.
2. Lis le passage pertinent et contrôle la version, les éventuelles exceptions et le champ d’application.
3. En cas de réponse vide, limite le constat au corpus interrogé. En cas d’incertitude, consulte directement la source ou signale que la vérification n’a pas abouti.

Les [limites techniques](DESIGN.md) et les [essais réalisés](VALIDATION.md) sont documentés séparément.
