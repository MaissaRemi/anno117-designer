import { uid } from "../model/factories";
import { footprintSize, routeSeule } from "../engine/geometry";
import { economy, goodName, priceOf } from "../economy/economy";
import type { DefLookup } from "../engine/rules";
import type { BuildingDef, GridShape, PlacedBuilding, RoadTile } from "../model/types";
import { MOUNTAIN_BLOCK_RADIUS } from "./waterPlan";
import { posesSurEmplacement } from "./emplacements";
import { pickWarehouseDef } from "./kontor";

/**
 * EXPLOITATION DES EMPLACEMENTS DE TERRAIN LAISSÉS LIBRES.
 *
 * Une île porte des `slots` extraits de ses fichiers : montagne, rivière, marais. Le
 * planificateur n'en utilisait qu'un usage — les sources d'aqueduc, sur les slots montagne.
 * Tous les autres restaient inertes, alors qu'ils portent les seules productions que le
 * terrain rend possibles : mines et carrières sur la montagne, argile / esturgeons sur la
 * rivière, tourbe / anguilles / bœufs sur le marais.
 *
 * L'EAU RESTE PRIORITAIRE : ce module ne voit que le complément, `slots − usedSlots`
 * (cf. `WaterPlanResult.usedSlots`). Il est appelé APRÈS le routage d'eau, jamais avant.
 *
 * Le lien bâtiment ↔ slot vient de `Factory7/RawResourceType` (Mountain / River), extrait
 * dans le catalogue sous `slotType`. Sans cette donnée on ne pouvait que deviner par le nom.
 *
 * Une exploitation ne sert à rien si ses marchandises ne partent pas : chaque bâtiment posé
 * doit voir un entrepôt à moins de `transporterRange` **en distance-rue** (donnée exacte du
 * jeu, 30 par défaut). Le module pose donc aussi les entrepôts manquants, en couverture
 * gloutonne, et raccorde tout au réseau routier.
 */

const DEFAULT_RANGE = 30;
/** Rayon de recherche autour d'un slot, aligné sur la zone montagne réservée. */
const PLACE_RADIUS = MOUNTAIN_BLOCK_RADIUS + 2;
/** Un slot est considéré consommé par l'eau si une source a été prise à cette distance. */
const SLOT_MATCH = 2;
/** Maisons rasées au plus pour ouvrir un emplacement. */
const RASEES_MAX = 1;

export interface SlotPlanOptions {
  /** Fertilités/gisements déclarés de l'île. Vide/absent = toutes supposées présentes. */
  fertilities?: string[];
  /**
   * PRÉFÉRENCE par type d'emplacement — « sur les slots montagne, mets du fer ».
   *
   * Elle ne peut que restreindre le choix : un bâtiment hors région, sans le gisement déclaré
   * ou que l'île ne saura pas armer reste écarté. Une préférence infaisable est ignorée et
   * signalée, jamais imposée.
   */
  slotPrefs?: Record<string, string>;
  /** Région de l'île ("Roman" / "Celtic") : un bâtiment d'une autre région est écarté. */
  region?: string;
  /**
   * GUICHET DE MAIN-D'ŒUVRE. Une exploitation n'est posée que si l'île peut l'armer — non pas
   * « le palier est hébergeable quelque part », mais « il reste assez d'ouvriers de ce palier
   * après tout ce qui a déjà été engagé ». Le devis est demandé À CHAQUE POSE, et débité.
   *
   * La version précédente filtrait qualitativement, sur un simple ensemble de paliers
   * atteignables : une seule maison plébéienne hébergeable laissait poser quatre laveurs d'or
   * réclamant seize unités.
   */
  workforce?: {
    quote(defIds: string[]): Record<string, number> | null;
    charge(defIds: string[]): void;
  };
  /**
   * COMMANDE EXPLICITE : poser exactement ces exploitations, chacune sur un emplacement de son
   * type, les plus proches de `pres` d'abord — au lieu de remplir tous les emplacements libres
   * avec le bâtiment le plus rentable. C'est le mode de la commande (`src/commande`), où le
   * joueur a choisi ce qu'il veut. Les entrepôts et le retrait des stériles sont inchangés.
   */
  demandes?: { defId: string; count: number }[];
  /** Point de référence des demandes : le centre de la ville. */
  pres?: { x: number; y: number };
  /**
   * Longueur maximale d'une route de raccordement (défaut 80). Le moteur d'île bâtit partout,
   * une route n'est jamais loin ; une commande pose une ville compacte, et la montagne peut en
   * être éloignée — une mine sans route n'a pas d'entrepôt, donc sort du plan.
   */
  raccordMax?: number;
  /**
   * Cases interdites, en plus des bâtiments : champs, aires libres réservées des blueprints,
   * conduites. Sans elles, un entrepôt ou une route de raccord se posait sur un champ.
   */
  bloquees?: Uint8Array;
}

export interface ExploitedSlot {
  defId: string;
  name: string;
  slotType: string;
  good: string;
  goodName: string;
  perMin: number;
  x: number;
  y: number;
  /** Un entrepôt est-il à portée de charrette ? Sinon la production ne sort pas. */
  served: boolean;
}

export interface SlotPlanResult {
  /** Exploitations + entrepôts posés. */
  buildings: PlacedBuilding[];
  /** Cases de route ajoutées pour les raccordements. */
  roads: RoadTile[];
  /** uids de bâtiments rasés (maisons sur un tracé de raccordement ou sous un entrepôt). */
  removed: string[];
  exploited: ExploitedSlot[];
  warehouses: number;
  /**
   * Exploitations POSÉES PUIS RETIRÉES faute d'entrepôt à portée de charrette.
   *
   * Le compte est gardé pour la même raison que `WaterPlanResult.dropped` : sans lui, une île
   * où aucun débouché n'est possible sortirait avec zéro exploitation et l'air parfaitement
   * saine. Ce qui a été tenté doit rester lisible.
   */
  droppedSlots: number;
  gaps: string[];
}

/** Débit d'un producteur, en unités/minute (0 si la donnée manque). */
function ratePerMin(defId: string): { good: string; perMin: number } | null {
  const p = economy.buildingProd[defId];
  const out = p?.outputs?.[0];
  if (!p?.cycleTime || !out?.good) return null;
  return { good: out.good, perMin: (out.amount / p.cycleTime) * 60 * (1 + (economy.productiviteAcquise?.[defId] ?? 0) / 100) };
}

/**
 * Meilleur bâtiment pour un type de slot : celui dont la production a la plus forte
 * VALEUR MARCHANDE par minute (débit × prix de base). Écarte ce qui n'est pas de la région
 * de l'île, et ce dont le gisement requis n'est pas déclaré sur l'île.
 */
export function pickSlotBuilding(
  catalog: BuildingDef[],
  slotType: string,
  opts: SlotPlanOptions = {},
): BuildingDef | undefined {
  const have = opts.fertilities?.length ? new Set(opts.fertilities) : null;
  const scored = catalog
    .filter((d) => d.slotType === slotType)
    .filter((d) => !opts.region || !d.region || d.region === opts.region)
    .filter((d) => {
      const fert = economy.buildingProd[d.id]?.fertility;
      return !fert || !have || have.has(fert);
    })
    // MAIN-D'ŒUVRE : écarte d'emblée ce que l'île ne pourra jamais armer, même en y
    // consacrant toutes ses maisons. Le contrôle fin — « en reste-t-il assez ? » — se fait
    // à la pose, exemplaire par exemplaire.
    .filter((d) => !opts.workforce || opts.workforce.quote([d.id]) !== null)
    .map((d) => {
      const r = ratePerMin(d.id);
      return { d, value: r ? r.perMin * priceOf(r.good) : 0 };
    })
    // valeur décroissante, puis id — déterministe
    .sort((a, b) => b.value - a.value || a.d.id.localeCompare(b.d.id));
  // PRÉFÉRENCE DE L'UTILISATEUR pour ce type d'emplacement. Elle ne peut que RESTREINDRE :
  // un bâtiment d'un autre monde, sans le gisement déclaré, ou que l'île ne saura jamais
  // armer, a déjà été écarté ci-dessus et ne revient pas par cette porte. Une préférence
  // infaisable n'est donc pas une erreur — on retombe simplement sur le meilleur candidat,
  // et l'appelant le signale.
  const wish = opts.slotPrefs?.[slotType];
  if (wish) {
    const hit = scored.find((x) => x.d.id === wish);
    if (hit) return hit.d;
  }
  return scored[0]?.d;
}

/**
 * La grille sans l'emprise des exploitations de rivière et de marais : la ville posée d'abord les
 * murait de routes et de services. `planSlots` les pose ensuite sur la grille complète.
 */
export function reserverEmplacements(grid: GridShape, catalog: BuildingDef[], opts: SlotPlanOptions): GridShape {
  const usable = [...grid.usable];
  for (const s of grid.slots ?? []) {
    const def = s.type === "river" || s.type === "marsh" ? pickSlotBuilding(catalog, s.type, opts) : undefined;
    const p = def && posesSurEmplacement(grid, def, s)[0];
    if (p) for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) usable[(p.y + j) * grid.w + p.x + i] = false;
  }
  return { ...grid, usable };
}

export function planSlots(
  grid: GridShape,
  catalog: BuildingDef[],
  lookup: DefLookup,
  existing: PlacedBuilding[],
  roads: RoadTile[],
  usedSlots: { x: number; y: number }[],
  demolishable: (defId: string) => boolean,
  opts: SlotPlanOptions = {},
): SlotPlanResult {
  const W = grid.w, H = grid.h, N = W * H;
  const gaps: string[] = [];
  const out: SlotPlanResult = {
    buildings: [], roads: [], removed: [], exploited: [], warehouses: 0, droppedSlots: 0, gaps,
  };

  const slots = (grid.slots ?? []).filter((s) => s.type === "mountain" || s.type === "river" || s.type === "marsh");
  if (!slots.length) return out;

  // --- état d'occupation partagé -----------------------------------------------------
  const roadAt = new Uint8Array(N);
  for (const r of roads) if (r.x >= 0 && r.y >= 0 && r.x < W && r.y < H) roadAt[r.y * W + r.x] = 1;
  const owner = new Int32Array(N).fill(-1); // index dans `all`
  const all = [...existing];
  const stampOcc = (b: PlacedBuilding, idx: number) => {
    const d = lookup(b.defId);
    if (!d) return;
    const fp = footprintSize(d, b.rotation);
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
      const x = b.x + i, y = b.y + j;
      if (x >= 0 && y >= 0 && x < W && y < H) owner[y * W + x] = idx;
    }
  };
  all.forEach(stampOcc);
  const removed = new Set<string>();

  const nb4 = (c: number): number[] => {
    const x = c % W, y = (c / W) | 0;
    const o: number[] = [];
    if (x > 0) o.push(c - 1);
    if (x < W - 1) o.push(c + 1);
    if (y > 0) o.push(c - W);
    if (y < H - 1) o.push(c + W);
    return o;
  };

  // Une exploitation de slot se pose SUR le relief : la case peut être hors du masque
  // constructible (montagne, berge) tant qu'elle est proche du slot. Ailleurs, terre exigée.
  const nearSlot = (x: number, y: number, s: { x: number; y: number }) =>
    Math.abs(x - s.x) <= PLACE_RADIUS && Math.abs(y - s.y) <= PLACE_RADIUS;
  /** Les bâtiments à raser pour libérer l'emprise ; `null` si l'un d'eux ne se rase pas, ou si le terrain refuse. */
  const aRaser = (x: number, y: number, w: number, h: number, s: { x: number; y: number }): Set<number> | null => {
    const gene = new Set<number>();
    if (x < 0 || y < 0 || x + w > W || y + h > H) return null;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const c = (y + j) * W + (x + i);
      if (roadAt[c] || opts.bloquees?.[c]) return null;
      if (!grid.usable[c] && !nearSlot(x + i, y + j, s)) return null;
      if (owner[c] < 0) continue;
      if (!demolishable(all[owner[c]].defId)) return null;
      gene.add(owner[c]);
    }
    return gene;
  };

  /**
   * Raccorde une emprise au réseau routier ; rase les résidences sur le tracé.
   *
   * `anchor` (le slot) élargit la tolérance : les cases de RIVIÈRE et de MONTAGNE sont hors
   * du masque constructible, or c'est précisément là que ces bâtiments se posent. Sans
   * cette tolérance, un puits d'argile ou une mine ne pouvait même pas amorcer son BFS
   * depuis son propre périmètre — il restait sans route, donc sans entrepôt à portée.
   */
  const linkToRoads = (x: number, y: number, w: number, h: number, maxLen = opts.raccordMax ?? 80): boolean => {
    // PÉRIMÈTRE ORTHO, sans les coins — le même défaut que `connectKontor` avait déjà : un coin
    // est DIAGONAL à l'emprise, l'accès routier du jeu est orthogonal. Une route touchant un coin
    // faisait répondre « déjà au bord d'une route », ou terminait le raccord en diagonale ; le
    // bâtiment restait sans accès, et l'élagage des culs-de-sac effaçait le tronçon inutile.
    const perim: number[] = [];
    for (let i = 0; i < w; i++) {
      for (const yy of [y - 1, y + h]) {
        if (yy >= 0 && yy < H && x + i >= 0 && x + i < W) perim.push(yy * W + x + i);
      }
    }
    for (let j = 0; j < h; j++) {
      for (const xx of [x - 1, x + w]) {
        if (xx >= 0 && xx < W && y + j >= 0 && y + j < H) perim.push((y + j) * W + xx);
      }
    }
    if (perim.some((c) => roadAt[c])) return true; // déjà au bord d'une route
    // par la terre seulement : l'emplacement donne sur elle (cf. emplacements.ts), et une route
    // ne monte pas sur la montagne
    const passable = (c: number): boolean => {
      if (!grid.usable[c] && !routeSeule(grid, c)) return false;
      if (opts.bloquees?.[c]) return false;
      const o = owner[c];
      return o < 0 || demolishable(all[o].defId);
    };
    const prev = new Int32Array(N).fill(-2);
    let fr: number[] = [];
    for (const c of perim) {
      if (prev[c] !== -2 || !passable(c)) continue;
      prev[c] = -1; fr.push(c);
    }
    for (let depth = 0; depth < maxLen && fr.length; depth++) {
      const next: number[] = [];
      for (const c of fr) {
        for (const n of nb4(c)) {
          if (prev[n] !== -2) continue;
          if (roadAt[n]) {
            for (let cur = c; cur >= 0; cur = prev[cur]) {
              const o = owner[cur];
              if (o >= 0) { removed.add(all[o].uid); owner[cur] = -1; }
              roadAt[cur] = 1;
              out.roads.push({ x: cur % W, y: (cur / W) | 0 });
            }
            return true;
          }
          if (!passable(n)) continue;
          prev[n] = c; next.push(n);
        }
      }
      fr = next;
    }
    return false;
  };

  // --- 1. slots encore libres (l'eau a servi en premier) ------------------------------
  const taken = (s: { x: number; y: number }) =>
    usedSlots.some((u) => Math.abs(u.x - Math.round(s.x)) <= SLOT_MATCH && Math.abs(u.y - Math.round(s.y)) <= SLOT_MATCH);
  const free = slots.filter((s) => !taken(s));

  // --- 2. pose d'une exploitation par slot libre ---------------------------------------
  const placedIdx: number[] = []; // index dans `all` des exploitations posées
  /** Pose `def` SUR le slot `s` (cf. emplacements.ts) ; rend false si rien ne tient. */
  const poserSur = (def: BuildingDef, s: { x: number; y: number; type: string }): boolean => {
    const sx = Math.round(s.x), sy = Math.round(s.y);
    // les maisons sont posées avant : un emplacement qu'elles bordent s'ouvre en en rasant le moins
    const poses = posesSurEmplacement(grid, def, s)
      .flatMap((p) => { const gene = aRaser(p.x, p.y, p.w, p.h, { x: sx, y: sy }); return gene && gene.size <= RASEES_MAX ? [{ ...p, gene }] : []; })
      .sort((a, b) => a.gene.size - b.gene.size);
    for (const { x, y, w, h, rot, gene } of poses) {
      for (const o of gene) removed.add(all[o].uid);
      const b: PlacedBuilding = { uid: uid("slot"), defId: def.id, x, y, rotation: rot, locked: false };
      const idx = all.length;
      all.push(b);
      stampOcc(b, idx);
      const relie = linkToRoads(x, y, w, h);
      // EN COMMANDE, un emplacement sans route possible n'est pas un emplacement : de l'autre
      // côté d'un bras de mer, la mine serait posée puis retirée faute d'entrepôt. On défait
      // la pose et l'appelant essaie l'emplacement suivant. Le mode historique, qui remplit
      // tous les emplacements, garde son comportement.
      if (!relie && opts.demandes) {
        all.pop();
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) owner[(y + j) * W + x + i] = -1;
        return false;
      }
      out.buildings.push(b);
      opts.workforce?.charge([def.id]);
      placedIdx.push(idx);
      const r0 = ratePerMin(def.id);
      out.exploited.push({
        defId: def.id, name: def.name, slotType: s.type,
        good: r0?.good ?? "", goodName: goodName(r0?.good ?? null),
        perMin: Math.round((r0?.perMin ?? 0) * 100) / 100,
        x, y, served: false,
      });
      return true;
    }
    return false;
  };

  if (opts.demandes) {
    // Commande explicite : chaque demande prend les emplacements de son type les plus proches
    // de la ville, dans l'ordre donné ; un emplacement ne sert qu'une fois.
    const pris = new Set<(typeof free)[number]>();
    const pres = opts.pres ?? { x: W / 2, y: H / 2 };
    for (const dem of opts.demandes) {
      const def = lookup(dem.defId);
      if (!def?.slotType) continue;
      const cands = free
        .filter((sl) => sl.type === def.slotType && !pris.has(sl))
        .sort((a, b) => Math.hypot(a.x - pres.x, a.y - pres.y) - Math.hypot(b.x - pres.x, b.y - pres.y));
      let poses = 0;
      for (const sl of cands) {
        if (poses >= dem.count) break;
        pris.add(sl);
        if (poserSur(def, sl)) poses++;
      }
      if (poses < dem.count) {
        gaps.push(`${def.name} : ${dem.count - poses} sur ${dem.count} sans emplacement ${def.slotType} libre`);
      }
    }
  } else {
    const byType = new Map<string, BuildingDef | undefined>();
    for (const s of free) {
      if (!byType.has(s.type)) byType.set(s.type, pickSlotBuilding(catalog, s.type, opts));
      const def = byType.get(s.type);
      if (!def) continue;
      // Devis AVANT de poser : le vivier peut s'épuiser en cours de route, chaque exemplaire
      // consommant sa part. C'est ce que le filtre qualitatif ne voyait pas.
      if (opts.workforce && !opts.workforce.quote([def.id])) {
        out.gaps.push(`${def.name} : main-d'œuvre insuffisante pour un exemplaire de plus`);
        break;
      }
      if (!poserSur(def, s)) gaps.push(`${def.name} : emplacement ${s.type} inexploitable (encombrement)`);
    }
  }
  if (!out.exploited.length) {
    if (free.length) gaps.push("Emplacements libres non exploitables : aucun bâtiment compatible (région ou gisement absent)");
    return out;
  }

  // --- 3. entrepôts : couverture en DISTANCE-RUE ---------------------------------------
  // Un producteur n'expédie que si un entrepôt est à ≤ transporterRange le long des routes.
  const whDef = pickWarehouseDef(catalog, opts.region);
  if (!whDef) {
    gaps.push("Aucun entrepôt au catalogue : les exploitations ne peuvent pas expédier");
    return out;
  }

  // cases route atteintes par chaque exploitation, dans sa portée de charrette
  const reachOf = new Map<number, number[]>(); // case route → indices d'exploitation
  const epoch = new Int32Array(N);
  out.exploited.forEach((e, ei) => {
    const def = lookup(e.defId)!;
    const b = all[placedIdx[ei]];
    const fp = footprintSize(def, b.rotation);
    const range = def.transporterRange ?? DEFAULT_RANGE;
    const stamp = ei + 1;
    let fr: number[] = [];
    for (let i = -1; i <= fp.w; i++) {
      for (const yy of [b.y - 1, b.y + fp.h]) {
        const c = yy * W + b.x + i;
        if (yy >= 0 && yy < H && b.x + i >= 0 && b.x + i < W && roadAt[c] && epoch[c] !== stamp) { epoch[c] = stamp; fr.push(c); }
      }
    }
    for (let j = 0; j < fp.h; j++) {
      for (const xx of [b.x - 1, b.x + fp.w]) {
        const c = (b.y + j) * W + xx;
        if (xx >= 0 && xx < W && roadAt[c] && epoch[c] !== stamp) { epoch[c] = stamp; fr.push(c); }
      }
    }
    const seen = [...fr];
    for (let d = 1; d < range && fr.length; d++) {
      const next: number[] = [];
      for (const c of fr) for (const n of nb4(c)) {
        if (!roadAt[n] || epoch[n] === stamp) continue;
        epoch[n] = stamp; seen.push(n); next.push(n);
      }
      fr = next;
    }
    for (const c of seen) {
      const arr = reachOf.get(c);
      if (arr) arr.push(ei);
      else reachOf.set(c, [ei]);
    }
  });

  const ww = whDef.size.w, wh = whDef.size.h;
  const fitsWh = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x + ww > W || y + wh > H) return false;
    for (let j = 0; j < wh; j++) for (let i = 0; i < ww; i++) {
      const c = (y + j) * W + (x + i);
      if (!grid.usable[c] || roadAt[c] || opts.bloquees?.[c]) return false;
      const o = owner[c];
      if (o >= 0 && !demolishable(all[o].defId)) return false;
    }
    return true;
  };
  const servedBy = (x: number, y: number): number[] => {
    const s = new Set<number>();
    for (let i = 0; i < ww; i++) {
      for (const yy of [y - 1, y + wh]) {
        if (yy >= 0 && yy < H) for (const ei of reachOf.get(yy * W + x + i) ?? []) s.add(ei);
      }
    }
    for (let j = 0; j < wh; j++) {
      for (const xx of [x - 1, x + ww]) {
        if (xx >= 0 && xx < W) for (const ei of reachOf.get((y + j) * W + xx) ?? []) s.add(ei);
      }
    }
    return [...s];
  };

  const covered = new Set<number>();
  // les entrepôts DÉJÀ présents (comptoir compris) couvrent peut-être déjà des exploitations
  for (const b of existing) {
    const d = lookup(b.defId);
    if (!d?.roadRoot) continue;
    for (const ei of servedBy(b.x, b.y)) covered.add(ei);
  }
  // glouton : à chaque tour, la position qui sert le plus d'exploitations non couvertes
  for (let iter = 0; iter < 40 && covered.size < out.exploited.length; iter++) {
    let bx = -1, by = -1, best: number[] = [];
    for (const [c] of reachOf) {
      const rx = c % W, ry = (c / W) | 0;
      for (const [px, py] of [[rx + 1, ry], [rx - ww, ry], [rx, ry + 1], [rx, ry - wh]] as const) {
        if (!fitsWh(px, py)) continue;
        const gain = servedBy(px, py).filter((ei) => !covered.has(ei));
        if (gain.length > best.length) { best = gain; bx = px; by = py; }
      }
    }
    if (bx < 0 || !best.length) break;
    const b: PlacedBuilding = { uid: uid("wh"), defId: whDef.id, x: bx, y: by, rotation: 0, locked: false };
    const idx = all.length;
    all.push(b);
    // l'emprise peut recouvrir des résidences : elles sont rasées
    for (let j = 0; j < wh; j++) for (let i = 0; i < ww; i++) {
      const c = (by + j) * W + (bx + i);
      const o = owner[c];
      if (o >= 0 && o !== idx) removed.add(all[o].uid);
    }
    stampOcc(b, idx);
    out.buildings.push(b);
    out.warehouses++;
    linkToRoads(bx, by, ww, wh);
    for (const ei of best) covered.add(ei);
  }

  for (const ei of covered) out.exploited[ei].served = true;

  // ═══ UNE EXPLOITATION SANS DÉBOUCHÉ SORT DU PLAN ═════════════════════════════════════
  //
  // Elle n'expédie RIEN en jeu — c'est la définition de `served` — et elle coûte pourtant son
  // entretien, sa main-d'œuvre et ses malus de zone (les mines pèsent −2 à −3 en Santé). La
  // poser est une perte sèche, exactement comme un service à eau non raccordé, retiré du plan
  // pour la même raison et avec le même gain.
  //
  // Le glouton d'entrepôts ci-dessus a déjà tenté de les desservir, quarante tours durant :
  // celles qui restent découvertes n'ont aucune position d'entrepôt valide à portée. On ne
  // renonce donc pas trop tôt, on constate un fait de terrain.
  //
  // Mesuré avant correctif sur les 55 îles : 78 exploitations sur 452 sans débouché, réparties
  // sur 34 îles — dont `celtic_island_small_07`, où les DEUX étaient stériles.
  //
  // La production n'en souffre pas : `exploited` n'alimente ni le manifeste d'import ni la
  // production locale (qui pose ses propres producteurs en remontant les chaînes). Seuls
  // l'entretien, la main-d'œuvre et le sol s'en trouvent allégés.
  const unserved = out.exploited.length - covered.size;
  if (unserved) {
    const jetes = new Set<string>();
    const parType = new Map<string, number>();
    out.exploited.forEach((e, ei) => {
      if (e.served) return;
      jetes.add(all[placedIdx[ei]].uid);
      parType.set(e.slotType, (parType.get(e.slotType) ?? 0) + 1);
    });
    out.buildings = out.buildings.filter((b) => !jetes.has(b.uid));
    out.exploited = out.exploited.filter((e) => e.served);
    out.droppedSlots = unserved;
    const detail = [...parType.entries()].map(([t, n]) => `${t}×${n}`).join(", ");
    gaps.push(
      `${unserved} exploitation(s) retirée(s) : aucun entrepôt à portée de charrette, `
      + `INACTIVES en jeu (${detail})`,
    );
  }
  // La main-d'œuvre déjà réservée pour ces exploitations n'est pas rendue au grand-livre passé
  // en option : il est cumulatif par construction. C'est sans effet sur le plan livré — le
  // règlement final reconstruit un grand-livre neuf à partir des bâtiments RÉELLEMENT posés —
  // et le seul biais résiduel rend la production locale un peu plus prudente. Conservateur.
  out.removed = [...removed];
  return out;
}
