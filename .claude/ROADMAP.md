# Feuille de route — Anno 117 Designer (mise à jour le 25/12/2026)

État détaillé, mesures et questions en jeu : `docs/REPRISE.md`. Conception du monde :
`docs/superpowers/specs/2026-10-30-planification-globale-design.md`.

## Objectif

Planifier une partie entière : îles principales (maisons et services) et îles de production
(tous les biens, ouvriers compris), flux entre îles, achats d'îles, plan de chaque île à
reconstruire en jeu. Données toujours lues dans le jeu ou dans la sauvegarde du joueur.

## Fait

| Étape | Contenu | Date |
|---|---|---|
| Moteur d'île refondu | « Ma commande » : nomenclature, îlots, production posée ; portées, eau, comptoir | 26–30/10 |
| Île de production | des biens et leur débit, productivité additive, fertilités et emplacements | 30/10 |
| Monde 1 | onglet Monde, configurations, assistant (îles, fertilités, propriété) | 30/10 |
| Monde 2–3 | îles principales, répartition sur les îles de production, pose, flux, bilan | 30/10 |
| Monde 4 | suggestions d'achat, recalcul incrémental | 30/10 |
| Pose côtière | quai à terre, partie dans l'eau, reste libre (marais salants, coques) | 04/11 |
| Argent des îles de production | impôts des ouvriers moins entretien, dans le bilan du monde | 04/11 |
| Import de sauvegarde | îles, fertilités, propriétaires, rotation, position ; partie à plusieurs | 04/11 |
| Emplacements inactifs | `MineSlotActivation` : emplacements non activés retirés du calcul | 05/11 |
| Réglages de la partie | consommation ×1 / 1,25 / 1,5 / 1,75, entretien ×1 / 1,22 / 1,4 ; dans le monde le 05/11, dans les trois outils d'une île le 22/12 | 05/11–22/12 |
| Devis de terre et de côte | aire libre et champs dans l'emprise, côte comptée en bâtiments, mesurés contre la pose | 11/11 |
| Produire le maximum | débit le plus haut que l'île tient en entier | 12/11 |
| Ville en carrés | services posés d'abord, par défaut dans « Ma commande » ; quartiers d'ouvriers du monde | 22/12 |
| Règle de palier | un seuil est celui pour quitter le palier | 22/12 |
| Taxe foncière, ouvriers du comptoir | lus dans la sauvegarde, comptés dans le monde | 22/12 |
| Luxe des ouvriers | un bien qui manque n'est plus compté pour eux si leur palier tient sans lui ; le résultat le dit | 22/12 |
| Navires et étapes | navires et durée par liaison, ordre de construction par palier ; modules et coûts le 23/12 | 22–23/12 |
| Dieu conseillé, bâtiments voulus | connaissance et prestige affichés et proposés comme objectifs | 22/12 |
| Recherche et règle de l'eau | 41 technologies, pose en mer, irrigation ; seule la citerne se relie à l'aqueduc | 22/12 |
| Charbon et effets de voisinage | comptés dans les devis, les îles de production et le monde | 23/12 |
| Onglet Formes | formes compactes d'une chaîne ou d'un groupe de maisons, sans île | 23/12 |
| Enclos, chanvre, rivières | vraie taille des champs, abords des emplacements réservés, troisième choix de services pour une île principale | 23/12 |
| Cartes et place perdue | cases de côte coupées, blocs de maisons sans cour, champs le long des côtes | 23/12 |
| Interface « Ardoise » | système graphique, éditeur, résultat du monde en onglets ; infobulles le 24/12 | 23–24/12 |
| Temps de calcul | mêmes plans en 3 à 18 fois moins de temps sur medium_01 | 24/12 |

## À faire, par intérêt

Numéros et ordre inchangés ; un point barré est fait.

1. ~~**Estimation de terre** des fermes et bâtiments à aire libre dans la répartition~~ (fait le 11/11).
2. ~~**Ouvriers de luxe** visibles dans le résultat du monde~~ (fait le 22/12, avertissement du résultat).
3. ~~**Navires**~~ (fait le 22/12) : temps de trajet (positions de la sauvegarde), nombre de navires par flux.
   Reste : les routes à plus de deux escales.
4. ~~**Plan de développement par étapes**~~ (fait le 22/12, coûts et consommation le 23/12).
5. ~~**Main-d'œuvre des îles principales** au réglage d'entretien~~ (fait le 22/12).
6. ~~**Réglages de la partie dans les outils d'une île**~~ (fait le 22/12 : « Ma commande », « Remplir l'île »,
   « Île de production »).
7. ~~**Impôts** de la partie~~ (fait le 22/12 : c'est une taxe foncière par île, comptée dans le bilan du monde).
8. **Minimap** : reconnaissance des îles sur une capture (mise de côté).
9. ~~**Noms des villes** à l'import~~ (fait le 23/12).
10. Moteur d'île, reportés :
    - service sans accès au comptoir : exclu du pourcentage de couverture et signalé, mais encore compté dans les
      maisons au palier et les habitants de « Remplir l'île » (un cas sur 110 plans, 23/12) ;
    - plan diagonal non posable dans l'éditeur (aperçu seulement) ;
    - trame mêlée en pause.
11. Dépôt : ~~requête de `ui/IslandPlanner.tsx`~~ (sortie dans `ui/requete-remplir.ts` et testée le 23/12 ; le
    composant lui-même n'a pas de test) ; dépendances en retard d'une à trois majeures au 25/12 (React 18 → 19,
    Zustand 4 → 5, ESLint 9 → 10, TypeScript 5 → 7, Vite 5 → 8, Vitest 2 → 5).

- **Formats de pose** : fait le 23/12/2026 en outil à part, onglet Formes (`src/formes/`). Les îles de production en
  reprennent déjà la pose des champs (`formes/champs.ts`). Suites possibles, non demandées : se servir des formes
  entières dans les moteurs de plan (à juger sur le panneau) ; poser une forme dans l'éditeur.
- **Enclos et champ de chanvre dans les plans** : fait le 23/12/2026.

## Limites connues, non classées

- Hippodrome voulu sur small_06, « tous les services » : l'Amphithéâtre reste sans eau (24/12).
- Production saisie à la main dans « Ma commande » : ses charbonnières ne sont pas ajoutées (23/12).
- Modules des navires : leur effet sur la vitesse n'est pas compté.
- Recherche : ouvriers fournis par les villas, vitesse de chargement et bâtiments débloqués non comptés.

## Questions en jeu

Ouvertes : sens de la rotation importée ; source d'aqueduc sur un emplacement inactif ; zone libre d'un bâtiment
côtier (terre et eau ?) ; effet d'un manque de main-d'œuvre.

Tranchées : impôts (taxe foncière par île, 22/12) ; consommation par maison, pas par habitant (22/12) ; un aqueduc
ne se relie pas par un coin (23/12).

---

# Historique — feuille de route du 21/06/2026

> Conservée pour mémoire : décrit l'état et les phases de juin 2026, en grande partie
> dépassées par la refonte du moteur d'île (octobre 2026). Q1, plus bas, est tranchée depuis le
> 22/12/2026 : la consommation se compte par maison.


## ÉTAT D'EXÉCUTION (2026-06-21, branche feature/operational-polish)
Phases attaquées dans l'ordre. **124 tests verts, tsc clean, lint 0, build green.**
- **Phase 0 ✅** — makeBuildingDef spread, ESLint+CI lint, `tsc --noEmit`, chunk-limit,
  worker-guard, .editorconfig, garde river-grid + GAME path + overrides périmés.
- **Phase 1 ✅** — tests geometry/score(+B7)/economy/boundary + fork euclidien/rue ;
  packPlan snapshot ; prodPlan & quality déterministes (seed/maxIters).
- **Phase 2 ✅** — `<Modal>` partagé (+Escape/aria, 5 panels), erreurs inline,
  bannière « aucun plan » + garde Placer, export PNG pleine île.
- **Phase 3 ✅** — gate eau par-bâtiment, I3 coût d'import, I4 productivité FreeArea.
- **Phase 4 §2-B ✅** — `streetGrid.ts` extrait (task #10), **prouvé byte-identique**
  (FP_HASH avant=après). **§2-D slice sûre ✅** (test vérité-terrain de l'oracle).
  **§2-E ✅** — `placeHouses`/`pruneRoads` extraits + en-têtes de phase, **byte-identique**.
- **Phase 6 ✅ (scaffolds)** — Q1 opt `consumptionUnit` (flip prêt), B6 marqueur derate.

**Reportés (motivé) :**
- **§2-D unification BFS complète** — *non fait volontairement* : unifier l'oracle et le
  BFS moteur rendrait l'oracle NON-indépendant (préoccupation du critic) ; le test
  vérité-terrain est la meilleure correction → fait.
- **Phase 5** — calibration MAX_RUN/CLIMB_MARGIN = EN JEU (protocole livré) ; découplage
  double-pente = gaté sur la calibration ; BFS jump-edges = clarté seule (L, med risk),
  reporté (cohérent avec le ratio risque/valeur appliqué partout).
- **B6 derate** — gaté sur la réponse en jeu (3 branches pré-spécifiées plus bas).

---


Issu d'une investigation multi-agents vérifiée contre le code **actuel** (post-simplification +
correctifs B1-B8 / I1-I8). 30 items réels, 0 déjà fait par erreur. Séquencé en 7 phases respectant
les dépendances. Effort S/M/L/XL · Risque low/med/high. Voir [AUDIT-2026-06-21.md](../docs/archive/AUDIT-2026-06-21.md).

Rien de tout ceci n'est **bloquant** : l'app marche (1 optimiseur, 93 tests verts). C'est de la
qualité, de la justesse de modèle, et de la dette.

---

## PHASE 0 — Garde-fous & hygiène (indépendants, parallélisables, à poser en 1er pour durcir la CI)

| id | quoi | effort | risque |
|---|---|---|---|
| `makebuildingdef-drops-fields` | **BUG** : `makeBuildingDef` (factories.ts:42-63) ne recopie pas `transporterRange`/`template`/`freeArea`/`unique` → perte silencieuse pour tout def créé par code/test. Fix 1 ligne (`{...defaults, ...partial}`). | S | low |
| `eslint-flat-config` | Aucun ESLint. Ajouter eslint 9 flat + typescript-eslint + react-hooks (la directive `eslint-disable` à GridCanvas.tsx:67 n'est honorée par personne). Bruit attendu faible (0 `as any`, 0 `console.*`). | M | low |
| `chunk-size-raise-limit` | Warning build sur le chunk index (179 KB gz) = faux positif. `build.chunkSizeWarningLimit:700` ; PAS de manualChunks (rien d'autre à splitter, heightmaps déjà lazy). | S | low |
| `build-drop-tsc-b` | `build: "tsc -b"` est un reliquat (pas de project refs) → remplacer par `tsc --noEmit` ; supprime `tsconfig.tsbuildinfo`. CI typecheck 2× actuellement. | S | low |
| `worker-es-format-guard` | `worker.format:'es'` (vite.config:8) est porteur (import dynamique heightmaps) mais aucun test. Test d'assertion de config (échoue si repassé en iife). | S | low |
| `pipeline-game-path-guard` | 4 scripts python hardcodent `GAME = F:\...` → `os.environ.get('ANNO_GAME_DIR', ...)` + assert. | S | low |
| `pipeline-guid-overrides-guard` | `SERVICE_BUILDING_OVERRIDES` (build_economy.py:43) = 4 GUID en dur sans validation → warn stderr si périmé après patch jeu. | S | low |
| `build-terrain-river-grid-mismatch-guard` | **BUG silencieux** : `grid_bits` (build_terrain.py:89-91) renvoie un masque rivière **désaligné** si dims ≠ île (les heights, elles, renvoient None). → marque les mauvaises cases inconstructibles. Fix = `return None` symétrique. | S | low |
| _(oubli critic)_ prettier + `.editorconfig` | Aucun formateur → un reformat futur exploserait les diffs vs golden snapshots. Optionnel, 1 décision. | S | low |

## PHASE 1 — Dette de tests sur les primitives (aucune dép ; sécurise tous les refactos suivants)

| id | quoi | effort | risque |
|---|---|---|---|
| `test-geometry-direct` | **0 test direct** sur `engine/geometry.ts` (footprint/rotation/inBounds/isBuildable). Bug de transposition w/h = panne silencieuse la + grave. | S | low |
| `test-score-direct` | **0 test direct** sur `optimizer/score.ts` (la fonction objectif entière). Un signe de poids inversé passe tous les tests. Garde aussi B7 (exclusion fournisseurs). | M | low |
| `test-economy-units` | `chainFertilities` (récursif, gate la faisabilité d'île) + fallbacks `pickProducer` non testés directement. | M | low |
| `test-data-boundary-typed` | ~10 casts `as unknown as` (seed.ts:13, **economy.ts:72**, **terrain.ts:19** = prod runtime, pas que tests). Option (b) = `boundary.test.ts` structurel (sans dép zod). | M | med |
| _(oubli critic)_ test couverture euclidien/rue | Le fork `useStreet` (rules.ts:279) = sémantique cœur de couverture, jamais testé en direct. | S | low |
| `tighten-quality-anneal-tests` | quality.test.ts a des bandes de tolérance RNG (`*0.9`, `-2`) → seed+maxIters (I1 dispo) pour assertions exactes. | S | low |
| `tighten-prodplan-threshold` | Seuil `>=0.85` dépend de la vitesse machine : `prodPlan` ne passe PAS seed/maxIters à anneal. Les threader → reproductible. | M | med |
| `packplan-position-snapshot` | **GATE du refacto moteur** : packPlan n'a PAS de snapshot exact (planLattice oui). Vérifier d'abord que packPlan est déterministe (sinon = bug à corriger avant). | S→M | low |

## PHASE 2 — Polish UI (indépendant du moteur)

| id | quoi | effort | risque |
|---|---|---|---|
| `shared-modal` (+ a11y fusionné) | Le scaffold modale (backdrop+stopPropagation) est dupliqué dans **5 panels**. Extraire `<Modal>` **avec** Escape-to-close + `role=dialog`/aria + focus dès le départ (1 seul passage). _ATTR_FR n'est PLUS dupliqué (résolu par la simplif)._ | M | low |
| `error-surfacing-inline` | 2 `alert()` bruts (IslandPlanner:87, TopBar:42) → message inline stylé. Garder les `confirm()` destructifs. | S | low |
| `planner-explains-empty-result` | Un plan à 0 maison s'affiche « 0 habitants » avec « Placer » actif. Bannière « Aucun plan — <raison> » + désactiver Placer. Données déjà calculées (`feasible`/`gaps`). | M | low |
| `png-full-island-export` | **I7** : export PNG = viewport visible seulement (crop). Rendu off-screen pleine île via `drawScene` (déjà pur). | M | med |

## PHASE 3 — Justesse économie/eau (sans le refacto moteur ; parallèle à Phase 2)

| id | quoi | effort | risque |
|---|---|---|---|
| `water-partial-connection-optimism` | **BUG** : gate eau **par-def** (islandPlan:163-166) = un service est « vivant » si ≥1 copie raccordée. 30/50 Bains raccordés → maisons servies par les 20 morts comptées au tier. Gate **par-bâtiment** (set `inactiveBuildings` → analyzeCoverage). | M | med |
| `i3-import-cost` | **I3** : un bien brut sans producteur (ou fertilité absente) est traité **gratuit** (solve.ts:209) → `exportNet` surestimé. Comptabiliser `imports` + `importCost = Σ perMin×prix`, soustraire de `exportNet`. | M | med |
| `i4-freearea-gradient` | **I4** : FreeAreaProductivity binaire (réserve ou échec). Aire obtenue < requise → soit + de bâtiments, soit gap quantifié `~X% productivité`. | M | med |

## PHASE 4 — Consolidation moteur (strictement ordonnée, gatée par les snapshots Phase 1)

| id | quoi | effort | risque |
|---|---|---|---|
| `streetgrid-shared-module` | **task #10** : ~190 lignes quasi-identiques entre planLattice/packPlan (`connectRing` octet-pour-octet, `bfsType`, `orthoRoadCells`…). Extraire `streetGrid.ts` ; 2 seules divergences (`bldAdj` guard, `waterGate`) → hooks optionnels. Dépend de `packplan-position-snapshot`. | L | med |
| `unified-street-reach` | **§2-D** : 3 BFS distance-rue (rules.ts oracle string-keyé + 2 moteurs). Une seule `computeStreetReach` → l'oracle redevient un check indépendant (élimine « les tests sont d'accord avec le bug »). Test de caractérisation **+ le fork euclidien/rue**. Dépend de streetgrid. | L | **high** |
| `planlattice-phase-split` | **§2-E** : découper la fonction de 587 lignes en phases (`layComb`/`placeServices`/`densify`/`routeWater`/`placeHouses`/`pruneRoads`). 6 hazards d'ordre implicite à préserver (le golden snapshot les attrape). Dépend de streetgrid. | L | med |

## PHASE 5 — Simplifs eau (gatées par calibration en jeu)

| id | quoi | effort | risque |
|---|---|---|---|
| `water-ingame-calibrate-maxrun-climbmargin` | **IN-GAME** : `MAX_RUN=140` et `CLIMB_MARGIN_Q=2` = devinettes (le modèle B1 est correct, les scalaires non). Mesurer en jeu (conduite plate = MAX_RUN ; montée = MARGIN). **Bloque les 2 suivants.** | M | low |
| `water-collapse-dual-slope-model` | **Q2** : longueur (MAX_RUN) ET hauteur s'empilent quand les heights existent → sous-estime la portée. Découpler (longueur = décroissance pure, hauteur = pente). Dépend de la calibration. | M | med |
| `water-bfs-collapse-road-crossings-to-jump-edges` | Le state `cell×direction` (×4) n'existe que pour les croisements droits. Pré-calculer des arêtes « saut » → BFS sur graphe de cases simple. Clarté surtout. Mieux après streetgrid. | L | med |

## PHASE 6 — Mécaniques économie gatées en jeu (pré-scopées, livrables le jour du test)

| id | quoi | effort | risque |
|---|---|---|---|
| `q1-consumption-unit` | **IN-GAME #4** : conso par MAISON (solve.ts:196) vs par HABITANT. Si par habitant → **tous les comptes** faux d'un facteur capacité. Per-house = S (juste un test) ; per-resident = M (cascade marketValue/workforce/entrepôts). | S→M | **high** |
| `b6-workforce-productivity-mode` | **IN-GAME** : main-d'œuvre manquante = prod proportionnelle ? Le solveur fait monter la pop (solve.ts:251). 3 branches pré-écrites (proportionnel / seuil 10% / confirme l'actuel). Livrer après i3. | M | med |

---

## En jeu d'abord (débloque Phase 5 + 6) — protocoles dans AUDIT §« À VALIDER EN JEU »
1. **Q1** conso maison vs habitant (le + structurant).
2. **B6** main-d'œuvre manquante → prod proportionnelle ?
3. **MAX_RUN** (conduite plate) + **CLIMB_MARGIN_Q** (montée) — calibration eau.

## Ordre conseillé
Phase 0 + 1 (durcir avant de toucher au moteur) → 2 & 3 en parallèle → 4 (moteur, gros morceau) →
5 & 6 quand les tests en jeu sont faits. Les phases 0-3 sont du gain net sans risque sur le moteur
qui marche ; la phase 4 est le seul gros refacto (à faire derrière les golden snapshots).
