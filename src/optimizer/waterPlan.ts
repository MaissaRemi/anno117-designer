import { EAU_PAR_CITERNE, EAU_PAR_SOURCE } from "../economy/recherche";
import { uid } from "../model/factories";
import { footprintSize } from "../engine/geometry";
import type { AqueductTile, BuildingDef, GridShape, PlacedBuilding, RoadTile } from "../model/types";
import { worldOf } from "../economy/economy";
import { regionOfIsland } from "../data/islands";
import type { DefLookup } from "../engine/rules";
import { casesSousLosange, coinDe, creerParcours, parcourir, reseauDeRoutes, routeDe, routesAuContactRect } from "../engine/reseauRoutier";
import { planningRange, type RoadType } from "../engine/roads";
import recherche from "../data/recherche.generated.json";
import { facadeDe, posesSurEmplacement } from "./emplacements";

/**
 * Réseau d'eau (cf. GAME_MECHANICS.md §5) — approximations assumées :
 *  - pas d'élévation dans nos masques → la pente est approximée par une LONGUEUR
 *    MAX de conduite depuis la source (MAX_RUN) ;
 *  - la source se pose près d'un slot montagne (en jeu : slot dédié sur montagne).
 *
 * Règle route (confirmée en jeu) : une conduite peut être ADJACENTE à une route et
 * peut la CROISER (l'arche enjambe), mais ne partage jamais une case avec elle en
 * parallèle. Modèle tuiles : une conduite ne franchit une case route qu'EN LIGNE
 * DROITE (entrée/sortie opposées) — jamais de terminus, virage ou jonction dessus.
 */

export const WATER_CAPACITY = EAU_PAR_SOURCE; // WaterVolumeSupply d'une source
export const MAX_RUN = 140; // longueur max d'une conduite depuis sa source (pente approx.)
/** Marge de MONTÉE tolérée (en unités de hauteur quantifiée, 1 q = 16 unités jeu) :
 *  l'eau ne coule pas vers plus haut que sa source — une conduite ne traverse pas
 *  une case plus haute que (source la plus haute + marge). Constante à calibrer
 *  in-game (test #1 de GAME_MECHANICS §13) ; v1 qualitative. */
export const CLIMB_MARGIN_Q = 2;

const SOURCE_IDS = ["g19691", "g29524"]; // Source d'aqueduc (Roman / Celtic)
const CITERNE_IDS = ["g19753", "g29526"]; // Citerne d'aqueduc (Roman / Celtic)

/**
 * DÉBORD HORS DE LA TERRE CONSTRUCTIBLE, en cases. Le jeu laisse l'aqueduc sortir de la grille
 * constructible (`MeshGraphBuildModeFeature/AqueductOutsideBuildabilityGridRestrictions`,
 * `AllowedCliffDistance` = 5 ; les murs ont la même règle, à 3,5), jamais sur l'eau
 * (`BlockedByWater`). Lu ici comme : sur le relief, à 5 cases au plus de la terre
 * constructible. Sans ce débord, une poche de terre fermée par une falaise restait sèche alors
 * que le réseau passait de l'autre côté : sur roman_island_small_01, l'Amphithéâtre, donc tout
 * le palier des Patriciens.
 */
export const DEBORD_AQUEDUC = 5;

/** Rayon (Chebyshev) de la zone montagne autour d'un slot : bloquée pour les
 *  moteurs de placement, mais posable/traversable pour source+conduites (avec
 *  une marge de +2). Les rayons dérivés s'expriment en fonction de celui-ci. */
export const MOUNTAIN_BLOCK_RADIUS = 6;
const MOUNTAIN_ZONE_RADIUS = MOUNTAIN_BLOCK_RADIUS + 2;

// Conso des consommateurs OBLIGATOIRES (`AqueductConsumer`), lue dans les fichiers du jeu.
const OBLIGATOIRE: Record<string, number> = Object.fromEntries(
  Object.entries(recherche.eau).filter(([, e]) => e.obligatoire).map(([id, e]) => [id, e.conso]));
// Citerne : distributeur qui CONSOMME 10u du budget (WaterConsumption=10, template
// AqueductDistributor, non overridé) — une source ≈ 10 citernes max sans wonder.
const CISTERN_CONSUMPTION = EAU_PAR_CITERNE;

export interface WaterConsumerReport {
  uid: string;
  name: string;
  amount: number;
  connected: boolean;
}

export interface WaterPlanResult {
  sources: PlacedBuilding[]; // Sources d'aqueduc posées (slots montagne)
  /** Slots montagne CONSOMMÉS par le réseau d'eau (source posée ou tentative échouée).
   *  L'eau est prioritaire : tout le reste ne peut exploiter que le complément. */
  usedSlots: { x: number; y: number }[];
  /** Citernes AJOUTÉES pour servir un consommateur qui n'en avait aucune à portée de rue. */
  citernes: PlacedBuilding[];
  aqueducts: AqueductTile[]; // conduites (arbre source → citernes)
  /**
   * Consommateurs RETIRÉS du plan faute de raccordement (cf. planLattice). Ils ne sont plus
   * dans `consumers`, mais la santé du réseau doit se juger sur ce qu'il FALLAIT alimenter :
   * sans ce compte, une île où aucune source n'est possible verrait tous ses consommateurs
   * disparaître et afficherait un réseau parfait.
   */
  dropped?: number;
  capacity: number; // somme des sources posées
  used: number; // conso raccordée
  consumers: WaterConsumerReport[];
  /** Consommateurs DÉPLACÉS pour être raccordés (option `deplacer`) : nouvelle position. */
  moved?: { uid: string; x: number; y: number }[];
  gaps: string[];
}

const waterAmountOf = (def: BuildingDef): number => {
  // citerne = tout AqueductDistributor (couvre les variantes DLC/celtic sans table)
  if (estCiterne(def)) return CISTERN_CONSUMPTION;
  return def.eauConso ?? OBLIGATOIRE[def.id] ?? 0;
};

/**
 * SEULE LA CITERNE SE RELIE À L'AQUEDUC. Un consommateur (Bains, Forum, ferme) n'a pas de prise :
 * il est servi par une citerne à portée de RUE, sur l'eau de la source de cette citerne. Textes du
 * jeu : « Reliez-le par des routes à une citerne alimentée par un aqueduc » ; sauvegardes : 40
 * liaisons citerne-consommateur, toutes à 35,4 de trajet au plus pour une portée de 36.
 */
export const estCiterne = (def: BuildingDef): boolean => def.template === "AqueductDistributor";

/** Unités d'eau qu'un bâtiment prélève sur sa source (0 s'il n'en consomme pas). */
export const waterDemandOf = (def: BuildingDef): number => waterAmountOf(def);

/** Le bâtiment a-t-il besoin du réseau d'eau ? (citerne ou consommateur connu) */
export const needsWater = (def: BuildingDef): boolean => waterAmountOf(def) > 0;

/**
 * Consommateurs obligatoires À SEC d'un plan posé : aucune citerne touchant une conduite à portée
 * de rue. Le budget des sources n'est pas revérifié. Juge commun des tests et des moteurs.
 */
export function consommateursASec(
  layout: { grid: { w: number; h: number }; buildings: PlacedBuilding[]; roads: RoadTile[]; aqueducts?: AqueductTile[] },
  lookup: DefLookup, roadType?: RoadType,
): PlacedBuilding[] {
  const { w: W, h: H } = layout.grid, reseau = reseauDeRoutes(W, H, layout.roads), p = creerParcours(reseau);
  const conduites = new Set((layout.aqueducts ?? []).map((a) => a.y * W + a.x));
  const contacts = (b: PlacedBuilding, d: BuildingDef) => { const f = footprintOf(b, d); return routesAuContactRect(reseau, f.x, f.y, f.w, f.h); };
  const servis = new Set<number>();
  for (const b of layout.buildings) {
    const d = lookup(b.defId);
    if (!d || !estCiterne(d)) continue;
    const f = footprintOf(b, d);
    let reliee = false;
    for (let j = -1; j <= f.h; j++) for (let i = -1; i <= f.w; i++) if (conduites.has((f.y + j) * W + f.x + i)) reliee = true;
    if (!reliee) continue;
    parcourir(reseau, p, contacts(b, d), planningRange(d, roadType));
    for (const r of p.atteints) servis.add(r);
  }
  return layout.buildings.filter((b) => {
    const d = lookup(b.defId);
    return !!d && needsWater(d) && !estCiterne(d) && !contacts(b, d).some((r) => servis.has(r));
  });
}

/**
 * Réserve les emplacements de montagne dans une COPIE du masque usable — à donner aux moteurs
 * de placement pour qu'ils n'y posent rien : la source d'aqueduc ou la mine en a besoin.
 *
 * La montagne elle-même n'est plus bloquée ici : le masque des pentes la retire déjà de la
 * terre constructible (cf. data/terrain). Le carré de 13 × 13 qu'on bloquait autour de chaque
 * emplacement couvrait surtout la prairie DEVANT lui — là où passe sa route d'accès.
 */
export function blockMountains(grid: GridShape): GridShape {
  const slots = (grid.slots ?? []).filter((s) => s.type === "mountain");
  if (!slots.length) return grid;
  const usable = grid.usable.slice();
  const voies = grid.voies?.slice() ?? new Array<boolean>(grid.w * grid.h).fill(false);
  for (const s of slots) {
    // l'emprise que la source ou la mine y prendra, et sa façade, réservée à la route d'accès
    // (cf. emplacements.ts) : un îlot ou une maison posés devant la laissaient sans route
    const pose = posesSurEmplacement(grid, EMPRISE_MONTAGNE, s)[0];
    if (!pose) continue;
    for (let j = 0; j < pose.h; j++) for (let i = 0; i < pose.w; i++) usable[(pose.y + j) * grid.w + pose.x + i] = false;
    for (const c of facadeDe(grid, pose)) if (grid.usable[c]) { usable[c] = false; voies[c] = true; }
  }
  return { ...grid, usable, voies };
}

/**
 * Emprise des bâtiments d'emplacement de montagne : mines, carrières et source d'aqueduc font
 * toutes 8 × 3 au catalogue. Sert à réserver l'emplacement avant de savoir ce qui s'y posera.
 */
const EMPRISE_MONTAGNE = { size: { w: 8, h: 3 }, rotatable: true };

interface FP { x: number; y: number; w: number; h: number }

const footprintOf = (b: PlacedBuilding, def: BuildingDef): FP =>
  ({ x: b.x, y: b.y, ...footprintSize(def, b.rotation) });

/**
 * Planifie le réseau d'eau pour une disposition donnée : pose les sources sur les
 * slots montagne, trace les conduites en arbre (BFS, branchement au réseau le plus
 * proche), respecte budget (100/source) et longueur max. Nouvelle source activée si
 * budget/longueur dépassés.
 */
export function planWater(
  grid: GridShape,
  buildings: PlacedBuilding[],
  roads: RoadTile[],
  lookup: DefLookup,
  heights?: Int8Array | null,
  /**
   * Emprise RÉSERVÉE à un bâtiment que l'appelant posera PLUS TARD — le comptoir.
   *
   * `reserveKontor` protège son emplacement en le retirant du masque de terre. Cela suffit
   * aux moteurs de placement, mais PAS ici : une source d'aqueduc se pose justement sur des
   * cases hors masque, celles des zones montagne. Elle atterrissait donc sur le comptoir.
   * Mesuré sur roman_island_small_02 : 7 cases occupées deux fois, un chevauchement illégal
   * en jeu, detecté par l'invariant `pas-de-chevauchement`.
   */
  reserved?: { x: number; y: number; w: number; h: number },
  /**
   * Ordre de raccordement. `volume` (défaut) : les citernes qui servent un gros consommateur
   * d'abord, avec l'eau de celui-ci. `petits` : toutes les citernes d'abord.
   */
  ordre: "volume" | "petits" = "volume",
  /**
   * DÉPLACER plutôt que perdre. Un consommateur qu'aucune conduite n'atteint là où il est posé
   * — enfermé par d'autres bâtiments, ou derrière un réseau qu'il ne peut pas traverser — est
   * reposé au plus près, contre une route, là où il se raccorde. Sans cela, il était retiré du
   * plan et laissait un trou dans la couverture : 2 citernes sur 9 sur roman_island_large_03.
   * Réservé à l'appelant qui pose les maisons APRÈS l'eau (planLattice) : il reste alors de la
   * terre libre autour des services.
   */
  deplacer = false,
  /** Un contact par le seul coin d'une emprise ne raccorde pas. Défaut : admis, comme avant le
   *  22/12/2026 ; l'exclure partout double les pâtés de « Remplir l'île » sur celtic_large_07. */
  sansCoins = false,
  /** Type des routes : allonge la portée des citernes. */
  roadType?: RoadType,
): WaterPlanResult {
  const W = grid.w, H = grid.h, N = W * H;
  const gaps: string[] = [];
  // le réseau en graphe (`engine/reseauRoutier`) : cases droites, et losanges s'il y en a
  const reseau = reseauDeRoutes(W, H, roads);
  const roadAt = reseau.droite;
  // CONDUITE ET ROUTE DIAGONALE. Une conduite droite franchit une route droite à angle droit
  // (l'arche enjambe). Une route en biais aussi, d'après Rémi en jeu (question Q3, 30/10/2026),
  // mais sur combien de cases droites, on ne le sait pas. Règle prudente gardée, sans effet
  // tant qu'aucun losange n'est posé : aucune conduite ni source sur une case dont un losange de
  // route couvre la moitié.
  const sousLosange = new Uint8Array(N);
  if (reseau.losanges) {
    for (let k = 0; k < reseau.losange.length; k++) {
      if (!reseau.losange[k]) continue;
      const { X, Y } = coinDe(reseau, reseau.N + k);
      casesSousLosange(reseau, X, Y, (c) => { sousLosange[c] = 1; });
    }
  }

  // consommateurs présents dans la disposition
  const consumers: { b: PlacedBuilding; def: BuildingDef; fp: FP; amount: number }[] = [];
  for (const b of buildings) {
    const def = lookup(b.defId);
    if (!def || !needsWater(def)) continue;
    consumers.push({ b, def, fp: footprintOf(b, def), amount: waterAmountOf(def) });
  }
  if (!consumers.length) {
    return { sources: [], citernes: [], usedSlots: [], aqueducts: [], capacity: 0, used: 0, consumers: [], gaps: [] };
  }

  const slots = (grid.slots ?? []).filter((s) => s.type === "mountain");
  if (!slots.length) {
    return {
      sources: [], citernes: [], usedSlots: [], aqueducts: [], capacity: 0, used: 0,
      consumers: consumers.map((c) => ({ uid: c.b.uid, name: c.def.name, amount: c.amount, connected: false })),
      gaps: ["Aucun slot montagne : pas de source d'eau possible (Bains/Forum/Citernes inactifs)"],
    };
  }
  // SOURCE DU BON MONDE. Le premier identifiant de la liste etait pris tel quel : toute ile
  // d'Albion recevait donc la source d'aqueduc ROMAINE, non constructible en jeu. Repli sur
  // n'importe laquelle si le monde de l'ile n'en propose pas.
  const srcWorld = worldOf(regionOfIsland(grid.islandId));
  const srcCands = SOURCE_IDS.map((id) => lookup(id)).filter((d): d is BuildingDef => !!d);
  const srcDef = srcCands.find((d) => !d.region || worldOf(d.region) === srcWorld) ?? srcCands[0];
  if (!srcDef) {
    return {
      sources: [], citernes: [], usedSlots: [], aqueducts: [], capacity: 0, used: 0,
      consumers: consumers.map((c) => ({ uid: c.b.uid, name: c.def.name, amount: c.amount, connected: false })),
      gaps: ["Source d'aqueduc absente du catalogue"],
    };
  }

  const capaciteSource = srcDef.eauFournie ?? WATER_CAPACITY;

  // bâtiments seuls (les conduites traversent routes/champs, pas les bâtiments)
  const bldOcc = new Uint8Array(N);
  for (const b of buildings) {
    const def = lookup(b.defId);
    if (!def) continue;
    const fp = footprintOf(b, def);
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
      const x = fp.x + i, y = fp.y + j;
      if (x >= 0 && y >= 0 && x < W && y < H) bldOcc[y * W + x] = 1;
    }
  }
  // zone montagne (autour des slots) : traversable/posable même si le masque la dit
  // non-constructible — la source et ses conduites partent de là
  const mzone = new Uint8Array(N);
  const MZ = MOUNTAIN_ZONE_RADIUS;
  for (const s of slots) {
    for (let dy = -MZ; dy <= MZ; dy++) for (let dx = -MZ; dx <= MZ; dx++) {
      const x = Math.round(s.x) + dx, y = Math.round(s.y) + dy;
      if (x >= 0 && y >= 0 && x < W && y < H) mzone[y * W + x] = 1;
    }
  }
  // case franchissable par une conduite (mer interdite, bâtiments interdits)
  if (reserved) {
    for (let j = 0; j < reserved.h; j++) for (let i = 0; i < reserved.w; i++) {
      const x = reserved.x + i, y = reserved.y + j;
      if (x >= 0 && y >= 0 && x < W && y < H) bldOcc[y * W + x] = 1;
    }
  }
  // relief à portée de débord de la terre constructible (cf. DEBORD_AQUEDUC)
  const debord = new Uint8Array(N);
  if (grid.relief) {
    let f: number[] = [];
    const d = new Int8Array(N).fill(-1);
    for (let c = 0; c < N; c++) if (grid.usable[c] || grid.voies?.[c]) { d[c] = 0; f.push(c); }
    for (let k = 1; k <= DEBORD_AQUEDUC && f.length; k++) {
      const nx: number[] = [];
      for (const c of f) {
        const x = c % W;
        for (const nb of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) {
          if (nb < 0 || nb >= N || d[nb] >= 0 || !grid.relief[nb]) continue;
          d[nb] = k; debord[nb] = 1; nx.push(nb);
        }
      }
      f = nx;
    }
  }
  const pass = (c: number): boolean =>
    !bldOcc[c] && !sousLosange[c] && (grid.usable[c] || mzone[c] === 1 || debord[c] === 1);
  // « l'eau ne monte pas » : une conduite reliée à une source ne grimpe jamais au-dessus
  // de la TÊTE DE CETTE source (+marge). `maxSrcQ` = max global, utilisé comme borne
  // LÂCHE pendant l'expansion BFS ; la contrainte stricte PAR SOURCE (srcMaxQ) est
  // vérifiée à l'arrivée sur le réseau (sinon une source basse hériterait du plafond
  // d'une source haute et l'eau monterait — cf. CLIMB_MARGIN_Q).
  let maxSrcQ = -128;
  const heightOK = (c: number): boolean => !heights || heights[c] <= maxSrcQ + CLIMB_MARGIN_Q;

  // --- réseau : dist depuis la source par case de conduite, -1 = pas de réseau ---
  const netDist = new Int32Array(N).fill(-1);
  const netSrc = new Int32Array(N).fill(-1); // index de source par case réseau
  const aqueducts: AqueductTile[] = [];
  const sources: PlacedBuilding[] = [];
  const srcUsed: number[] = []; // budget consommé par source
  const srcMaxQ: number[] = []; // hauteur de tête par source (plafond de montée propre)

  const perimeter = (fp: FP): number[] => {
    const out: number[] = [];
    for (let i = sansCoins ? 0 : -1; i < fp.w + (sansCoins ? 0 : 1); i++) {
      for (const y of [fp.y - 1, fp.y + fp.h]) {
        const x = fp.x + i;
        if (x >= 0 && y >= 0 && x < W && y < H) out.push(y * W + x);
      }
    }
    for (let j = 0; j < fp.h; j++) {
      for (const x of [fp.x - 1, fp.x + fp.w]) {
        const y = fp.y + j;
        if (x >= 0 && y >= 0 && x < W && y < H) out.push(y * W + x);
      }
    }
    return out;
  };

  // pose la source SUR l'emplacement, dans l'orientation qu'il prévoit (cf. emplacements.ts)
  const placeSource = (sx: number, sy: number): PlacedBuilding | null => {
    for (const { x, y, w, h, rot } of posesSurEmplacement(grid, srcDef, { x: sx, y: sy })) {
      let ok = true;
      for (let j = 0; j < h && ok; j++) for (let i = 0; i < w; i++) {
        const c = (y + j) * W + (x + i);
        if (!pass(c) || roadAt[c]) { ok = false; break; } // jamais sur une route
      }
      if (!ok) continue;
      const pb: PlacedBuilding = { uid: uid("aqua"), defId: srcDef.id, x, y, rotation: rot, locked: false };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) bldOcc[(y + j) * W + (x + i)] = 1;
      // graines réseau : périmètre de la source à dist 0 (jamais sur une route :
      // une conduite ne peut pas se brancher/terminer sur une case route)
      const srcIdx = sources.length;
      for (const c of perimeter({ x, y, w, h })) {
        if (!pass(c) || roadAt[c]) continue;
        if (netDist[c] < 0) { netDist[c] = 0; netSrc[c] = srcIdx; }
      }
      sources.push(pb);
      srcUsed.push(0);
      // hauteur de tête de CETTE source (max de son emprise) : son plafond propre
      let myQ = -128;
      if (heights) {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const q = heights[(y + j) * W + (x + i)];
          if (q > myQ) myQ = q;
        }
        if (myQ > maxSrcQ) maxSrcQ = myQ;
      }
      srcMaxQ[srcIdx] = myQ;
      return pb;
    }
    return null;
  };

  // slots restants (propriété unique). Un slot dont la POSE échoue est consommé
  // (l'occupation ne fait que croître : il échouera toujours) ; un slot HORS PORTÉE
  // de la cible n'est PAS consommé — il peut servir à un consommateur plus proche.
  const remainingSlots = [...slots];
  const usedSlots: { x: number; y: number }[] = [];
  const emplacementDe = new Map<{ x: number; y: number }, number>(); // place prise → indice de sa source
  const takeSlotNear = (tx: number, ty: number, maxDist = Infinity): boolean => {
    const candidates = remainingSlots
      .filter((s) => Math.hypot(s.x - tx, s.y - ty) <= maxDist)
      .sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty));
    for (const s of candidates) {
      remainingSlots.splice(remainingSlots.indexOf(s), 1);
      const place = { x: Math.round(s.x), y: Math.round(s.y) };
      usedSlots.push(place);
      if (placeSource(place.x, place.y)) { emplacementDe.set(place, sources.length - 1); return true; }
    }
    return false;
  };

  // 1re source : près du barycentre des consommateurs
  let cx = 0, cy = 0;
  for (const c of consumers) { cx += c.fp.x + c.fp.w / 2; cy += c.fp.y + c.fp.h / 2; }
  cx /= consumers.length; cy /= consumers.length;
  takeSlotNear(cx, cy);
  if (!sources.length) {
    return {
      sources: [], citernes: [], usedSlots: [], aqueducts: [], capacity: 0, used: 0,
      consumers: consumers.map((c) => ({ uid: c.b.uid, name: c.def.name, amount: c.amount, connected: false })),
      gaps: ["Aucune source posable près des slots montagne (encombrement)"],
    };
  }

  // raccorde une citerne au réseau (BFS depuis son périmètre vers la case réseau
  // la plus proche, en respectant budget + longueur). Renvoie sa source, ou -1.
  // BFS à ÉTATS (case × direction d'entrée) : sur une case ROUTE, la conduite ne
  // peut que CONTINUER TOUT DROIT (l'arche enjambe) — jamais virer/terminer/brancher.
  // Cases libres : direction indifférente (état canonique d=0).
  const DELTA = [1, -1, W, -W]; // 0:+x  1:-x  2:+y  3:-y
  const stateOf = (cell: number, d: number): number => (roadAt[cell] ? cell * 4 + d : cell * 4);
  // scratch partagé entre raccordements (un BFS ne touche que ~MAX_RUN² états :
  // re-remplir 4N par appel coûtait ~10 Mo de trafic mémoire PAR consommateur).
  // Visite par époque : prevEpoch[s] !== epoch ⇔ état non visité.
  const prevArr = new Int32Array(N * 4);
  const prevEpoch = new Int32Array(N * 4);
  let epoch = 0;
  /** La case contre la source fait partie du réseau dès sa pose, mais se dessine quand elle sert. */
  const dessinees = new Set<number>();
  const dessinerContact = (c: number) => {
    if (netDist[c] !== 0 || dessinees.has(c)) return;
    dessinees.add(c);
    aqueducts.push({ x: c % W, y: (c / W) | 0 });
  };
  const connect = (c: { fp: FP; amount: number }): number => {
    // terminus jamais sur route : départs = périmètre libre hors-route
    const starts = perimeter(c.fp).filter((p) => (pass(p) && !roadAt[p]) || netDist[p] >= 0);
    // déjà raccordé ? (périmètre touche le réseau hors-route)
    const touching = starts.find((p) => netDist[p] >= 0 && !roadAt[p]);
    if (touching !== undefined && srcUsed[netSrc[touching]] + c.amount <= capaciteSource) {
      srcUsed[netSrc[touching]] += c.amount;
      dessinerContact(touching);
      return netSrc[touching];
    }
    epoch++;
    const seen = (s: number): boolean => prevEpoch[s] === epoch;
    const setPrev = (s: number, v: number) => { prevEpoch[s] = epoch; prevArr[s] = v; };
    let frontier: number[] = []; // états
    for (const p of starts) {
      if (roadAt[p] || netDist[p] >= 0) continue; // jamais partir DU réseau (no-merge)
      const s = stateOf(p, 0);
      if (seen(s)) continue;
      setPrev(s, -1);
      frontier.push(s);
    }
    for (let depth = 0; depth < MAX_RUN && frontier.length; depth++) {
      const next: number[] = [];
      for (const s of frontier) {
        const p = (s / 4) | 0;
        const din = s % 4;
        // arrivée : case réseau HORS ROUTE (un croisement n'est pas branchable)
        if (netDist[p] >= 0 && !roadAt[p] && prevArr[s] !== -1) {
          const sIdx = netSrc[p];
          if (srcUsed[sIdx] + c.amount > capaciteSource) continue; // source pleine — autre chemin ?
          if (netDist[p] + depth > MAX_RUN) continue; // trop loin de la source
          // pente PAR SOURCE : le nouveau tronçon ne grimpe pas au-dessus de la tête de
          // CETTE source (+marge). Une source basse ne tire pas l'eau vers une crête,
          // même si une autre source plus haute existe ailleurs sur l'île.
          if (heights) {
            const cap = srcMaxQ[sIdx] + CLIMB_MARGIN_Q;
            let climbs = false;
            for (let cur = prevArr[s]; cur >= 0; cur = prevArr[cur]) {
              if (heights[(cur / 4) | 0] > cap) { climbs = true; break; }
            }
            if (climbs) continue; // ce chemin monte trop pour cette source
          }
          dessinerContact(p);
          // tracer le chemin (nouvelles conduites), dist réseau croissante
          let cur = prevArr[s], d = netDist[p];
          while (cur >= 0) {
            d++;
            const cell = (cur / 4) | 0;
            if (netDist[cell] < 0) {
              netDist[cell] = d;
              // case route croisée : marquée non-branchable via roadAt (netSrc quand même)
              netSrc[cell] = sIdx;
              aqueducts.push({ x: cell % W, y: (cell / W) | 0 }); // gen posé par le store
            }
            cur = prevArr[cur];
          }
          srcUsed[sIdx] += c.amount;
          return sIdx;
        }
        // NO-MERGE : une case réseau qui n'a pas pu servir de jonction (budget
        // plein, trop loin, croisement-route) est un CUL-DE-SAC — on ne la
        // traverse jamais (sinon le chemin fusionnerait physiquement 2 réseaux).
        if (netDist[p] >= 0) continue;
        // transitions : route → tout droit uniquement ; libre → 4 directions
        const dirs = roadAt[p] ? [din] : [0, 1, 2, 3];
        const x = p % W, y = (p / W) | 0;
        for (const nd of dirs) {
          if ((nd === 0 && x >= W - 1) || (nd === 1 && x <= 0) || (nd === 2 && y >= H - 1) || (nd === 3 && y <= 0)) continue;
          const nb = p + DELTA[nd];
          // NO-MERGE (règle jeu) : 2 réseaux ne se raccordent jamais pour cumuler
          // l'eau → une conduite neuve ne TRAVERSE jamais le réseau existant. Une
          // case réseau ne peut être que l'ARRIVÉE (jonction sur SA source).
          if (!pass(nb) || !heightOK(nb)) continue;
          const ns = stateOf(nb, nd);
          if (seen(ns)) continue;
          setPrev(ns, s);
          next.push(ns);
        }
      }
      frontier = next;
    }
    return -1;
  };

  // ── DÉPLACEMENT d'un consommateur irraccordable ──
  // Emprise libre (terre, ni bâtiment, ni route, ni conduite), contre une route — un service
  // sans rue ne dessert personne — et raccordable. Les positions qui touchent déjà le réseau
  // ne coûtent rien à tester ; les autres coûtent une recherche de conduite, d'où un plafond.
  const RAYON_DEPLACEMENT = 24, ESSAIS_CONDUITE = 8;
  const libre = ({ x, y, w, h }: FP): boolean => {
    if (x < 0 || y < 0 || x + w > W || y + h > H) return false;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = (y + j) * W + (x + i);
      if (!grid.usable[q] || bldOcc[q] || roadAt[q] || sousLosange[q] || netDist[q] >= 0) return false;
    }
    return true;
  };
  const marquer = (fp: FP, v: 0 | 1) => {
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) bldOcc[(fp.y + j) * W + fp.x + i] = v;
  };
  const moved: { uid: string; x: number; y: number }[] = [];
  const deplacerVers = (c: { b: PlacedBuilding; fp: FP }, amount: number): number => {
    const { w, h } = c.fp;
    const cands: { x: number; y: number; d: number; touche: boolean }[] = [];
    for (let dy = -RAYON_DEPLACEMENT; dy <= RAYON_DEPLACEMENT; dy++) {
      for (let dx = -RAYON_DEPLACEMENT; dx <= RAYON_DEPLACEMENT; dx++) {
        if (!dx && !dy) continue;
        const x = c.fp.x + dx, y = c.fp.y + dy;
        if (!libre({ x, y, w, h })) continue;
        const per = perimeter({ x, y, w, h });
        // contre une route : par un côté, ou un losange par sa pointe. Le périmètre de
        // `perimeter`, coins compris, acceptait une route qui ne touche l'emprise que par un coin :
        // le service déplacé n'avait alors aucun accès en jeu.
        if (!routesAuContactRect(reseau, x, y, w, h).length) continue;
        cands.push({ x, y, d: Math.abs(dx) + Math.abs(dy), touche: per.some((q) => netDist[q] >= 0 && !roadAt[q]) });
      }
    }
    cands.sort((a, b) => Number(b.touche) - Number(a.touche) || a.d - b.d);
    marquer(c.fp, 0);
    let essais = 0;
    for (const k of cands) {
      if (!k.touche && essais++ >= ESSAIS_CONDUITE) break;
      const fp = { x: k.x, y: k.y, w, h };
      marquer(fp, 1);
      const s = connect({ fp, amount });
      if (s >= 0) {
        c.fp = fp;
        moved.push({ uid: c.b.uid, x: k.x, y: k.y });
        return s;
      }
      marquer(fp, 0);
    }
    marquer(c.fp, 1);
    return -1;
  };

  // ── LES CITERNES, PUIS CE QU'ELLES SERVENT ──
  const estServie = new Map<string, number>(); // uid de citerne → sa source, -1 si sèche
  /** Raccorde une citerne, en gardant sur sa source `reserve` unités pour un consommateur. */
  const raccorderCiterne = (c: { b: PlacedBuilding; fp: FP }, reserve = 0, ouvrir = true): number => {
    const amount = CISTERN_CONSUMPTION + reserve;
    let s = connect({ fp: c.fp, amount });
    // source supplémentaire seulement si un emplacement est à portée de conduite
    if (s < 0 && ouvrir && remainingSlots.length && takeSlotNear(c.fp.x, c.fp.y, MAX_RUN)) s = connect({ fp: c.fp, amount });
    // déplacée, elle pourrait sortir de la portée du consommateur qu'elle vient servir
    if (s < 0 && deplacer && !reserve) s = deplacerVers(c, amount);
    if (s >= 0) estServie.set(c.b.uid, s);
    return s;
  };

  const citernes = consumers.filter((c) => estCiterne(c.def));
  const ajoutees: PlacedBuilding[] = [];
  const cdef = citernes[0]?.def
    ?? CITERNE_IDS.map((id) => lookup(id)).find((d) => d && (!d.region || worldOf(d.region) === srcWorld));
  const portee = cdef ? planningRange(cdef, roadType) : 0;
  const p = creerParcours(reseau);
  /**
   * Une citerne de plus, contre une rue à portée du consommateur, là où une conduite arrive. La
   * meilleure place sert aussi le plus d'autres consommateurs encore secs (exigence E1), puis est
   * la plus proche.
   */
  const ajouterCiterne = (amount: number, ouvrir: boolean, secs: { fp: FP }[]): boolean => {
    if (!cdef || (!remainingSlots.length && srcUsed.every((u) => u + CISTERN_CONSUMPTION + amount > capaciteSource))) return false;
    const { w, h } = footprintSize(cdef, 0);
    const vus = new Set<number>();
    const places: { fp: FP; note: number }[] = [];
    const proches = [...p.atteints];
    const partages = new Map<number, number>();
    for (const s of secs) {
      parcourir(reseau, p, routesAuContactRect(reseau, s.fp.x, s.fp.y, s.fp.w, s.fp.h), portee);
      for (const r of p.atteints) partages.set(r, (partages.get(r) ?? 0) + 1);
    }
    for (const id of proches) {
      const r = routeDe(reseau, id);
      for (let k = 0; k < w; k++) for (const [x, y] of [[r.x - k, r.y - h], [r.x - k, r.y + 1], [r.x - w, r.y - k], [r.x + 1, r.y - k]]) {
        if (x < 0 || y < 0 || vus.has(y * W + x)) continue;
        vus.add(y * W + x);
        const fp = { x, y, w, h };
        if (!libre(fp)) continue;
        const rues = routesAuContactRect(reseau, x, y, w, h);
        if (!rues.length) continue;
        places.push({ fp, note: Math.max(...rues.map((r) => partages.get(r) ?? 0)) });
      }
    }
    places.sort((a, b) => b.note - a.note); // tri stable : à égalité, la plus proche
    // essais répartis entre les places : huit places voisines échouent ensemble
    const bout = places.slice(0, ESSAIS_CONDUITE / 2), pas = Math.max(1, Math.floor(places.length / (ESSAIS_CONDUITE / 2)));
    for (let i = pas; i < places.length && bout.length < ESSAIS_CONDUITE; i += pas) bout.push(places[i]);
    for (const [i, { fp }] of bout.entries()) {
      marquer(fp, 1);
      const besoin = { fp, amount: CISTERN_CONSUMPTION + amount };
      let s = connect(besoin);
      if (s < 0 && ouvrir && i === bout.length - 1 && takeSlotNear(fp.x, fp.y, MAX_RUN)) s = connect(besoin);
      if (s >= 0) {
        const b: PlacedBuilding = { uid: uid("aqua"), defId: cdef.id, x: fp.x, y: fp.y, rotation: 0, locked: false };
        ajoutees.push(b);
        estServie.set(b.uid, s);
        citernes.push({ b, def: cdef, fp, amount: CISTERN_CONSUMPTION });
        return true;
      }
      marquer(fp, 0);
    }
    return false;
  };
  const servir = (c: { fp: FP; amount: number }, secs: { fp: FP }[]): boolean => {
    parcourir(reseau, p, routesAuContactRect(reseau, c.fp.x, c.fp.y, c.fp.w, c.fp.h), portee);
    const trajet = (k: { fp: FP }) =>
      Math.min(...routesAuContactRect(reseau, k.fp.x, k.fp.y, k.fp.w, k.fp.h).map((r) => (p.dist[r] >= 0 ? p.dist[r] : Infinity)));
    const aPortee = citernes.map((k) => ({ k, d: trajet(k) })).filter((x) => x.d < Infinity).sort((x, y) => x.d - y.d);
    for (const { k } of aPortee) {
      const s = estServie.get(k.b.uid);
      if (s !== undefined && srcUsed[s] + c.amount <= capaciteSource) { srcUsed[s] += c.amount; return true; }
    }
    // une source de plus prend un emplacement de montagne : en dernier recours seulement
    for (const ouvrir of [false, true]) {
      for (const { k } of aPortee) if (!estServie.has(k.b.uid) && raccorderCiterne(k, c.amount, ouvrir) >= 0) return true;
      if (ajouterCiterne(c.amount, ouvrir, secs)) return true;
      parcourir(reseau, p, routesAuContactRect(reseau, c.fp.x, c.fp.y, c.fp.w, c.fp.h), portee);
    }
    return false;
  };

  const report: WaterConsumerReport[] = [];
  const noter = (c: (typeof consumers)[number], ok: boolean) => {
    report.push({ uid: c.b.uid, name: c.def.name, amount: c.amount, connected: ok });
    if (!ok) gaps.push(`${c.def.name} non raccordé au réseau d'eau (inactif)`);
  };
  const posees = [...citernes];
  const relier = () => { for (const c of posees) if (!estServie.has(c.b.uid)) raccorderCiterne(c); };
  if (ordre === "petits") relier();
  const aServir = consumers.filter((x) => !estCiterne(x.def)).sort((a, b) => b.amount - a.amount);
  aServir.forEach((c, i) => noter(c, servir(c, aServir.slice(i + 1))));
  relier();
  for (const c of posees) noter(c, estServie.has(c.b.uid));

  // une source ouverte pour rien rend son emplacement
  const utiles = sources.filter((_, i) => srcUsed[i] > 0);
  return {
    sources: utiles,
    citernes: ajoutees,
    usedSlots: usedSlots.filter((s) => !emplacementDe.has(s) || srcUsed[emplacementDe.get(s)!] > 0),
    aqueducts,
    capacity: utiles.length * capaciteSource,
    used: srcUsed.reduce((a, b) => a + b, 0),
    consumers: report,
    ...(moved.length ? { moved } : {}),
    gaps: [...new Set(gaps)],
  };
}
