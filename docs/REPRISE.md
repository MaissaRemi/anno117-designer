# Reprise du projet — état au 22/12/2026

Point d'entrée d'une nouvelle session. Le travail se fait sur la branche **`dev`** ; `main` l'a
reçue le 23/12/2026 (avance rapide, en local). Rien ne se pousse sans l'accord de Rémi.

Plan du document : les objectifs, comment l'outil fonctionne, ce qui a été fait (en résumé, le
détail est archivé), ce qui reste à faire, les questions à trancher en jeu, les pièges.

## Les objectifs du projet

1. **Planifier une partie entière d'Anno 117** — c'est l'objectif de Rémi. Toutes les îles d'une
   partie, des deux provinces (Latium et Albion) : des îles PRINCIPALES qui ne portent que des
   maisons et tous leurs services (objectif au choix : le plus de gains, d'habitants ou de
   maisons), et des îles de PRODUCTION qui fabriquent, ouvriers compris, tout ce que les
   principales consomment. L'outil répartit la production, chiffre les flux entre îles, dit ce
   qui manque et quelles îles acheter, et donne le plan de chaque île à reconstruire en jeu.
2. **Planifier une île** — trois moyens, dans l'onglet Planifier : « Ma commande » (le joueur
   dit ce qu'il veut, le moteur dresse la nomenclature et dispose l'île), « Remplir l'île » (le
   plus d'habitants d'un palier) et « Île de production » (des biens et leur débit, ou le
   maximum que l'île tient).
3. **Rester fidèle au jeu** — aucune valeur tapée à la main : bâtiments, économie, îles,
   terrain, sauvegardes sont lus dans les fichiers du jeu. Toute règle de jeu se vérifie dans les
   fichiers ou se teste en jeu par Rémi.

## Comment l'outil fonctionne

```
fichiers du jeu (.rda) ──tools/*.py──▶ src/data/*.generated.json (versionnés)
                                              │
sauvegarde .a8s ──src/monde/sauvegarde──▶ configuration d'un monde (IndexedDB)
                                              │
            src/economy (solveur à point fixe : population → besoins → production → main-d'œuvre)
                                              │
  src/commande (nomenclature, quartiers en îlots, production posée) ◀── île de production
  src/optimizer (remplir l'île : trame de rues, services, eau, emplacements, comptoir)
                                              │
            src/monde (calcul d'un monde : îles principales, répartition, pose, flux, achats)
                                              │
            src/ui (React) · src/render (Canvas) · Web Workers pour chaque moteur
```

- **Données** (`src/data`) : catalogue des bâtiments (emprises, portées, côtiers avec quai et
  partie dans l'eau), économie (paliers, besoins, chaînes, main-d'œuvre, dieux), 55 îles (masque,
  terre constructible, eau côtière, relief, rivières, hauteurs, emplacements avec leur
  `ObjectId`). Régénérées par `tools/build_*.py`, `tools/extraire_quais.py`,
  `tools/extraire_ids_emplacements.py`.
- **Règles** (`src/engine`) : fonctions pures sans React — géométrie, terrain, raccordement,
  réseau routier en graphe. Les moteurs et l'éditeur partagent les mêmes règles.
- **Moteurs d'île** : `src/commande` (« Ma commande » et « Île de production », `planifierCommande`)
  et `src/optimizer` (« Remplir l'île », `planIslandImport`). Ils tournent en cases entières
  (`downscaleGrid`), le résultat est reprojeté en demi-cases pour l'éditeur.
- **Monde** (`src/monde`) : `configuration.ts` (modèle, réglages de la partie), `calcul.ts`
  (orchestration, recalcul incrémental par empreinte), `repartition.ts` (devis à moins d'1 ms,
  budgets terre / côte / emplacements, suggestions d'achat), `sauvegarde/` (lecteur RDA, FileDB,
  partie), `stockage.ts` (IndexedDB).
- **Interface** (`src/ui`) : Éditeur, Planifier (trois modes), Monde (configurations,
  assistant, import, calcul, résultat avec flux, déficits, bilan et achats).

## Remettre le projet en route

```
git clone https://github.com/MaissaRemi/anno117-designer.git
cd anno117-designer
git switch dev
pnpm install
pnpm dev          # application sur http://localhost:5173
pnpm test         # ~555 tests, 4 à 6 min ; pnpm test:fast écarte les balayages lourds
```

Machine actuelle : Windows, projet dans `C:\Users\rem34\Projects\anno117-designer`, jeu dans
`C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\games\Anno 117 - Pax Romana\maindata`
(patch 210). Les données extraites (`src/data/*.generated.json`, patch 200) sont versionnées :
l'application et les tests n'ont besoin de rien d'autre. `tools/rda_extract.py` lit les
archives `.rda` du jeu (`list`, `get`, `dump`) pour aller vérifier une règle dans les fichiers ;
`tools/filedb.py` lit le format FileDB (îles, sauvegardes). Sauvegardes de Rémi :
`Documents/Anno 117 - Pax Romana/accounts/<compte>/<profil>/*.a8s`.

Outils installés pour Claude Code (10/11/2026, portée utilisateur) : **Graphify** 0.9.105
(`pip install graphifyy` + `graphify install` ; `/graphify .` construit le graphe de
connaissances du dépôt dans `graphify-out/`) et **Ponytail** 5.3.3 (plugin
`ponytail@ponytail`, place de marché `DietrichGebert/ponytail` : écrire moins de code ; commandes
`/ponytail`, `/ponytail-review`, `/ponytail-audit`…). Actifs à la session suivante.

## Analyser le projet (pour un nouveau modèle)

Dans l'ordre, du plus court au plus détaillé :
1. ce document (objectifs, état, suite) ;
2. `.claude/architecture.md` : modules, flux de données, workers, tests, outils, code en sommeil ;
3. `.claude/decisions.md` (pourquoi) et `.claude/conventions.md` (comment écrire ici) ;
4. `.claude/functions-index.md` : chaque export avec sa ligne et sa centralité (régénérer par
   `python tools/gen_functions_index.py`) ;
5. `.claude/GAME_MECHANICS.md` : règles du jeu prouvées ([FICHIERS], [IN-GAME]) et ouvertes ;
6. le **graphe Graphify** (`graphify-out/`, non versionné, à reconstruire sur une autre
   machine par `/graphify .` dans Claude Code, ~5 min et ~0,8 M de jetons pour les documents) :
   `graphify-out/GRAPH_REPORT.md` (nœuds centraux, communautés, liens surprenants),
   `graphify query "question"`, `graphify explain "Symbole"`, `graphify path "A" "B"`,
   `graphify-out/wiki/` (un article par communauté). Pour que le code se mette à jour seul après
   chaque commit (analyse AST gratuite), lancer une fois `graphify hook install` ;
   `graphify claude install` ajoute au `CLAUDE.md` du projet la consigne de consulter le graphe
   (tous deux à lancer par Rémi : le mode automatique refuse ces réglages persistants). Un
   document modifié demande `/graphify . --update`. `.graphifyignore` écarte l'index généré et les copies de travail.
   Angle mort connu : un catalogue passé en paramètre aux moteurs ne crée pas de lien d'analyse ;
   `.claude/architecture.md` pose ces liens. Les nœuds de données se désignent par leur
   identifiant (`src_data_catalog_generated`), pas par le nom du fichier.

## Conventions du dépôt

- Échanges avec Rémi en français. Le dépôt est **en français** : commentaires, documentation,
  messages de commit (sans accents dans les commits). Garder cette cohérence.
- Ne jamais pousser sans l'accord de Rémi. Les commits sont libres.
- Toute règle de jeu se vérifie dans les fichiers du jeu, ou se demande à Rémi qui la teste en
  jeu — jamais d'extrapolation présentée comme un fait.
- Raisonner à l'échelle de l'île et de l'objectif choisi (habitants, maisons…), pas chipoter
  sur quelques cases perdues localement.
- PowerShell 5.1 : `R` est un alias réservé ; un message de commit avec guillemets passe par
  `git commit -F fichier`.

## Ce qui a été fait

En résumé. Le détail de chaque chantier (mesures, causes, règles de la diagonale vérifiées en
jeu, format de la sauvegarde) est dans `docs/archive/REPRISE-detail-2026-11-11.md`.

- **Moteur d'une île** (26–30/10) : « Ma commande » (nomenclature, îlots, production posée),
  portée selon le type de route, géométrie des îles lue dans le jeu, emplacements de montagne,
  ponts, côtiers à cheval sur l'eau, dieux tutélaires, eau des Patriciens, prix du bilan, plans
  au choix (`optimizer/plansAuChoix.ts`). Trame diagonale expérimentale
  (`optimizer/cadreDiagonal.ts`) : ne gagne nettement que sur small_07.
- **Trame mêlée : EN PAUSE** (gain du même ordre que le bruit entre deux plans droits). Restent
  utilisables : le réseau routier en graphe (`engine/reseauRoutier.ts`), le golden de la trame
  droite (`pnpm vitest run src/optimizer/trameDroite.golden.test.ts`, `GOLDEN=1` pour les 15
  cas, `-u` pour recapturer un changement VOULU), les liaisons diagonales (option
  `liaisonsDiagonales`, désactivée). La portée est une LONGUEUR de trajet : une case de route
  diagonale coûte environ 1,4 pas.
- **Raccordement au comptoir** (`optimizer/kontor.ts`, `planLattice.ts`) : une maison rasée
  coûte plus qu'un détour, la réparation repasse sur ses échecs et raccorde aussi le bâtiment,
  les poches murées restent vides. Latium : 31 → 1 service sans accès au comptoir.
- **Île de production** (30/10) : mode de Planifier ; objectif dans la commande, productivité
  (dieu + saisie, ADDITIONNÉES), « sur l'île, sinon importé » avec la raison. L'onglet
  Production hors île et l'optimiseur à recuit sont retirés.
- **Monde, étapes 1 à 4** (30/10–04/11) : onglet Monde, configurations dans IndexedDB,
  assistant, calcul (îles principales, répartition sous trois budgets terre / côte /
  emplacements, pose, rattrapage, flux, déficits, bilan), suggestions d'achat, recalcul
  incrémental par empreinte, argent des îles de production, pose côtière en trois zones (quai,
  eau, reste de l'emprise). Limites connues : estimation de terre optimiste pour les fermes et
  les bâtiments à aire libre ; les ouvriers de haut palier consomment des biens de luxe.
- **Import d'une sauvegarde `.a8s`** (04–05/11, `monde/sauvegarde/`) : îles, fertilités,
  propriétaires, rotation, position ; emplacements inactifs retirés du calcul ; réglages de la
  partie (consommation, entretien). LES DONNÉES EXTRAITES SONT AU CRAN FAIBLE : le calcul du monde
  et, depuis le 22/12, l'onglet Planifier appliquent les réglages. Impôts (`SetupTaxes`) non appliqués.

### Audit et qualité des plans (10–11/11/2026)

Audit complet : `docs/AUDIT-2026-11-10.md` (mesures, causes, plan en cinq étapes). Constat
central : la suite vérifiait qu'un plan est valide, jamais qu'il est bon, et les consignes de
Rémi n'étaient écrites nulle part.

- **Étape 0** : `.claude/exigences.md` (importé par `CLAUDE.md`), mesure `regroupement`
  (`optimizer/planQuality.ts`), panneau `optimizer/qualite.panneau.test.ts` (seuils en cliquet).
- **Étapes 1 et 2, « Ma commande »** (`commande/ilots.ts`) : îlots partiels le long des côtes
  (en dernier recours), un seul réseau de routes, petits services collés à la colonne de route,
  gain minimal d'une copie de plus (`PART_GAIN`), recouvrement une fois la ville faite, et trois
  façons de poser essayées dans l'ordre (`disposerQuartiers`). medium_01, 450 Patriciens,
  pavée : 333 → 450 logés, 61 → 46 services, 61 → 7 % de services en pâté.
- **Étape 1, « Remplir l'île »** (`optimizer/planLattice.ts`) : une grappe de petits services
  par tranche de portée (`TRANCHE` = 1,25, choisi par Rémi) et jamais deux copies d'un même
  service côte à côte. Services en pâté, pavée : 75–83 % → 40–65 %, autant de maisons au palier
  au total de quatre îles (mais 563 → 516 sur medium_01). En terre : 86 → 56 % sur sept îles,
  −3 % d'habitants. Le plan diagonal n'est plus proposé sur small_05 (dominé) ; il l'est sur
  small_07.
- **Étape 3, île de production** (`commande/production.ts`, `prodlayout`) : lots coupés en
  demi-chaînes et traités par niveau de taille, pose dans la forme de la terre libre, aire
  libre des bûcherons et ruchers dans le plan et limitée à l'aire exigée, champs dessinés dans
  l'aperçu. Part de l'objectif posée : medium_01 71 → 83 %, small_06 40 → 100 %, large_03
  64 → 100 %.
- **Étape 4, monde** (`monde/calcul.ts`, `monde/repartition.ts`, `ui/MondeView.tsx`) : bouton
  « Conseiller l'île principale » (`conseillerPrincipales` : chaque île à moi planifiée seule,
  classée selon l'objectif) ; rattrapage sur le monde tel qu'il est posé, trois tours, île
  écartée bien par bien ; version des moteurs dans les empreintes (`VERSION_CALCUL`, à
  augmenter quand un moteur change ce qu'il pose) ; résultat enregistré dans la configuration à
  jour. Monde d'essai, hauteurs comprises : demande de la ville servie 64 → 66 % (il est saturé).
- **Étape 5, entretien** (11/11) : documents historiques dans `docs/archive/`, ce document
  ramené à l'état et à la suite, `persist/blueprints.ts` et le worktree d'agent supprimés, un
  seul type `DefLookup`, `main` aligné sur `dev` en local.
- **Devis d'une île de production** (11/11 ; `monde/repartition.ts`, `monde/calcul.ts`,
  `commande/nomenclature.ts`, `optimizer/slotPlan.ts`) : mesuré bien par bien, ce que la
  répartition promet à une île contre ce que la pose tient (deux îles, hauteurs). L'aire libre
  des bûcherons et ruchers entre dans l'emprise (la terre réelle valait 3 à 9 fois le devis) ;
  la côte se compte en bâtiments que la carte accueille (`capaciteCote`, tenue à 75 %) et non
  plus en pourcentage par province ; côte et emplacements en bâtiments entiers ; le raccord
  d'une mine franchit une rivière (large_03 : 4 → 9 mines posées sur 9). Monde d'essai : demande
  de la ville servie 66 → 73 %, affecté posé 79 → 86 %, déficits 89 → 74 u/min.
- **Produire le maximum** (12/11 ; `commande/maximum.ts`, case de « Île de production ») : les
  débits saisis deviennent des proportions, et le moteur cherche en POSANT (huit poses au plus)
  le plus grand multiple que l'île tient en entier ; un bien borné par les emplacements
  plafonne l'île, et le plan dit pourquoi. medium_01 : 33,7 pains et 22,5 tuniques par minute
  tenus (28 pains sur 40 demandés avant). Une à deux minutes sur une grande île.
- **Main-d'œuvre sur ce qui est posé** (12/11 ; `mainOeuvrePosee`, `commande/planifier.ts`) :
  ce que réclament les bâtiments posés contre ce qu'offrent les maisons posées, en manque du
  plan (ou en avertissement si le joueur a choisi « signaler »). Mesuré sur six cas : devis et
  pose s'accordent quand tout est posé ; dans les données, seuls les bâtiments de production
  réclament de la main-d'œuvre, aucun service. **L'audit du 10/11 est clos.**

### Campagne d'amélioration des plans (12/11/2026)

Trois chantiers délégués à des agents, chacun mesuré avant d'agir, puis vérifié au panneau et
à la suite complète (561 tests). Leviers essayés sans gain : fin de
`docs/archive/PLAN-optimisation-arbitrage.md`.

- **« Remplir l'île »** (`optimizer/islandPlan.ts`, `planLattice.ts`) : la recette gagnante est
  rejouée sous quatre calages de la trame (décalage (3, 1), avec ou sans service aligné sur une
  ligne ; services hors grappe CALÉS contre une ligne et une épine, sans anneau de route). Un
  calage n'est gardé que s'il bat le plan sans recul des maisons au palier, des pâtés ni de
  l'espacement. Pavée : medium_01 516 → 536 au palier (65 → 41 % en pâté), small_06 226 → 253,
  celtic_large_07 1 013 → 1 080 (40 → 29 %, espacement 0,42 → 0,63), large_03 60 827 → 65 748
  habitants. Temps : +35 à 45 %. Mesuré au passage : aucune copie de service en trop ; routes
  23 à 25 % de la terre, dont 6 à 8 % d'anneaux de services ; terre vide 12 à 14 %, en bandes
  trop étroites pour une maison.
- **Île de production** (`prodlayout/fields.ts`, `commande/production.ts`, `maximum.ts`,
  `ilots.ts`) : les champs étaient posés EN MORCEAUX (18 fermes sur 19), ce que le jeu interdit
  (`GAME_MECHANICS.md` §5) ; ils poussent maintenant d'un seul tenant. Bâtiments restants posés
  un à un ; côtiers et exploitations posés AVANT les lots, dont les champs muraient la côte et
  les emplacements ; une maison de plus quand une maison d'ouvriers est sous sa capacité ; pose
  3 à 4 fois plus rapide. Débit maximal, pains par minute : small_06 15,0 → 19,0, medium_01
  33,7 → 43,9, large_03 84,1 → 104,3, celtic_large_02 49,3 → 61,0. Référence du lot
  « pain ×2 » : 529 → 600 cases, confirmé par Rémi (l'ancienne reposait sur des champs en
  morceaux).
- **Monde** (`monde/repartition.ts`) : la terre comptée à 75 % (`REMPLISSAGE`, 65 % avant)
  puisque la pose la tient ; le résultat dit quel budget a manqué (côte, montagne, rivière,
  terre, pose). Monde d'essai : demande de la ville servie 73 → 77 %, affecté posé
  86 → 99,6 %, déficits 74 → 56 u/min en 16 lignes, calcul en 43 s au lieu de 108 s.
  `VERSION_CALCUL` = 4 (6 depuis le 22/12).

### Second moteur de ville (22/12/2026)

« Ma commande » dispose la ville en « Carrés, services d'abord » (`commande/carres.ts`), par
défaut depuis l'accord de Rémi ; les îlots restent au choix.
Mêmes commandes : 46 → 35 services sur medium_01, 35 → 21 sur small_06 (200 maisons posées au
lieu de 165), 71 → 49 sur celtic_large_07, 100 → 44 sur extralarge_02. Audit d'ensemble :
`docs/AUDIT-2026-12-22.md` ; raisons et mesures : `.claude/decisions.md`. Limites : toutes les
maisons reçoivent tous les services, pas de diagonales, rien d'essayé en jeu. L'outil « Île de
production » garde les îlots. Suite prévue : essai en jeu par Rémi, diagonales.

**Règle de palier corrigée** le même jour : un seuil est celui pour QUITTER le palier (textes du
jeu et 6 728 maisons de neuf parties). Plus de maisons au palier sur les îles mesurées, moins
d'habitants en Albion ; mesures dans `.claude/decisions.md`. `VERSION_CALCUL` = 6.

**Modèle comparé aux sauvegardes** le même jour : consommation, argent, main-d'œuvre offerte et
habitants par maison conformes à ce que le jeu enregistre (`.claude/GAME_MECHANICS.md`,
[SAUVEGARDES]). Corrigé : cran « Très élevé » de la consommation, préréglage standard.

**Répartition de la production** le même jour : un bien qui manque au monde n'est plus compté pour
les maisons d'ouvriers dont le palier tient sans lui (`biensPrives`, `economy/needsModel.ts` ;
boucle dans `monde/calcul.ts`), et les îles principales se servent d'abord. Monde d'essai : demande
de la ville servie 78 → 83 %, déficits 55 → 39 u/min. Coût en argent et essais écartés :
`.claude/decisions.md`.

**Réglages de la partie dans l'onglet Planifier** le même jour : consommation, entretien et ouvriers
du comptoir, communs aux trois outils et gardés dans le navigateur ; défaut, le préréglage standard
du jeu. Les moteurs d'île les appliquent (`facteursDePartie`, `monde/configuration.ts`), le monde ne
multiplie plus rien après coup. Sans réglage passé, un moteur reste au cran Faible (tests, panneau).
`VERSION_CALCUL` = 7.

**Navires et ordre de construction** le même jour, dans le résultat d'un monde : navires et durée
d'aller-retour par liaison, réglés sur les trajets enregistrés dans les sauvegardes, et productions
à lancer palier par palier. Déduits du résultat à l'affichage : rien à recalculer.

**Monde en carrés, îles de production** le même jour : leurs quartiers d'ouvriers passent aux carrés
(repli sur les îlots si un ouvrier n'est pas logé). Monde d'essai : manques 27 → 23, demande de la
ville servie toujours 83 %. Chaque île principale choisit « Tous les services » (« Remplir l'île », défaut)
ou « Juste le nécessaire » (carrés) : plus de maisons et d'argent, mais environ deux fois plus de biens à
fournir et plus de risque d'incendie ; mesures dans `.claude/decisions.md`. `VERSION_CALCUL` = 8.

**Dieu conseillé, connaissance et prestige** le même jour : sans dieu imposé, le monde essaie les huit
dieux sur chaque île principale et les compare au devis sur les îles de production ; connaissance et
prestige affichés par île et pour le monde (un minimum, vérifié sur les sauvegardes), et proposés comme
objectifs. Monde d'essai : argent réel +7 %, habitants réels +8 %, mais demande de la ville servie
83 → 74 % car la ville est plus grande (seuil de `calcul.test.ts` abaissé avec l'accord de Rémi).
Mesures : `.claude/decisions.md`. `VERSION_CALCUL` = 9.

**Bâtiments voulus, recherche maritime, répartition** le même jour : le joueur ajoute à une île un bâtiment
que le plan ne poserait pas (Théâtre, Hippodrome, Caserne…), dans « Ma commande », « Remplir l'île » et les îles
principales du monde. Zone de construction en mer (14 cases, 21, maximale) et production posée sur l'eau sont des
réglages de la partie, lus dans la sauvegarde. La répartition choisit entre deux ordres : demande de la ville
servie 74 → 82 % sur le monde d'essai. Carrés en diagonale essayés et écartés. Mesures :
`.claude/decisions.md`. `VERSION_CALCUL` = 11.

**Arbre de recherche et règle de l'eau** le même jour : 41 technologies lues dans le jeu
(`tools/extraire_recherche.py`, `economy/recherche.ts`), cochées dans les réglages de la partie ou lues dans
la sauvegarde. Elles changent portées, productivité, entretien, ouvriers, fertilités, eau et bonus de
voisinage. Avec les canaux, les îles de production reçoivent sources, conduites et citernes
(`commande/irrigation.ts`). Règle corrigée dans tous les moteurs : seule la citerne se relie à l'aqueduc.
Corrigé aussi : le raccord d'un lot de production traversait ses propres champs. Mesures et limites :
`.claude/decisions.md`. `VERSION_CALCUL` = 12.

**Charbon des ateliers** (23/12) : 28 ateliers du catalogue en brûlent, compté dans les devis, les îles de production
et le monde (`combustibleDe`, `economy/economy.ts`), règle tirée des sauvegardes. `VERSION_CALCUL` = 13. À faire plus
tard, demandé par Rémi : d'autres formats de pose que le carré, maisons et fermes (fait le même jour, onglet Formes).

**Effets des ateliers sur les maisons voisines** (23/12) : comptés aussi dans « Ma commande » et les îles de production
(argent, habitants, bilan), règle vérifiée sur les sauvegardes ; cases de recherche vérifiées dans l'onglet Monde.
`VERSION_CALCUL` = 14. Mesures : `.claude/decisions.md`.

**Onglet Formes** (23/12) : outil à part, sans île, qu'aucun moteur de plan n'appelle (`src/formes/`,
`ui/FormesView.tsx`). Une chaîne ou un groupe de maisons, et jusqu'à six formes compactes, rue intérieure et sortie
comprises. Pain, 2 fermes, 1 moulin, 2 boulangeries : 375 cases pour 368 utiles ; le lot de `prodlayout` en prend 564
sans son entrepôt. Mesures et limites : `.claude/decisions.md`.

**Tour des défauts connus** (23/12) : vraie taille des enclos et des champs de chanvre dans tous les moteurs, irrigation
qui ne s'abandonne plus, rivières et marais des îles principales exploités, troisième choix de services « Le mieux pour
l'objectif », coût et consommation par étape, modules des navires, noms des villes à l'import, réglages d'un monde repris
dans Planifier. `VERSION_CALCUL` = 15. Cinq mesures reculent parce que les
anciens plans de chanvre étaient irréalisables. Mesures : `.claude/decisions.md`.

**Place perdue** (23/12) : cartes vérifiées sur 17 sauvegardes (justes, sauf les cases de côte coupées en deux, désormais
non constructibles) ; maisons en blocs de deux rangées sans cour, en concurrence avec le carré ; champs le long des côtes et
bâtiments qui prennent leur place aux champs ; un plan visant l'argent ne rend plus moins que celui des habitants.
`VERSION_CALCUL` = 16. Mesures : `.claude/decisions.md`.

**Interface « Ardoise »** (23/12, validée par Rémi) : système graphique dans `src/index.css` (un seul bouton plein par écran,
Barlow et icônes `lucide-react` embarqués), petits composants partagés dans `ui/components/`, noms d'île dans
`ui/nom-ile.ts`. L'éditeur cadre l'île entière et peint le terrain en un calque ; le résultat d'un monde est en onglets.
Ordinateur seulement : pas de mise en page téléphone, à la demande de Rémi. Raisons : `.claude/decisions.md`.

**Retours d'essai en jeu** (23/12) : une conduite se relie par un côté, jamais par un coin, dans tous les moteurs ; l'éditeur
accepte mines, carrières et sources sur leur emplacement ; la légende d'un plan filtre la carte (services, paliers,
bâtiments de travail) ; « Ma commande » et « Remplir l'île » laissent choisir les biens produits sur l'île, tous ou une
liste. `VERSION_CALCUL` = 17. Raisons et limites : `.claude/decisions.md`.

**Temps de calcul** (24/12) : mêmes plans, bâtiment pour bâtiment, en 3 à 18 fois moins de temps sur moyenne 01. Un balayage
refait pour chaque atelier est supprimé, et les essais indépendants d'un moteur se répartissent sur dix fils au plus
(`src/calcul/`, moteurs écrits en générateurs). Une optimisation se vérifie en comparant les plans, pas les habitants.
Mesures : `.claude/decisions.md`.

**Seuils réglés** (24/12) : Rémi en délègue le réglage à Claude ; ils sont calés sur les plans constructibles, la suite passe
en entier. Faiblesse connue : un Hippodrome sur small_06 laisse l'Amphithéâtre sans eau. Table : `.claude/decisions.md`.

**Infobulles** (24/12) : chaque onglet, option et titre qui le demande s'explique au survol ou au clavier, et les phrases d'aide
ne sont plus affichées en permanence. Une seule infobulle pour l'application (`ui/components/Infobulle.tsx`) : on ajoute une
explication par l'attribut `data-aide`, jamais par `title`. Un soulignement pointillé l'annonce.

## Ce qui reste à faire, par intérêt (12/11/2026)

Feuille de route détaillée : `.claude/ROADMAP.md`.

**Campagne d'amélioration, carte blanche de Rémi (12/11)** : première vague faite, résultats
dans « Ce qui a été fait ». Rémi l'a ARRÊTÉE là le 13/11 : rien de ce qui suit n'est lancé. Mode de travail voulu par Rémi : Claude réfléchit et supervise, le
code est délégué à des agents Opus en effort élevé (chacun dans son worktree, sous
`.claude/worktrees/`), chaque document se lit une seule fois ; un changement n'est gardé que
si le panneau et les tests le confirment. L'essai d'un modèle entraîné en local est ABANDONNÉ
(réflexion d'origine : `docs/superpowers/specs/2026-11-12-autre-moteur-de-plans-reflexion.md`).
Suite possible, par gain attendu :
- **Côte des îles principales** : les trois quarts des déficits du monde d'essai (42 sur
  56 u/min) viennent de la côte des îles de production, toute prise. Les bandes côtières vides
  des îles principales (5 à 6 % de leur terre, trop étroites pour une maison) pourraient
  accueillir les côtiers qui manquent. Proposé à Rémi le 13/11, non retenu (« on s'arrête ») :
  l'île principale ne porterait plus seulement des maisons.
- **Anneaux de route des services** sur les îles moyennes et petites : 6 à 8 % de la terre.
  Les services calés sur la trame ne gagnent aujourd'hui que sur les grandes îles.
- **Arbitrages ouverts, à Rémi** : sur medium_01, un plan à 568 maisons au palier et
  espacement 0,55 existe, écarté au profit de 536 et 0,59 ; un écart de 2 cases entre services
  différents divise les pâtés par deux mais coûte 4 à 11 % de maisons au palier.

**Planification d'un monde** (l'objectif principal)

Demandé par Rémi le 12/11 : **exploiter les emplacements des îles principales selon ce qui
manque au monde**, et envoyer ces matières aux îles de production (les navires reviennent
chargés de produits finis).
- Fait (`reaffecterMines`, `monde/calcul.ts`) : chaque exploitation posée sur une île
  principale devient celle du bien qui manque le plus au monde (pesé par son prix), à emprise,
  main-d'œuvre et emplacement égaux, gisement déclaré. Les flux vers les îles de production
  existaient déjà. Sans effet sur le monde d'essai : son île principale minait déjà de l'or,
  qui manque.
- **Fait le 23/12 pour les rivières** (abords réservés avant les maisons). Constat d'origine : une île principale de Patriciens n'a presque plus
  d'emplacements. medium_01 : 6 des 7 emplacements de montagne portent une source d'aqueduc ;
  3 des 4 emplacements de rivière sont inexploitables, murés par les maisons posées avant
  (`planSlots`, « encombrement »). Piste : réserver les abords des emplacements de rivière
  avant de poser les maisons. Les exploitations demandent aussi des Plébéiens (5 par mine),
  que le moteur obtient en rétrogradant des maisons.

1. **Ce qui borne le monde d'essai** (12/11) : la côte (42 des 56 u/min de déficit : Toges,
   Coques, Huîtres, Verres précieux, Sandales…) et les emplacements de montagne (13 u/min). La
   terre ne borne plus. Pistes : la côte des îles principales (voir plus haut) ; une côte
   comptée par type de bâtiment plutôt que partagée (non essayé : peut promettre plus que la
   côte ne tient).
2. ~~**Ouvriers des ateliers de luxe**~~ : fait le 22/12, le luxe qui manque n'est plus compté pour eux
   (avertissement dans le résultat).
3. ~~**Navires**~~ : fait le 22/12 (`monde/navires.ts`). Modules faits le 23/12. Reste : les
   routes à plus de deux escales.
4. ~~**Plan de développement par étapes**~~ : fait le 22/12 (`monde/etapes.ts`), une étape par palier.
   Coûts, consommation par étape et argent de départ faits le 23/12.
5. ~~**Main-d'œuvre des îles principales au réglage d'entretien**~~ : fait le 22/12, les moteurs
   appliquent eux-mêmes les réglages.
6. ~~**Réglages dans les outils d'une île**~~ : fait le 22/12, bandeau de l'onglet Planifier. Repris
   d'un monde par un bouton (23/12).
7. ~~**Taxe foncière et ouvriers du comptoir**~~ : fait le 22/12 dans le calcul du monde (réglages lus
   à l'import ; une configuration importée avant est au cran Moyen, la réimporter ou la régler).
8. **Reconnaissance par la minimap** : mise de côté par Rémi (voir la section de l'import).
9. ~~**Noms des villes** dans l'import~~ : fait le 23/12.

**Moteur d'une île** (gain faible, reportés)
10. Un service sans accès au comptoir compte encore dans la couverture : un cas sur 110 plans (23/12).
11. Plan diagonal non posable dans l'éditeur ; trame mêlée en pause. Depuis le 12/11, plus
    aucune île connue ne propose le plan diagonal : sur small_07 le plan droit loge 8 065
    habitants contre 7 360.

**Entretien du dépôt**
12. ~~**Requête de `ui/IslandPlanner.tsx`**~~ : sortie dans `ui/requete-remplir.ts`, testée (23/12).
13. React 18, Vite 5, Vitest 2 et Zustand 4 ont une à deux versions majeures de retard, sans
    urgence.

## Questions à trancher en jeu (Rémi)

1. **Sens de la rotation** des îles importées : la vignette de Petite 02 (DLC) d'une
   configuration importée est-elle comme sur la minimap, ou en miroir ?
2. **Emplacement de montagne inactif** (sans gisement) : accepte-t-il une source d'aqueduc ?
   Supposé que non.
3. ~~**Impôts**~~ : tranché le 22/12 dans les fichiers, c'est une taxe foncière par île.
4. **Bâtiment côtier** : la partie de l'emprise ni quai ni eau accepte-t-elle terre ET eau ?
5. ~~**Aqueduc par un coin**~~ : tranché en jeu par Rémi le 23/12, un coin ne raccorde pas ; tous les moteurs l'excluent.
6. Ancienne : effet d'un manque de main-d'œuvre (`.claude/GAME_MECHANICS.md`, §13).

## Pièges connus

- Après une fusion, le serveur de développement peut garder des modules périmés (page blanche,
  « does not provide an export named … ») : le redémarrer.
- Une sonde de mesure doit passer les hauteurs de l'île (`heightsOf`) comme le worker de
  l'application, sinon ses résultats diffèrent de l'écran. Vécu le 10/11/2026 : un plan de
  « Ma commande » à 450 maisons au test en logeait 0 à l'écran.
- Les moteurs tournent en cases entières (`downscaleGrid`) ; le résultat est reprojeté en
  demi-cases pour l'éditeur (`scaleResultToHalfTile`), alternatives comprises — un plan
  diagonal garde son repère.
