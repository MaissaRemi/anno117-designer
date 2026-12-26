import { uid } from "../model/factories";
import { footprintSize, routeSeule } from "../engine/geometry";
import type { BuildingDef, FieldTile, GridShape, PlacedBuilding, RoadTile } from "../model/types";
import { economy, effetsDeZone, residentialChainExtended } from "../economy/economy";
import { viableSubset, type Weighed } from "./viability";
import { uniqueCap } from "../economy/uniques";
import { ATTRS_COMPTES } from "../economy/attributes";
import { compileTierEvaluator } from "../economy/needsModel";
import type { DefLookup } from "../engine/rules";
import { estCiterne, MAX_RUN, needsWater, planWater, type WaterPlanResult } from "./waterPlan";
import { makeStreetGrid, type Footprint } from "./streetGrid";
import { copiesEnTrop } from "./doublons";
import { planningRange, type RoadType } from "../engine/roads";
import {
  casesAuContact, losangeSur, noeudsAuContactRect, routeDe, routesDuReseau, tailleReseau, voisins,
} from "../engine/reseauRoutier";


import type { Voulu } from "../economy/voulus";

export interface LatticeOpts {
  coverageFloor?: number; // 0..1, défaut 1
  serviceIds?: string[]; // restreint les services (mode seuils)
  /** Router le réseau d'eau ENTRE services et maisons (corridors réservés : les
   *  conduites ne partagent pas les cases route → après les maisons il ne reste
   *  plus de passage). Défaut false. */
  water?: boolean;
  /** Hauteurs quantifiées (q = h/16) — pente des aqueducs (waterPlan). */
  heights?: Int8Array | null;
  /** Espacement des ÉPINES verticales du peigne, en tuiles. Voir `SPINE_STEP`. */
  spineStep?: number;
  /**
   * INSTITUTIONS à blanketer en plus des services du palier (Vigiles, Medici, Custodia,
   * sanctuaires…). Elles ne remplissent aucun besoin — elles ne comptent donc pas pour les
   * seuils de palier — mais leur effet de zone corrige les attributs que le rang de cité
   * dégrade. Sans elles, aucune ville ne dépasse 3 000 habitants avec tous ses attributs
   * positifs ; avec elles, la recette complète tient jusqu'à 260 000.
   */
  institutions?: string[];
  /** Bâtiments ajoutés par le joueur (`economy/voulus.ts`), en plus de `serviceIds` et `institutions`. */
  voulus?: readonly Voulu[];
  /** Les poser avant tout service, l'Amphithéâtre compris : quand ils ne tiennent pas autrement. */
  voulusDAbord?: boolean;
  /** Arrêter de bâtir quand le BILAN DE L'ÎLE passerait sous zéro sur un attribut vital.
   *  Défaut true. */
  viabilityGate?: boolean;
  /** Déficit vital TOLÉRÉ par maison, 0 par défaut. Voir `viability.ts`. */
  tolerance?: number;
  /**
   * Ce que la DIVINITÉ TUTÉLAIRE rend à chaque résidence de l'île.
   *
   * Ni portée ni couverture : le dieu vaut pour l'île entière. Calculé une fois par
   * `bestDeityAttrs`, hors de toute décision de pose. Vide à dévotion nulle.
   */
  patronAttrs?: Record<string, number>;
  /**
   * OÙ POSER UN CONSOMMATEUR D'EAU UNIQUE (l'Amphithéâtre). `centre` (défaut) : au centroïde
   * quand il y tient. `source` : au plus près d'un emplacement de source. Sa position décide
   * de toute la ville autour — mesuré jusqu'à 25 % d'habitants d'écart, dans un sens sur
   * roman_island_small_06, dans l'autre sur medium_05 et large_07 — si bien que le plan
   * d'île essaie les deux plutôt que de deviner.
   */
  ancrage?: "centre" | "source";
  /** Permis détenus en partie, par GUID de permis. Voir `economy/uniques`. */
  permits?: Record<string, number>;
  /** Type des routes du plan : allonge les portées-rue (cf. engine/roads). Défaut terre. */
  roadType?: RoadType;
  /** Emprise réservée à un bâtiment posé plus tard (le comptoir) : le réseau d'eau doit
   *  l'éviter, le masque de terre ne suffit pas à l'en protéger. */
  reserved?: { x: number; y: number; w: number; h: number };
  /** Décalage du peigne de routes par rapport au coin de la terre, en cases. */
  decalage?: { x: number; y: number };
  /** Poser d'abord un service hors grappe contre une ligne du peigne (son anneau de route sur
   *  la ligne) : pas de rangée de route en plus ni de bande trop étroite pour une maison. */
  aligner?: boolean;
  /** Poser un service hors grappe calé sur la grille (contre une ligne ET une épine), sans
   *  anneau de route, séparé des autres services d'abord ; l'ancienne pose en dernier repli. */
  cale?: boolean;
}

/**
 * Espacement des épines verticales du peigne de routes.
 *
 * Le pas HORIZONTAL vaut `2·rh + 1` (= 7 pour des résidences 3×3) et il est optimal :
 * une rangée de route pour deux rangées de maisons, soit le minimum en 4-adjacence.
 * Les épines, elles, ne servent qu'à la connexité et à raccourcir la distance-rue —
 * et à 7 elles coûtaient à elles seules ~1 colonne sur 7, soit ~12 % du sol.
 *
 * La valeur a été BALAYÉE, pas devinée — et l'optimum n'est pas monotone : élargir rend
 * du sol mais allonge la distance-rue, donc un service couvre moins de maisons, et le
 * tracé des conduites d'eau change aussi (elles se faufilent entre les routes). 13 gagne
 * sur les deux îles testées, et c'est aussi la valeur la plus ROBUSTE : 9, 17, 21 et 25
 * font s'effondrer le réseau d'eau de medium_01 (0 maison au palier cible).
 *
 *   île 320² (terre 45 621)        île medium_01 (terre 26 835)
 *   pas | habitants | routes        pas | habitants | routes
 *     7 |    47 281 |   25 %          7 |    27 536 |   26 %
 *    11 |    46 955 |   22 %         11 |    27 551 |   23 %
 *    13 |    48 990 |   22 %   ←     13 |    29 289 |   23 %   ←
 *    17 |    47 852 |   21 %         17 |    22 680 |   21 %
 *    21 |    44 815 |   20 %         21 |    22 482 |   21 %
 *    41 |    42 556 |   20 %         41 |    21 661 |   21 %
 */
export const SPINE_STEP = 13;

/**
 * Une PARCELLE bâtie et les paliers qu'elle peut légalement accueillir, d'après les services
 * qui la couvrent. C'est la matière première de la cascade de main-d'œuvre : rétrograder une
 * maison vers un palier ouvrier ne déplace ni ne démolit rien, puisque les neuf résidences
 * du jeu font toutes 3×3.
 */
export interface HousePlot {
  uid: string;
  /** palier effectivement retenu à la pose (le meilleur atteignable) */
  guid: string;
  opts: {
    guid: string;
    defId: string;
    cap: number;
    /** attributs vitaux de la maison à ce palier, institutions comprises, hors rang de cité */
    attrs: Record<string, number>;
  }[];
}

/** Paliers qu'au moins une parcelle sait accueillir — le VIVIER de la cascade. */
export const hostableTiers = (plots?: HousePlot[]): Set<string> => {
  const s = new Set<string>();
  for (const p of plots ?? []) for (const o of p.opts) s.add(o.guid);
  return s;
};

export interface LatticeResult {
  buildings: PlacedBuilding[];
  /** parcelles retenues et leurs paliers atteignables (cascade de main-d'œuvre) */
  plots: HousePlot[];
  roads: RoadTile[];
  fields: FieldTile[];
  houses: number;
  fullyCovered: number; // maisons ayant atteint le tier-cible
  /** Maisons par tier ATTEINT (guid → nb) : accounting MIXTE. Une maison sous-desservie
   *  retombe au meilleur palier dont elle franchit les seuils (min = base). */
  tierCounts: Record<string, number>;
  /** Habitants TOTAUX = Σ sur les maisons de leur capacité RÉELLE (Σ Population des besoins
   *  remplis, cf. economy/needsModel). Ce n'est pas `Σ tierCounts × capacité par défaut` :
   *  deux maisons du même palier n'ont pas la même capacité si l'une est mieux desservie. */
  residents: number;
  /** Taxe/min cumulée des maisons (Σ Money des besoins remplis). */
  houseMoney: number;
  /**
   * SOMME de chaque attribut VITAL sur toutes les maisons retenues, hors malus de rang de
   * cité — que seul l'appelant connaît, puisqu'il dépend de la population totale.
   *
   * Le bilan se juge à l'échelle de l'ÎLE, pas de la maison : une maison en déficit
   * compensée par ses voisines ne pose aucun problème. Le total de l'île vaut donc
   * `attrsSum[k] + houses × rangDeCité[k]`, et c'est lui qui doit rester ≥ 0.
   */
  attrsSum: Record<string, number>;
  /**
   * FOI de l'île hors rang de cité : somme de la Croyance des maisons retenues. La dévotion du
   * dieu tutélaire monte jusqu'à la Foi de l'île (cf. `economy/dieux.ts`).
   */
  foiSum: number;
  /** Capacité cumulée PAR PALIER atteint (guid → habitants). Permet de recalculer la
   *  population après une démotion sans repasser par les masques de couverture. */
  capByTier: Record<string, number>;
  servicesPlaced: Record<string, number>;
  water?: WaterPlanResult; // présent si opts.water
}

/**
 * Planner v5 — LATTICE par type (cf. session refonte placement, fil 1).
 *
 * Idée clef : chaque type de service est posé sur une GRILLE RÉGULIÈRE d'espacement
 * S_t calé sur sa portée-rue. Comme chaque type tuile l'île indépendamment et
 * régulièrement, l'INTERSECTION des couvertures (= maisons vues par TOUS les types)
 * couvre tout l'intérieur PAR CONSTRUCTION — contrairement au greedy de districtPlan
 * dont l'intersection est déchiquetée. Les wonders (portée 50-70) sont le MÊME
 * mécanisme avec un grand S_t → 1-2 copies suffisent.
 *
 * Ordre : routes → lattices de service (du plus grand au plus petit) → vérification
 * + densification si un type < seuil → maisons dans tout le reste accessible, gardées
 * ssi couvertes par tous (intérieur ~100 %, bordures best-effort jusqu'à floor).
 *
 * Couverture = BFS le long des rues, sémantique = streetCoverage de l'analyseur.
 */
/** Habitants qu'un dieu ajoute à chaque maison (Cérès, Epona) : une capacité, pas un attribut. */
const capDieuDe = (patronAttrs: Record<string, number> | undefined): number => Math.max(0, patronAttrs?.Population ?? 0);

export function planLattice(
  grid: GridShape,
  tierGuid: string,
  lookup: DefLookup,
  opts: LatticeOpts = {},
): LatticeResult {
  const floor = Math.min(1, Math.max(0.3, opts.coverageFloor ?? 1));
  const tier = economy.tiers.find((t) => t.guid === tierGuid);
  if (!tier || !tier.residenceId) throw new Error("Tier-cible invalide.");
  const residenceId = tier.residenceId;
  const resDef = lookup(residenceId)!;
  const rw = resDef.size.w, rh = resDef.size.h;
  const W = grid.w, H = grid.h, N = W * H;

  // Portée de PLANIFICATION = streetRange (distance le long des rues, cf.
  // GAME_MECHANICS.md §1) au type de route du plan ; radius.range en repli.
  const rangeOf = (d: BuildingDef): number => planningRange(d, opts.roadType);
  const tierSvcIds = new Set(tier.services.map((s) => s.building).filter((b): b is string => !!b));
  const facultatifs = new Set((tier.optionalServices ?? []).map((s) => s.building));
  // un bâtiment voulu que la recette pose déjà n'y ajoute rien ; un besoin du palier compte pour les
  // maisons qu'il sert, tout autre bâtiment agit par son effet de zone, comme une institution
  const voulus = (opts.voulus ?? []).filter((v) => !opts.institutions?.includes(v.id)
    && !(tierSvcIds.has(v.id) && (!opts.serviceIds || opts.serviceIds.includes(v.id))));
  const besoinsVoulus = voulus.map((v) => v.id).filter((id) => tierSvcIds.has(id) || facultatifs.has(id));
  const wanted = opts.serviceIds ? new Set([...opts.serviceIds, ...besoinsVoulus]) : null;
  /** Bâtiments voulus en nombre fixe : ni densifiés, ni retirés comme doublons. */
  const fixes = new Map(voulus.flatMap((v) => (v.copies || lookup(v.id)?.unique ? [[v.id, lookup(v.id)?.unique ? 1 : v.copies!] as const] : [])));
  // Les institutions sont traitées comme des types de service SUPPLÉMENTAIRES : même
  // lattice, même BFS de portée-rue. Elles n'entrent simplement pas dans l'évaluateur de
  // palier (aucun bit), donc elles ne peuvent pas faire monter une maison de rang.
  const instIds = [...(opts.institutions ?? []), ...voulus.map((v) => v.id)].filter((id) => !tierSvcIds.has(id) && !besoinsVoulus.includes(id));
  const viabilityGate = opts.viabilityGate !== false;
  const svcDefs = [...new Set([...tierSvcIds].filter((id) => !wanted || wanted.has(id)).concat(besoinsVoulus, instIds))]
    .map((id) => lookup(id))
    .filter((d): d is BuildingDef => !!d && rangeOf(d) > 0)
    .sort((a, b) => rangeOf(b) - rangeOf(a)); // grand → petit (espace contigu d'abord)

  const occ = new Uint8Array(N);
  // `occ` confond deux choses : le terrain impraticable et les bâtiments posés. On garde donc
  // le masque TERRAIN à part — la route de montagne a besoin de savoir qu'une case est
  // bloquée par le relief, pas par une construction.
  const terrainBlocked = new Uint8Array(N);
  // Une case réservée à la route (rivière, façade d'emplacement — cf. `routeSeule`) reste libre
  // pour les routes, pas pour les bâtiments, que `fitsBld`/`fitsHouse` refusent hors de `usable`.
  for (let i = 0; i < N; i++) {
    if (grid.usable[i]) continue;
    terrainBlocked[i] = 1;
    if (!routeSeule(grid, i)) occ[i] = 1;
  }
  const roadAt = new Uint8Array(N);
  const bldAdj = new Uint8Array(N);

  let x0 = W, y0 = H, x1 = -1, y1 = -1, landCount = 0, sumX = 0, sumY = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (grid.usable[y * W + x]) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
    landCount++; sumX += x; sumY += y;
  }
  if (x1 < 0) return { buildings: [], plots: [], roads: [], fields: [], houses: 0, fullyCovered: 0, tierCounts: {}, residents: 0, houseMoney: 0, attrsSum: {}, foiSum: 0, capByTier: {}, servicesPlaced: {} };
  const gx = Math.round(sumX / landCount), gy = Math.round(sumY / landCount);

  // --- routes : grille régulière (lignes H tous STEPH, épines V tous STEPV) ---
  const STEPH = 2 * rh + 1;
  const STEPV = Math.max(rw + 2, opts.spineStep ?? SPINE_STEP);
  // « prises d'eau » : cases réservées SANS route près des consommateurs d'eau —
  // une conduite ne peut pas terminer sur une route, donc un anneau complet rend
  // le bâtiment irraccordable (cause du 0/20 raccordés)
  const waterGate = new Uint8Array(N);
  // primitives de grille/rue partagées (cf. streetGrid.ts). planLattice : anti-emmurement
  // (bldAdj) ET prises d'eau (waterGate, layRoad/layRing les évitent).
  const sg = makeStreetGrid({
    W, H, occ, roadAt, bldAdj, usable: grid.usable, rw, rh, x0, y0, x1, y1, STEPH,
    blockRingInFits: true, reserved: waterGate,
  });
  const { reseau, fitsBld, fitsHouse, routesAuContact, touchesRoad, markAdj, layRoad, layRing, connectRing } = sg;
  const T = tailleReseau(reseau);
  const cy0 = y0 + ((opts.decalage?.y ?? 0) % STEPH), cx0 = x0 + ((opts.decalage?.x ?? 0) % STEPV);
  for (let y = cy0; y <= y1; y += STEPH) for (let x = x0; x <= x1; x++) layRoad(x, y);
  for (let x = cx0; x <= x1; x += STEPV) for (let y = y0; y <= y1; y++) layRoad(x, y);

  // --- helpers ---
  const buildings: PlacedBuilding[] = [];
  const servicesPlaced: Record<string, number> = {};
  const placements = new Map<string, { x: number; y: number; w: number; h: number }[]>();
  // réserve 2 cases libres SANS route au milieu d'un côté (prise d'eau pour la conduite),
  // dans l'ordre bas → haut → droite → gauche ; renvoie true si réservé.
  // Pour les seules citernes : les autres consommateurs n'ont pas de prise (cf. `estCiterne`).
  const reserveWaterGate = (x: number, y: number, w: number, h: number): boolean => {
    const mx = x + (w >> 1), my = y + (h >> 1);
    const trySide = (cells: [number, number][]): boolean => {
      const ok = cells.filter(([px, py]) => px >= 0 && py >= 0 && px < W && py < H
        && grid.usable[py * W + px] && !occ[py * W + px] && !roadAt[py * W + px]);
      if (!ok.length) return false;
      for (const [px, py] of ok) waterGate[py * W + px] = 1;
      return true;
    };
    const cotes: [number, number][][] = [
      [[mx, y + h], [mx + 1, y + h]], [[mx, y - 1], [mx + 1, y - 1]],
      [[x + w, my], [x + w, my + 1]], [[x - 1, my], [x - 1, my + 1]],
    ];
    return cotes.some(trySide);
  };
  interface TypeCov {
    def: BuildingDef;
    range: number;
    reach: Uint8Array;
    reachList: number[];
    parent: Int32Array;
  }
  const typeCov = new Map<string, TypeCov>();
  for (const d of svcDefs) typeCov.set(d.id, { def: d, range: rangeOf(d), reach: new Uint8Array(N), reachList: [], parent: new Int32Array(N) });

  // BFS distance-rue partagé (cf. streetGrid.ts) — wrapper conservant la signature locale.
  const bfsType = (tc: TypeCov) => sg.bfsType(tc, placements);

  // rotation 0|1 : 1 = couché (w/h échangés, même ancre top-left — cf. footprintCells)
  const stamp = (def: BuildingDef, x: number, y: number, rot: 0 | 1 = 0, anneau = true) => {
    const w = rot ? def.size.h : def.size.w, h = rot ? def.size.w : def.size.h;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const c = (y + j) * W + (x + i);
      occ[c] = 1;
      if (roadAt[c]) roadAt[c] = 0;
    }
    buildings.push({ uid: uid("lat"), defId: def.id, x, y, rotation: rot ? 90 : 0, locked: false });
    servicesPlaced[def.id] = (servicesPlaced[def.id] ?? 0) + 1;
    if (def.uniqueType) uniqueUsed.set(def.uniqueType, (uniqueUsed.get(def.uniqueType) ?? 0) + 1);
    const arr = placements.get(def.id) ?? [];
    arr.push({ x, y, w, h });
    placements.set(def.id, arr);
    markAdj(x, y, w, h);
    // consommateur d'eau : réserver la prise AVANT l'anneau (sinon il l'enferme)
    if (estCiterne(def)) reserveWaterGate(x, y, w, h);
    if (!anneau) return; // calé sur la grille : la ligne et l'épine qu'il touche sont son accès
    const ring = layRing(x, y, w, h);
    if (ring.length) connectRing(ring);
  };
  /**
   * QUOTA D'UNICITÉ PARTAGÉ. `BuildingUnique` ne plafonne pas un bâtiment mais un TYPE :
   * les seize autels de dieux — huit divinités × deux régions — portent tous
   * `UniqueType=Shrine` avec `UniqueScope=Area`, si bien que le total autorisé sur l'île
   * est commun à toutes les divinités. Le placeur ne connaissait que le drapeau booléen et
   * en posait donc une copie par DIVINITÉ : 72 autels mesurés sur roman_island_medium_01,
   * 84 sur celtic_island_large_07, là où le jeu en autorise le nombre de permis détenus.
   */
  const uniqueUsed = new Map<string, number>();
  const remainingQuota = (d: BuildingDef): number =>
    Math.min(uniqueCap(d, opts.permits) - (d.uniqueType ? (uniqueUsed.get(d.uniqueType) ?? 0) : 0),
      (fixes.get(d.id) ?? Infinity) - (servicesPlaced[d.id] ?? 0));

  // ═══ UN GRAND BÂTIMENT NE MURE PAS UNE PARTIE DE L'ÎLE ══════════════════════════════════
  //
  // Posé contre le relief, en travers du seul passage d'une zone, un grand service la coupait du
  // comptoir : rien n'y était plus atteignable, et ce qu'on y posait finissait rasé ou inactif
  // (mesuré sur roman_island_medium_05 : l'Amphithéâtre mure une bande, 3 services inactifs).
  // `LES POCHES MURÉES RESTENT VIDES` limite la casse ; ici on évite de créer la poche. Avant de
  // poser une grande emprise, on simule : la terre constructible encore atteignable depuis le
  // comptoir réservé (par les routes et les cases libres, jamais à travers un bâtiment) ne doit
  // pas perdre plus de `PERTE_MAX` cases hors de l'emprise elle-même. Coût mesuré : deux
  // parcours de l'île par position essayée d'un grand service, quelques secondes par plan au plus.
  const GRANDE_EMPRISE = 4 * rw * rh;
  // Réglé sur les 27 îles du Latium : à 3, 6 ou 12 maisons, de bonnes positions étaient écartées
  // pour de petites pertes et deux îles reculaient ; à 25, seuls les grands murs sont évités —
  // +1 926 habitants (extralarge_02), aucune île en recul.
  const PERTE_MAX = 25 * rw * rh;
  /** Cases constructibles atteignables depuis le comptoir, l'emprise `bloc` posée ; le masque aussi. */
  const terreAtteignable = (bloc?: Footprint): { n: number; vu: Uint8Array } => {
    const vu = new Uint8Array(N);
    const R = opts.reserved!;
    const dans = (c: number) => {
      if (!bloc) return false;
      const x = c % W, y = (c / W) | 0;
      return x >= bloc.x && x < bloc.x + bloc.w && y >= bloc.y && y < bloc.y + bloc.h;
    };
    const passe = (c: number) => (roadAt[c] === 1 || !occ[c]) && !dans(c);
    let fr: number[] = [];
    noeudsAuContactRect(reseau, R.x, R.y, R.w, R.h, (c) => {
      if (c < N && passe(c) && !vu[c]) { vu[c] = 1; fr.push(c); }
    });
    let n = 0;
    while (fr.length) {
      const next: number[] = [];
      for (const c of fr) {
        if (grid.usable[c]) n++;
        const x = c % W;
        for (const v of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) {
          if (v < 0 || v >= N || vu[v] || !passe(v)) continue;
          vu[v] = 1; next.push(v);
        }
      }
      fr = next;
    }
    return { n, vu };
  };

  // pose une copie au plus près de (tx,ty) dans un rayon maxRad (spirale Chebyshev)
  const placeNear = (def: BuildingDef, tx: number, ty: number, maxRad: number, rot: 0 | 1 = 0): boolean => {
    const w = rot ? def.size.h : def.size.w, h = rot ? def.size.w : def.size.h;
    const verifier = !!opts.reserved && w * h >= GRANDE_EMPRISE;
    let avant: { n: number; vu: Uint8Array } | null = null;
    let repli: { x: number; y: number } | null = null;
    const deja = placements.get(def.id) ?? [];
    const trop = effR(def) / 2;
    const surLigne = (y: number) => ((y - cy0) % STEPH + STEPH) % STEPH === 0;
    const aligne = (y: number) => !!opts.aligner && (surLigne(y - 1) || surLigne(y + h));
    if (opts.cale) {
      const surEpine = (x: number) => ((x - cx0) % STEPV + STEPV) % STEPV === 0;
      // la rotation qui perd le moins de rangées dans ses bandes entières de la grille
      const perte = (hh: number, ww: number) => (Math.ceil((hh + 1) / STEPH) * STEPH - 1 - hh) * ww;
      const rots: (0 | 1)[] = def.size.w === def.size.h ? [rot]
        : perte(def.size.h, def.size.w) <= perte(def.size.w, def.size.h) ? [0, 1] : [1, 0];
      const autres = [...placements].filter(([id]) => id !== def.id).flatMap(([, a]) => a);
      for (const isole of [true, false]) for (const rr of rots) {
        const cw = rr ? def.size.h : def.size.w, ch = rr ? def.size.w : def.size.h;
        const mur = !!opts.reserved && cw * ch >= GRANDE_EMPRISE;
        let avantC: { n: number; vu: Uint8Array } | null = null;
        for (let r = 0; r <= maxRad; r++) {
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
            const x = tx + dx, y = ty + dy;
            if (!(surLigne(y - 1) || surLigne(y + ch)) || !(surEpine(x - 1) || surEpine(x + cw))) continue;
            if (!fitsBld(cw, ch, x, y) || !routesAuContact(x, y, cw, ch).length) continue;
            if (deja.some((q) => Math.abs(q.x + q.w / 2 - x - cw / 2) + Math.abs(q.y + q.h / 2 - y - ch / 2) < trop)) continue;
            // séparé des autres services par des maisons, pas collé à eux
            if (isole && autres.some((q) => Math.max(q.x - (x + cw), x - (q.x + q.w), q.y - (y + ch), y - (q.y + q.h)) <= 1)) continue;
            if (mur) {
              avantC ??= terreAtteignable();
              let sous = 0;
              for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
                const c = (y + j) * W + (x + i);
                if (avantC.vu[c] && grid.usable[c]) sous++;
              }
              if (avantC.n - terreAtteignable({ x, y, w: cw, h: ch }).n - sous > PERTE_MAX) continue;
            }
            stamp(def, x, y, rr, false);
            return true;
          }
        }
      }
    }
    for (const passe of opts.aligner ? [0, 1] : [1]) for (let r = 0; r <= maxRad; r++) {
      // le seul pourtour de l'anneau r, dans l'ordre du balayage du carré
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
        const x = tx + dx, y = ty + dy;
        if (aligne(y) !== (passe === 0)) continue;
        if (!fitsBld(w, h, x, y)) continue;
        // PAS DEUX COPIES D'UN MÊME SERVICE CÔTE À CÔTE (exigence E1) : à moins d'un quart de
        // l'espacement que sa portée permet, la position est écartée. Mesuré le 2026-11-10 en
        // chemin de terre sur roman_island_medium_01 : deux Temples à 23 cases pour 122 permises.
        if (deja.some((q) => Math.abs(q.x + q.w / 2 - x - w / 2) + Math.abs(q.y + q.h / 2 - y - h / 2) < trop)) continue;
        if (verifier) {
          repli ??= { x, y };
          avant ??= terreAtteignable();
          let sous = 0;
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const c = (y + j) * W + (x + i);
            if (avant.vu[c] && grid.usable[c]) sous++;
          }
          if (avant.n - terreAtteignable({ x, y, w, h }).n - sous > PERTE_MAX) continue; // murerait une zone
        }
        stamp(def, x, y, rot);
        return true;
      }
    }
    // aucune position qui ne mure rien : la première qui tenait, comme avant
    if (repli) { stamp(def, repli.x, repli.y, rot); return true; }
    return false;
  };

  // --- LATTICE par type : pavage en QUINCONCE (diamants L1) ---
  // Un service de portée-rue R couvre ≈ un diamant L1 de rayon R_eff autour de lui
  // (R_eff = R − détour de grille ≈ R − STEPH). Les diamants L1 de rayon r PAVENT
  // le plan quand les centres sont en quinconce (lignes espacées de r, colonnes de
  // 2r, lignes impaires décalées de r) : tout point est à L1 ≤ r d'un centre. C'est
  // le minimum de copies pour couvrir une zone (≈ aire/2r²), posé d'AVANCE — pas de
  // boucle de réparation qui explose comme districtPlan.
  // floor < 1 : espacement étiré (trous de bordure acceptés → moins de copies).
  // services TOUJOURS dimensionnés à leur portée réelle (maximise les maisons
  // PLEINEMENT couvertes) ; le floor ne joue plus sur la densité de services mais
  // sur le quota de maisons partielles gardées en bordure (cf. passe MAISONS).
  const effR = (d: BuildingDef): number => Math.max(8, rangeOf(d) - STEPH);

  // BFS L1 plein-grille (proxy OPTIMISTE de la distance-rue : rue ≥ L1). Sert à
  // ÉLAGUER les ancres redondantes — la densification exacte (rue) répare derrière.
  const l1Update = (distMap: Int32Array, seeds: number[], limit: number) => {
    let frontier: number[] = [];
    for (const c of seeds) if (distMap[c] > 0) { distMap[c] = 0; frontier.push(c); }
    let d = 0;
    while (frontier.length && d < limit) {
      const next: number[] = [];
      for (const c of frontier) {
        const x = c % W, y = (c / W) | 0;
        for (const nb of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < H - 1 ? c + W : -1]) {
          if (nb < 0 || distMap[nb] <= d + 1) continue;
          distMap[nb] = d + 1;
          next.push(nb);
        }
      }
      frontier = next; d++;
    }
  };

  // gain d'une ancre = cases de terre encore à > r (L1) dans son diamant
  const diamondGain = (ax0: number, ay0: number, r: number, distMap: Int32Array): number => {
    let g = 0;
    for (let dy = -r; dy <= r; dy++) {
      const ay = ay0 + dy;
      if (ay < 0 || ay >= H) continue;
      const span = r - Math.abs(dy), base = ay * W;
      for (let dx = -span; dx <= span; dx++) {
        const ax = ax0 + dx;
        if (ax < 0 || ax >= W) continue;
        const c = base + ax;
        if (grid.usable[c] && distMap[c] > r) g++;
      }
    }
    return g;
  };

  // GREEDY INCRÉMENTAL : pose des copies au max-gain (identique au greedy naïf), mais
  // après chaque pose, ne RECALCULE le diamant que des ancres PROCHES du copie posée
  // (les seules dont le gain a pu changer — le gain est sous-modulaire et borné par la
  // distance). Le greedy naïf rescannait TOUTES les ancres × tout le diamant à chaque
  // tour → O(51 s) sur continental 768² ; ici l'île entière tombe sous 3 s.
  const greedyCover = (
    anchors: { x: number; y: number }[],
    distMap: Int32Array,
    r: number,
    minGain: number,
    maxCopies: number,
    place: (a: { x: number; y: number }) => number[] | null,
  ) => {
    const gains = anchors.map((a) => diamondGain(a.x, a.y, r, distMap));
    for (let placed = 0; placed < maxCopies; placed++) {
      let bi = -1, bg = minGain - 1; // scan du max (O(ancres), bon marché)
      for (let i = 0; i < gains.length; i++) if (gains[i] > bg) { bg = gains[i]; bi = i; }
      if (bi < 0) break; // plus aucune ancre ≥ minGain
      gains[bi] = -1; // ancre consommée
      const seeds = place(anchors[bi]);
      if (!seeds) continue; // rien ne tient ici
      l1Update(distMap, seeds, r + 1);
      // zone réellement altérée = bbox des cases posées ± r (portée du diamant L1) ;
      // dérivée des SEEDS (un strip de cluster s'étend bien au-delà de l'ancre)
      let nx0 = W, ny0 = H, nx1 = 0, ny1 = 0;
      for (const c of seeds) {
        const x = c % W, y = (c / W) | 0;
        if (x < nx0) nx0 = x; if (x > nx1) nx1 = x; if (y < ny0) ny0 = y; if (y > ny1) ny1 = y;
      }
      // une ancre (diamant r) voit son gain changer ssi une case de son diamant a été
      // abaissée par l1Update (portée r+1 autour des graines) → L1 ≤ 2r+1 du bbox
      const m = 2 * r + 1;
      for (let i = 0; i < gains.length; i++) {
        if (gains[i] < 0) continue;
        const ax = anchors[i].x, ay = anchors[i].y;
        if (ax >= nx0 - m && ax <= nx1 + m && ay >= ny0 - m && ay <= ny1 + m) {
          gains[i] = diamondGain(ax, ay, r, distMap);
        }
      }
    }
  };

  // slots montagne = emplacements possibles des sources d'aqueduc (cf. waterPlan)
  const mountainSlots = (grid.slots ?? []).filter((s) => s.type === "mountain");
  const SMALL_RANGE_MAX = 40; // gros (Théâtre/Biblio/Bains/Temple/Forum/MJeu) vs petits
  const placeLattice = (d: BuildingDef) => {
    const r = effR(d);
    // candidats : grille FINE (r/2) + centroïde en tête. Le lazy-greedy borné ci-dessous
    // est un min-set-cover approché par type (converge vers le quinconce ~aire/2r²).
    const cstep = Math.max(4, Math.floor(r / 2));
    let anchors: { x: number; y: number }[] = [{ x: gx, y: gy }];
    for (let ly = y0; ly <= y1; ly += cstep) {
      for (let lx = x0; lx <= x1; lx += cstep) anchors.push({ x: lx, y: ly });
    }
    // ANCRAGE EAU d'un bâtiment UNIQUE et consommateur (l'Amphithéâtre : 1 exemplaire,
    // 50 u obligatoires). Il n'a qu'une chance d'être bien posé : s'il atterrit loin de tout
    // slot montagne, aucune conduite ne peut l'atteindre (MAX_RUN), il reste SEC donc
    // INACTIF, et comme il pèse 8 des 12 points Wonders, TOUT le palier cible s'effondre —
    // mesuré sur 6 îles sur 55, où le plan retombait entièrement au palier inférieur.
    // On restreint donc ses ancres au voisinage des sources possibles, en desserrant par
    // paliers, et on retombe sur les ancres libres si rien ne tient (best-effort).
    if (d.unique && needsWater(d) && mountainSlots.length) {
      for (const frac of [0.5, 0.75, 1]) {
        const lim = frac * MAX_RUN;
        const near = anchors.filter((a) => mountainSlots.some(
          (s) => Math.max(Math.abs(s.x - a.x), Math.abs(s.y - a.y)) <= lim));
        if (near.length) { anchors = near; break; }
      }
      // À couverture égale — sa portée couvre souvent l'île entière — le centroïde, mis en
      // tête, gagne les ex æquo. `ancrage: "source"` les donne au plus près d'une source :
      // aucun des deux ne gagne partout (cf. `LatticeOpts.ancrage`).
      if (opts.ancrage === "source") {
        const versSource = (a: { x: number; y: number }) => Math.min(...mountainSlots.map(
          (s) => Math.max(Math.abs(s.x - a.x), Math.abs(s.y - a.y))));
        anchors = [...anchors].sort((a, b) => versSource(a) - versSource(b));
      }
    }
    // un très grand bâtiment voulu couvre l'île d'où qu'il soit : au bord, il ne coupe pas la ville
    if (fixes.has(d.id) && d.size.w * d.size.h >= GRANDE_EMPRISE * 4) {
      const loin = (a: { x: number; y: number }) => Math.abs(a.x - gx) + Math.abs(a.y - gy);
      anchors = [...anchors].sort((a, b) => loin(b) - loin(a));
    }
    const distMap = new Int32Array(N).fill(N);
    // minGain plafonné à 30 % de la terre : un type à portée >= taille d'île (Colisée
    // 250) aurait sinon un seuil inatteignable → jamais posé
    const minGain = fixes.has(d.id) ? 1 : Math.max(60, Math.min(Math.floor(2 * r * r * 0.25), Math.floor(landCount * 0.3)));
    // Le quota est PARTAGÉ entre bâtiments de même `uniqueType` : on ne borne donc pas à 1
    // par bâtiment mais au reliquat commun. Le Colisée reste à 1, les autels se partagent
    // les permis de sanctuaire.
    const maxCopies = Math.min(remainingQuota(d), Math.ceil(landCount / (2 * r * r)) * 2 + 2);
    if (maxCopies <= 0) return;
    greedyCover(anchors, distMap, r, minGain, maxCopies, (a) => {
      const before = (placements.get(d.id) ?? []).length;
      placeNear(d, a.x, a.y, Math.floor(r / 2) + 4);
      const arr = placements.get(d.id) ?? [];
      if (arr.length === before) return null;
      const p = arr[arr.length - 1];
      const seeds: number[] = [];
      for (let j = 0; j < p.h; j++) for (let i2 = 0; i2 < p.w; i2++) seeds.push((p.y + j) * W + (p.x + i2));
      return seeds;
    });
  };

  // --- CLUSTERS de petits services : CO-LOCALISATION sur quinconce gain-pruné ---
  // Leçon des benchs : des lattices INDÉPENDANTS par petit type (phases décalées)
  // déchiquettent l'INTERSECTION des couvertures (gruyère → ~0 maison complète).
  // Tous les petits types posés FLUSH sur la MÊME ligne du peigne → leurs graines
  // BFS coïncident → l'intersection ≈ le diamant du type le plus court. Le quinconce
  // des clusters est calé sur CE rayon-là (le minimum), gain-pruné comme les gros.
  const bigDefs = svcDefs.filter((d) => rangeOf(d) > SMALL_RANGE_MAX && !fixes.has(d.id));
  const smallDefs = svcDefs.filter((d) => rangeOf(d) <= SMALL_RANGE_MAX && !fixes.has(d.id));
  // strip atomique : tous les petits types D'UNE TRANCHE alternés dessus/dessous d'une ligne
  // du peigne (rotation pour ceux qui débordent de la poche), tout ou rien
  const tryStrip = (smallByH: BuildingDef[], cx: number, ly: number): boolean => {
    let xa = cx, xb = cx, above = true;
    const pos: { d: BuildingDef; x: number; y: number; rot: 0 | 1 }[] = [];
    // Le quota compte AUSSI ce que ce strip a déjà retenu : sans ce compteur local, un même
    // strip posait un autel par divinité d'un coup, quota ou pas.
    const localUse = new Map<string, number>();
    for (const d of smallByH) {
      if (d.uniqueType) {
        const used = (localUse.get(d.uniqueType) ?? 0);
        if (remainingQuota(d) - used <= 0) continue;
        localUse.set(d.uniqueType, used + 1);
      }
      const rot: 0 | 1 = d.size.h > STEPH - 1 && d.size.w <= STEPH - 1 ? 1 : 0;
      const w = rot ? d.size.h : d.size.w, h = rot ? d.size.w : d.size.h;
      const ty = above ? ly - h : ly + 1; // flush contre la route
      const tx = above ? xa : xb;
      if (!fitsBld(w, h, tx, ty)) return false;
      pos.push({ d, x: tx, y: ty, rot });
      if (above) xa += w + 1; else xb += w + 1;
      above = !above;
    }
    for (const p of pos) stamp(p.d, p.x, p.y, p.rot);
    return true;
  };
  const placeClusterLattice = (smallDefs: BuildingDef[]) => {
    const smallByH = [...smallDefs].sort((a, b) => b.size.h - a.size.h);
    // NOTE : les bâtiments à quota restent dans ce calcul, bien qu'on n'en pose qu'un ou
    // deux. Les en exclure élargit la trame et dégrade mesurablement la connexité routière
    // (0,95 → 0,70) et le raccordement à l'eau (0,60 → 0,54) : c'est une question
    // d'optimisation à traiter séparément, pas un effet du quota d'unicité.
    const rC = Math.min(...smallDefs.map((d) => effR(d)));
    const cstep = Math.max(4, Math.floor(rC / 2));
    // ancres : centroïde + grille fine SNAPPÉE aux lignes du peigne (flush)
    const snapLine = (y: number) => Math.min(cy0 + Math.max(0, Math.round((y - cy0) / STEPH)) * STEPH, y1);
    const anchors: { x: number; y: number }[] = [{ x: gx, y: snapLine(gy) }];
    for (let ly = y0; ly <= y1; ly += cstep) {
      const ay = snapLine(ly);
      for (let lx = x0; lx <= x1; lx += cstep) anchors.push({ x: lx, y: ay });
    }
    const distMap = new Int32Array(N).fill(N);
    const minGain = Math.max(60, Math.floor(2 * rC * rC * 0.25));
    const maxStrips = Math.ceil(landCount / (2 * rC * rC)) * 2 + 2;
    greedyCover(anchors, distMap, rC, minGain, maxStrips, (a) => {
      // strip atomique : essai en glissant le long de la ligne
      const nBefore = buildings.length;
      let ok = false;
      for (const dx of [0, -3, 3, -6, 6, -9, 9, -12, 12]) {
        if (tryStrip(smallByH, a.x + dx, a.y)) { ok = true; break; }
      }
      if (!ok) return null;
      const seeds: number[] = [];
      for (let bIdx = nBefore; bIdx < buildings.length; bIdx++) {
        const b = buildings[bIdx];
        const { w, h } = footprintSize(lookup(b.defId)!, b.rotation);
        for (let j = 0; j < h; j++) for (let i2 = 0; i2 < w; i2++) seeds.push((b.y + j) * W + (b.x + i2));
      }
      return seeds;
    });
  };

  // ═══ UNE TRANCHE DE PORTÉE PAR GRAPPE ═══════════════════════════════════════════════
  //
  // Tous les petits types partageaient UNE grappe, au pas du plus court : un Medici (portée 38)
  // était répété au pas d'un Puits (20). Mesuré le 2026-11-10 en chemin de terre sur
  // roman_island_medium_01 : 12 Medici, 12 Custodia et 13 Citernes voisins de 32 cases, pour
  // des portées qui en permettent 54 à 62 (exigence E1, `.claude/exigences.md`). Les types sont
  // donc groupés par tranche — une tranche s'arrête quand la portée effective dépasse
  // `TRANCHE` fois celle de son type le plus court — et chaque tranche a sa grappe, à son pas.
  // La co-localisation, qui garde propre l'intersection des couvertures, vaut dans une tranche.
  //
  // LE SEUIL SÉPARE AUSSI LES PÂTÉS (exigence E2). À 1,5 la route pavée ne changeait pas, ses
  // petits types tenant en une tranche. À 1,25, choisi par Rémi le 2026-11-10 sur mesure, la
  // part des services en pâté passe en pavée de 75 à 65 % (medium_01), 81 à 64 % (small_06),
  // 83 à 40 % (celtic_large_07 et large_03), pour 563 → 516, 217 → 226, 888 → 1 013 et
  // 1 495 → 1 413 maisons au palier — autant au total, +0,5 % d'habitants. En chemin de terre :
  // 86 → 40 % en pâté sur medium_01, 336 → 376 maisons au palier.
  const TRANCHE = 1.25;
  const tranches: BuildingDef[][] = [];
  for (const d of [...smallDefs].sort((a, b) => effR(a) - effR(b) || a.id.localeCompare(b.id))) {
    const t = tranches[tranches.length - 1];
    if (t && effR(d) < TRANCHE * effR(t[0])) t.push(d);
    else tranches.push([d]);
  }
  const sol = (d: BuildingDef) => d.size.w * d.size.h;
  const aPoser = svcDefs.filter((d) => fixes.has(d.id)).sort((a, b) => sol(b) - sol(a));
  const poserVoulu = (d: BuildingDef) => {
    placeLattice(d);
    while (remainingQuota(d) > 0 && (placeNear(d, gx, gy, Math.max(W, H)) || placeNear(d, gx, gy, Math.max(W, H), 1)));
  };
  // gros : grand → petit (espace contigu) ; un bâtiment voulu passe avant les emprises plus petites
  for (const d of bigDefs) {
    // l'Amphithéâtre garde sa place près de l'eau : sans lui, le palier entier tombe
    while (aPoser.length && sol(aPoser[0]) > sol(d) && (opts.voulusDAbord || !(d.unique && needsWater(d)))) poserVoulu(aPoser.shift()!);
    placeLattice(d);
  }
  for (const d of aPoser) poserVoulu(d);
  // petits : une grappe par tranche, la plus longue d'abord ; dans une tranche, l'ordre
  // d'origine — une seule tranche pose alors exactement ce que posait la grappe unique
  for (const t of tranches.reverse()) placeClusterLattice(smallDefs.filter((d) => t.includes(d)));

  // --- carte de demande (où une maison TIENT, après les services) ---
  // recalculable : chaque densification stampe une emprise → des slots meurent.
  // Routes murées (cf. « LES POCHES MURÉES RESTENT VIDES ») : une maison ne s'y raccorde pas.
  let enclave: Uint8Array | null = null;
  const desservable = (x: number, y: number): boolean => {
    if (!touchesRoad(x, y)) return false;
    return !enclave || routesAuContact(x, y, rw, rh).some((c) => !enclave![c]);
  };
  let demand = new Uint8Array(N);
  let demandTotal = 0;
  const rebuildDemand = () => {
    demand = new Uint8Array(N);
    demandTotal = 0;
    for (let y = y0; y + rh - 1 <= y1; y++) for (let x = x0; x + rw - 1 <= x1; x++) {
      if (fitsHouse(x, y) && desservable(x, y)) { demand[y * W + x] = 1; demandTotal++; }
    }
  };
  rebuildDemand();

  // couverture d'un type sur la demande : origine couverte ssi une case de son emprise est au
  // contact d'une route atteinte — par un côté, ou par un coin pour un losange. Renvoie le set
  // d'origines couvertes.
  const coveredOrigins = (tc: TypeCov): Uint8Array => {
    const cov = new Uint8Array(N);
    // pour chaque route atteinte c, les cases-maison à son contact (`casesAuContact`).
    // une origine (ox,oy) est couverte si l'une de ces cases est dans son emprise.
    for (const c of tc.reachList) {
      casesAuContact(reseau, c, (n) => {
        const nx = n % W, ny = (n / W) | 0;
        // origines dont l'emprise rw×rh contient (nx,ny)
        for (let ox = nx - rw + 1; ox <= nx; ox++) for (let oy = ny - rh + 1; oy <= ny; oy++) {
          if (ox < 0 || oy < 0 || ox + rw > W || oy + rh > H) continue;
          const o = oy * W + ox;
          if (demand[o]) cov[o] = 1;
        }
      });
    }
    return cov;
  };

  // ═══ PHASE densification : tout type sous le seuil reçoit des copies de secours.
  // ORDRE PORTEUR (hazards) : densif → EAU → refresh final → maisons → élagage. L'eau
  // AVANT les maisons (les conduites n'occupent pas les routes ; après, plus de passage).
  // refresh FINAL obligatoire (stamps tardifs de densif/eau invalident les BFS). ═══
  const covByType = new Map<string, Uint8Array>();
  const refreshType = (tc: TypeCov) => { bfsType(tc); covByType.set(tc.def.id, coveredOrigins(tc)); };
  for (const tc of typeCov.values()) refreshType(tc);

  // budget par TYPE (≈ moitié du lattice initial en copies de secours) : borné par
  // construction, contrairement à la réparation ouverte de districtPlan.
  const repairBudget = new Map<string, number>();
  for (const tc of typeCov.values()) {
    const r = effR(tc.def);
    // LE BUDGET NE PEUT PAS DÉPASSER CE QUI RESTE AU QUOTA.
    //
    // Le garde-fou était le seul booléen `def.unique` : vrai pour le Colisée, vrai aussi pour
    // les seize sanctuaires — d'où l'illusion que la densification respectait l'unicité. Elle
    // ne la respectait pas : `repairBudget` est indexé par DEFID et la pose qui en découle
    // (`placeNear` → `stamp`) ne consulte AUCUN quota. Un type portant un `uniqueType` sans le
    // drapeau `unique` — un plafond `allowed: 2`, par exemple — se serait vu densifier au-delà
    // de son plafond, à raison d'une copie de secours par bâtiment du type.
    //
    // Le budget est donc borné par le quota restant, lui indexé par TYPE.
    repairBudget.set(tc.def.id, Math.min(
      remainingQuota(tc.def),
      tc.def.unique ? 0 : Math.max(3, Math.ceil(landCount / (2 * r * r))),
    ));
  }
  const maxRounds = 8 * svcDefs.length;
  for (let round = 0; round < maxRounds; round++) {
    let worst: TypeCov | null = null, worstMiss = 0;
    for (const tc of typeCov.values()) {
      if ((repairBudget.get(tc.def.id) ?? 0) <= 0) continue;
      const cov = covByType.get(tc.def.id)!;
      let miss = 0;
      for (let i = 0; i < N; i++) if (demand[i] && !cov[i]) miss++;
      if (miss > worstMiss) { worstMiss = miss; worst = tc; }
    }
    if (!worst || worstMiss <= demandTotal * (1 - floor)) break;
    // densifier : poser une copie au barycentre du plus gros trou (max demande non
    // couverte). Vraie table de sommes intégrales : la somme de fenêtre brute-force
    // coûtait (bbox/3)² × q² par round (q≈106 pour le Colisée).
    const cov = covByType.get(worst.def.id)!;
    const sat = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      const r0 = y * (W + 1), r1 = (y + 1) * (W + 1);
      for (let x = 0; x < W; x++) {
        const m = demand[y * W + x] && !cov[y * W + x] ? 1 : 0;
        sat[r1 + x + 1] = m + sat[r0 + x + 1] + sat[r1 + x] - sat[r0 + x];
      }
    }
    const rectSum = (xa: number, ya: number, xb: number, yb: number): number => {
      xa = Math.max(0, xa); ya = Math.max(0, ya); xb = Math.min(W - 1, xb); yb = Math.min(H - 1, yb);
      if (xa > xb || ya > yb) return 0;
      return sat[(yb + 1) * (W + 1) + xb + 1] - sat[ya * (W + 1) + xb + 1] - sat[(yb + 1) * (W + 1) + xa] + sat[ya * (W + 1) + xa];
    };
    const q = Math.max(3, Math.floor((worst.range * 0.6) / Math.SQRT2));
    let bx = -1, by = -1, best = 0;
    for (let cy = y0; cy <= y1; cy += 3) for (let cx = x0; cx <= x1; cx += 3) {
      const s = rectSum(cx - q, cy - q, cx + q, cy + q);
      if (s > best) { best = s; bx = cx; by = cy; }
    }
    if (bx < 0 || best === 0) { repairBudget.set(worst.def.id, 0); continue; }
    if (!placeNear(worst.def, bx, by, Math.max(W, H))) { repairBudget.set(worst.def.id, 0); continue; }
    repairBudget.set(worst.def.id, (repairBudget.get(worst.def.id) ?? 1) - 1);
    // l'emprise posée a pu écraser routes/slots → demande live + type recalculé
    rebuildDemand();
    refreshType(worst);
  }

  // ═══ PHASE eau (AVANT les maisons) : services posés = consommateurs connus ; les
  // conduites ne partagent pas les cases route → maisons d'abord = poches pleines, aucun
  // passage. Routées ici, les maisons contournent les corridors (cases conduite occupées). ═══
  let water: WaterPlanResult | undefined;

  /**
   * ═══ RETIRER DES BÂTIMENTS DU PLAN, AVEC TOUTE LA COMPTABILITÉ QUE ÇA IMPLIQUE ═══════
   *
   * Défaire une pose n'est pas retirer une entrée d'un tableau : SIX registres décrivent le
   * même bâtiment, et en oublier un laisse le moteur dans un état incohérent —
   * `occ` (le sol reste bloqué), `placements` (le BFS de portée continue de partir de la
   * copie disparue), `servicesPlaced`, le quota d'unicité, et les deux champs du réseau d'eau.
   *
   * Ce geste se répétait à trois endroits — services à eau secs, copies qui ne servent
   * personne, exploitations sans débouché — chacun avec sa propre copie de la liste. J'ai
   * moi-même oublié `water.dropped` en écrivant le deuxième : sans lui, les consommateurs
   * retirés sortent du DÉNOMINATEUR de `waterPct`, une île vidée de ses manques affiche un
   * réseau parfait, et comme `waterPct` est le premier critère de `better()`, le plan gagne sa
   * comparaison en ayant cessé de compter. Une checklist qu'on recopie finit toujours par
   * perdre une ligne : elle vit ici, en un seul exemplaire.
   *
   * Renvoie le nombre de bâtiments réellement retirés — l'appelant en a besoin pour le dire à
   * l'utilisateur, et un compte est plus honnête que la taille de l'ensemble demandé.
   */
  const retirerDuPlan = (uids: Set<string>): number => {
    if (!uids.size) return 0;
    const restants: PlacedBuilding[] = [];
    let n = 0;
    for (const b of buildings) {
      if (!uids.has(b.uid)) { restants.push(b); continue; }
      const d = lookup(b.defId);
      // Définition introuvable : on ne sait NI libérer son sol NI défaire sa comptabilité.
      // Le retirer quand même laisserait `occ` bloqué sur son emprise et `placements` pointant
      // sur une copie absente — un état pire que la pose qu'on voulait défaire. On le garde,
      // comme le faisait le retrait des services secs dont ce bloc est issu.
      if (!d) { restants.push(b); continue; }
      n++;
      if (water) (water.retires ??= []).push(b.defId);
      const fp = footprintSize(d, b.rotation);
      for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
        const c = (b.y + j) * W + (b.x + i);
        if (c >= 0 && c < N && grid.usable[c]) occ[c] = 0; // le sol redevient constructible
      }
      const arr = placements.get(b.defId);
      const k = arr ? arr.findIndex((q) => q.x === b.x && q.y === b.y) : -1;
      if (arr && k >= 0) arr.splice(k, 1);
      servicesPlaced[b.defId] = Math.max(0, (servicesPlaced[b.defId] ?? 1) - 1);
      if (!servicesPlaced[b.defId]) delete servicesPlaced[b.defId];
      if (d.uniqueType) {
        uniqueUsed.set(d.uniqueType, Math.max(0, (uniqueUsed.get(d.uniqueType) ?? 1) - 1));
      }
    }
    buildings.length = 0;
    buildings.push(...restants);
    if (water) {
      const avant = water.consumers.length;
      water.consumers = water.consumers.filter((c) => !uids.has(c.uid));
      water.dropped = (water.dropped ?? 0) + (avant - water.consumers.length);
    }
    return n;
  };
  if (opts.water) {
    const roadsNow = routesDuReseau(reseau);
    // deux ordres de raccordement : le moins de services secs, puis le moins de sources et de citernes
    // ajoutées (elles prennent des emplacements de montagne et de la terre), puis de conduites
    const cout = (r: WaterPlanResult) =>
      r.consumers.filter((c) => !c.connected).length * 1e6 + (r.sources.length + r.citernes.length) * 1e4 + r.aqueducts.length;
    water = (["volume", "petits"] as const)
      .map((ordre) => planWater(grid, buildings, roadsNow, lookup, opts.heights, opts.reserved, ordre, true, opts.roadType))
      .reduce((a, b) => (cout(b) < cout(a) ? b : a));
    // consommateurs DÉPLACÉS pour être raccordés : sol, registre de portée, adjacence
    for (const m of water.moved ?? []) {
      const b = buildings.find((x) => x.uid === m.uid);
      const d = b && lookup(b.defId);
      if (!b || !d) continue;
      const fp = footprintSize(d, b.rotation);
      for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
        const c = (b.y + j) * W + (b.x + i);
        if (grid.usable[c]) occ[c] = 0;
      }
      const arr = placements.get(b.defId);
      const k = arr ? arr.findIndex((q) => q.x === b.x && q.y === b.y) : -1;
      b.x = m.x; b.y = m.y;
      if (arr && k >= 0) arr[k] = { x: m.x, y: m.y, w: fp.w, h: fp.h };
      for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) occ[(m.y + j) * W + (m.x + i)] = 1;
      markAdj(m.x, m.y, fp.w, fp.h);
    }
    for (const c of water.citernes) {
      const { w, h } = footprintSize(lookup(c.defId)!, c.rotation);
      placements.set(c.defId, [...(placements.get(c.defId) ?? []), { x: c.x, y: c.y, w, h }]);
      servicesPlaced[c.defId] = (servicesPlaced[c.defId] ?? 0) + 1;
    }
    for (const s of [...water.sources, ...water.citernes]) {
      const { w, h } = footprintSize(lookup(s.defId)!, s.rotation);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const c = (s.y + j) * W + (s.x + i);
        if (c >= 0 && c < N) { occ[c] = 1; if (roadAt[c]) roadAt[c] = 0; }
      }
      // Marquer l'adjacence, comme le fait `stamp` pour tout autre bâtiment. Sans cela
      // `bldAdj` reste vide autour de la source, et l'élagage — qui garde les routes sur le
      // critère `roadAt && bldAdj` — retire son unique accès. C'est pourquoi TOUS les
      // bâtiments sans route adjacente mesurés étaient des sources : elles en avaient une,
      // l'élagage la reprenait.
      markAdj(s.x, s.y, w, h);
      buildings.push(s);
    }
    for (const a of water.aqueducts) {
      const c = a.y * W + a.x;
      if (!roadAt[c]) occ[c] = 1; // croisement : la route reste, la conduite enjambe
    }

    // ═══ LES CONSOMMATEURS D'EAU SECS SORTENT DU PLAN ═══════════════════════════════════
    //
    // Un service à eau non raccordé est INACTIF en jeu : il ne rend aucun service, il coûte
    // son entretien, et il occupe une emprise souvent énorme — Forum, Bains, Citerne. Mesuré
    // sur roman_island_small_06 : 5 secs sur 18, et 12 sur 19 dans la configuration signalée
    // par l'utilisateur.
    //
    // Les retirer répare DEUX défauts d'un coup. Le sol revient aux maisons — c'est le gain
    // évident. Mais surtout, leur COUVERTURE cesse de compter : `activeType` est calculé par
    // TYPE, si bien qu'une seule copie raccordée rendait actives toutes les copies du type,
    // sèches comprises, et une maison desservie par la seule copie sèche était comptée
    // couverte. Le BFS de portée part de `placements` : en retirer la copie suffit, sans
    // toucher au reste du moteur.
    //
    // Un type dont TOUTES les copies sont sèches disparaît alors, et les maisons retombent au
    // palier qu'elles franchissent sans lui — ce qui est exactement ce que le jeu ferait.
    const dry = new Set(water.consumers.filter((c) => !c.connected).map((c) => c.uid));
    const secs = retirerDuPlan(dry);
    if (secs) {
      // « non raccordé (inactif) » décrivait un bâtiment qui n'est plus dans le plan
      water.gaps = water.gaps.filter((g) => !g.endsWith("non raccordé au réseau d'eau (inactif)"));
      water.gaps.push(
        `${secs} service(s) à eau non raccordable(s) retiré(s) du plan (inactifs en jeu)`,
      );
    }
  }

  // ═══ ROUTE JUSQU'AUX SLOTS MONTAGNE ═════════════════════════════════════════════════
  //
  // `blockMountains` retire la zone montagne du masque constructible, et `layRoad` refuse
  // toute case non utilisable : le peigne ne peut donc STRUCTURELLEMENT pas y monter. Or le
  // slot montagne accueille la source d'aqueduc ET les mines — qui ont besoin de la route
  // comme tout bâtiment de production, et d'un entrepôt à portée de charrette pour expédier.
  //
  // Mesuré avant correction : sur trois îles, la TOTALITÉ des bâtiments sans aucune route
  // adjacente étaient des sources d'aqueduc — 7, 5 et 9 — et le balayage des 55 îles montrait
  // le même reliquat partout.
  //
  // On trace donc un accès depuis chaque source vers le réseau existant, par la TERRE libre
  // seulement. La source est posée sur son emplacement, façade vers la terre constructible
  // (cf. emplacements.ts) : l'accès part de cette façade. Il traversait autrefois le relief, à
  // une époque où l'emplacement était lu en miroir et la source posée n'importe où autour —
  // une route sur la montagne n'existe pas en jeu. Les cases posées deviennent des routes
  // ordinaires, que l'élagage ancré au comptoir rattache au réseau enraciné.
  // Cases des chemins creusés vers les sources : l'élagage des routes doit les garder entières
  // (cf. `pruneRoads`), elles ne touchent un bâtiment qu'à leur extrémité.
  const routesDesSources: number[] = [];
  if (water?.sources.length) {
    const passable = (c: number): boolean => roadAt[c] === 1 || ((!terrainBlocked[c] || routeSeule(grid, c)) && !occ[c]);
    for (const src of water.sources) {
      const fp = footprintSize(lookup(src.defId)!, src.rotation);
      const ring: number[] = [];
      for (let i = 0; i < fp.w; i++) {
        for (const yy of [src.y - 1, src.y + fp.h]) {
          const x = src.x + i;
          if (yy >= 0 && yy < H && x >= 0 && x < W) ring.push(yy * W + x);
        }
      }
      for (let j = 0; j < fp.h; j++) {
        for (const xx of [src.x - 1, src.x + fp.w]) {
          const y = src.y + j;
          if (xx >= 0 && xx < W && y >= 0 && y < H) ring.push(y * W + xx);
        }
      }
      if (routesAuContact(src.x, src.y, fp.w, fp.h).length) continue; // déjà desservie
      const prev = new Int32Array(N).fill(-2);
      let fr: number[] = [];
      for (const c of ring) if (prev[c] === -2 && passable(c)) { prev[c] = -1; fr.push(c); }
      let hit = -1;
      // borne généreuse : une source peut être loin, et le chemin ne coûte que des cases de
      // relief que rien d'autre ne peut occuper
      for (let depth = 0; depth < 200 && fr.length && hit < 0; depth++) {
        const next: number[] = [];
        for (const c of fr) {
          // la case est sous un losange de route (jonction par recouvrement) : le chemin s'arrête là
          if (losangeSur(reseau, c) >= 0) { hit = c; break; }
          for (const n of [c % W > 0 ? c - 1 : -1, c % W < W - 1 ? c + 1 : -1,
            c >= W ? c - W : -1, c < N - W ? c + W : -1]) {
            if (n < 0 || prev[n] !== -2 || !passable(n)) continue;
            prev[n] = c;
            if (roadAt[n]) { hit = n; break; }
            next.push(n);
          }
          if (hit >= 0) break;
        }
        fr = next;
      }
      if (hit < 0) continue;
      for (let cur = hit; cur >= 0; cur = prev[cur]) {
        if (!roadAt[cur]) { roadAt[cur] = 1; occ[cur] = 0; }
        routesDesSources.push(cur);
      }
    }
  }

  // ═══ COPIES EN TROP : leur place revient aux maisons ═══════════════════════════════════
  //
  // Le lattice pose chaque type à l'espacement de sa portée, puis la densification ajoute des
  // copies de secours là où un type manque : une copie de secours peut rendre une copie du
  // lattice inutile. Mesuré sur roman_island_small_06 (terre) : 20 copies dont toutes les
  // maisons étaient vues par une autre copie du même type, 416 cases.
  //
  // Jugé sur les ORIGINES où une maison tient, pas sur des maisons posées : c'est plus large,
  // donc prudent — toute maison posée ensuite sur une origine reste couverte. Les
  // consommateurs d'eau restent : leur conduite est tracée, la retirer laisserait un
  // cul-de-sac d'aqueduc au milieu des maisons.
  rebuildDemand();
  {
    const origines: number[] = [];
    for (let i = 0; i < N; i++) if (demand[i]) origines.push(i);
    const enTrop = new Set<string>();
    for (const tc of typeCov.values()) {
      if (needsWater(tc.def) || fixes.has(tc.def.id)) continue;
      const copies = buildings.filter((b) => b.defId === tc.def.id);
      if (copies.length <= 1) continue;
      const vues = copies.map((b) => {
        const seule: TypeCov = { ...tc, reach: new Uint8Array(N), reachList: [], parent: new Int32Array(N) };
        sg.bfsType(seule, new Map([[tc.def.id, [{ x: b.x, y: b.y, ...footprintSize(tc.def, b.rotation) }]]]));
        const cov = coveredOrigins(seule);
        const out: number[] = [];
        origines.forEach((o, k) => { if (cov[o]) out.push(k); });
        return out;
      });
      for (const k of copiesEnTrop(vues, origines.length)) enTrop.add(copies[k].uid);
    }
    retirerDuPlan(enTrop);
  }

  // ═══ LES POCHES MURÉES RESTENT VIDES ═══════════════════════════════════════════════════
  //
  // Un grand bâtiment posé contre le relief peut murer une bande de terre : son emprise efface
  // les routes du peigne qui la traversaient, et la bande n'a plus aucun passage vers le reste
  // de l'île. Le moteur y posait quand même maisons et services, contre des routes qui ne
  // mènent nulle part ; la réparation ne pouvait rien (il aurait fallu traverser un bâtiment),
  // les maisons étaient rasées et les services restaient inactifs en jeu. Mesuré sur
  // roman_island_medium_05 : l'Amphithéâtre mure une bande, 8 maisons rasées, 3 services
  // (Latrine, Puits, Tour de guet) sans accès au comptoir.
  //
  // Une route est murée si AUCUN chemin à travers la terre — routes, cases libres, conduites
  // (une route les franchit), mais aucun bâtiment — ne la relie au comptoir réservé. Les
  // services dont toutes les routes au contact sont murées sortent du plan ; aucune maison ne
  // se pose contre une route murée. Sans comptoir réservé (planLattice seul), rien ne change.
  enclave = (() => {
    const R = opts.reserved;
    if (!R) return null;
    const bati = new Uint8Array(N);
    for (const b of buildings) {
      const fp = footprintSize(lookup(b.defId)!, b.rotation);
      for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
        const x = b.x + i, y = b.y + j;
        if (x >= 0 && y >= 0 && x < W && y < H) bati[y * W + x] = 1;
      }
    }
    const passe = (c: number) => roadAt[c] === 1 || ((grid.usable[c] || routeSeule(grid, c)) && !bati[c]);
    const atteint = new Uint8Array(N);
    let fr: number[] = [];
    noeudsAuContactRect(reseau, R.x, R.y, R.w, R.h, (c) => {
      if (c < N && passe(c) && !atteint[c]) { atteint[c] = 1; fr.push(c); }
    });
    while (fr.length) {
      const next: number[] = [];
      for (const c of fr) {
        const x = c % W;
        for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) {
          if (n < 0 || n >= N || atteint[n] || !passe(n)) continue;
          atteint[n] = 1; next.push(n);
        }
      }
      fr = next;
    }
    const muree = new Uint8Array(N);
    let routesAtteintes = 0, routesMurees = 0;
    for (let c = 0; c < N; c++) {
      if (!roadAt[c]) continue;
      if (atteint[c]) routesAtteintes++;
      else { muree[c] = 1; routesMurees++; }
    }
    // garde-fou : un comptoir lui-même enfermé ne doit pas vider l'île
    if (!routesMurees || routesMurees >= routesAtteintes) return null;
    return muree;
  })();
  if (enclave) {
    const enPoche = new Set<string>();
    for (const b of buildings) {
      if (!typeCov.has(b.defId)) continue; // services et institutions seulement
      const fp = footprintSize(lookup(b.defId)!, b.rotation);
      const contacts = routesAuContact(b.x, b.y, fp.w, fp.h);
      if (contacts.length && contacts.every((c) => enclave![c])) enPoche.add(b.uid);
    }
    retirerDuPlan(enPoche);
  }

  // refresh FINAL de tous les types : les stamps tardifs ont pu invalider les BFS
  // précédents (routes écrasées) — le filtre maisons doit voir l'état exact.
  rebuildDemand();
  for (const tc of typeCov.values()) refreshType(tc);

  // --- MAISONS : DENSITÉ MAX + accounting MIXTE, aux VRAIES règles du jeu.
  // On remplit TOUT slot valide (fitsHouse+route). Le palier de chaque maison est décidé
  // par `needsModel` : seuil de SupplyWeight par catégorie, pas un ET sur tous les services
  // — et sa capacité vaut la somme des Population des besoins réellement remplis. Une
  // résidence sous-desservie ne disparaît pas, elle reste au palier qu'elle franchit.
  const types = [...typeCov.values()].filter((tc) => (placements.get(tc.def.id) ?? []).length > 0);
  const covArr = types.map((tc) => covByType.get(tc.def.id) ?? coveredOrigins(tc));

  const chain = residentialChainExtended(tierGuid); // base → cible
  const resIdSet = new Set(chain.map((t) => t.residenceId).filter((r): r is string => !!r));
  // L'évaluateur est scopé aux services RETENUS (`wanted`) : un type écarté ne compte ni
  // pour les seuils ni pour la capacité — c'est ce qui rendait le mode « seuils »
  // insatisfiable quand le masque exigeait encore les services écartés.
  const evaluator = compileTierEvaluator(chain, { goodsMet: true, relevant: wanted ?? undefined, facultatifs: new Set(besoinsVoulus) });
  // consommateurs d'eau raccordés (≥1 copie) : un type d'eau MORT n'est pas actif
  const connByDef = new Map<string, number>();
  for (const c of water?.consumers ?? []) {
    if (!c.connected) continue;
    const id = buildings.find((b) => b.uid === c.uid)?.defId;
    if (id) connByDef.set(id, (connByDef.get(id) ?? 0) + 1);
  }
  // un type d'eau est INACTIF seulement si l'eau A ÉTÉ routée (opts.water) et qu'aucune
  // copie n'est raccordée ; sans routage (planLattice autonome) on suppose actif (géom.)
  const activeType = types.map((tc) => !needsWater(tc.def) || !water || (connByDef.get(tc.def.id) ?? 0) > 0);
  const typeBit = types.map((tc) => evaluator.bitOf.get(tc.def.id)); // undefined = hors chaîne/écarté

  // Institutions RÉELLEMENT posées : leur effet de zone s'ajoute au bilan de chaque maison
  // qu'elles couvrent. Elles ne remplissent aucun besoin, donc aucun double comptage avec
  // les attributs des services (cf. economy/attributes.ts).
  const instTypes = types
    // les effets à vol d'oiseau se comptent avec les ateliers (`effetsVoisins.ts`)
    .flatMap((tc, i) => effetsDeZone(tc.def.id).filter((fx) => fx.scope === "street").map((fx) => ({ i, id: tc.def.id, fx })))
    .filter((e) => instIds.includes(e.id));

  const placeHouses = (): Pick<LatticeResult, "houses" | "fullyCovered" | "tierCounts" | "residents" | "houseMoney" | "capByTier" | "attrsSum" | "foiSum" | "plots"> => {
    let houses = 0, fullyCovered = 0, residents = 0, houseMoney = 0, foiSum = 0;
    const tierCounts: Record<string, number> = {};
    const capByTier: Record<string, number> = {};
    const attrsSum: Record<string, number> = {};
    for (const k of ATTRS_COMPTES) attrsSum[k] = 0;
    const placed: (Weighed & {
      b: PlacedBuilding; money: number; guid: string; attrs: Record<string, number>;
      /** masque des services qui couvrent cette parcelle — sert à réévaluer la maison à un
       *  palier INFÉRIEUR lors de la cascade de main-d'œuvre */
      mask: number;
      /** attributs des institutions : indépendants du palier, donc constants par conversion */
      inst: Record<string, number>;
    })[] = [];
    const targetGuid = chain[chain.length - 1]?.guid ?? tierGuid;
    for (let y = y0; y + rh - 1 <= y1; y++) for (let x = x0; x + rw - 1 <= x1; x++) {
      if (!fitsHouse(x, y) || !desservable(x, y)) continue;
      const o = y * W + x;
      let coveredMask = 0;
      for (let t = 0; t < types.length; t++) {
        const b = typeBit[t];
        if (b !== undefined && activeType[t] && covArr[t][o]) coveredMask |= 1 << b;
      }
      const reach = evaluator.evaluate(coveredMask);
      // bilan d'attributs de CETTE maison : besoins remplis + institutions qui la couvrent.
      // Le malus de rang de cité s'ajoute plus bas (il dépend de la population totale).
      const inst: Record<string, number> = {};
      for (const e of instTypes) {
        if (!activeType[e.i] || !covArr[e.i][o]) continue;
        // UN EFFET NE SERT QUE SON PALIER ET CEUX AU-DESSUS. Le Temple vise le palier 4, les
        // Bains et le Forum le 3, le Sanctuaire le 2 : les créditer à une maison de Liberti
        // était un gain que le jeu n'accorde pas. Cumulatif vers le haut, jamais vers le bas.
        const mt = e.fx.minTier ?? 0;
        if (mt && (reach.tier.rank ?? 0) < mt) continue;
        for (const [k, v] of Object.entries(e.fx.attrs)) inst[k] = (inst[k] ?? 0) + v;
      }
      const attrs: Record<string, number> = { ...evaluator.attrsOf(coveredMask) };
      for (const [k, v] of Object.entries(inst)) attrs[k] = (attrs[k] ?? 0) + v;
      for (const [k, v] of Object.entries(opts.patronAttrs ?? {})) attrs[k] = (attrs[k] ?? 0) + v;
      const defId = reach.tier.residenceId ?? residenceId;
      for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) occ[(y + j) * W + (x + i)] = 1;
      const b: PlacedBuilding = { uid: uid("lat"), defId, x, y, rotation: 0, locked: false };
      buildings.push(b);
      markAdj(x, y, rw, rh);
      // POPULATION EST UNE CAPACITÉ, PAS SEULEMENT UN ATTRIBUT. Les habitants viennent de
      // `reach.cap`, calculé par le modèle de besoins — la créditer dans `attrs` seul ne
      // logeait personne. Cérès donne jusqu'à +7 par maison : c'est ici qu'il faut l'ajouter.
      const capDieu = capDieuDe(opts.patronAttrs);
      placed.push({ b, key: o, cap: reach.cap + capDieu, money: reach.money, guid: reach.tier.guid, attrs, mask: coveredMask, inst });
    }

    // Garde-fou de viabilité (cf. `optimizer/viability`) : les écartées sont démolies.
    const keep = viabilityGate
      ? viableSubset(placed, tier.region, { tolerance: opts.tolerance })
      : placed;
    if (keep.length !== placed.length) {
      const alive = new Set(keep.map((p) => p.b.uid));
      const gone = new Set(placed.filter((p) => !alive.has(p.b.uid)).map((p) => p.b.uid));
      const kept = buildings.filter((b) => !gone.has(b.uid));
      buildings.length = 0;
      buildings.push(...kept);
      // les emplacements libérés redeviennent constructibles pour l'élagage des routes
      for (const p of placed) {
        if (!gone.has(p.b.uid)) continue;
        for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) {
          const c = (p.b.y + j) * W + (p.b.x + i);
          if (grid.usable[c]) occ[c] = 0;
        }
      }
    }

    const plots: HousePlot[] = [];
    for (const p of keep) {
      houses++;
      residents += p.cap;
      houseMoney += p.money;
      tierCounts[p.guid] = (tierCounts[p.guid] ?? 0) + 1;
      capByTier[p.guid] = (capByTier[p.guid] ?? 0) + p.cap;
      if (p.guid === targetGuid) fullyCovered++;
      for (const k of ATTRS_COMPTES) attrsSum[k] += p.attrs[k] ?? 0;
      foiSum += p.attrs.Belief ?? 0;

      // PALIERS ATTEIGNABLES sur cette parcelle. Laisser une maison à un palier inférieur
      // alors que sa desserte lui permettrait mieux est un état de jeu parfaitement légal :
      // la montée de palier est un acte MANUEL du joueur. C'est ce qui rend la cascade de
      // main-d'œuvre possible sans rien démolir — les 9 résidences font 3×3, une conversion
      // n'est qu'un changement de `defId`.
      const paliers: HousePlot["opts"] = [];
      for (let k = 0; k < chain.length; k++) {
        const r = evaluator.evaluateAt(k, p.mask);
        if (!r || !r.tier.residenceId) continue;
        const attrs: Record<string, number> = {};
        for (const key of ATTRS_COMPTES) {
          attrs[key] = (evaluator.attrsAt(k, p.mask)[key] ?? 0) + (p.inst[key] ?? 0) + (opts.patronAttrs?.[key] ?? 0);
        }
        // le dieu vaut pour TOUTE maison de l'île, quel que soit son palier : sans lui ici, le
        // règlement de main-d'œuvre, qui recompte les habitants sur ces options, effaçait Cérès
        paliers.push({ guid: r.tier.guid, defId: r.tier.residenceId, cap: r.cap + capDieuDe(opts.patronAttrs), attrs });
      }
      plots.push({ uid: p.b.uid, guid: p.guid, opts: paliers });
    }
    return { houses, fullyCovered, tierCounts, residents, houseMoney, capByTier, attrsSum, foiSum, plots };
  };

  // ═══ PHASE élagage routes : adjacentes aux bâtiments + chemins maison→service ═══
  const pruneRoads = (): RoadTile[] => {
    // indexé par NŒUD du réseau : cases droites, puis losanges
    const keep = new Uint8Array(T);
    for (let i = 0; i < N; i++) if (roadAt[i] && bldAdj[i]) keep[i] = 1;
    if (reseau.losanges) {
      // un losange touche un bâtiment par un coin : `bldAdj` ne le sait pas, l'emprise si
      const bati = new Uint8Array(N);
      for (const b of buildings) {
        const fp = footprintSize(lookup(b.defId)!, b.rotation);
        for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
          const x = b.x + i, y = b.y + j;
          if (x >= 0 && y >= 0 && x < W && y < H) bati[y * W + x] = 1;
        }
      }
      for (let i = N; i < T; i++) {
        if (!reseau.losange[i - N]) continue;
        casesAuContact(reseau, i, (c) => { if (bati[c]) keep[i] = 1; });
      }
    }
    // LE CHEMIN D'UNE SOURCE RESTE ENTIER. Il traverse le relief et ne touche la source qu'à un
    // bout : `bldAdj` n'en gardait que la première case, et la source perdait son accès
    // (mesuré sur roman_island_small_06 avec les données du patch 200 : un chemin de 8 cases
    // creusé, une seule gardée). Le raccord à la racine, plus bas, part de ses cases.
    for (const c of routesDesSources) if (roadAt[c]) keep[c] = 1;
    const housesPlaced = buildings.filter((b) => resIdSet.has(b.defId));
    const chainKept = new Map<string, Uint8Array>();
    for (const t of types) chainKept.set(t.def.id, new Uint8Array(T));
    for (const hb of housesPlaced) {
      const anchors = routesAuContact(hb.x, hb.y, rw, rh);
      for (const t of types) {
        const ck = chainKept.get(t.def.id)!;
        for (const a of anchors) {
          if (!t.reach[a]) continue;
          let cur = a;
          while (cur >= 0 && !ck[cur]) { ck[cur] = 1; keep[cur] = 1; cur = t.parent[cur]; }
          break;
        }
      }
    }
    // ═══ L'ÉLAGAGE DOIT CONNAÎTRE LA RACINE DU RÉSEAU ═════════════════════════════════
    //
    // `keep` réunit deux ensembles — routes adjacentes à un bâtiment, chemins maison→service
    // — sans que rien ne garantisse qu'ils tiennent ENSEMBLE, ni surtout qu'ils tiennent au
    // COMPTOIR. Résultat mesuré sur celtic_island_large_05 : 96 composantes de route dans le
    // plan final, un tronc de 12 693 cases et 1 240 hors du réseau enraciné, pour 61 services
    // inactifs en jeu — dont 52 avaient bel et bien une route adjacente, simplement pas dans
    // la bonne composante.
    //
    // Deux corrections ont échoué avant celle-ci, et pour la MÊME raison : elles rendaient des
    // routes sans savoir de quel côté du comptoir. Reconnecter autour de « la plus grosse
    // composante » a fait passer les services isolés de 61 à 147 ; donner la réserve élaguée à
    // la réparation d'après coup, de 61 à 166. Ce n'est pas de route qu'il manquait.
    //
    // Ce qui manquait, c'est la RACINE. Sa position est fixée avant les moteurs par
    // `reserveKontor` et arrive ici dans `opts.reserved` : on ancre donc l'élagage dessus.
    // Restituer une case ne coûte rien en sol — l'élagage passe après `placeHouses` sans
    // toucher `roadAt`, donc aucune maison ne s'y est posée.
    const R = opts.reserved;
    if (R) {
      // les routes au contact du comptoir : ses racines
      const roots = routesAuContact(R.x, R.y, R.w, R.h);
      if (roots.length) {
        // chemins sur le peigne COMPLET, élaguées comprises, depuis l'anneau du comptoir
        const parent = new Int32Array(T).fill(-2);
        let fr: number[] = [...roots];
        for (const c of roots) parent[c] = -1;
        while (fr.length) {
          const next: number[] = [];
          for (const c of fr) {
            voisins(reseau, c, (n) => { if (parent[n] === -2) { parent[n] = c; next.push(n); } });
          }
          fr = next;
        }
        // ce que `keep` relie DÉJÀ à la racine (`keep` ne retient que des routes)
        const rooted = new Uint8Array(T);
        const growRooted = (from: number[]) => {
          let f = from.filter((c) => keep[c] && !rooted[c]);
          for (const c of f) rooted[c] = 1;
          while (f.length) {
            const next: number[] = [];
            for (const c of f) {
              voisins(reseau, c, (n) => { if (keep[n] && !rooted[n]) { rooted[n] = 1; next.push(n); } });
            }
            f = next;
          }
        };
        for (const c of roots) keep[c] = 1; // l'accès du comptoir n'est jamais élagué
        growRooted(roots);
        for (let i = 0; i < T; i++) {
          if (!keep[i] || rooted[i] || parent[i] === -2) continue;
          // remonter vers la racine en restituant, jusqu'à retomber sur du déjà relié
          const path: number[] = [];
          for (let cur = parent[i]; cur >= 0 && !rooted[cur]; cur = parent[cur]) path.push(cur);
          for (const c of path) keep[c] = 1;
          growRooted([i, ...path]);
        }
      }
    }

    const roads: RoadTile[] = [];
    for (let i = 0; i < T; i++) if (keep[i]) roads.push(routeDe(reseau, i));
    return roads;
  };

  const placed = placeHouses();
  const roads = pruneRoads();
  return { buildings, roads, fields: [], ...placed, servicesPlaced, water };
}
