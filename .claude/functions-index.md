# Index des fonctions et des types

Généré par `python tools/gen_functions_index.py` : ne pas éditer à la main, relancer le
script. Pour chaque fichier de `src/` (hors tests) : son rôle (première phrase de l'en-tête),
puis ses exports avec leur ligne et, entre crochets, le nombre de fichiers de `src/` (tests
compris) qui les citent — un nombre élevé signale un contrat partagé. Vue d'ensemble :
`.claude/architecture.md`.


## src

### `src/App.tsx`
- `App` (function, L5) [1]
### `src/buildStamp.ts` — EMPREINTE DU BUNDLE RÉELLEMENT CHARGÉ PAR LE NAVIGATEUR.
- `BUILD_ID` (const, L21) [1]

## src/calcul

### `src/calcul/equipe.ts` — Mène un calcul en confiant ses essais à `fils` Web Workers.
- `mener` (function, L12) [2]
### `src/calcul/faire-tache.ts`
- `CommunTrame` (interface, L8) [1]
- `DonneesTrame` (interface, L9) [1]
- `faireTache` (function, L12) [1] : Une tâche reçue d'un autre fil, aiguillée vers sa fonction.
### `src/calcul/fils.ts` — Au-delà, les étapes qui ne se partagent pas dominent, et chaque fil charge les données du jeu.
- `filsDisponibles` (const, L5) [2] : Fils qu'un calcul lancé seul peut occuper : l'interface et le calcul principal gardent le leur.
### `src/calcul/tacheWorker.ts`
- `TacheMsg` (type, L7) [1]
### `src/calcul/taches.ts` — ESSAIS INDÉPENDANTS, SUR UN OU PLUSIEURS FILS
- `Tache` (interface, L9) [7]
- `Demande` (interface, L21) [1]
- `Calcul` (type, L26) [10]
- `executer` (function, L28) [5]
- `executerAvec` (function, L35) [2] : `segment` entoure chaque reprise du calcul : les réglages globaux de la recherche ne survivent pas à une attente.

## src/commande

### `src/commande/carres.ts` — LA VILLE EN CARRÉS : LES SERVICES D'ABORD
- `CommunVille` (interface, L545) [1] : Un essai de `batirVille`, tel qu'il part vers un autre fil.
- `DonneesVille` (interface, L546) [1]
- `faireVille` (const, L547) [1]
### `src/commande/comptes.ts`
- `Option` (interface, L17) [2] : Ce que rend une maison habitée au palier `guid`.
- `evaluateurDeMaison` (function, L27) [2] : Une option par palier DEMANDÉ, d'après les services qui couvrent la maison ; chacune jugée dans sa propre lignée : en A…
- `compterVille` (function, L57) [2] : Comptes de la ville posée : `attribution` donne l'option de chaque maison, par `uid`.
- `avecVoisins` (function, L110) [1] : Les comptes de la ville, plus ce que les ateliers et les mines posés ensuite donnent aux maisons voisines : une boulang…
### `src/commande/couvrir.ts` — COUVRIR LES MAISONS D'UN SERVICE AU MOINDRE COÛT : quelles positions retenir parmi les candidates.
- `Candidat` (interface, L7) [2]
- `maisonsVues` (const, L23) [2] : Combien de maisons de `parmi` sont dans `vues`.
- `couvrirAuMoindreCout` (function, L25) [1]
### `src/commande/disposition.ts` — DISPOSER UNE COMMANDE — TYPES ET OUTILS COMMUNS
- `DispositionOpts` (interface, L18) [4]
- `LignePosee` (interface, L33) [3]
- `PlanQuartiers` (interface, L41) [4]
- `distancesDeCroissance` (function, L127) [2] : Distance OCTILE le long de la terre depuis des graines (10 en ligne droite, 14 en diagonale, la diagonale n'étant permi…
### `src/commande/ilots.ts` — LES ÎLOTS : UNE VILLE QUI SE LIT
- `ILOT` (const, L42) [0]
- `besoinEnIlots` (function, L84) [1] : Îlots à fusionner (k colonnes × m rangées) pour loger ce bâtiment, et l'orientation.
- `routeVersReseau` (function, L176) [3] : Plus court chemin de route du périmètre d'une emprise (sans les coins : l'accès est orthogonal) jusqu'au réseau, par de…
- `disposerQuartiers` (function, L264) [2] : Pose les quartiers d'une commande en îlots, sur une île (grille TUILE, celle des moteurs).
### `src/commande/irrigation.ts` — AMENER L'EAU AUX FERMES ET AUX MINES
- `Irrigation` (interface, L13) [0]
- `emplacementsDesSources` (function, L26) [1] : Les emplacements de montagne gardés pour les sources quand des mines boivent aussi : ceux qui en ont le plus d'autres à…
- `irriguer` (function, L43) [1]
### `src/commande/maximum.ts` — PRODUIRE LE MAXIMUM
- `planifierMaximum` (const, L84) [1] : `calculMaximum` sur place, d'un seul fil.
### `src/commande/nomenclature.ts` — LA COMMANDE, ET CE QU'ELLE COÛTE EN BÂTIMENTS
- `SURFACE_PAR_MAISON` (const, L37) [1] : Surface urbaine par maison, routes et services compris.
- `ROUTES_PRODUCTION` (const, L41) [1] : Routes par case de production, mesurées sur les blueprints (`prodlayout`) : ~20 %.
- `LigneMaisons` (interface, L43) [1]
- `ChoixServices` (type, L48) [1]
- `Commande` (interface, L50) [19]
- `LigneObjectif` (interface, L142) [1] : Un bien de l'objectif : demandé, et ce que l'île en produit (le reste est importé).
- `ImportObjectif` (interface, L151) [1]
- `RoleLigne` (type, L158) [0]
- `LigneNomenclature` (interface, L160) [0]
- `Nomenclature` (interface, L173) [4]
- `copiesPourCouvrir` (function, L201) [2] : Copies d'un service à portée-rue pour couvrir une zone : pavage en diamants L1 de rayon effectif `portée − pas du peign…
- `nomenclature` (function, L218) [25] : La nomenclature d'une commande.
### `src/commande/planifier.ts`
- `MainOeuvre` (interface, L24) [0]
- `mainOeuvrePosee` (function, L32) [1] : La main-d'œuvre du plan POSÉ, par palier : ce que réclament les bâtiments posés, ce qu'offrent les maisons posées et le…
- `ObjectifPose` (interface, L59) [0] : Un bien de l'objectif, et le débit que le plan POSÉ en tire.
- `Argent` (interface, L64) [12]
- `PlanCommande` (interface, L66) [2]
- `compterEmplacements` (function, L90) [0] : Emplacements de terrain de l'île, par type.
- `tenue` (const, L97) [9] : Part de l'objectif posée, sur le bien le moins bien tenu.
- `planifierCommande` (const, L116) [10] : `calculCommande` sur place, d'un seul fil.
- `ResultatCommande` (interface, L264) [6] : Ce qui traverse la frontière du worker : le plan à poser et le rapport, sans les masques de grille (zone, île) qui pèse…
- `resumer` (function, L287) [3]
### `src/commande/planifierWorker.ts`
- `CommandeRequete` (interface, L11) [2]
- `CommandeMsg` (type, L21) [1]
### `src/commande/production.ts` — LA PRODUCTION POSÉE SUR L'ÎLE
- `PlanProduction` (interface, L60) [1]
- `VilleExistante` (interface, L71) [0]
- `lotsDeProduction` (function, L101) [1] : Lots de production : les lignes qui échangent des biens restent ensemble.
- `couper` (function, L127) [2] : Coupe un lot en deux DEMI-CHAÎNES : la moitié de chaque ligne de part et d'autre.
- `DonneesProduction` (interface, L162) [1] : Ce que `disposerDansLOrdre` reçoit d'un autre fil.
- `disposerDansLOrdre` (function, L166) [1]
### `src/commande/remplissage.ts` — REMPLIR UN BLOC (9 × 9, 6 × 18…) : le plus de maisons 3 × 3 contre une rue, au choix avec une voie d'accès qui entre depuis le bord.
- `Bloc` (interface, L7) [1] : Côtés d'un bloc entre quatre rues ; `w` ne dépasse pas 9 (occupation sur 27 bits), voir `remplirCarre`.
- `CARRE` (const, L8) [1]
- `Remplissage` (interface, L10) [1]
- `remplirCarre` (function, L43) [2] : @param libre les cases du bloc, 1 = constructible et libre @param rue le bloc et sa bordure d'une case, 1 = rue
### `src/commande/runPlanifier.ts` — Lance la planification d'une commande dans un Web Worker (interface non bloquée).
- `runPlanifier` (function, L6) [3]

## src/data

### `src/data/islandGrid.ts` — Cases que le jeu COUPE EN DEUX : deux côtés voisins (pas opposés) donnent sur la mer non constructible, la roche ou une rivière.
- `casesCoupees` (function, L11) [1]
- `buildIslandGrid` (function, L22) [37] : Construit la grille VIVANTE ½-tuile (cellsPerTile=2) d'une île à partir de son id.
### `src/data/islands.ts` — Décode le masque RLE en tableau de booléens (longueur w*h).
- `Island` (interface, L3) [3]
- `islands` (const, L12) [39]
- `decodeMask` (function, L15) [4]
- `islandById` (function, L28) [12]
- `WORLDS` (const, L37) [4] : MONDES du jeu.
- `WorldRegion` (type, L41) [5]
- `worldLabel` (const, L44) [5] : Libellé du monde correspondant à une région (« Latium » / « Albion »).
- `regionOfIsland` (function, L53) [21] : Région d'une île, lue dans les données extraites — et non devinée à partir de son identifiant.
- `upscale2x` (function, L65) [5] : Suréchantillonne un masque booléen ×2 (chaque tuile → bloc 2×2, plus proche voisin) : conversion tuile → ½-tuile pour l…
### `src/data/seed.ts` — Catalogue par défaut : données réelles extraites des fichiers d'Anno 117 (tailles, routes, rayons, champs, production, noms FR, icônes).
- `seedCatalog` (function, L12) [4]
### `src/data/terrain.ts` — DEUX REPÈRES, UN SEUL AFFICHAGE
- `TerrainSlot` (interface, L31) [0] : Slot de ressource (extrait des .a7minfo, positions en tuiles).
- `terrainOf` (function, L53) [1]
- `riversOf` (function, L58) [2] : Cases rivière (boolean[w*h]) d'une île, ou undefined si aucune.
- `ZonesIle` (interface, L65) [0] : Zones constructibles d'une île selon le jeu, repère de l'image ; undefined si absentes.
- `zonesOf` (function, L73) [2] : LE JEU DIT LUI-MÊME OÙ L'ON BÂTIT (AreaIDs × Water dans le gamedata de l'île) : terre constructible, bande d'eau côtièr…
- `hasHeights` (function, L81) [9] : Vrai si l'île a des hauteurs extraites (le décodage peut malgré tout échouer côté navigateur).
- `slotsOf` (function, L86) [1] : Slots posables (montagne/rivière/marais — les blockers sont ignorés), repère de l'image.
- `heightsOf` (function, L100) [14]

## src/economy

### `src/economy/attributes.ts` — BILAN D'ATTRIBUTS PAR MAISON.
- `VITAL_ATTRS` (const, L28) [7] : Attributs qui doivent rester positifs pour qu'une maison soit viable.
- `ATTRS_COMPTES` (const, L30) [4] : Attributs totalisés sur l'île : les vitaux, plus ceux que le joueur accumule sans plancher.
- `VitalAttr` (type, L31) [0]
- `Attrs` (type, L33) [2]
- `addAttrs` (const, L35) [2]
- `isViable` (const, L42) [2] : La maison tient-elle ?
- `worstAttr` (function, L45) [3] : Attribut vital le plus déficitaire (celui qui bloque), ou null si tout va bien.
- `needAttrs` (function, L58) [1] : Attributs apportés par les BESOINS remplis d'un palier, pour une maison dont les services couvrants sont donnés.
- `zoneAttrs` (function, L74) [1] : Contribution des effets de zone d'un ensemble de bâtiments couvrants, en EXCLUANT ceux qui remplissent déjà un besoin d…
- `houseAttrs` (function, L84) [1] : Bilan complet d'une maison : besoins + effets de zone + rang de cité.
- `institutionDefs` (function, L109) [4] : Institutions anti-incidents (Vigiles, Medicus, Préfecture et leurs versions Mini).
- `SHRINE_TYPE` (const, L129) [6] : `UniqueType` que partagent les seize autels de dieux.
- `pickPatron` (function, L146) [2] : DIVINITÉ TUTÉLAIRE — un seul dieu par île.
- `patronResidenceAttrs` (function, L184) [2] : Attributs qu'un patron ajoute à CHAQUE résidence de l'île, à une dévotion donnée.
- `bestDeityAttrs` (function, L207) [2] : LA DIVINITÉ SE CHOISIT AVANT L'AUTEL, ET SUR DONNÉES SEULES.
- `bestDeity` (function, L213) [1] : Le dieu dont `bestDeityAttrs` rend les attributs ; aucun si nul ne rend rien.
### `src/economy/coverage.ts`
- `ServiceCoverage` (interface, L7) [0]
- `CoverageReport` (interface, L19) [2]
- `analyzeCoverage` (function, L32) [3] : Analyse la couverture des services publics : pour chaque type de service requis par les tiers présents, quel % des rési…
### `src/economy/dieux.ts` — LES DIEUX TUTÉLAIRES : CE QU'ILS RENDENT, SELON LA DÉVOTION
- `dieux` (function, L24) [21] : Les huit dieux, dans l'ordre alphabétique de leur nom affiché.
- `nomDuDieu` (const, L28) [6]
- `dieuParId` (function, L30) [8]
- `dieuDeLAutel` (function, L35) [2] : Le dieu dont `defId` est un autel, s'il y en a un.
- `echelleA` (function, L40) [0] : Échelle atteinte à cette dévotion : celle du dernier palier franchi, 0 sous le premier.
- `devotionDeFoi` (const, L47) [2] : Dévotion d'équilibre d'une île : sa Foi (voir l'en-tête).
- `prochainPalier` (function, L50) [2] : Prochain palier d'effet au-dessus de cette dévotion, tous effets locaux confondus.
- `EffetsDuDieu` (interface, L61) [0]
- `effetsDuDieu` (function, L78) [6]
- `productiviteDuDieu` (function, L111) [3] : MULTIPLICATEUR DE PRODUCTIVITÉ par atelier (defId → 1,6 pour +60 %), vide sans dieu.
- `resumeEffets` (function, L120) [5] : Ce qu'un dieu rend, en une ligne : productivité et effet sur les maisons.
### `src/economy/economy.ts`
- `TierGood` (interface, L4) [0]
- `TierService` (interface, L16) [0]
- `Tier` (interface, L26) [11]
- `BProd` (interface, L54) [1]
- `ResolvedEffect` (interface, L75) [0] : Un effet, tel que résolu depuis les assets du jeu.
- `Patron` (interface, L133) [6] : DIVINITÉ TUTÉLAIRE — une par île, choisie par le joueur.
- `BuildingEffect` (interface, L151) [1]
- `CityStatusStep` (interface, L184) [0] : PALIER DE RANG DE CITÉ (`EconomyFeature7/CityStatusFeature`).
- `chainFertilities` (function, L237) [3] : Fertilités/gisements requis par la chaîne de production d'un bien (récursif).
- `economy` (const, L254) [93]
- `COMBUSTIBLE` (const, L258) [4] : Le combustible des ateliers : du charbon.
- `combustibleDe` (const, L263) [4] : Charbon brûlé par minute par UN atelier.
- `intrantsDe` (const, L266) [2] : Biens qu'un atelier consomme, combustible compris.
- `tiers` (const, L269) [46]
- `upkeepOf` (const, L270) [5]
- `tierByGuid` (const, L274) [13]
- `residentialChain` (function, L293) [5] : Chaîne résidentielle menant au tier-cible : ses ANCÊTRES dans le graphe de montée, du plus bas à la cible.
- `residentialChainExtended` (function, L327) [9] : CHAÎNE ÉTENDUE — la chaîne résidentielle, plus les LIGNÉES PARALLÈLES du même monde.
- `goodName` (const, L343) [15]
- `priceOf` (const, L347) [6] : Valeur marchande de référence d'un bien (BasePrice), 0 si inconnu.
- `effectOf` (const, L351) [1] : Effet de zone d'un bâtiment, ou undefined s'il n'en porte pas.
- `effetsDeZone` (const, L355) [5] : Tous les effets de zone d'un bâtiment, ceux de la recherche compris.
- `cityStatusAttrs` (function, L364) [6] : Malus/bonus de RANG DE CITÉ pour une population donnée, appliqués à chaque résidence.
- `worldOf` (const, L379) [24] : MONDE d'une culture de population.
- `cityStatusLadder` (function, L386) [2] : Échelle des rangs de cité telle que la subit une CULTURE donnée : les seuils de population viennent du MONDE (40 rangs…
- `regionOf` (const, L395) [2] : Région d'un bâtiment ("Roman"/"Celtic"/undefined).
- `pickProducer` (function, L402) [9] : Producteur d'un bien.
- `pickProducerInWorld` (function, L424) [9] : Producteur CONSTRUCTIBLE dans un monde donné, ou `undefined`.
### `src/economy/needsModel.ts` — MODÈLE DE PALIER ET DE CAPACITÉ — la mécanique réelle d'Anno 117.
- `TierReach` (interface, L34) [0]
- `EvaluatorOptions` (interface, L44) [0]
- `TierEvaluator` (interface, L56) [0]
- `biensPrives` (function, L112) [4] : Parmi `privations` (la plus utile d'abord), les biens dont une maison du dernier palier de `chain` se passe SANS manque…
- `compileTierEvaluator` (function, L145) [8] : Compile un évaluateur pour une chaîne résidentielle donnée.
### `src/economy/recherche.ts` — L'ARBRE DE RECHERCHE
- `Technologie` (interface, L22) [2]
- `TECHNOLOGIES` (const, L25) [2]
- `normaliserRecherche` (function, L30) [3] : Frontière : les GUID connus, sans doublon, dans l'ordre de l'arbre.
- `Acquis` (interface, L35) [0]
- `acquisDe` (function, L47) [5]
- `catalogueDePartie` (function, L76) [8] : Le catalogue tel que la recherche le laisse : portées, eau fournie, eau consommée.
- `EAU_PAR_SOURCE` (const, L93) [3] : `WaterVolumeSupply` d'une source d'aqueduc.
- `EAU_PAR_CITERNE` (const, L95) [3] : Ce qu'une citerne prélève pour elle-même (sauvegardes : 10 par citerne).
- `avecRecherche` (function, L102) [9] : Exécute `f` avec les tables d'`economy` (entretien, ouvriers, effets de voisinage, productivité des mines) à la recherc…
### `src/economy/resources.ts` — Ressources déclarées d'une île (saisie utilisateur — fertilités par-partie dans le jeu).
- `ResourceProfile` (interface, L4) [2]
- `emptyProfile` (const, L9) [1]
- `missingFertilities` (function, L12) [1] : Fertilités requises par la chaîne de `good` mais ABSENTES du profil.
- `canProduce` (function, L18) [1] : Le bien est-il produisible sur ce profil (toutes ses fertilités présentes) ?
- `producibleGoods` (function, L23) [2] : Ensemble des biens AYANT UN PRODUCTEUR et produisibles avec ce profil.
### `src/economy/solve.ts` — Maisons couvertes par défaut par un bâtiment de service (rayon d'influence).
- `PopTarget` (interface, L6) [0]
- `SolveOptions` (interface, L11) [1]
- `TierProfile` (interface, L50) [0]
- `ExtraDemand` (type, L58) [0] : Demande exogène de biens (GUID -> unités/min), ex: objectif de production.
- `SolveResult` (interface, L60) [0]
- `prodRatePerMin` (const, L81) [2]
- `inputRatePerMin` (const, L86) [1]
- `TierProfileOptions` (interface, L113) [0]
- `buildTierProfile` (function, L123) [0] : Besoins RETENUS d'un tier (partagé solveur ↔ planificateur d'île) : tous, ou les rentables si optimizeNeeds.
- `solve` (function, L153) [8] : Solveur point-fixe : population cible -> besoins (biens) -> bâtiments de production -> main-d'œuvre requise -> populati…
### `src/economy/uniques.ts` — UNICITÉ DES BÂTIMENTS — combien d'exemplaires d'un même `UniqueType` tiennent sur une île.
- `SHRINE_PERMIT` (const, L23) [2] : Permis d'autel (produit 93771) — celui qui borne les sanctuaires de la divinité tutélaire.
- `DEFAULT_PERMITS` (const, L39) [2] : PERMIS DÉTENUS par défaut, par GUID.
- `uniqueCap` (function, L42) [6] : Combien d'exemplaires de ce bâtiment l'île accepte, tous porteurs du même type confondus.
### `src/economy/voulus.ts` — BÂTIMENTS VOULUS : ceux que le joueur ajoute à une ville alors que la recette s'en passe (un Théâtre, l'Hippodrome, une Bibliothèque, une Caserne).
- `Voulu` (interface, L12) [8]
- `COPIES_MAX` (const, L18) [1]
- `estUnBesoin` (const, L23) [1] : Remplit-il un besoin de maison ?
- `voulable` (function, L30) [2] : Bâtiment que le joueur peut ajouter sur cette île.
- `batimentsVoulables` (function, L37) [2]
- `normaliserVoulus` (function, L42) [2] : Frontière (stockage, fichier importé) : bâtiments connus, sans doublon, en nombre raisonnable.
### `src/economy/workforce.ts` — MAIN-D'ŒUVRE — le pool d'ouvriers d'une île.
- `Difficulty` (type, L26) [6] : Réglage de difficulté de la partie — le comptoir n'offre pas autant dans les trois.
- `workforceGrant` (function, L37) [4] : Main-d'œuvre NETTE offerte par un bâtiment, par palier.
- `workforceDemand` (function, L56) [2] : Main-d'œuvre réclamée par un ensemble de bâtiments posés, par palier, au réglage d'entretien.
- `workforceDeficit` (function, L67) [1] : Ce qui manque, palier par palier.
- `alienDemand` (function, L87) [1] : Paliers dont la main-d'œuvre est HORS DU MONDE de l'île.

## src/engine

### `src/engine/geometry.ts`
- `isDiagonal` (const, L11) [1] : Rotation diagonale (diamant) ?
- `gridScale` (const, L14) [6] : Cellules par tuile d'une grille (½-tuile = 2 ; tuile/optimiseur = 1 par défaut).
- `footprintSize` (function, L17) [27] : Dimensions effectives après rotation, EN CELLULES (def.size ×scale).
- `partieEauPosee` (function, L32) [5] : Partie dans l'eau d'un bâtiment côtier posé avec `rot`, en cases relatives à son coin (même échelle que l'emprise), ou…
- `partieQuaiPosee` (function, L39) [1] : Le quai d'un bâtiment côtier posé avec `rot` (cf.
- `footprintCells` (function, L59) [9] : Liste des cases occupées (EN CELLULES) par un bâtiment posé en (x,y).
- `inBounds` (const, L88) [1]
- `cellIndex` (const, L91) [1]
- `routeSeule` (const, L99) [8] : Une ROUTE peut-elle passer sur la case `c` alors qu'aucun bâtiment ne le peut ?
- `isUsable` (const, L101) [2]
- `isWater` (const, L105) [2] : Case d'eau (mer) ?
- `isBuildable` (const, L113) [2] : Case constructible pour un bâtiment selon son terrain de pose.
- `cellKey` (const, L116) [3]
- `parseCellKey` (const, L119) [1] : Décode une clé "x,y" en cellule (inverse de cellKey ; sans alloc de tableau).
- `orthoNeighbors` (function, L125) [2] : Voisins orthogonaux (4-connexité).
- `neighbors8` (function, L135) [2] : Voisins 8-connexité (4 ortho + 4 diagonaux) — connexion au coin du jeu 45°.
- `tileToHT` (const, L143) [1] : 1 tuile-jeu = 2 cellules (½-tuile).
- `htToTile` (const, L144) [1]
### `src/engine/mer.ts` — CE QUE L'ARBRE DE TECHNOLOGIE OUVRE EN MER (22/12/2026, lu dans `assets.xml`).
- `ZoneMer` (type, L16) [2]
- `PORTEE_MER` (const, L17) [0]
- `avecMer` (function, L20) [2] : L'île telle que la partie la laisse bâtir en mer.
### `src/engine/reseauRoutier.ts` — LE RÉSEAU ROUTIER EN GRAPHE
- `Trame` (interface, L46) [6] : Les dimensions seules : la géométrie des contacts n'a pas besoin des routes.
- `trameDe` (const, L53) [1]
- `ReseauRoutier` (interface, L55) [4]
- `reseauVide` (function, L65) [3] : Réseau sans route, ou posé sur un masque `droite` existant (le `roadAt` d'un moteur).
- `poserLosange` (function, L69) [5]
- `retirerLosange` (function, L74) [2]
- `tailleReseau` (const, L80) [5] : Nombre total d'identifiants : cases droites puis coins.
- `idDroite` (const, L82) [2]
- `idLosange` (const, L83) [3]
- `estLosange` (const, L84) [3]
- `coinDe` (function, L86) [5] : Coin (X, Y) du losange `id`.
- `estRoute` (const, L91) [3]
- `idDeRoute` (function, L100) [3] : Identifiant de la case de route `t` (`t.losange` : losange centré sur le coin (x, y)), −1 hors grille.
- `routeDe` (function, L106) [4] : La case de route du nœud `id`.
- `reseauDeRoutes` (function, L113) [5] : Réseau des routes d'un plan ; celles hors de la grille sont ignorées.
- `routesDuReseau` (function, L125) [2] : Les routes du réseau en cases de plan : les droites dans l'ordre des indices, puis les losanges.
- `noeudsAuContact` (function, L157) [2] : CONTACT D'UN BÂTIMENT : tous les nœuds (route ou non) au contact de la case de bâtiment `id` — par un côté entre objets…
- `noeudsAuContactDeCase` (function, L168) [2] : Les nœuds au contact de la case droite (x, y), qui peut déborder de la grille (une emprise de bâtiment côtier, par exem…
- `noeudsAuContactRect` (function, L185) [3] : Les nœuds au contact d'une emprise droite rectangulaire [x, x+w) × [y, y+h) : - les cases droites qui partagent un côté…
- `routesAuContactRect` (function, L219) [4] : Les routes au contact d'une emprise droite rectangulaire, dans l'ordre de `noeudsAuContactRect`.
- `routesAuContact` (function, L227) [4] : Les routes au contact de la case de bâtiment `id` : ses points de départ.
- `noeudsLies` (function, L241) [2] : ARÊTES DU GRAPHE : tous les nœuds (route ou non) liés au nœud `id` s'ils portaient une route.
- `noeudsLiesDuReseau` (function, L261) [1] : `noeudsLies`, sans les losanges candidats quand le réseau n'en porte aucun : pour les tracés droits qui explorent le te…
- `voisins` (function, L271) [12] : Les routes voisines de la route `id` dans le graphe.
- `losangeSur` (function, L303) [3] : Le premier losange de route qui recouvre la case droite `c`, ou −1.
- `casesAuContact` (function, L317) [5] : Les cases droites au contact du nœud `id` : celles qu'une route atteinte sert, puisqu'un bâtiment droit qui en occupe u…
- `casesSousLosange` (function, L327) [2] : Les 4 cases droites dont le losange (X, Y) couvre la moitié.
- `degre` (function, L332) [3] : Nombre de routes voisines.
- `COUT_LOSANGE` (const, L341) [0] : Longueur d'un losange de route : la portée est une longueur de trajet.
- `coutDe` (const, L343) [1] : Coût d'un nœud de route dans un trajet : 1 pour une case droite, √2 pour un losange.
- `Parcours` (interface, L353) [1] : Un parcours réutilisable : `dist` (−1 non atteint ; sinon la longueur du trajet, source comprise : 1 pour une source dr…
- `creerParcours` (function, L359) [6]
- `parcourir` (function, L374) [7] : PORTÉE le long des routes : les nœuds dont le trajet depuis une source, source comprise, ne dépasse pas `budget` (1 par…
- `FileDeNoeuds` (class, L419) [1] : File de priorité (tas binaire) sur (longueur, ordre d'arrivée).
### `src/engine/roads.ts` — LE TYPE DE ROUTE ALLONGE LA PORTÉE DES SERVICES
- `RoadType` (type, L20) [21]
- `ROAD_TYPES` (const, L22) [1]
- `DEFAULT_ROAD_TYPE` (const, L28) [2]
- `roadFactor` (const, L30) [2]
- `planningRange` (function, L39) [16] : Portée de PLANIFICATION d'un bâtiment, en cases de route du type donné.
- `porteeDeTrajet` (function, L49) [2] : Portée en LONGUEUR de trajet, sans arrondi : pour un réseau qui mêle cases droites (1) et losanges diagonaux (√2, cf.
### `src/engine/rules.ts`
- `DefLookup` (type, L38) [33]
- `makeLookup` (function, L72) [55]
- `canPlace` (function, L104) [3] : Peut-on poser `def` en (x,y,rot) ?
- `terrainConvient` (function, L148) [8] : Le terrain convient-il à `def` posé en (x, y) ?
- `rootedRoadSet` (function, L176) [17] : Ensemble des cases de route reliées à un comptoir (roadRoot), via BFS sur le réseau (4-connexité).
- `roadConnected` (function, L236) [14] : Le bâtiment touche-t-il une route reliée au comptoir ?
- `FieldResult` (interface, L266) [0]
- `validateFields` (function, L275) [6] : Valide le champ d'un bâtiment : assez de cases, connectées, touchant le bâtiment.
- `computeRadiusCoverage` (function, L437) [8] : Cases couvertes par le rayon de chaque bâtiment d'influence.
- `BuildingIssues` (interface, L464) [1]
- `validateLayout` (function, L486) [5] : Valide toute la disposition, renvoie les problèmes par bâtiment.

## src/formes

### `src/formes/chaine.ts` — Bâtiments de la chaîne à poser sur leur emplacement (mine, côte, rivière, marais).
- `Chaine` (interface, L5) [0]
- `chaineDe` (function, L16) [2] : La chaîne qui alimente `ateliers` bâtiments du bien voulu, au plus juste : deux boulangeries demandent deux fermes, pas…
- `charbonDe` (function, L37) [1] : Charbon brûlé et charbon produit par ces bâtiments, par minute.
### `src/formes/champs.ts` — PARTAGE DU TERRAIN LIBRE ENTRE LES FERMES : à chacune un champ d'un seul tenant, au compte exact.
- `Ferme` (interface, L11) [7]
- `faireChamps` (function, L17) [2] : Rend les cases de chaque ferme (et les marque FIELD), ou `null` si l'une n'est pas servie.
### `src/formes/formes.ts` — FORMES : les agencements les plus compacts d'un petit groupe de bâtiments, sans île.
- `LigneForme` (interface, L21) [4]
- `Enclos` (interface, L24) [2] : Enclos d'un élevage : un bâtiment à part entière, sans route.
- `Forme` (interface, L26) [3]
- `ResultatFormes` (interface, L42) [3]
- `PARTS` (const, L60) [1] : Parts de la recherche, une par calcul parallèle.
- `posable` (const, L64) [9]
- `surfaceUtile` (const, L69) [2] : Cases qu'un bâtiment occupe avec ce qui l'accompagne.
- `reunir` (function, L326) [1] : Réunit les parts d'une recherche : ce qui met tout à portée l'emporte sur le reste.
- `chercherFormes` (function, L333) [2] : Les formes les plus compactes d'un groupe de bâtiments, la meilleure en tête.
### `src/formes/formesWorker.ts`
- `FormesRequete` (interface, L6) [1]
- `FormesMsg` (type, L7) [1]
### `src/formes/runFormes.ts` — Cherche les formes hors du fil de l'interface, une part de la recherche par Web Worker.
- `runFormes` (function, L5) [1]

## src

### `src/main.tsx`

## src/model

### `src/model/entrepot.ts` — ENTREPÔT DE L'ÎLE, du bon monde.
- `estEntrepot` (const, L19) [3] : Un entrepôt, de l'un ou l'autre monde.
- `pickWarehouseDef` (function, L21) [4]
### `src/model/factories.ts` — Identifiant unique court (suffisant côté client).
- `uid` (function, L6) [54]
- `makeGrid` (function, L11) [10]
- `emptyLayout` (function, L20) [4] : Layout vide pour l'éditeur : grille ½-tuile (cellsPerTile=2) afin que la construction 45° soit possible d'emblée (cf.
- `resizeGridShape` (function, L29) [2] : Redimensionne une grille en PRÉSERVANT le terrain : re-clippe les masques par-case (usable/water/rivers) et filtre les…
- `makeBuildingDef` (function, L50) [9]
- `placeBuilding` (function, L65) [3]
### `src/model/serialize.ts`
- `SaveFile` (interface, L3) [1]
- `toSaveFile` (function, L10) [0]
- `serialize` (function, L14) [3]
- `parse` (function, L18) [6]
- `RefIssues` (interface, L29) [0]
- `findOrphanRefs` (function, L39) [2] : Vérifie l'intégrité référentielle d'une disposition : tout `defId` doit exister dans le catalogue et tout champ doit po…
### `src/model/types.ts`
- `Rotation` (type, L5) [10]
- `RadiusKind` (type, L7) [0]
- `RadiusSpec` (interface, L9) [0]
- `FieldSpec` (interface, L14) [1]
- `ProductionGood` (interface, L21) [0]
- `ProductionSpec` (interface, L26) [0]
- `BuildingDef` (interface, L33) [103] : Définition catalogue : gabarit réutilisable d'un type de bâtiment.
- `PlacedBuilding` (interface, L91) [28] : Instance d'un bâtiment posé sur la grille.
- `FieldTile` (interface, L100) [6]
- `AIRE_LIBRE` (const, L112) [8] : `fieldType` d'une case d'AIRE LIBRE : la terre qu'un bûcheron ou un rucher (`freeArea`) doit garder nue autour de lui.
- `RoadTile` (interface, L114) [15]
- `AqueductTile` (interface, L126) [4] : Tuile de conduite d'aqueduc (réseau d'eau, distinct des routes).
- `GridSlot` (interface, L133) [1] : Slot de ressource du terrain (montagne/rivière/marais) — extrait du jeu.
- `GridShape` (interface, L142) [44] : Grille de forme libre : masque des cases utilisables.
- `Layout` (interface, L159) [32]
- `Catalog` (type, L170) [10] : Catalogue persistant des définitions de bâtiments.
- `Cell` (interface, L172) [2]

## src/monde

### `src/monde/calcul.ts` — CALCULER UN MONDE
- `Executeurs` (interface, L47) [3]
- `PlanPose` (interface, L52) [0]
- `IleCalculee` (interface, L60) [4]
- `Flux` (interface, L87) [1]
- `Deficit` (interface, L88) [0]
- `ResultatMonde` (interface, L90) [4]
- `OptionsCalcul` (interface, L105) [0]
- `VERSION_CALCUL` (const, L120) [1] : VERSION DES MOTEURS, dans l'empreinte de chaque île.
- `capaciteCote` (function, L164) [4] : Combien d'exemplaires d'un bâtiment côtier la côte de l'île accueille, posés seuls et serrés : la règle de terrain de l…
- `versProductrice` (function, L205) [0] : Une île en île de production : ce que la répartition et la pose savent d'elle.
- `sansEmplacementsInactifs` (function, L248) [1] : L'île telle qu'elle est DANS LA PARTIE : sans les emplacements que le générateur de carte n'a pas activés (lus dans une…
- `taxeFonciere` (function, L260) [1] : Taxe foncière d'une île, par minute, au cran Faible.
- `valeurPour` (function, L280) [0] : Valeur d'une île pour un objectif, plus grand = meilleur.
- `meilleurDieu` (function, L297) [2] : LE DIEU D'UNE ÎLE PRINCIPALE : le meilleur de ses plans, un par dieu, selon l'objectif de la partie, escompté du risque…
- `reaffecterMines` (function, L394) [1] : LES MINES DES ÎLES PRINCIPALES SUIVENT CE QUI MANQUE AU MONDE
- `ConseilPrincipale` (interface, L438) [1]
- `conseillerPrincipales` (function, L461) [2] : CONSEILLER L'ÎLE PRINCIPALE (exigence E5)
- `calculerMonde` (function, L481) [3]
- `nomIle` (const, L820) [7] : Nom lisible d'une île de la configuration.
- `nomPalier` (const, L821) [1]
### `src/monde/configuration.ts` — CONFIGURATION D'UN MONDE
- `Propriete` (type, L25) [2] : À qui est l'île.
- `PROPRIETES` (const, L26) [1]
- `LIBELLES_PROPRIETE` (const, L27) [2]
- `RoleIle` (type, L32) [0] : Rôle voulu par le joueur ; « auto » laisse le moteur décider (production, pour une île à lui).
- `ROLES` (const, L33) [3]
- `ServicesVille` (type, L35) [1]
- `IleDuMonde` (interface, L37) [8]
- `ObjectifPrincipale` (type, L69) [2] : Ce que maximisent les îles principales.
- `LIBELLES_OBJECTIF` (const, L70) [1]
- `Cran` (type, L76) [2] : Cran d'un réglage de partie (`datasets.xml` : Low 0, Medium 1, High 2).
- `CRANS` (const, L77) [3]
- `CranConsommation` (type, L79) [1] : La consommation a un cran de plus que l'entretien (`DCNeedConsumption` : VeryHigh 3).
- `CRANS_CONSOMMATION` (const, L80) [2]
- `LIBELLES_CRAN` (const, L81) [2]
- `FACTEUR_CONSOMMATION` (const, L83) [1] : `DifficultySettings/NeedConsumption/ConsumptionFactor` : les biens consommés par les maisons.
- `FACTEUR_ENTRETIEN` (const, L85) [1] : `DifficultySettings/Maintenance/MaintenancePercentage` : argent ET main-d'œuvre d'entretien.
- `FACTEUR_TAXE` (const, L88) [1] : `DifficultySettings/Taxes/LandTaxFactor` : la taxe foncière de chaque île possédée.
- `OUVRIERS_COMPTOIR` (const, L90) [2] : `DCDistributionWorkforce` (0 à 2) : les ouvriers que donne le comptoir.
- `LIBELLES_OUVRIERS_COMPTOIR` (const, L91) [1]
- `LIBELLES_ZONE_MER` (const, L94) [1] : Zone de construction en mer, selon la recherche (`engine/mer.ts`).
- `SurEau` (type, L98) [1] : Provinces où la recherche pose la production côtière entièrement sur l'eau.
- `LIBELLES_SUR_EAU` (const, L99) [1]
- `ReglagesPartie` (interface, L104) [4] : Réglages de la partie qu'un moteur d'île applique : ceux du monde et de l'onglet Planifier.
- `reglagesPartieParDefaut` (const, L114) [2] : Le préréglage standard du jeu (GUID 141149), sans aucune recherche.
- `facteursDePartie` (const, L118) [4] : Les facteurs, tels que les requêtes des moteurs les attendent.
- `grilleDePartie` (const, L123) [4] : L'île telle que la recherche de la partie la laisse bâtir en mer.
- `normaliserReglagesPartie` (function, L126) [2] : Frontière : un cran inconnu (stockage, fichier importé) revient au préréglage standard.
- `ReglagesMonde` (interface, L139) [1]
- `reglagesParDefaut` (const, L146) [0]
- `ConfigurationMonde` (interface, L150) [9]
- `paliersDeLaProvince` (const, L163) [1] : Paliers résidentiels d'une province, du plus dense au moins dense.
- `palierParDefaut` (const, L166) [4]
- `nouvelId` (const, L170) [1] : Identifiant court, unique dans la session (horodatage + compteur).
- `nouvelleConfiguration` (function, L173) [7]
- `nouvelleIle` (function, L179) [6]
- `provinceDe` (const, L184) [6] : Province d'une île de la configuration.
- `normaliserConfiguration` (function, L196) [3]
### `src/monde/etapes.ts`
- `ARGENT_DE_DEPART` (const, L23) [2] : Argent de départ d'une partie, selon son réglage : du plus généreux au plus dur.
- `ARGENT` (const, L25) [3] : Le bien « Deniers » des coûts : l'argent.
- `EtapeMonde` (interface, L27) [0]
- `etapesDuMonde` (function, L91) [2]
### `src/monde/fertilites.ts` — FERTILITÉS D'UNE ÎLE, rangées comme le joueur les lit en jeu : terrestres, maritimes, minières, de rivière (et, en Albion, de marais et de prairie).
- `CategorieFertilite` (type, L16) [0]
- `LIBELLES_CATEGORIE` (const, L18) [0]
- `FertiliteProposee` (interface, L39) [0]
- `fertilitesDeLaProvince` (function, L50) [2] : Fertilités qu'un bâtiment de la province exige, groupées par catégorie, dans l'ordre d'affichage.
- `fertilitesLisibles` (const, L78) [2] : Les fertilités d'une île, en clair (« lin, olives, Gisement de fer »).
### `src/monde/navires.ts` — NAVIRES PAR LIAISON.
- `Navire` (interface, L13) [1]
- `NAVIRES` (const, L14) [2]
- `NAVIRE_PAR_DEFAUT` (const, L16) [1] : La trirème : la coque la plus employée dans les sauvegardes mesurées.
- `Liaison` (interface, L23) [0]
- `allerRetour` (function, L40) [1] : Durée d'un aller-retour entre deux îles, en minutes.
- `liaisons` (function, L53) [6] : Une cale porte un seul bien et une pile au plus : chaque bien occupe donc au moins une cale.
### `src/monde/repartition.ts` — RÉPARTIR LA DEMANDE D'UN MONDE ENTRE SES ÎLES DE PRODUCTION
- `BienDebit` (interface, L22) [3]
- `IleProductrice` (interface, L24) [2]
- `OptionsRepartition` (interface, L41) [2]
- `AUCUNE_FERTILITE` (const, L64) [0] : Les moteurs d'île lisent une liste de fertilités VIDE comme « tout est présent » (convention de « Remplir l'île », où l…
- `fertilitesPourMoteur` (const, L65) [2]
- `devisIle` (function, L89) [2] : Le devis d'une île pour un objectif : bâtiments, ouvriers, biens de leurs maisons, imports.
- `terreDuDevis` (const, L104) [0] : Terre consommée par l'objectif : production et quartiers des ouvriers.
- `besoinsDuDevis` (function, L108) [2] : Ce qu'il faut AUSSI fournir à l'île pour qu'elle tienne son objectif : les biens de ses ouvriers et les matières premiè…
- `Repartition` (interface, L115) [1]
- `BudgetsPris` (type, L125) [1] : Ce qu'une répartition précédente a déjà pris sur les îles (passe de rattrapage).
- `cumulerBudgets` (function, L128) [2] : Cumule les budgets pris par deux répartitions successives.
- `repartir` (function, L155) [3] : Répartit la demande : l'ordre qui laisse le moins de manque, à égalité le plus rare d'abord.
- `nomDuBien` (const, L318) [1]
- `SuggestionAchat` (interface, L322) [1]
- `suggererAchats` (function, L344) [1] : Les îles à acheter qui couvriraient le plus de ce qui manque — choisies l'une après l'autre : la deuxième est jugée sur…

## src/monde/sauvegarde

### `src/monde/sauvegarde/filedb.ts` — FILEDB v3 — le format des données d'une sauvegarde (`data.a7s`, et chaque province dedans).
- `NoeudFileDb` (interface, L19) [2]
- `FiltreFileDb` (type, L25) [0]
- `lireFileDb` (function, L40) [2]
- `filtreChemins` (function, L94) [2] : Un filtre qui garde les chemins donnés et tout ce qui est dessous.
- `enfant` (const, L104) [1]
- `enfants` (const, L105) [3]
- `chemin` (const, L106) [23]
- `attribut` (const, L108) [18]
- `attributs` (const, L109) [23]
- `entier` (function, L112) [25] : Un entier little-endian signé, de la taille de la donnée (1, 2, 4 ou 8 octets).
- `entier64Texte` (function, L125) [1] : Un entier 64 bits signé, en texte (il ne tient pas dans un nombre JavaScript).
- `entiers32` (function, L131) [2] : Une suite d'entiers 32 bits little-endian.
- `texteUtf16` (const, L139) [1]
### `src/monde/sauvegarde/partie.ts` — IMPORT D'UNE SAUVEGARDE `.a8s` — les îles de la partie, leurs fertilités, leur propriétaire.
- `PROFIL_JOUEUR` (const, L29) [0]
- `PROFILS_HUMAINS` (const, L32) [0] : Les profils humains d'une partie (assets.xml : `Profile_Human_00` à `_03`).
- `joueursDeLaPartie` (function, L38) [2] : Les joueurs humains qui possèdent des îles : plus d'un, la partie est à plusieurs et il faut savoir lequel est l'utilis…
- `IleLue` (interface, L45) [0]
- `PartieLue` (interface, L62) [2]
- `ilesDeLaSession` (function, L76) [0] : Les îles d'une province, depuis le FileDB de sa session.
- `reglagesDeLaPartie` (function, L134) [1] : Réglages de la partie qui changent l'économie, dans `GameSetupManager/Setup…/value@id`.
- `rechercheAcquise` (function, L150) [0] : Ce que chaque joueur a cherché : les technologies qui changent un plan, et la pose en mer.
- `lirePartie` (function, L167) [2] : Lit une sauvegarde `.a8s` entière.
- `configurationDepuisPartie` (function, L204) [2] : La configuration d'un monde tirée d'une partie lue : îles, fertilités, propriétaires.
### `src/monde/sauvegarde/rda.ts` — ARCHIVE RDA « Resource File V2.2 » — le conteneur d'une sauvegarde `.a8s` (et des archives du jeu).
- `FichierRda` (interface, L23) [0]
- `inflerZlib` (function, L40) [1] : Décompresse un flux zlib (RFC 1950), dans le navigateur comme sous Node.
- `fichierDeSauvegarde` (function, L62) [2] : Le contenu d'un fichier de sauvegarde (`data.a7s`…) : son flux zlib, sans la fin de 12 octets qui fait échouer `Decompr…
- `lireIndexRda` (function, L89) [1] : Le répertoire de l'archive.
- `extraireRda` (function, L124) [1] : Le contenu d'un fichier de l'archive, déchiffré et décompressé par l'archive si besoin.

## src/monde

### `src/monde/stockage.ts` — STOCKAGE DES CONFIGURATIONS DE MONDE — IndexedDB.
- `DepotMondes` (interface, L15) [1]
- `depotEnMemoire` (function, L29) [1]
- `depotMondes` (function, L70) [1] : Le dépôt de l'application : IndexedDB si possible, sinon en mémoire.
- `lireExport` (function, L77) [2] : Contenu d'un fichier d'export : une configuration, ou une liste.

## src/optimizer

### `src/optimizer/cadreDiagonal.ts` — LE REPÈRE DIAGONAL
- `CadreDiagonal` (interface, L20) [1]
- `cadreDe` (function, L31) [2]
- `centreDroit` (function, L37) [3] : Coin de la grille droite au centre de la case diagonale (c, r).
- `versDiagonalPoint` (function, L43) [2] : Point continu de la grille droite → coordonnées continues de la grille diagonale.
- `versDroitPoint` (function, L48) [1] : Point continu de la grille diagonale → grille droite.
- `polygoneDroit` (function, L57) [1] : Les 4 sommets, en coordonnées de la grille droite, d'un rectangle de cases diagonales [c, c+w) × [r, r+h) : un losange…
- `grilleDiagonale` (function, L71) [5] : La grille d'une île (en cases droites) vue dans le repère diagonal.
- `hauteursDiagonales` (function, L104) [2] : Hauteurs (une par case droite) → une par case diagonale : la plus haute des 4 chevauchées.
- `catalogueDiagonal` (function, L129) [6] : Le catalogue à l'échelle du repère diagonal : emprises divisées par √2 et arrondies (3 → 2, mesuré en jeu), portées euc…
### `src/optimizer/doublons.ts` — COPIES EN TROP D'UN MÊME SERVICE
- `copiesEnTrop` (function, L13) [4]
### `src/optimizer/effetsVoisins.ts` — Ce que les bâtiments alentour (ateliers, mines, fermes) donnent à chaque maison, à vol d'oiseau de centre à centre.
- `effetsVoisins` (function, L12) [4]
### `src/optimizer/emplacements.ts` — Pose d'un bâtiment d'emplacement : coin haut-gauche et orientation.
- `PoseEmplacement` (interface, L4) [0]
- `posesSurEmplacement` (function, L26) [5] : UN EMPLACEMENT EST UN ENDROIT PRÉDÉFINI
- `facadeDe` (function, L67) [2] : FAÇADE d'une pose : la rangée de cases le long du grand côté qui donne sur le plus de terre constructible.
### `src/optimizer/halfTileAdapter.ts` — Adaptateur ½-tuile ⇄ tuile pour l'optimiseur.
- `gridWithObstacles` (function, L22) [4] : Marque l'emprise des bâtiments donnés comme NON constructible (obstacle) sur une copie de la grille.
- `downscaleGrid` (function, L44) [35] : Inverse de upscale2x : ½-tuile → tuile (coin haut-gauche de chaque bloc 2×2).
- `upscaleBuildings` (function, L76) [1] : Bâtiments tuile → ½-tuile : position ×2 (l'emprise re-double via cellsPerTile=2).
- `upscaleTiles` (function, L81) [1] : Tuiles (route/champ/aqueduc) tuile → ½-tuile : 1 tuile → bloc 2×2 (route large 1 tuile).
- `scaleResultToHalfTile` (function, L92) [4] : Reprojette un résultat de plan d'île (tuile) en ½-tuiles si la grille d'origine l'était.
### `src/optimizer/invariants.ts`
- `TERRE_VIDE_MAX` (const, L17) [0] : Part de terre constructible laissée vide au-delà de laquelle un plan est suspect.
- `Severity` (type, L38) [0] : CE QU'UN PLAN D'ÎLE DOIT RESPECTER
- `Violation` (interface, L40) [1]
- `PlanContext` (interface, L47) [0]
- `checkPlan` (function, L60) [4] : Toutes les règles, dans l'ordre du catalogue.
- `groupByRule` (function, L328) [1] : Regroupe des violations par règle, pour l'inventaire.
### `src/optimizer/islandPlan.ts` — Choix des services à poser : - "auto" (défaut) : RECHERCHE DE RECETTE — on énumère les sous-ensembles minimaux qui franchissent les seuils du palier,…
- `IslandPlanRequest` (interface, L39) [9]
- `ImportGood` (interface, L206) [0]
- `IslandPlanResult` (interface, L212) [8]
- `planIsland` (const, L321) [2] : `calculPlanIle` sur place, d'un seul fil.
- `planIslandImport` (const, L598) [20] : Le plan d'une île, trame droite.
### `src/optimizer/islandPlanWorker.ts`
- `IslandPlanMsg` (type, L7) [1]
### `src/optimizer/kontor.ts` — COMPTOIR (kontor) — racine du réseau de routes et point d'entrée des marchandises.
- `pickKontorDef` (function, L38) [5] : Comptoir canonique du catalogue.
- `KontorReservation` (interface, L52) [0]
- `reserveKontor` (function, L70) [6] : Réserve une emprise de comptoir sur la CÔTE : toutes les cases sur la terre, au moins une case du périmètre sur la mer.
- `keepMainLandmass` (function, L236) [5]
- `KontorPlacement` (interface, L290) [0]
- `connectKontor` (function, L304) [4] : Pose le comptoir réservé et le raccorde au réseau routier produit par le moteur.
- `repairRoadConnectivity` (function, L443) [2] : RÉPARATION DE CONNEXITÉ du réseau routier.
- `OptionsLiaison` (interface, L708) [0] : Options de tracé des liaisons (comptoir, réparation des îlots).
- `PRIX_CASE_RASEE` (const, L730) [0] : UNE MAISON RASÉE COÛTE PLUS QU'UN DÉTOUR
### `src/optimizer/localProd.ts` — PRODUCTION FINALE SUR L'ÎLE — dépenser le budget d'attributs.
- `posableEnVille` (const, L28) [2] : Un atelier qui tient entre les maisons.
- `LocalProdOptions` (interface, L30) [1]
- `LocalWorkshop` (interface, L71) [1]
- `LocalProdResult` (interface, L89) [0]
- `planLocalProduction` (function, L119) [1] : Pose des ateliers de production finale tant que le bilan d'attributs de l'île le permet.
- `netOf` (function, L443) [1] : BILAN DES BIENS d'un ensemble d'ateliers : positif = produit ici, négatif = à acheminer en plus pour l'alimenter.
### `src/optimizer/maillageTriangles.ts` — LE MAILLAGE COMMUN : 4 TRIANGLES PAR CASE
- `HAUT` (const, L17) [2]
- `triangle` (const, L20) [2] : Indice du triangle `t` de la case droite (x, y).
- `trianglesDuCoin` (function, L23) [3] : Les 8 triangles d'une case diagonale centrée sur le coin (X, Y) de la grille droite.
- `trianglesDeCase` (const, L37) [1] : Les 4 triangles d'une case droite.
- `Occupation` (interface, L41) [1] : Ce qui occupe un triangle : -1 libre, sinon l'indice de l'objet (bâtiment ou route).
- `occupation` (function, L56) [12] : Projette un plan sur le maillage.
### `src/optimizer/planLattice.ts`
- `LatticeOpts` (interface, L21) [1]
- `SPINE_STEP` (const, L104) [0] : Espacement des épines verticales du peigne de routes.
- `HousePlot` (interface, L112) [2] : Une PARCELLE bâtie et les paliers qu'elle peut légalement accueillir, d'après les services qui la couvrent.
- `hostableTiers` (const, L126) [1] : Paliers qu'au moins une parcelle sait accueillir — le VIVIER de la cascade.
- `LatticeResult` (interface, L132) [1]
- `planLattice` (function, L189) [15]
### `src/optimizer/planQuality.ts` — QUALITÉ D'UN PLAN : CE QUE LE SOL DEVIENT
- `PlanRole` (type, L24) [0] : Rôle d'un bâtiment dans le plan, du point de vue de l'usage du sol.
- `roleOf` (function, L32) [3] : Rôle d'un bâtiment.
- `PlanQuality` (interface, L41) [2]
- `planQuality` (function, L56) [11] : Mesure l'usage du sol d'un plan.
- `Regroupement` (interface, L121) [1] : REGROUPEMENT ET ESPACEMENT DES SERVICES
- `regroupement` (function, L149) [4] : Mesure le regroupement des services d'un plan.
### `src/optimizer/plansAuChoix.ts` — PLANS AU CHOIX
- `PlanComparable` (interface, L19) [1] : Ce qu'un plan doit exposer pour être comparé.
- `Critere` (type, L28) [1]
- `LIBELLE_CRITERE` (const, L30) [1]
- `valeurCritere` (function, L38) [0] : Valeur d'un critère, PLUS GRAND = MEILLEUR (le bilan est la sévérité changée de signe).
- `PlanChoisi` (interface, L73) [0]
- `choisirPlansContrastes` (function, L83) [2] : Jusqu'à `max` plans contrastés, le `recommande` en tête — celui que la règle du moteur désigne ; les autres sont pris s…
### `src/optimizer/prixDuBilan.ts` — PRIX DU BILAN par défaut (cf.
- `PRIX_DU_BILAN` (const, L12) [3]
### `src/optimizer/recipes.ts` — CHOIX DE LA RECETTE DE SERVICES.
- `Recipe` (interface, L40) [0]
- `landTax` (function, L60) [3] : Taxe foncière d'un service : fraction d'île qu'occupent ses copies quand il pave l'île.
- `RecipeOptions` (interface, L69) [0]
- `candidateRecipes` (function, L124) [3] : Recettes candidates pour un palier cible, triées par population ESTIMÉE décroissante.
### `src/optimizer/roadCleanup.ts` — ÉLAGAGE DES CULS-DE-SAC
- `pruneDeadEnds` (function, L25) [4]
### `src/optimizer/runIslandPlan.ts` — Lance le planificateur d'île dans un Web Worker (UI non bloquée).
- `AnyIslandPlanResult` (type, L5) [2]
- `runIslandPlan` (function, L8) [4]
### `src/optimizer/slotPlan.ts` — EXPLOITATION DES EMPLACEMENTS DE TERRAIN LAISSÉS LIBRES.
- `SlotPlanOptions` (interface, L39) [0]
- `ExploitedSlot` (interface, L87) [1]
- `SlotPlanResult` (interface, L100) [0]
- `pickSlotBuilding` (function, L133) [3] : Meilleur bâtiment pour un type de slot : celui dont la production a la plus forte VALEUR MARCHANDE par minute (débit ×…
- `reserverEmplacements` (function, L173) [1] : La grille sans l'emprise des exploitations de rivière et de marais : la ville posée d'abord les murait de routes et de…
- `planSlots` (function, L183) [4]
### `src/optimizer/streetGrid.ts` — Primitives de grille/rue des moteurs de placement — partagées entre planLattice et packPlan jusqu'au retrait de ce dernier (2026-10-29).
- `StreetGridParams` (interface, L26) [0]
- `ReachState` (interface, L50) [2] : TypeCov minimal commun (le défunt packPlan y ajoutait `covered`).
- `Footprint` (type, L63) [2]
- `makeStreetGrid` (function, L65) [3]
### `src/optimizer/types.ts` — Un plan à poser dans l'éditeur (`applyOptimization`).
- `OptimizeResult` (interface, L9) [1]
### `src/optimizer/viability.ts` — CE MODULE EST LA SEULE SOURCE DE VÉRITÉ SUR « VIABLE »
- `BRUIT_VITAL` (const, L50) [6] : PLANCHER DE BRUIT DU MODÈLE D'ATTRIBUTS
- `verdictViable` (const, L58) [4] : VERDICT du plan LIVRÉ : tolérance joueur + plancher de bruit, par maison.
- `severiteVitale` (const, L72) [5] : DÉFICIT VITAL LE PLUS PROFOND, PAR MAISON
- `SEVERITE_INGERABLE` (const, L91) [1] : SÉVÉRITÉ au-delà de laquelle une ville est tenue pour ingérable, en points vitaux par maison.
- `populationEffective` (const, L113) [2] : POPULATION EFFECTIVE : LA POPULATION, ESCOMPTÉE DU RISQUE QU'ELLE PORTE
- `Weighed` (interface, L126) [2] : Une maison candidate, réduite à ce dont la sélection sous contrainte a besoin.
- `ViabilityOpts` (interface, L160) [0] : Réglages du garde-fou.
- `viableSubset` (function, L176) [3]
### `src/optimizer/waterPlan.ts` — Réseau d'eau (cf.
- `WATER_CAPACITY` (const, L25) [1]
- `MAX_RUN` (const, L26) [3]
- `CLIMB_MARGIN_Q` (const, L31) [0] : Marge de MONTÉE tolérée (en unités de hauteur quantifiée, 1 q = 16 unités jeu) : l'eau ne coule pas vers plus haut que…
- `DEBORD_AQUEDUC` (const, L45) [1] : DÉBORD HORS DE LA TERRE CONSTRUCTIBLE, en cases.
- `MOUNTAIN_BLOCK_RADIUS` (const, L50) [1] : Rayon (Chebyshev) de la zone montagne autour d'un slot : bloquée pour les moteurs de placement, mais posable/traversabl…
- `WaterConsumerReport` (interface, L60) [1]
- `WaterPlanResult` (interface, L67) [3]
- `estCiterne` (const, L104) [4] : SEULE LA CITERNE SE RELIE À L'AQUEDUC.
- `waterDemandOf` (const, L107) [1] : Unités d'eau qu'un bâtiment prélève sur sa source (0 s'il n'en consomme pas).
- `needsWater` (const, L110) [4] : Le bâtiment a-t-il besoin du réseau d'eau ?
- `consommateursASec` (function, L116) [4] : Consommateurs obligatoires À SEC d'un plan posé : aucune citerne touchant une conduite à portée de rue.
- `blockMountains` (function, L151) [6] : Réserve les emplacements de montagne dans une COPIE du masque usable — à donner aux moteurs de placement pour qu'ils n'…
- `planWater` (function, L184) [6] : Planifie le réseau d'eau pour une disposition donnée : pose les sources sur les slots montagne, trace les conduites en…
### `src/optimizer/workforceLedger.ts` — CASCADE DE MAIN-D'ŒUVRE — le grand-livre qui décide quelles maisons deviennent ouvrières.
- `Conversion` (interface, L32) [0] : Une conversion retenue, pour restitution à l'utilisateur.
- `SettleResult` (interface, L39) [0]
- `WorkforceLedger` (class, L69) [2]

## src/persist

### `src/persist/json.ts` — Télécharge la disposition + catalogue en fichier JSON.
- `exportJson` (function, L5) [1]
- `importJson` (function, L16) [1] : Ouvre un sélecteur de fichier et renvoie le contenu parsé.
### `src/persist/local.ts`
- `saveState` (function, L17) [1] : Sauvegarde auto dans le navigateur (localStorage).
- `migrateV7toV8` (function, L26) [2] : Suréchantillonne un layout TUILE (v7) en ½-tuiles (v8) : tout ×2, masques upscale2x.
- `loadState` (function, L99) [2]
- `clearState` (function, L124) [0]
### `src/persist/party.ts`
- `PartyState` (interface, L7) [1]
- `emptyParty` (const, L14) [1]
- `normalizeParty` (function, L17) [1] : Normalise une valeur brute en PartyState valide (défauts si champs manquants/invalides).
- `loadParty` (function, L28) [1]
- `saveParty` (function, L36) [1]
### `src/persist/png.ts` — Exporte un canvas en image PNG téléchargée.
- `exportPng` (function, L2) [1]

## src/prodlayout

### `src/prodlayout/basket.ts` — LE PANIER — ce que l'utilisateur a choisi, littéralement.
- `BasketLine` (interface, L13) [3]
- `Basket` (interface, L18) [2]
- `GoodFlow` (interface, L23) [0] : Un débit de bien, en unités par minute, exact.
- `Advisory` (interface, L30) [2] : Ce que le module ne peut pas vérifier hors terrain — signalé, jamais bloquant.
- `Balance` (interface, L35) [1]
- `normalizeBasket` (function, L49) [7] : Panier canonique : doublons fusionnés, comptes tronqués à l'entier, comptes ≤ 0 écartés, ordre total par defId.
- `balanceBasket` (function, L69) [4] : Production moins consommation, bien par bien, en rationnels exacts.
### `src/prodlayout/chain.ts` — DONNÉES DE CHAÎNE — la seule porte de ce module vers les données économiques.
- `eco` (const, L33) [3]
- `ratePerMin` (const, L36) [6] : Débit d'un bâtiment pour un bien, en unités par minute.
- `pickProducer` (function, L43) [9] : Producteur d'un bien, en préférant la région demandée.
- `goodName` (const, L49) [15]
- `isProducer` (const, L59) [2] : Le bâtiment produit-il réellement quelque chose ?
### `src/prodlayout/complete.ts` — COMPLÉTER LE PANIER — un geste explicite, jamais un effet de bord.
- `completeBasket` (function, L27) [3]
### `src/prodlayout/exit.ts` — LA SORTIE DE ROUTE — la seule règle qui ne vienne pas du catalogue.
- `ExitSide` (type, L13) [5]
- `ExitPoint` (interface, L15) [2]
- `EXIT_SIDES` (const, L21) [1]
- `ensureExit` (function, L42) [2] : Garantit une case de route sur le bord `side`, reliée aux `seeds` en distance-rue.
### `src/prodlayout/fields.ts` — CHAMPS ET AIRES LIBRES — les deux exigences de surface que le catalogue déclare.
- `FarmClaim` (interface, L16) [0]
- `placerEnclos` (function, L36) [2] : Les enclos d'un élevage, en rectangles entiers : chacun touche le bâtiment ou un enclos déjà posé, le plus de contact d…
- `FieldCell` (interface, L67) [1]
- `fillFields` (function, L84) [4] : Le champ pousse D'UN SEUL TENANT depuis la ferme, en largeur : chaque case touche une case du champ ou le bâtiment ([IN…
- `reserveFreeArea` (function, L125) [3] : Réserve les cases libres à `radius` du bâtiment : plus rien ne s'y bâtira.
- `freeAround` (function, L153) [2] : Cases libres disponibles à `radius` du rectangle — sonde avant réservation.
- `reservedAround` (function, L172) [1] : Cases DÉJÀ réservées à `radius` du rectangle.
### `src/prodlayout/frac.ts` — Arithmétique rationnelle exacte.
- `Frac` (interface, L11) [2] : Rationnel réduit.
- `frac` (function, L18) [6]
- `addF` (const, L25) [2]
- `mulF` (const, L26) [2]
- `subF` (const, L27) [2]
- `divF` (const, L29) [2]
- `toNumber` (const, L34) [3]
- `commonMultiplier` (const, L39) [1] : Plus petit entier k ≥ 1 tel que k·f soit entier pour tout f — le lot parfait.
### `src/prodlayout/index.ts` — BLUEPRINTS DE PRODUCTION — la porte du module.
- `BasketPlanOptions` (interface, L21) [0]
- `BasketPlan` (interface, L32) [1]
- `pickWarehouse` (function, L51) [1] : Entrepôt canonique de la région : plus petit GUID, templates des deux mondes (`model/entrepot.ts`).
- `planFromBasket` (function, L80) [3] : Pose une commande libre de bâtiments : le plus petit plan ENTIÈREMENT servi, avec une sortie de route sur le bord deman…
### `src/prodlayout/occupancy.ts` — Grille d'occupation du blueprint.
- `FREE` (const, L7) [11]
- `BUILDING` (const, L8) [6]
- `ROAD` (const, L9) [7]
- `FIELD` (const, L10) [4]
- `RESERVED` (const, L12) [2] : Aire libre réservée autour d'un bâtiment à `freeArea` : traversable, jamais bâtie.
- `BLOCKED` (const, L21) [6] : Case hors de la FORME demandée : ni bâtie, ni traversée, ni comptée.
- `Occ` (interface, L23) [6]
- `makeOcc` (const, L29) [7]
- `inBox` (const, L35) [0]
- `at` (const, L39) [12] : Contenu d'une case, ou -1 hors limites.
- `setAt` (const, L42) [5]
- `fits` (function, L47) [5] : Le rectangle tient-il entièrement dans la boîte, sur des cases libres ?
- `fill` (function, L55) [49]
- `count` (function, L60) [40] : Nombre de cases portant une valeur donnée.
- `usableArea` (const, L67) [1] : Surface réellement disponible — le dénominateur honnête de l'efficacité.
### `src/prodlayout/pack.ts` — LE PLACEUR — glouton, à ordre total, sans une once d'aléa.
- `Rot0or90` (type, L28) [0]
- `Placement` (interface, L30) [0]
- `PackInput` (interface, L38) [3]
- `PackResult` (interface, L45) [2]
- `Copy` (interface, L74) [0] : Une copie à poser, dans l'ordre total de pose.
- `expandCopies` (function, L80) [2]
- `usefulArea` (function, L96) [2] : Surface utile estimée : emprises + champs + aires libres exigées.
- `tryBox` (function, L213) [3] : Pose la commande dans une boîte de dimensions données, et rend ce qui manque.
- `better` (function, L434) [5] : ORDRE TOTAL : servi, puis petit, puis carré.
### `src/prodlayout/roads.ts` — SQUELETTE ET PORTÉE.
- `SpineAxis` (type, L11) [0]
- `paintSkeleton` (function, L36) [4] : Épine dorsale à `spinePos` et branches perpendiculaires tous les `pitch`.
- `roadComponents` (function, L57) [1] : Étiquette les composantes de la voirie.
- `connectRoads` (function, L101) [2] : Raccorde les îlots de voirie à la composante principale, par le couloir LIBRE le plus court, en ligne droite.
- `adjacentRoads` (function, L150) [4] : Indices des cases ROUTE contiguës aux quatre côtés d'un rectangle.
- `touchesRoad` (const, L166) [4]
- `roadDistances` (function, L174) [6] : Distance-rue depuis un ensemble de graines.
### `src/prodlayout/search.ts` — LE CHOIX DE LA BOÎTE.
- `BoxSpec` (type, L16) [2]
- `searchBox` (function, L24) [2]
### `src/prodlayout/unmet.ts` — CE QUI MANQUE, CHIFFRÉ.
- `Unmet` (type, L11) [1]
- `PlanRefus` (interface, L19) [1]
- `direUnmet` (function, L26) [2] : Phrase lisible pour un manque — l'interface l'affiche telle quelle.

## src/render

### `src/render/draw.ts`
- `View` (interface, L5) [2]
- `HoverPreview` (interface, L11) [1]
- `DrawOpts` (interface, L19) [0]
- `gridToScreen` (const, L31) [0]
- `screenToGrid` (function, L51) [1]
- `cadrer` (function, L59) [2] : Vue qui montre toute l'île : on cadre la terre, pas la mer qui l'entoure.
- `CELL_MIN` (const, L76) [1] : Zoom le plus lointain : la carte continentale (1536 cases) y tient dans une fenêtre étroite.
- `drawScene` (function, L109) [2]
### `src/render/exportImage.ts` — View qui fait tenir TOUTE la grille (w×h cases) dans `maxPx`, marge incluse — indépendant du zoom/pan courant de l'éditeur.
- `fitView` (function, L9) [1]
- `renderFullCanvas` (function, L27) [1] : Rend la disposition ENTIÈRE sur un canvas hors-écran (toute l'île, pas le viewport visible).
- `downloadLayoutPng` (function, L50) [0] : Télécharge le rendu plein cadre d'un layout en PNG.

## src/state

### `src/state/store.ts`
- `Tool` (type, L21) [1]
- `useStore` (const, L113) [22]

## src/ui

### `src/ui/BuildingIcon.tsx` — Chemin relatif de l'icône (ex: "icons/xxx.png"), absent si non extraite.
- `BuildingIcon` (function, L22) [3] : Icône d'un bâtiment, avec repli automatique sur une pastille de sa couleur.
### `src/ui/Catalog.tsx`
- `Catalog` (function, L12) [10]
### `src/ui/CatalogEditor.tsx`
- `CatalogEditor` (function, L14) [1]
### `src/ui/CommandePlanner.tsx` — ONGLET COMMANDE — le joueur commande, le moteur dispose.
- `CommandePlanner` (function, L44) [1]
### `src/ui/CoveragePanel.tsx`
- `CoveragePanel` (function, L19) [1] : Diagnostic de couverture des services publics : rapport par service (% de résidences servies) et surlignage des maisons…
### `src/ui/EditorView.tsx` — Vue ÉDITEUR : catalogue, carte (outils et diagnostics flottants), et un panneau droit qui n'apparaît que s'il a quelque chose à dire : bâtiment sélec…
- `EditorView` (function, L12) [1]
### `src/ui/FormesView.tsx`
- `FormesView` (function, L25) [1] : FORMES — un outil à part : les agencements les plus compacts d'une chaîne ou d'un groupe de maisons, sans île ni plan.
### `src/ui/GridCanvas.tsx`
- `GridCanvas` (function, L9) [2]
### `src/ui/IslandPicker.tsx`
- `IslandPicker` (function, L13) [2]
### `src/ui/IslandPlanner.tsx`
- `IslandPlanner` (function, L41) [2]
### `src/ui/Modal.tsx` — Coquille de modale partagée : backdrop, stop-propagation, fermeture au clic backdrop, Escape, rôle/aria-modal et focus à l'ouverture.
- `Modal` (function, L15) [4]
### `src/ui/MondeView.tsx` — ONGLET MONDE — la planification globale d'une partie.
- `MondeView` (function, L52) [1]
### `src/ui/PlanifierView.tsx`
- `PlanifierView` (function, L23) [1] : Écran Planifier : un seul point d'entrée pour planifier une île, avec trois façons de le faire (commande à la main, rem…
### `src/ui/ProductionPlanner.tsx` — ÎLE DE PRODUCTION — le joueur demande des biens et un débit, le moteur de la commande pose.
- `ProductionPlanner` (function, L40) [1]
### `src/ui/RoadAudit.tsx` — Audit des données : liste tous les bâtiments marqués SANS route (`needsRoad === false`).
- `RoadAudit` (function, L17) [1]
### `src/ui/SidePanel.tsx`
- `SidePanel` (function, L8) [1]
### `src/ui/ToolPalette.tsx`
- `ToolPalette` (function, L21) [1] : Palette d'outils flottante (verticale) sur le canvas — remplace la barre horizontale.
### `src/ui/TopBar.tsx`
- `TopBar` (function, L16) [1]

## src/ui/components

### `src/ui/components/Attributs.tsx`
- `Attributs` (function, L23) [6] : Attributs de la ville, un par case ; en rouge, ceux qui sont en déficit.
### `src/ui/components/BatimentsVoulus.tsx` — Bâtiments que le joueur ajoute à la ville, en plus de ceux que le plan pose de lui-même.
- `BatimentsVoulus` (function, L15) [3]
### `src/ui/components/Biens.tsx` — Biens et débits par minute, en colonnes.
- `BienAffiche` (interface, L3) [0]
- `Biens` (function, L6) [11]
- `BiensEnLigne` (function, L21) [1] : Les mêmes, au fil du texte : dans une carte où ils ne sont qu'une ligne parmi d'autres.
### `src/ui/components/Chiffres.tsx` — Les chiffres qui jugent un plan, le plus important d'abord : il s'affiche en plus grand.
- `Chiffre` (interface, L3) [0]
- `Chiffres` (function, L6) [5]
### `src/ui/components/ChipMultiSelect.tsx` — Multiselect à chips : puces des sélectionnés (× pour retirer) + recherche + liste d'ajout.
- `ChipMultiSelect` (function, L14) [3]
### `src/ui/components/DieuSelect.tsx` — Dévotion : celle qu'atteindra l'île (sa Foi), ou un palier imposé.
- `ChoixDevotion` (type, L4) [4]
- `DieuSelect` (function, L23) [4] : Choix du dieu tutélaire et de sa dévotion.
### `src/ui/components/EtatVide.tsx` — Ce qu'un volet montre quand il n'a rien à montrer : où l'on en est et quoi faire.
- `EtatVide` (function, L7) [5]
### `src/ui/components/FormeSvg.tsx`
- `FormeSvg` (function, L22) [1] : Une forme dessinée case par case, pour la recopier en jeu : la grille se compte, la sortie est fléchée.
### `src/ui/components/Infobulle.tsx` — Colonnes étroites : l'infobulle s'ouvre à côté d'elles.
- `Infobulle` (function, L12) [3] : L'infobulle de l'application, montée une seule fois.
### `src/ui/components/IslandThumb.tsx` — VIGNETTE D'UNE ÎLE, pour la reconnaître d'un coup d'œil : terre constructible, relief, rivières et bande d'eau côtière, d'après les zones du jeu (`te…
- `IslandThumb` (function, L32) [5]
### `src/ui/components/PlanPreview.tsx` — Carte de prévisualisation d'un plan — colorée par PALIER ATTEINT, navigable, et capable de montrer la portée réelle d'un service au survol.
- `PlanPreviewProps` (interface, L26) [0]
- `PlanPreview` (function, L107) [4]
### `src/ui/components/PlansAuChoix.tsx`
- `PlansAuChoix` (function, L28) [1] : PLANS AU CHOIX : une carte par plan proposé, le recommandé d'abord.
### `src/ui/components/Provinces.tsx` — Latium ou Albion : ni les mêmes bâtiments, ni les mêmes paliers, ni les mêmes îles.
- `Provinces` (function, L7) [4]
### `src/ui/components/ReglagesPartieSelects.tsx`
- `ReglagesPartieResume` (function, L50) [2] : Réglages de la partie qui changent un plan, repliés en une ligne qui dit leur valeur : on les règle une fois, puis on l…
### `src/ui/components/RoadTypeSelect.tsx` — Choix du type de route d'un plan.
- `RoadTypeSelect` (function, L12) [6]
### `src/ui/components/RunPanel.tsx` — Un résultat est affiché : relancer n'est plus l'action principale, le bouton s'efface.
- `RunPanel` (function, L13) [4] : Bandeau d'action en bas des réglages, toujours visible : lancer, suivre, lire l'erreur.
### `src/ui/components/Segments.tsx` — Un choix parmi quelques-uns, tous visibles : province, propriétaire d'une île.
- `Segments` (function, L10) [2]
### `src/ui/components/chipFilter.ts` — Filtre pur : options dont le label matche `query` (insensible casse/accents), hors déjà sélectionnés.
- `Opt` (interface, L1) [1]
- `filterOptions` (function, L6) [2]
### `src/ui/components/placer-infobulle.ts` — Coin haut gauche de l'infobulle.
- `Cadre` (interface, L1) [0]
- `placerInfobulle` (function, L9) [2]

## src/ui/monde

### `src/ui/monde/AssistantMonde.tsx`
- `EtapeAssistant` (type, L19) [1] : ASSISTANT D'UNE CONFIGURATION DE MONDE — une grande fenêtre au premier plan, en trois étapes : le nom, les îles de la c…
- `AssistantMonde` (function, L33) [1]
### `src/ui/monde/ResultatMondeVue.tsx`
- `VueResultat` (type, L24) [1] : LE RÉSULTAT D'UN CALCUL DE MONDE : le bilan toujours visible, puis une vue à la fois.
- `BilanMonde` (function, L42) [1]
- `ResultatMondeVue` (function, L60) [1]

## src/ui

### `src/ui/nom-ile.ts` — Tailles d'île du jeu, de la plus petite à la plus grande ; l'identifiant de l'île les porte.
- `TAILLES` (const, L4) [2]
- `tailleDe` (const, L9) [0]
- `nomIle` (function, L12) [7] : « Moyenne 01 », « Continentale 01 (DLC) » : sans la province, que l'écran affiche déjà.
- `ilesParTaille` (function, L19) [3] : Îles d'une province, rangées par taille puis par nom ; celles du DLC après les autres.
### `src/ui/requete-remplir.ts`
- `NeedMode` (type, L11) [1] : Choix des services : recette cherchée pour les habitants, pour les maisons, ou tous les services.
- `ChoixRemplir` (interface, L14) [2] : Ce que le joueur a réglé dans « Remplir l'île » ; pourcentages de 0 à 100.
- `requeteRemplir` (function, L37) [2] : La requête du moteur : l'île sans les bâtiments verrouillés, aux réglages de la partie.

## src/ui/shell

### `src/ui/shell/AppShell.tsx`
- `AppShell` (function, L14) [1] : Coquille de l'application : nav latérale + barre du haut + contenu du mode courant.
### `src/ui/shell/NavRail.tsx`
- `NavRail` (function, L12) [1] : Barre de navigation : les modes de l'application.
