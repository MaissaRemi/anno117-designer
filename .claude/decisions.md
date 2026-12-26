# Décisions structurantes, et pourquoi

Chaque entrée : la décision, sa raison, où elle vit. Détail et mesures : `docs/REPRISE.md` et les
documents datés de `docs/superpowers/`. Les plus récentes en premier.

## Planification d'un monde

- **Les mines d'une île principale s'échangent après coup** (12/11, `reaffecterMines`) : le
  moteur d'île les choisit au prix de vente, sans connaître le monde. Plutôt que de replanifier
  l'île (dix à quarante secondes), on échange le bâtiment posé contre un autre de même
  emplacement, même emprise et même main-d'œuvre, pour le bien qui manque le plus. Les mines
  de montagne d'une province ont toutes la même emprise (8 × 3) et la même main-d'œuvre.
- **Un devis se corrige en le mesurant contre la pose** (11/11) : pour chaque bien, ce que la
  répartition promet à une île seule, puis ce que le moteur pose. Trois erreurs trouvées ainsi,
  aucune sur les fermes que l'on soupçonnait : l'aire libre oubliée, la côte, les emplacements.
- **La côte se compte en bâtiments, sur la carte** (11/11, `capaciteCote`) : un pourcentage de
  la bande d'eau par province promettait 30 marais salants là où 18 tiennent. La pose en tient
  77 à 86 % (`COTE_TENUE` = 0,75) ; côte et emplacements se comptent en bâtiments entiers.
- **L'île principale se conseille en la planifiant** (11/11, exigence E5) : chaque île à moi
  est posée seule en île principale par le vrai moteur, puis classée selon l'objectif de la
  partie. Aucun modèle d'estimation à entretenir ; quelques secondes par île, en parallèle.
- **Le rattrapage part du monde posé** (11/11) : ce qui manque est la consommation moins la
  production des plans réels, réparti sur trois tours au plus. Une île est jugée sur sa terre
  réellement prise et n'est écartée que pour le bien qu'elle n'a pas tenu.
- **La version des moteurs est dans l'empreinte** (11/11, `VERSION_CALCUL`) : à augmenter
  quand un moteur d'île change ce qu'il pose, sinon un monde déjà calculé garde ses vieux plans.

- **Lire la sauvegarde plutôt que la graine** (04/11/2026). La graine ne suffit pas : le tirage
  des îles et des fertilités se fait dans l'exécutable ; la sauvegarde contient le monde généré.
  Lecteur écrit dans le navigateur (`monde/sauvegarde/`) pour que l'utilisateur dépose son
  fichier sans rien installer.
- **Un emplacement inactif est retiré de l'île** (05/11). Données du jeu : les « Slot … » sont
  des objets de carte aléatoires, les « Fixed Slot … » toujours actifs. Hypothèse à confirmer en
  jeu : pas de source d'aqueduc sur un emplacement inactif.
- **Réglages de la partie appliqués au monde seulement** (05/11) : consommation et entretien,
  facteurs lus dans `DifficultySettings`. Les outils d'une île les appliquent aussi depuis le 22/12 (voir plus bas) en attendant ; les impôts ne sont pas appliqués, leur effet n'étant pas établi.
- **Le bilan du monde est le total de toutes les îles** (04/11, demandé par Rémi) ; une île de
  production n'est jamais jugée sur son propre argent, seulement sur ce qu'elle pose et loge.
- **Répartir sur des devis, poser ensuite** (30/10). Le devis d'une île coûte moins d'1 ms, la
  pose réelle des secondes : on répartit sur estimations (budgets terre 65 %, côte par province,
  emplacements partagés), on pose en parallèle, on rattrape une fois.
- **Suggestions d'achat au gain net** (30/10) : ce qu'une île couvrirait moins ce qu'elle
  réclamerait en retour ; sinon une île infertile semblait utile.
- **Première version sans navires** (Rémi) : flux en unités par minute, temps de trajet ignoré.
- **Les deux provinces dans une même configuration** : les besoins complets des Patriciens
  passent par l'Albion, ceux des Nobles par le Latium.

## Moteurs d'île

- **Le maximum d'une île de production se cherche en posant** (12/11, `commande/maximum.ts`) :
  aucune formule ne donne ce qu'une île tient (formes, côte, emplacements, quartiers
  d'ouvriers). Les débits sont des proportions ; on pose, on lit ce qui a tenu, on monte selon
  la terre restée libre ou on coupe en deux. Les proportions sont strictes : un bien borné
  par les emplacements plafonne tous les autres, et le plan le dit.
- **Un lot de production se coupe en demi-chaînes et se traite par niveau de taille** (11/11) :
  coupé entre ses lignes et en profondeur d'abord, une moitié ne produisait rien sans l'autre
  et le premier bien prenait toute la terre. Faute de rectangle libre, un petit lot est posé
  dans la forme de la terre libre.
- **L'aire libre fait partie du plan** (11/11) : cases de champ de type `AIRE_LIBRE`, limitées
  à l'aire exigée. Avant, elle n'existait que dans le placeur et le joueur voyait une terre vide.

- **Les exigences de Rémi passent avant le nombre d'habitants** (10/11, audit) : elles sont
  écrites dans `.claude/exigences.md` et tenues par le panneau `optimizer/qualite.panneau.test.ts`,
  dont les seuils ne se relâchent que sur une cause mesurée et écrite (Claude les règle seul, 24/12).
- **Îlots partiels dans « Ma commande », en dernier recours** (10/11) : un îlot entamé par la
  côte entre dans la ville comme îlot de services aux cases hors terre déjà prises, quand plus
  aucun îlot entier n'est rattachable. Sans eux un îlot écarté coupait les routes vers les îlots
  entiers derrière lui (333 Patriciens logés sur 450, 56 % de vide) ; mêlés aux entiers ils
  bordaient le relief et gênaient les aqueducs.
- **Trois façons de poser une commande, la première qui loge tout** (10/11) : copies espacées
  avec îlots partiels, copies resserrées sans, copies resserrées avec. Aucune ne gagne sur
  toutes les îles ; le choix se fait sur les maisons logées, mesurées avec les hauteurs.
- **Une copie de plus doit valoir sa portée** (10/11, `PART_GAIN` = 0,1) : un dixième de la
  capacité d'une copie, sinon elle se posait pour deux maisons de bordure. Loger la commande
  prime sur l'espacement.
- **Une grappe de petits services par tranche de portée** dans `planLattice` (10/11,
  `TRANCHE` = 1,25, choisi par Rémi) : un service moyen n'est plus répété au pas d'un puits, et
  les services de portées différentes ne sont plus collés. Moins de pâtés (75–83 % → 40–65 % en
  pavée) contre des maisons déplacées : autant au palier au total, mais pas île par île.
- **Jamais deux copies d'un même service côte à côte** dans `planLattice` (11/11) : une
  position à moins d'un quart de l'espacement permis d'une copie du même type est écartée
  (deux Temples à 23 cases en chemin de terre). Coût mesuré sur medium_01 en terre : 39 maisons
  au palier.

- **« Ma commande » comme chemin principal** (refonte du 26/10) : le joueur dit ce qu'il veut, le
  moteur dresse la nomenclature et dispose en îlots ; l'ancien moteur reste comme « Remplir
  l'île ». Raison : l'ancien décidait seul des services et ne disait pas ce qui manquait.
- **Bâtiments côtiers en trois zones** (04/11) : quai à terre, partie dans l'eau, reste libre ;
  lu dans les `.ifo`. Exiger la terre hors de l'eau interdisait les marais salants partout.
- **Productivité additive** (30/10, confirmé en jeu) : dieu + recherche + objets s'additionnent.
- **Trame mêlée en pause** (30/10) : le gain mesuré d'une île droite ici et en biais là est du
  même ordre que le bruit entre deux plans droits.
- **La portée est une longueur de trajet** (vérifié en jeu) : une case diagonale coûte ~1,4 pas.
  La règle « une case = un pas » était fausse et gonflait le gain de la diagonale.
- **Une maison rasée coûte plus qu'un détour** (`PRIX_CASE_RASEE` = 3) dans le raccordement au
  comptoir ; les poches murées restent vides.
- **Le bilan d'attributs est rapporté, pas imposé** par défaut : l'ancien garde-fou rasait
  jusqu'à neuf maisons sur dix sur une règle jamais vérifiée en jeu.
- **Plans au choix** : le moteur évalue des dizaines de plans ; il en montre jusqu'à trois
  contrastés (front de Pareto) au lieu d'un seul selon une règle fixée d'avance.

## Données et outillage

- **Aucune valeur tapée à la main** : tout vient des archives du jeu (`tools/`). Une règle de jeu
  se vérifie dans les fichiers, ou se demande à Rémi qui la teste en jeu.
- **Emprises = `BuildBlocker`**, pas la boîte englobante du modèle 3D (qui gonflait 74 % des
  bâtiments d'une case par axe).
- **Moteurs en cases entières, éditeur en demi-cases** : les moteurs et leurs golden restent
  inchangés ; un adaptateur fait la conversion.
- **Données extraites versionnées** : l'application et les tests tournent sans le jeu installé.
- **Albion et Latium ne se transposent pas** : jamais appliquer une mesure de l'un à l'autre.

## Documentation

- **`REPRISE.md` ne porte que l'état et la suite** (11/11) : il est chargé à chaque session.
  Le détail d'un chantier terminé part dans `docs/archive/`, avec les anciens audits et les
  anciens documents d'état ; `docs/superpowers/` garde les conceptions et plans datés.

## Campagne du 12/11/2026 (carte blanche de Rémi, code délégué à des agents Opus)

- **Un calage de la trame n'est gardé que sans recul d'exigence.** La recette gagnante de
  « Remplir l'île » est rejouée sous quatre calages ; un candidat doit battre le plan ET ne
  faire reculer ni les maisons au palier, ni les pâtés, ni l'espacement. Raison : les exigences
  de Rémi passent avant le gain d'habitants ; aucune île ne peut y perdre.
- **Services hors grappe calés contre une ligne et une épine, sans anneau de route.** Raison :
  l'anneau coûte 6 à 8 % de la terre et 70 % de ses cases ne bordent aucune maison. Supprimer
  l'anneau SANS caler le service est réfuté (couverture perdue, pâtés, temps triplé).
- **Les champs poussent d'un seul tenant depuis la ferme** (règle du jeu,
  `GAME_MECHANICS.md` §5). Raison : posés par anneaux, ils étaient en morceaux sur 18 fermes
  sur 19, donc inconstructibles. La référence du lot « pain ×2 » passe de 529 à 600 cases,
  avec l'accord de Rémi (12/11).
- **Côtiers et exploitations avant les lots.** Raison : les champs des lots muraient la côte
  et les abords des emplacements.
- **La répartition compte 75 % de la terre** (`REMPLISSAGE`, 65 % avant). Raison : la pose en
  tient 78 à 84 % au débit maximal ; à 80 % des bâtiments restent sans place. Le résultat dit
  quel budget a manqué, parce que « plus assez de place » cachait que la côte et la montagne
  bornent le monde.
- **Le cliquet de la part posée est à 99, pas 100.** La mesure est 99,6 % : un seuil arrondi
  au-dessus casserait au moindre bruit.

## Second moteur de ville : carrés, services d'abord (22/12/2026)

- **Moteur par défaut de « Ma commande »** depuis l'accord de Rémi (22/12) ; les îlots restent au
  choix (`Commande.trame`). L'outil « Île de production » garde `ilots.ts` tant que Rémi n'a
  pas reconstruit un morceau de ville en jeu ; pour le monde, voir la section suivante. Six autres commandes, 250 à 1 200 maisons : autant
  de maisons logées, 25 à 43 % de services en moins, 0 à 16 % en pâté contre 24 à 81 %.
- **Les services se posent avant les maisons, au moins de copies possible** (`couvrir.ts`).
  Raison : à maisons et rues fixées, presque aucune copie n'est retirable ; les doublons viennent
  de la forme de la ville. Même commande, route pavée, hauteurs comprises :

  | Île | Maisons | Services, îlots → carrés | En pâté |
  |---|---|---|---|
  | medium_01 | 450 | 46 → 35 | 7 → 9 % |
  | small_06 | 165 → 200 posées sur 200 | 35 → 21 | 60 → 29 % |
  | celtic_large_07 | 700 | 71 → 49 | 25 → 10 % |
  | extralarge_02 | 665 | 100 → 44 | 58 → 0 % |

- **Nombre d'essais fixe, pas un budget de temps** : une même commande donne le même plan sur
  toute machine. De 12 essais (grande ville) à 60 (petite), 10 à 30 s.
- **La case de conduite contre la source est dessinée** (`waterPlan.ts`, tous les moteurs) : elle
  manquait dans tous les plans, et une maison s'y posait parfois. Références recapturées.
- **Le contact d'une conduite par un COIN** reste admis dans les anciens moteurs, refusé dans le
  nouveau. L'interdire partout fait passer celtic_large_07 (« Remplir l'île ») de 29 à 52 % de
  services en pâté : à trancher après vérification en jeu.

## Monde en carrés : îles de production seulement (22/12/2026)

- **Les quartiers d'ouvriers des îles de production du monde sont en carrés**, 16 essais au plus
  (même plan qu'à 60 sur large_02, plan un peu différent ailleurs, trois fois plus vite). Un
  quartier incomplet est reposé en îlots, gardés s'ils manquent de moins de choses (small_06).
  Même objectif, route pavée, hauteurs comprises, îlots → carrés ; tout l'objectif est posé :

  | Île | Services | En pâté | Pire espacement |
  |---|---|---|---|
  | medium_01 | 10 → 8 | 100 → 0 % | 0,30 → 1 |
  | large_02 | 20 → 16 | 60 → 0 % | 0,30 → 0,42 |
  | celtic_large_02 | 13 → 12 | 54 → 0 % | 0,24 → 0,59 |
  | small_06 | 8 → 8 (repli) | 100 → 100 % | 1 → 1 |

  Monde d'essai : manques 27 → 23 (36,6 → 33,6 u/min), argent 39 820 → 40 346, demande de la ville
  servie 83 → 83 %, affecté posé 99 %. Prix : 53 → 184 s de calcul dans l'application.
- **L'île principale garde « Remplir l'île ».** Avec tous les services, les carrés font 23 à 54 % de
  services en pâté contre 34 à 89 %, mais ne gagnent pas partout : argent +14 % sur medium_01, −2 %
  sur large_01, −11 % sur large_03 et medium_08, −29 % en Albion (medium_01). Essayés dans le monde
  d'essai (gardés dès 95 % de l'argent) : argent 45 681, mais demande servie 83 → 65 %, sous le
  seuil, et la mine d'or de l'île est perdue.
- **Au choix par île principale, accord de Rémi (22/12) : « Juste le nécessaire »** (`IleDuMonde.services`),
  les seuls services qui tiennent le palier, ville en carrés ; « Tous les services » reste le défaut. Les
  mines retenues par le plan complet sont redemandées, mais peuvent manquer d'emplacement. Seule sur l'île, consommation ×1,5, « tous les services » → minimale en carrés :

  | Île | Maisons au palier | Argent | Services | En pâté |
  |---|---|---|---|---|
  | medium_01 | 424 → 871 | 32 233 → 68 788 | 91 → 67 | 60 → 4 % |
  | small_06 | 88 → 358 | 6 981 → 28 111 | 52 → 42 | 88 → 0 % |
  | celtic_large_07 | 1 033 → 1 418 | 40 453 → 51 463 | 136 → 102 | 52 → 0 % |
  | large_03 | 1 357 → 2 060 | 113 328 → 162 787 | 211 → 160 | 56 → 2 % |

  Le prix : deux fois plus de biens à fournir (monde d'essai : 108 → 217 u/min, servis à 51 %), et
  un risque d'incendie plus fort (medium_01 : −1,4 → −4,8 par maison).

## Règle de palier corrigée (22/12/2026)

- **Le seuil porté par un palier est celui pour le QUITTER** : une maison est à son palier quand
  tous ses ancêtres ont franchi leur seuil. Preuves : `GAME_MECHANICS.md` § 3. Un Patricien
  n'exige plus Temple, Bibliothèque ni Amphithéâtre.
- **« Remplir l'île » essaie une échelle de recettes**, de la minimale à la complète, et plus
  seulement les minimales : elles sont devenues trop maigres en Albion.
- **En bilan strict, les services d'appoint sont essayés aussi** (réservés à l'indicatif avant).
  Raison : le garde-fou rasait les recettes maigres ; medium_01 13 690 habitants avec l'ancienne
  règle, 7 461 avec la nouvelle seule, 15 022 avec l'appoint.
- **Île sans ville : les ouvriers reçoivent la recette qui loge le plus par case.** Raison : une
  maison consomme ses biens quel que soit son nombre d'habitants. Monde d'essai, demande de la
  ville servie : 74 % avec la recette minimale, 78 % ainsi.
- Route pavée, hauteurs comprises, « Remplir l'île », avant → après :

  | Île | Habitants | Maisons au palier | En pâté | Pire espacement |
  |---|---|---|---|---|
  | medium_01 | 22 305 → 24 387 | 536 → 682 | 41 → 31 % | 0,59 → 0,44 |
  | small_06 | 9 550 → 11 110 | 253 → 318 | 54 → 43 % | 0,61 → 0,54 |
  | celtic_large_07 | 23 931 → 21 738 | 1 080 → 1 122 | 29 → 28 % | 0,63 → 0,75 |
  | large_03 | 65 748 → 66 959 | 1 448 → 1 627 | 34 → 34 % | 0,61 → 0,61 |
  | celtic_medium_04 | 10 808 → 9 521 | 472 → 583 | 53 → 46 % | 0,45 → 0,52 |

- **Les îlots font plus de pâtés** avec les nouvelles recettes (medium_01, 450 Patriciens :
  7 → 74 %) ; aucune des neuf recettes essayées ne descend sous 67 %. Les carrés, même commande :
  37 services, aucun pâté.
- **Seuils relâchés avec l'accord de Rémi** : espacement de medium_01 pavée (0,59 → 0,44) et de
  small_06 (0,61 → 0,54) ; medium_01 en terre, pâtés 37 → 49 % et espacement 0,69 → 0,63 ; pain
  maximal de medium_01 43,9 → 43,8. Le cliquet de « Ma commande » passe aux carrés
  (`commande/carres.test.ts`) ; les îlots n'en ont plus.
- **Neuf îles, route pavée, « Remplir l'île », total avant → après** : maisons au palier
  4 847 → 5 710 (+18 %, en hausse sur les neuf), services 654 → 641. Deux îles perdent des
  habitants, en Albion, mais leur pire déficit par maison baisse : celtic_large_07 5,3 → 3,3,
  celtic_medium_04 2,7 → 0,6.
- **Écarté : mener les cinq meilleures recettes jusqu'au plan livré** avant de choisir (au lieu de
  trancher sur les plans nus). Trois îles d'Albion gagnent 1 à 10 % d'habitants, mais
  celtic_large_07 perd 78 maisons au palier, medium_01 passe de 31 à 43 % de services en pâté, et
  le temps est multiplié par 2 à 3.

## Le luxe qui manque n'est plus promis aux ouvriers (22/12/2026)

La moitié de ce qui manquait au monde d'essai était réclamée par les ouvriers des îles de
production : toges, bijoux, huîtres, au détriment de la ville. Le devis comptait pourtant leurs
maisons pleines, comme si ces biens arrivaient. Désormais un bien en manque n'est plus compté pour
une maison d'ouvriers si chacun des paliers qu'elle a franchis garde son seuil sans lui ; ses
habitants et son argent baissent d'autant, et le devis loge des maisons en plus. Le calcul garde
l'essai qui laisse le moins de manque. Les îles principales sont livrées avant les autres.

Trois mondes, pose réelle, consommation Moyen, avant → après. « Argent réel » et « habitants
réels » retirent ce que rapporteraient les biens qui n'arrivent pas (calcul de la sonde ; le
bilan affiché, lui, suppose toujours tout livré) :

| Monde | Ville servie | Déficits u/min | Argent affiché | Argent réel | Habitants réels |
|---|---|---|---|---|---|
| medium_01 + 4 grandes îles | 78 → 83 % | 55 → 39 | 45 043 → 40 087 | 25 687 → 27 305 | 25 963 → 29 408 |
| medium_01 + 5 autres îles | 72 → 73 % | 92 → 38 | 47 912 → 35 490 | 23 818 → 19 139 | 24 033 → 24 400 |
| small_06 + 2 grandes îles | 81 → 87 % | 13 → 5 | 11 133 → 10 310 | 6 992 → 8 283 | 9 853 → 10 670 |

- **Limite** : le deuxième monde perd 20 % d'argent réel pour un point de demande servie ; ses
  ouvriers manquent en échange de 8 u/min de biens au lieu de 62.
- **Supposé, non vérifié en jeu** : une maison garde son palier quand un bien de ce palier n'arrive pas.
- **Écarté : répartir la demande de la ville avant celle des ouvriers.** 88 % sur le premier monde,
  mais 71 % sur le deuxième, et l'argent réel baisse sur les deux (19 469 et 11 311).
- **Écarté : priver les ouvriers de tout le superflu**, même disponible : ville servie à 66 %.

## Les moteurs d'île appliquent les réglages de la partie (22/12/2026)

Le monde multipliait consommation et entretien après la pose, et les outils d'une île les
ignoraient. Les facteurs entrent maintenant dans la requête du moteur (`consommation`,
`facteurEntretien`, `ouvriersComptoir`), un seul endroit pour tous. Conséquence : la main-d'œuvre
des services de l'île principale suit le réglage d'entretien, ce qui n'était pas le cas.

**Un rattrapage ne dégrade plus une île.** Reposer une île avec un ajout peut lui faire produire
moins qu'avant (large_03 : 89,1 → 87,7 u/min au troisième tour). Elle garde alors sa pose
précédente. Monde d'essai, les deux changements ensemble : ville servie 83 %, déficits
38,6 → 36,6 u/min, 99 % de l'affecté posé.

## Navires et ordre de construction (22/12/2026)

- **Durée mesurée, pas simulée** : ni vent ni détours, une droite ajustée sur les sauvegardes
  (`GAME_MECHANICS.md`, § 11). La distance se prend entre CENTRES d'îles, le comptoir n'étant pas
  connu avant la pose : écart médian de 10 % avec la distance entre comptoirs.
- **Navires d'une liaison** : cales du sens le plus chargé, divisées par celles de la coque ; chaque
  bien prend au moins une cale. Sans position, aucune estimation. L'entretien est montré, hors bilan.
- **Une étape par palier** : une maison quitte un palier avec les biens de CE palier. Une matière
  suit le bien fini, un bien d'ouvrier suit l'île qui l'emploie et le palier qui le réclame.

## Un dieu conseillé par île, connaissance et prestige (22/12/2026)

- **Île principale** : sans dieu imposé, un plan complet par dieu, le meilleur selon l'objectif, escompté
  du risque (`meilleurDieu`, `monde/calcul.ts`). Le choix du moteur seul était mauvais : medium_01,
  Vulcain, 462 maisons et 32 233 d'argent ; Minerve, 543 et 38 981. Huit plans au lieu d'un.
- **Île de production** : le dieu avec lequel le monde manque du moins, puis prend le moins de terre
  (2 000 cases = 1 u/min). Au devis seulement. Comparé APRÈS les privations : avant, le luxe des ouvriers
  faussait le choix.
- **Connaissance et prestige** sont un minimum (`GAME_MECHANICS.md`, § 3) : l'écran le dit.
- **Les deux nouveaux objectifs ne changent guère que le dieu** (et le conseil d'île principale) : avec tous
  les services, medium_01 et celtic medium_01 rendent le même plan pour l'argent, la connaissance et le
  prestige. L'Hippodrome (+8 Prestige par maison de Patriciens, facultatif) ne se pose que si le joueur le
  demande (bâtiments voulus, ci-dessous).

Monde d'essai, pose réelle ; « réel » retire ce que rapporteraient les biens qui n'arrivent pas :

| Dieu de la ville | Dieux de production | Ville servie | Déficits u/min | Argent réel | Habitants réels |
|---|---|---|---|---|---|
| Vulcain (avant) | aucun (avant) | 83 % (89,8 sur 108,3) | 33,6 | 26 673 | 29 189 |
| Vulcain | conseillés | 83 % (90,0 sur 108,3) | 36,6 | 28 762 | 30 194 |
| Minerve (conseillée) | aucun | 72 % (91,2 sur 127,2) | 61,4 | 28 667 | 30 193 |
| Minerve (conseillée) | conseillés | 74 % (93,8 sur 127,2) | 55,0 | 28 435 | 31 596 |

La ville reçoit plus, mais elle est plus grande : la part servie baisse. Seuil de `calcul.test.ts`
abaissé de 83 à 74 % avec l'accord de Rémi.

## Bâtiments voulus par le joueur (22/12/2026)

- **Un seul type, `Voulu` (`economy/voulus.ts`)** : un bâtiment, et un nombre d'exemplaires ou « pour toute la
  ville ». Compris par les îlots, les carrés, « Remplir l'île » et les îles principales du monde.
- **Aucune maison n'en dépend** : un voulu ne compte pas dans le palier. Un nombre fixe se pose là où il
  touche le plus de maisons ; ce qui n'a pas pu être posé est un manque du plan.
- Déjà posé d'office (« Tous les services »), il ne s'ajoute pas en double.

## Recherche maritime (22/12/2026)

- **Deux réglages de la partie**, `zoneMer` et `surEau`, lus dans la sauvegarde (`TechCompleted`), réglables à
  la main ailleurs. Avant, l'outil supposait la zone maximale, la dernière technologie, sans le dire.
- **L'éditeur accepte tout** ce que la recherche peut ouvrir ; seuls les planificateurs s'y limitent.
- **Pose côtière** : un bâtiment n'est posé qu'avec un entrepôt à portée. Part de la capacité posée sans puis
  avec la pose sur l'eau : huîtres small_06 6/7 → 20/27, sel large_03 18/21 → 69/78, coques medium_01
  1/2 → 20/23 (`COTE_TENUE_SUR_EAU` = 0,5).
- **Non géré** : chantiers navals, dépôts et tours sur l'eau. Le reste de l'arbre (productivité) se saisit à la main.

## Quel bien la répartition sert d'abord (22/12/2026)

Le bien le plus rare passait toujours d'abord. Ouvrir la mer faisait alors BAISSER la demande servie : le luxe,
délivré de la côte, prenait la terre du pain. `repartir` essaie aussi l'ordre « le moins de terre d'abord » et
garde celui qui laisse le moins de manque. Un côtier posé sur l'eau ne compte plus de terre.

| Monde, ville servie / affecté posé | Avant (0,80) | Ordre au choix, terre à 0,75 | Ordre au choix, 0,70 (retenu) |
|---|---|---|---|
| Monde d'essai, toute l'eau | 77,8 / 98,9 % | 83,3 / 98,3 % | 81,8 / 99,4 % |
| Monde d'essai, 21 cases et pose sur l'eau | 68,3 / 99,1 % | 89,5 / 99,0 % | 85,9 / 98,2 % |
| Autre monde, toute l'eau | 51,0 / 96,8 % | 71,1 / 96,3 % | 68,8 / 97,0 % |

0,70 est retenu parce que 0,75 passe sous le seuil d'affecté posé du test (99 %), que seul Rémi peut relâcher.

## Carrés en diagonale : écarté (22/12/2026)

« Ma commande » en carrés, dans le repère tourné de 45°, pavée. Toutes les commandes sont tenues en droit :

| Île | Maisons, droit → diagonal | Services |
|---|---|---|
| medium_01 | 450 → 354 | 37 → 60 |
| small_06 | 200 → 140 | 18 → 32 |
| small_07 | 200 → 148 | 16 → 23 |
| celtic_large_07 | 700 → 600 | 44 → 81 |

La diagonale contredit les deux premières priorités de Rémi (peu de services, bien placés) ; la décoration vient après.

## Eau : seule la citerne se relie à l'aqueduc (22/12/2026)

Les moteurs raccordaient aussi Bains, Forum et Amphithéâtre à la conduite. Les textes du jeu et 40 liaisons
lues dans les sauvegardes disent le contraire (`.claude/GAME_MECHANICS.md` §4) : ils boivent à une citerne, par la rue. Jugés avec la vraie règle, les anciens plans
de « Ma commande » sur medium_01, small_06 et extralarge_02 avaient leur Forum à sec, donc aucun Patricien en jeu.
`planWater` pose maintenant une citerne quand un consommateur est sec, et n'ouvre une source qu'en dernier
recours. Une citerne de plus par ville sur ces trois îles.

## Arbre de recherche (22/12/2026)

41 technologies extraites. `catalogueDePartie` change le catalogue (portée, eau) ; `avecRecherche` remplace le temps
d'un calcul les tables de l'économie (entretien, ouvriers, effets, productivité) : les moteurs n'ont pas reçu
de paramètre de plus. Les adaptateurs doivent rester SYNCHRONES à l'intérieur.

Îles de production, même objectif, route pavée, ateliers posés :

| Île | Sans recherche | Irrigation | Tout |
|---|---|---|---|
| medium_01 | 153 | 133 | 126 |
| small_06 | 55 | 47 | 46 |
| celtic_large_02 | 136 | 126 | 116 |
| large_03 | 200 | 173 | 165 |

Maisons d'ouvriers : 20 à 30 % de moins. Mines : quand elles boivent, une source garde d'abord l'emplacement qui en a
le plus d'autres à portée ; medium_01, minerai de fer, 14 → 17 par minute.

Non compté : ouvriers fournis par les villas, vitesse de chargement, bâtiments
débloqués, mines des îles principales.

Dans un monde, l'eau est une réserve par île que ses biens se partagent ; chaque ordre de répartition est essayé à
sec et arrosé. Compter les fermes à sec faisait BAISSER la demande servie avec la recherche. Monde réduit
(medium_01, large_03, celtic_large_02), demande de la ville servie :

| Recherche | Fermes comptées à sec | Eau partagée (retenu) |
|---|---|---|
| aucune | 64 % | 64 % |
| irrigation | 63 % | 67 % |
| tout | 60 % | 66 % |

## Raccord d'un lot de production (22/12/2026)

Le chemin d'un lot vers le réseau pouvait traverser sa propre boîte, donc ses champs et ses fermes. Il la contourne.
Débit maximal de small_06 : 19,47 → 18,95 pains par minute, l'ancien plan posait 35 cases de route sur des champs ou des bâtiments.

## Charbon des ateliers (23/12/2026)

`combustibleDe` et `intrantsDe` (`economy/economy.ts`). Le charbon n'est pas un intrant de `buildingProd` : il a sa
propre règle de productivité, et il souderait entre eux des lots qui n'ont que lui en commun. Il voyage par les entrepôts.
Une charbonnière sert quatre ateliers. Mesuré avant → après :

| Mesure | Avant | Après |
|---|---|---|
| medium_01, 30 pains et 20 tuniques, ateliers | 110 | 118 |
| small_06, 15 pains et 10 tuniques, ateliers | 55 | 59 |
| Débit maximal medium_01, pains par minute | 43,8 | 37,4 |
| Débit maximal small_06, pains par minute | 18,95 | 18,0 |
| Monde d'essai, demande de la ville servie | 78 % | 77 % |

Limite : un panier saisi à la main (`Commande.production`) n'ajoute pas ses charbonnières.

## Baisse du monde d'essai, 82 → 78 % : une ville plus grande (23/12/2026)

Ancien code (`7bcae2c`) et nouveau rejoués, comparés bien par bien. La règle de l'eau change le plan de medium_01 :
489 → 520 maisons de Patriciens, donc une demande plus grande. Les îles de production livrent autant.

| | Avant | Règle de l'eau | Avec le charbon |
|---|---|---|---|
| Demande de la ville, u/min | 127,2 | 134,2 | 134,2 |
| Livré à la ville, u/min | 104,1 | 104,5 | 103,5 |
| Part servie | 82 % | 78 % | 77 % |
| Argent du monde par minute | 43 411 | 45 124 | 45 427 |

La part seule trompe quand la ville grandit : `calcul.test.ts` surveille aussi la quantité livrée. Le recul de
l'affecté posé (99 → 98 %) n'est pas expliqué.

## Effets des ateliers sur les maisons voisines (23/12/2026)

« Ma commande » et les îles de production les ignoraient, recherche ou non : une boulangerie donne 2 d'argent et
retire 2 de sécurité incendie à chaque maison voisine. `effetsVoisins` (`optimizer/effetsVoisins.ts`) les compte pour
les deux moteurs, `avecVoisins` (`commande/comptes.ts`) les ajoute aux comptes de l'île ; le monde signale une île de
production au bilan négatif. La pose ne change pas. Règle vérifiée sur les sauvegardes (`GAME_MECHANICS.md`).
Mesuré, argent net par minute (sans effets → avec → avec les 14 technologies de voisinage) :

| Île de production | Argent | Sécurité incendie, total |
|---|---|---|
| medium_01, 51 maisons | −130 → −112 → −19 | 120 → 63 → 259 |
| celtic_large_02, 137 maisons | 331 → 464 → 464 | 441 → 123 → 592 |

Sur une île principale, ces technologies jouent par les institutions : medium_01, sécurité incendie 226 → 2 568,
bonheur 29 → 767, santé 3 300 → 4 107, même ville. Corrigé aussi : l'effet à vol d'oiseau d'un bâtiment voulu
(Caserne) était compté deux fois, et son effet de rue ajouté par la recherche, jamais.
Limite : les moteurs ne cherchent pas à rapprocher un atelier utile des maisons, ils le constatent.

Monde d'essai : argent 45 427 → 47 181, habitants 35 612 → 35 783 ; demande de la ville servie inchangée (77 %).

## Onglet Formes : un outil à part (23/12/2026)

Rémi veut compléter une île déjà bâtie sans la refaire : une chaîne ou des maisons, plusieurs formes compactes, une
rue qui relie tout et sort vers la route principale. `src/formes/` n'est appelé par aucun moteur de plan, donc aucun
seuil ne bouge. Ni entrepôt imposé ni trame fixe (à la différence de `prodlayout`) : pour chaque largeur, la plus
petite hauteur où tout tient, rues et ordre de pose tirés au sort avec une graine fixe ; les champs poussent ensemble
et se cèdent des cases (`champs.ts`), au lieu de l'un après l'autre.

| Demande | Surface utile | Forme | Comparaison |
|---|---|---|---|
| Pain, 2 fermes, 1 moulin, 2 boulangeries | 368 | 375 (25 × 15) | `prodlayout` : 600 avec un entrepôt de 36 |
| Pain, 6 fermes, 2 moulins, 6 boulangeries | 1 080 | 1 104 (23 × 48) | `prodlayout` : 1 560 avec l'entrepôt |
| 8 maisons | 72 | 84 (7 × 12) | carré à cour, rue comprise : 100, mais la cour reçoit un puits |
| 8 maisons et un puits | 76 | 98 (7 × 14) | le même carré : 100 |
| 24 maisons | 216 | 266 (19 × 14) | trois carrés : 300 |
| 60 maisons | 540 | 666 (37 × 18) | sept carrés et demi : 750 |

Le carré à cour n'est donc battu nettement que là où sa cour ne sert à rien. Limites : une forme ne connaît ni l'eau
des Patriciens, ni le relief ; mines, côtiers, rivière et marais sont listés hors de la forme ; 60 bâtiments au plus.

## Enclos, chanvre, eau, rivières, étapes et navires (23/12/2026)

**Vraie taille des champs.** `tools/extraire_enclos.py` corrige le catalogue : un élevage a des enclos entiers
(`field.enclos`), le chanvre du Latium et le Jardin des plantes leurs 60 cases. `placerEnclos` (`prodlayout/fields.ts`)
les pose contre l'élevage ou un autre enclos. Les anciens plans de chanvre étaient inconstructibles ; ce qui recule
n'est pas du gaspillage : sur small_06, la même commande prend 18 % de terre de plus et le maximum baisse de 17 %.

| Mesure | Avant | Après | Seuil |
|---|---|---|---|
| Maximum small_06, pains par minute | 18,0 | 14,9 | 17,9 |
| Maximum medium_01, pains par minute | 37,4 | 32,0 | 37,4 |
| medium_01, 40 pains et 30 tuniques, objectif posé | 97 % | 81 % | 97 % |
| Monde d'essai, demande de la ville servie | 77 % | 75 % | 77 % |
| Monde d'essai, unités livrées par minute | 103,5 | 100,1 | 103 |

**Eau des fermes** : deux fermes hors de portée faisaient abandonner toute l'irrigation. `planifierCommande` repart de
la part vraiment servie par la dernière pose, trois fois au plus. medium_01, 30 pains et 20 tuniques : 118 → 109 ateliers.

**Services d'une île principale** : troisième choix, « Le mieux pour l'objectif » (recherche de recette). Île seule,
pavée, argent par minute, « tous les services » → « le mieux » : small_06 7 960 → 21 976, small_01 7 701 → 19 288,
medium_01 41 470 → 60 812, celtic_large_07 45 416 → 59 839, large_03 113 660 → 121 416, risque d'incendie au plus
−0,8 par maison. Monde d'essai : argent 47 014 → 64 330, livré 100 → 134 u/min, part servie 75 → 68 %. Le défaut
reste « tous les services ». Le défaut noté sur small_06 (Forum sans eau) a disparu avec la règle de l'eau corrigée ;
ses 121 maisons viennent du choix « tous les services ».

**Rivières et marais** : la ville les murait. `planSlots` rase une maison au plus pour ouvrir un emplacement, et
`reserverEmplacements` garde leur emprise avant de bâtir, en pavée et en marbre. medium_01 : 1 → 4 sur 4, large_03
4 → 10 sur 12, celtic_large_07 4 → 6 sur 6, pour 0 à 3 % d'argent. Écarté en chemin de terre : −19 à +14 %.

**Services coupés du comptoir** : balayage des 55 îles, 110 plans en pavée, un seul bâtiment (une source d'aqueduc,
continental_01 du DLC), que le plan signale. Rien changé.

**Étapes du monde** : coût de construction (`couts.generated.json`) et consommation des villes par palier. Rues en
terre d'abord, pavées quand la ville emploie le matériau. **Navires** : chaque module occupe une cale.
**Import** : nom des villes habitées ; un bouton reprend les réglages d'un monde dans l'onglet Planifier.
`VERSION_CALCUL` = 15.

## Cartes vérifiées, place perdue, formats de pose (23/12/2026)

Demande de Rémi : perdre moins de place (cœur des carrés, bords d'île), après avoir vérifié l'import des cartes.

**Cartes.** Comparées à 17 sauvegardes : les 199 631 cases de champ réelles tombent toutes sur notre terre, et 99,5 %
des cases de bâtiments (le reste : comptoirs et sources d'aqueduc). Un seul défaut : le jeu coupe en deux triangles la
case de terre dont deux côtés voisins donnent sur la mer, la roche ou une rivière ; aucun bâtiment ordinaire n'y tient
(`casesCoupees`, `data/islandGrid.ts`). Ces cases, ~350 par île, ne sont plus constructibles. Coût assumé : un champ réel en
occupe la moitié, nous aucune. Les anciens plans bâtissaient dessus : une partie des reculs plus bas vient de là.

**Blocs de maisons** (`BLOCS`, `commande/carres.ts`). Le carré 9 × 9 laisse une cour : 72 % du sol en maisons. Deux
rangées dos à dos, 6 × 12 à 6 × 18 : 79 à 81 %. Les sept formats sont en concurrence, un par essai ; la note compte
davantage les pâtés (E2) et l'espacement des copies (E1). Île remplie, mêmes cartes, carrés seuls → tous formats :
small_06 343 → 375 maisons, medium_01 821 → 869, celtic_medium_01 585 → 640.

**Île de production** (`commande/production.ts`). Le bord des îles restait vide à 41 %, l'intérieur à 6 % (medium_01).
Les champs poussent vers la côte ; un bâtiment sans place prend des cases à un champ, qui se resserre ailleurs
(`poserEnCedant`). Deux ordres de pose, lots mêlés ou fermes après les ateliers, et le meilleur reste. Vide de medium_01 : 17 → 9 %.
Écartés : fermes avant ateliers, paquets de une à trois fermes. Le calcul d'une grande île prend 20 à 30 s.

**« Remplir l'île »** : trois calages de plus, et trois points de pâtés admis contre 5 % de maisons au palier.
Un plan visant l'argent ou les maisons est comparé à celui qui vise les habitants : medium_01 pavée, 54 308 → 58 858
d'argent (deux fois plus long, sauf dans le monde sans dieu imposé, où huit plans sont déjà comparés).
`VERSION_CALCUL` = 16.

## Interface « Ardoise » (23/12/2026)

Choisie par Rémi parmi plusieurs directions, avec une exigence : une vraie interface pensée, pas seulement fonctionnelle.
- **Trois rôles de couleur** : bleu plein pour l'action principale (une par écran ; « Calculer » s'efface une fois le plan
  affiché, au profit de « Placer sur l'île »), bleu voilé pour la sélection, vert, ambre et rouge pour un verdict.
- **Terre constructible plus claire que le relief**, dans l'éditeur comme dans l'aperçu : l'œil va où l'on peut bâtir.
- **Couleur d'un palier selon son rang dans sa province** (`PlanPreview.tsx`) : Patriciens et Equites se confondaient.
- **Terrain de l'éditeur en un calque** d'un pixel par case, étiré : la vue entière peignait 400 000 cases par image.
- **Police et icônes embarquées** (`@fontsource`, `lucide-react`) : rien n'est demandé à un serveur extérieur.
- **Pas de format téléphone** : Rémi n'utilise l'application que sur ordinateur.

## Retours d'essai en jeu (23/12/2026)

- **Aqueduc** : vérifié en jeu par Rémi, une conduite qui ne touche une citerne que par un coin ne la relie pas. L'option
  `sansCoins` de `planWater` devient la seule règle, dans `consommateursASec` aussi. Panneau de qualité : une maison au
  palier d'écart au plus, pâtés et espacement identiques.
- **Emplacements dans l'éditeur** : `terrainConvient` accepte un bâtiment de montagne ou de rivière posé sur un emplacement
  de son type (tolérance d'une case, comme `posesSurEmplacement`). Il exigeait de la terre constructible.
- **Biens produits sur l'île** (`biensProduits`). « Ma commande » : les biens de la liste avec leur chaîne entière, fermes et
  côte comprises. « Remplir l'île » : ateliers seulement ; il posait des fermes sans champ et des pêcheurs à terre, il les
  importe désormais (`posableEnVille`). Produire en entier rase des maisons : la production est ajustée aux maisons
  restantes. Petite 06, tous les besoins : 156 maisons au lieu de 352, les matières premières restant importées.

## Temps de calcul (24/12/2026)

Rémi attendait dix minutes le plan d'une île avec sa production. Exigence : aller plus vite SANS changer un seul plan.
- **Cause** : `optimizer/localProd.ts` rebalayait tout le carré autour du centre pour chaque atelier (80 % du temps de
  « Remplir l'île » avec production). La spirale est précalculée et chaque emprise reprend où elle s'était arrêtée : rien ne
  se libère pendant la pose, une place refusée le reste.
- **Le reste** : tampons typés réutilisés, calculs refaits à l'identique mémorisés (carrés, lots, champs, main-d'œuvre).
- **Essais répartis sur dix fils au plus** (`src/calcul/`). Les moteurs sont des générateurs qui cèdent leurs essais
  indépendants (recettes, calages, tirages de la ville, ordres de production) et reçoivent les résultats dans l'ordre
  demandé : le plan ne dépend pas du nombre de fils. Les tests restent sur un fil. Le monde partage les fils entre ses îles.
- **Preuve** : 16 commandes, plan comparé à celui de `98952d1` bâtiment par bâtiment, 16 identiques, sur un fil comme sur dix.
  `VERSION_CALCUL` inchangée.

Moyenne 01, en secondes, un calcul à la fois sur une machine à vingt fils :

| Calcul | Avant | Après |
|---|---|---|
| Remplir l'île, tous les biens produits, palier choisi par le moteur | 319 | 18 |
| Remplir l'île, tous les biens produits | 102 | 8 |
| Ma commande, tous les biens produits | 31 | 5 |
| Produire le maximum, pain | 31 | 10 |
| Produire le maximum, avec aqueduc | 107 | 40 |

## Seuils réglés sur les plans constructibles (24/12/2026)

Rémi délègue le réglage des seuils : il ne peut pas juger d'un nombre. Règle retenue : un seuil est la valeur mesurée du
moteur (il est déterministe), arrondie du côté permissif ; il se resserre à chaque gain et ne se relâche que si la cause
est connue. Ici : les anciennes valeurs venaient de plans qu'on ne peut pas bâtir en jeu (champs de chanvre trop petits,
cases de côte coupées en deux, conduites reliées par un coin). La part de chacune n'a pas été mesurée séparément.

| Mesure | Ancien | Nouveau |
|---|---|---|
| « Remplir l'île » pavée, medium_01 : pâtés ; maisons au palier | 37 % ; 729 | 39 % ; 692 |
| « Remplir l'île » terre, medium_01 : maisons au palier | 462 | 441 |
| « Remplir l'île » pavée, celtic_large_07 : pâtés ; espacement ; au palier | 28 % ; 0,72 ; 1 053 | 31 % ; 0,67 ; 1 052 |
| « Ma commande », extralarge_02 : espacement | 0,67 | 0,66 |
| Île de production, medium_01 : objectif posé | 97 % | 90 % |
| Produire le maximum, pains par minute : small_06 ; medium_01 | 17,9 ; 37,4 | 16,8 ; 37,2 |
| Monde d'essai, livré à la ville, u/min (part servie toujours 77 %) | 103 | 95 |
| Hippodrome voulu sur small_06 : habitants gardés | 69 % | 61 % |
| Hippodrome, medium_01 ; un Théâtre, small_06 ; deux Théâtres, medium_01 (resserrés) | 72 ; 90 ; 90 % | 89 ; 95 ; 96 % |

- **Test d'Albion** (`workforce.test.ts`) : il exigeait un bilan à zéro exact, alors que le verdict `viable` admet 0,05 point
  par maison (`BRUIT_VITAL`). Mesuré −0,048 : le test suit maintenant la même règle que le moteur.
- **Hippodrome sur small_06**, « tous les services », 4 442 → 2 750 habitants : ce n'est pas un défaut d'eau (corrigé le
  25/12/2026). L'île a de la place pour l'Hippodrome ou pour l'Amphithéâtre, jamais pour les deux, même en demi-cases, sans
  comptoir, ou à 45° ; l'Amphithéâtre n'était pas posé, et le message le disait « sans eau ». Le message distingue
  maintenant les deux causes ; les plans ne changent pas, le seuil de 61 % est la mesure (61,9 %). En services
  automatiques, la même île loge 5 672 habitants avec l'Hippodrome.
- **Essayé et écarté** : garder une place à l'autre grand bâtiment quand on pose le premier. small_03 2 111 → 1 648
  habitants, medium_03 6 709 → 7 021, les dix autres îles petites et moyennes du Latium inchangées : sur une petite île,
  les deux ne laissent presque plus de terre aux maisons.
