# Anno 117 Designer

Planificateur d'îles et de parties entières pour Anno 117 : React + TypeScript + Vite, moteurs
de plan dans `src/optimizer` et `src/commande`, planification d'un monde et import de
sauvegarde dans `src/monde`, données du jeu extraites dans `src/data`.

État, conventions, règles de jeu établies et suite du projet :

@docs/REPRISE.md

Exigences de Rémi, à tenir avant tout gain d'habitants, et le test qui vérifie chacune :

@.claude/exigences.md

À lire au besoin (convention `.claude/` par thème) :
- architecture, modules et flux de données : `.claude/architecture.md` ;
- décisions structurantes et leur raison : `.claude/decisions.md` ;
- conventions du dépôt : `.claude/conventions.md` ;
- repère de chaque fonction exportée : `.claude/functions-index.md` (généré par
  `python tools/gen_functions_index.py`) ;
- feuille de route : `.claude/ROADMAP.md` ;
- mécanique du jeu, règles prouvées et questions ouvertes : `.claude/GAME_MECHANICS.md` ;
- conceptions et plans datés : `docs/superpowers/` ; documents historiques (anciens audits,
  anciens états, détail des chantiers faits) : `docs/archive/`.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
