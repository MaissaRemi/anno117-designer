import { AIRE_LIBRE, type BuildingDef, type FieldTile, type GridShape, type PlacedBuilding, type RoadTile, type Rotation } from "../model/types";
import { terrainConvient, type DefLookup } from "../engine/rules";
import { footprintSize, partieEauPosee, routeSeule } from "../engine/geometry";
import { economy } from "../economy/economy";
import { uid } from "../model/factories";
import { planFromBasket, pickWarehouse, type BasketPlan } from "../prodlayout";
import { normalizeBasket, type BasketLine } from "../prodlayout/basket";
import { placerEnclos } from "../prodlayout/fields";
import { BLOCKED, FREE } from "../prodlayout/occupancy";
import { faireChamps, type Ferme } from "../formes/champs";
import { expandCopies, usefulArea } from "../prodlayout/pack";
import { EXIT_SIDES, type ExitSide } from "../prodlayout/exit";
import { direUnmet } from "../prodlayout/unmet";
import { planSlots } from "../optimizer/slotPlan";
import { estEntrepot } from "../optimizer/kontor";
import type { Calcul, Tache } from "../calcul/taches";
import { distancesDeCroissance, type LignePosee } from "./disposition";

/**
 * ═══ LA PRODUCTION POSÉE SUR L'ÎLE ════════════════════════════════════════════════════
 *
 * Étape 6 de la refonte (`docs/superpowers/plans/2026-10-26-refonte-moteur-ile.md`).
 *
 * Les blueprints de `prodlayout` savaient poser un panier dans une boîte minimale, hors de
 * toute île, avec UN entrepôt — un panier de quinze bâtiments était refusé (« aucun entrepôt
 * sous 30 »). Ici :
 *
 *  - le panier est découpé en LOTS qui partagent des biens (une chaîne reste ensemble) ; un lot
 *    refusé faute de portée d'entrepôt est coupé en deux, récursivement — chaque moitié a son
 *    entrepôt ;
 *  - chaque blueprint est posé sur la terre LIBRE de l'île, au plus près de la ville, et relié à
 *    son réseau par une route ;
 *  - les exploitations de montagne, de rivière et de marais vont sur les VRAIS emplacements de
 *    l'île (`planSlots`, en commande explicite), avec leurs entrepôts ;
 *  - les bâtiments côtiers longent la côte, avec un entrepôt à portée de charrette si le
 *    comptoir ne suffit pas.
 */

const TERRAIN = new Set(["mountain", "river", "marsh"]);
/** Un lot refusé est coupé en deux demi-chaînes, jusqu'au bâtiment seul s'il le faut. */
const DECOUPE_MAX = 12;
/** Au-delà de ce nombre de bâtiments, un lot n'est pas essayé dans la forme de la terre libre :
 *  chaque essai coûte une pose complète, et un grand lot se coupe de toute façon. */
const FORME_MAX = 12;
/** Un lot de trois bâtiments au plus se pose d'abord un à un : en blueprint, il paierait un
 *  entrepôt de plus pour lui seul (mesuré : medium_01 au maximum, 38,6 → 41,7 pains à 2 ; le
 *  2026-12-23, champs qui cèdent des cases : 35,8 à 2, 37,0 à 3, 36,9 à 4). */
const SEUL_MAX = 3;
/** Route neuve, en cases, qu'un bâtiment posé seul peut se faire tracer jusqu'au réseau. */
const ACCES_MAX = 6;
/** Fermes posées ensemble, une fois les ateliers en place (5, 6 et 12 essayés : un peu moins bien). */
const PAQUET = 8;
/** Accès neuf, en cases, d'un bâtiment qui prend sa place aux champs, et places essayées. */
const CESSION_ACCES = 12, CESSION_ESSAIS = 60;
/** Pas entre deux places de côte essayées, après un refus. */
const REFUS_VOISIN = 4;
/** Places de côte essayées, de la plus proche à la plus loin, avant de dire un côtier sans place. */
const COTE_ESSAIS = 40;

export interface PlanProduction {
  buildings: PlacedBuilding[];
  roads: RoadTile[];
  fields: FieldTile[];
  lignes: LignePosee[];
  blueprints: number;
  entrepots: number;
  manques: string[];
  avertissements: string[];
}

export interface VilleExistante {
  buildings: PlacedBuilding[];
  roads: RoadTile[];
  aqueducts?: { x: number; y: number }[];
}

const estCotier = (d: BuildingDef) => d.placement === "water" || d.slotType === "coastal";

/**
 * Blueprint d'un lot hors de toute île (boîte `auto`) : il ne dépend que du lot, du bord de
 * sortie et de la région. Le calculer coûtait 90 % du temps d'une île de production (mesuré le
 * 2026-11-12 sur celtic_large_02 : 49 s sur 55), or les mêmes lots reviennent d'une moitié à
 * l'autre et d'une pose à l'autre du maximum : on les garde.
 */
const blueprints = new WeakMap<BuildingDef[], Map<string, ReturnType<typeof planFromBasket>>>();
function blueprintDe(catalog: BuildingDef[], lot: BasketLine[], side: ExitSide, region: string) {
  let memo = blueprints.get(catalog);
  if (!memo) blueprints.set(catalog, (memo = new Map()));
  const panier = normalizeBasket(lot);
  const cle = `${region}|${side}|${panier.lines.map((l) => `${l.defId}×${l.count}`).join(",")}`;
  let r = memo.get(cle);
  if (!r) {
    if (memo.size >= 2000) memo.clear();
    r = planFromBasket(catalog, panier, { exitSide: side, region });
    memo.set(cle, r);
  }
  return r;
}

/** Lots de production : les lignes qui échangent des biens restent ensemble. */
export function lotsDeProduction(lignes: BasketLine[]): BasketLine[][] {
  const ids = lignes.map((l) => l.defId);
  const parent = ids.map((_, i) => i);
  const racine = (i: number): number => (parent[i] === i ? i : (parent[i] = racine(parent[i])));
  const sorties = ids.map((id) => new Set((economy.buildingProd[id]?.outputs ?? []).map((o) => o.good)));
  const entrees = ids.map((id) => new Set((economy.buildingProd[id]?.inputs ?? []).map((o) => o.good)));
  for (let a = 0; a < ids.length; a++) for (let b = 0; b < ids.length; b++) {
    if (a === b) continue;
    if ([...sorties[a]].some((g) => entrees[b].has(g))) parent[racine(a)] = racine(b);
  }
  const groupes = new Map<number, BasketLine[]>();
  lignes.forEach((l, i) => {
    const r = racine(i);
    const g = groupes.get(r) ?? [];
    g.push(l);
    groupes.set(r, g);
  });
  return [...groupes.values()].sort((a, b) => a[0].defId.localeCompare(b[0].defId));
}

/**
 * Coupe un lot en deux DEMI-CHAÎNES : la moitié de chaque ligne de part et d'autre. Couper entre
 * les lignes mettait les fermes d'un côté et les ateliers de l'autre : une moitié posée sans
 * l'autre ne produisait rien (mesuré le 2026-11-11, `roman_island_medium_01` : 34 % de la terre
 * en champs pour 3 Pain par minute sur 40). Les lignes à un seul exemplaire alternent.
 */
export function couper(lot: BasketLine[]): [BasketLine[], BasketLine[]] | null {
  const total = lot.reduce((s, l) => s + l.count, 0);
  if (total < 2) return null;
  const a: BasketLine[] = [], b: BasketLine[] = [];
  let impairVersA = true;
  for (const l of lot) {
    const grand = Math.ceil(l.count / 2), petit = l.count - grand;
    const [na, nb] = grand === petit || impairVersA ? [grand, petit] : [petit, grand];
    if (grand !== petit) impairVersA = !impairVersA;
    if (na) a.push({ defId: l.defId, count: na });
    if (nb) b.push({ defId: l.defId, count: nb });
  }
  return a.length && b.length ? [a, b] : null;
}

/**
 * Pose la production d'une commande sur l'île, autour d'une ville déjà posée. `base` est le
 * masque constructible des moteurs (comptoir réservé, montagnes bloquées, masse principale).
 */
export function* calculProduction(...a: Parameters<typeof disposerDansLOrdre>): Calcul<PlanProduction> {
  // la ligne la moins servie dit ce que l'île produit : des ateliers sans leurs fermes ne comptent pas
  const servie = (p: PlanProduction) => Math.min(1, ...p.lignes.map((l) => l.pose / l.demande));
  const [grid, base, ville, lignes, catalog, lookup, opts] = a;
  const tache = (o: typeof opts): Tache => {
    const donnees: DonneesProduction = { grid, base, ville, lignes, opts: o };
    return { nom: "production", donnees, faire: () => disposerDansLOrdre(grid, base, ville, lignes, catalog, lookup, o) };
  };
  const autreOrdre = tache({ ...opts, fermesApres: true });
  const [melees] = (yield { taches: [tache(opts)], ensuite: opts.fermesApres ? [] : [autreOrdre] }) as PlanProduction[];
  if (opts.fermesApres || servie(melees) === 1) return melees;
  const [apres] = (yield { taches: [autreOrdre] }) as PlanProduction[];
  return servie(apres) > servie(melees) ? apres : melees;
}

/** Ce que `disposerDansLOrdre` reçoit d'un autre fil. */
export interface DonneesProduction {
  grid: GridShape; base: GridShape; ville: VilleExistante; lignes: BasketLine[]; opts: Parameters<typeof disposerDansLOrdre>[6];
}

export function disposerDansLOrdre(
  grid: GridShape,
  base: GridShape,
  ville: VilleExistante,
  lignes: BasketLine[],
  catalog: BuildingDef[],
  lookup: DefLookup,
  opts: { region: string; centre: { x: number; y: number }; /** Emplacements gardés pour les sources. */ reserves?: GridShape["slots"]; fermesApres?: boolean },
): PlanProduction {
  const { fermesApres } = opts;
  const W = grid.w, H = grid.h, N = W * H;
  const out: PlanProduction = {
    buildings: [], roads: [], fields: [], lignes: [], blueprints: 0, entrepots: 0, manques: [], avertissements: [],
  };
  const nom = (id: string) => lookup(id)?.name ?? id;
  const panier = normalizeBasket(lignes);
  if (!panier.lines.length) return out;

  // ─── OCCUPATION ─────────────────────────────────────────────────────────────────────
  const occ = new Uint8Array(N);
  const route = new Uint8Array(N);
  const marquer = (b: PlacedBuilding) => {
    const d = lookup(b.defId);
    if (!d) return;
    const fp = footprintSize(d, b.rotation);
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
      const x = b.x + i, y = b.y + j;
      if (x >= 0 && y >= 0 && x < W && y < H) occ[y * W + x] = 1;
    }
  };
  for (const b of ville.buildings) marquer(b);
  for (const r of ville.roads) { occ[r.y * W + r.x] = 1; route[r.y * W + r.x] = 1; }
  for (const a of ville.aqueducts ?? []) occ[a.y * W + a.x] = 1;
  const batissable = Uint8Array.from(base.usable, (u) => (u ? 1 : 0));
  const libre = (c: number) => batissable[c] === 1 && !occ[c];
  /** Une route y passe : une case libre, ou une case réservée à la route (cf. routeSeule). */
  const franchissable = (c: number) => libre(c) || (routeSeule(base, c) && !occ[c]);

  // distance le long de la terre depuis la ville : c'est elle qui range les emplacements
  const graines: number[] = [];
  for (let c = 0; c < N; c++) if (route[c]) graines.push(c);
  if (!graines.length) graines.push(Math.round(opts.centre.y) * W + Math.round(opts.centre.x));
  const terre: GridShape = { ...base, usable: base.usable.map((u, c) => u || route[c] === 1 || routeSeule(base, c)) };
  const dist = distancesDeCroissance(terre, graines);

  // distance au bord de l'île (mer, roche) : les champs le longent, les bâtiments restent en dedans
  const bord = new Int32Array(N).fill(-1);
  {
    let front: number[] = [];
    for (let c = 0; c < N; c++) if (!base.usable[c]) { bord[c] = 0; front.push(c); }
    while (front.length) {
      const next: number[] = [];
      for (const c of front) {
        const x = c % W;
        for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c >= W ? c - W : -1, c < N - W ? c + W : -1]) {
          if (n >= 0 && bord[n] < 0) { bord[n] = bord[c] + 1; next.push(n); }
        }
      }
      front = next;
    }
  }

  const vuDe = new Int32Array(N), prev = new Int32Array(N), aVoir = new Int32Array(N);
  let recherche = 0;
  /** Route la plus courte d'une case jusqu'au réseau, par des cases libres (`enMer` : ou sur l'eau constructible) ; null sinon. */
  const relier = (depart: number, enMer = false): RoadTile[] | null => {
    const passe = (c: number) => franchissable(c) || (enMer && !!grid.water![c] && !occ[c]);
    if (route[depart]) return [];
    if (!libre(depart) && !(enMer && passe(depart))) return null;
    recherche++;
    vuDe[depart] = recherche;
    prev[depart] = -1;
    aVoir[0] = depart;
    for (let p = 0, bout = 1; p < bout; p++) {
      const c = aVoir[p], x = c % W;
      for (let k = 0; k < 4; k++) {
        const n = k === 0 ? (x > 0 ? c - 1 : -1) : k === 1 ? (x < W - 1 ? c + 1 : -1) : k === 2 ? c - W : c < N - W ? c + W : -1;
        if (n < 0 || vuDe[n] === recherche) continue;
        if (route[n]) {
          const chemin: RoadTile[] = [];
          for (let cur = c; cur >= 0; cur = prev[cur]) chemin.push({ x: cur % W, y: (cur / W) | 0 });
          return chemin;
        }
        if (!passe(n)) continue;
        vuDe[n] = recherche;
        prev[n] = c;
        aVoir[bout++] = n;
      }
    }
    return null;
  };
  const poserRoutes = (rs: RoadTile[]) => {
    for (const r of rs) {
      const c = r.y * W + r.x;
      if (route[c]) continue;
      route[c] = 1; occ[c] = 1;
      out.roads.push(r);
      echecsSeul.clear(); // une route nouvelle ouvre de nouvelles places à un bâtiment seul
    }
  };

  const terrain = panier.lines.filter((l) => TERRAIN.has(lookup(l.defId)?.slotType ?? ""));
  const cotiers = panier.lines.filter((l) => { const d = lookup(l.defId); return !!d && estCotier(d) && !TERRAIN.has(d.slotType ?? ""); });
  const reste = panier.lines.filter((l) => !terrain.includes(l) && !cotiers.includes(l));
  const poses = new Map<string, number>();
  const compter = (id: string, n = 1) => poses.set(id, (poses.get(id) ?? 0) + n);
  /** Bâtiments restés sans place, cumulés : UN message à la fin, pas un par lot refusé. */
  const sansPlace = new Map<string, number>();
  /** Bâtiments dont le manque est déjà dit, par identifiant — un nom peut en contenir un autre. */
  const signales = new Set<string>();

  // ─── BLUEPRINTS ─────────────────────────────────────────────────────────────────────
  // Image intégrale des cases NON libres : tester qu'une boîte est entièrement libre coûte O(1).
  const integrale = new Int32Array((W + 1) * (H + 1));
  const reintegrer = () => { // la ligne et la colonne 0 restent nulles
    for (let y = 0; y < H; y++) {
      let ligne = 0;
      for (let x = 0; x < W; x++) {
        ligne += libre(y * W + x) ? 0 : 1;
        integrale[(y + 1) * (W + 1) + x + 1] = integrale[y * (W + 1) + x + 1] + ligne;
      }
    }
  };
  const boiteLibre = (x: number, y: number, w: number, h: number) =>
    x >= 0 && y >= 0 && x + w <= W && y + h <= H
    && integrale[(y + h) * (W + 1) + x + w] - integrale[y * (W + 1) + x + w]
      - integrale[(y + h) * (W + 1) + x] + integrale[y * (W + 1) + x] === 0;

  const versDehors = (side: string): [number, number] =>
    side === "nord" ? [0, -1] : side === "sud" ? [0, 1] : side === "ouest" ? [-1, 0] : [1, 0];
  /** Installe un blueprint, son coin en (x, y), si sa sortie rejoint le réseau. */
  const installer = (p: BasketPlan, x: number, y: number): boolean => {
    const [dx, dy] = versDehors(p.exit.side);
    const sx = x + p.exit.x + dx, sy = y + p.exit.y + dy;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) return false;
    const s = sy * W + sx;
    if (dist[s] < 0 || !(route[s] || franchissable(s))) return false;
    // le raccord contourne la boîte : libre jusqu'ici, il la traversait, et la route passait sur
    // les champs et les fermes du lot
    const boite: number[] = [];
    for (let j = 0; j < p.box.h; j++) for (let i = 0; i < p.box.w; i++) { const c = (y + j) * W + x + i; if (!occ[c]) { boite.push(c); occ[c] = 1; } }
    const chemin = relier(s);
    for (const c of boite) occ[c] = 0;
    if (chemin === null) return false;
    // les uid du placeur (b0, b1…) se répètent d'un blueprint à l'autre : sans ce renvoi, les
    // champs pointaient un bâtiment absent du plan et l'éditeur voyait des fermes sans champ
    const uids = new Map<string, string>();
    for (const b of p.layout.buildings) {
      const nb: PlacedBuilding = { ...b, uid: uid("prod"), x: b.x + x, y: b.y + y };
      uids.set(b.uid, nb.uid);
      out.buildings.push(nb);
      marquer(nb);
      if (estEntrepot(lookup(b.defId))) out.entrepots++;
      else compter(b.defId);
    }
    // Seules les cases PRISES sont réservées — emprises, champs, aires libres des bûcherons et
    // des ruchers (elles sortent du placeur comme des cases de champ), routes. Réserver toute la
    // boîte gardait hors d'atteinte les cases qu'elle laissait libres.
    for (const f of p.layout.fields) {
      out.fields.push({ ...f, ownerUid: uids.get(f.ownerUid) ?? f.ownerUid, x: f.x + x, y: f.y + y });
      occ[(f.y + y) * W + f.x + x] = 1;
    }
    poserRoutes(p.layout.roads.map((r) => ({ x: r.x + x, y: r.y + y })));
    if (!route[s]) poserRoutes([{ x: sx, y: sy }]);
    poserRoutes(chemin);
    out.blueprints++;
    return true;
  };

  /** Pose un blueprint : la boîte libre la plus proche de la ville, sortie reliée au réseau. */
  const poserBlueprint = (variantes: BasketPlan[]): boolean => {
    reintegrer();
    const cands: { p: BasketPlan; x: number; y: number; d: number }[] = [];
    for (const p of variantes) {
      const { w, h } = p.box;
      const [dx, dy] = versDehors(p.exit.side);
      for (let y = 0; y + h <= H; y++) for (let x = 0; x + w <= W; x++) {
        const sx = x + p.exit.x + dx, sy = y + p.exit.y + dy;
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
        const d = dist[sy * W + sx];
        if (d < 0 || !boiteLibre(x, y, w, h)) continue;
        cands.push({ p, x, y, d });
      }
    }
    cands.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
    return cands.slice(0, 40).some((c) => installer(c.p, c.x, c.y));
  };

  /**
   * ═══ DANS LA FORME DE LA TERRE LIBRE ═══════════════════════════════════════════════
   *
   * Un rectangle entièrement libre devient rare dès que l'île se remplit : mesuré le
   * 2026-11-11, hauteurs comprises, `roman_island_medium_01` refusait des fermes avec 38 % de
   * terre vide, `roman_island_large_03` avec 60 %. Le placeur sait pourtant poser dans une
   * forme quelconque (`BoxSpec` `forme`) : on lui donne ici une fenêtre de l'île, un peu plus
   * grande que la boîte qu'il aurait voulue, avec pour masque sa terre encore libre. Les champs
   * épousent la forme ; rien ne déborde sur ce qui est déjà pris.
   */
  const poserDansLaForme = (lot: BasketLine[], gabarit: { w: number; h: number }): boolean => {
    if (lot.reduce((n, l) => n + l.count, 0) > FORME_MAX) return false;
    reintegrer();
    const prises = (x: number, y: number, w: number, h: number) =>
      integrale[(y + h) * (W + 1) + x + w] - integrale[y * (W + 1) + x + w]
      - integrale[(y + h) * (W + 1) + x] + integrale[y * (W + 1) + x];
    const panierDuLot = normalizeBasket(lot);
    for (const k of [1.25, 1.6]) {
      const w = Math.min(W, Math.ceil(gabarit.w * k)), h = Math.min(H, Math.ceil(gabarit.h * k));
      const pas = Math.max(2, Math.min(w, h) >> 2);
      const fenetres: { x: number; y: number; d: number }[] = [];
      for (let y = 0; y + h <= H; y += pas) for (let x = 0; x + w <= W; x += pas) {
        // assez de terre libre pour la boîte voulue, et le centre libre : l'entrepôt s'y pose
        if (w * h - prises(x, y, w, h) < gabarit.w * gabarit.h) continue;
        const c = (y + (h >> 1)) * W + x + (w >> 1);
        if (!libre(c) || dist[c] < 0) continue;
        fenetres.push({ x, y, d: dist[c] });
      }
      fenetres.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
      for (const f of fenetres.slice(0, 6)) {
        const usable: boolean[] = new Array(w * h);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) usable[j * w + i] = !!libre((f.y + j) * W + f.x + i);
        for (const side of EXIT_SIDES) {
          const r = planFromBasket(catalog, panierDuLot, { exitSide: side, region: opts.region, box: { mode: "forme", w, h, usable } });
          if (!("refuse" in r) && installer(r, f.x + r.origine.x, f.y + r.origine.y)) return true;
        }
      }
    }
    return false;
  };

  /**
   * ═══ UN À UN, SUR LES ENTREPÔTS DÉJÀ POSÉS ══════════════════════════════════════════
   *
   * Mesuré le 2026-11-12 au débit maximal, hauteurs comprises : 25 à 33 % de la terre reste vide,
   * presque toute en poches reliées à la route et assez grandes pour un atelier (medium_01 :
   * 3 313 cases vides sur 3 781), mais trop petites ou trop biscornues pour un lot, qui demande
   * une boîte ET son propre entrepôt. Un bâtiment seul n'en demande pas : il lui suffit d'une
   * route à portée de charrette d'un entrepôt déjà posé (comme les demi-chaînes, qui s'échangent
   * déjà leurs biens d'un entrepôt à l'autre). On le pose contre une route existante, ou au bout
   * d'une route neuve de `ACCES_MAX` cases au plus, ses champs (ou son aire libre) d'un seul
   * tenant contre lui, comme `validateFields` les exige.
   */
  const echecsSeul = new Set<string>();
  const distanceEntrepot = (): Int32Array => {
    const d = new Int32Array(N).fill(-1);
    let front: number[] = [];
    for (const b of [...ville.buildings, ...out.buildings]) {
      const bd = lookup(b.defId);
      if (!bd?.roadRoot) continue;
      for (const [x, y] of perimetre(b.x, b.y, ...dims(bd, b.rotation), W, H)) {
        const c = y * W + x;
        if (route[c] && d[c] < 0) { d[c] = 0; front.push(c); }
      }
    }
    for (let k = 1; front.length; k++) {
      const next: number[] = [];
      for (const c of front) {
        const x = c % W;
        for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c >= W ? c - W : -1, c < N - W ? c + W : -1]) {
          if (n >= 0 && route[n] && d[n] < 0) { d[n] = k; next.push(n); }
        }
      }
      front = next;
    }
    return d;
  };
  /** `besoin` cases libres d'un seul tenant contre l'emprise, à `rayon` (L∞) au plus ; null sinon. */
  const terreContre = (x: number, y: number, w: number, h: number, rayon: number, besoin: number): number[] | null => {
    const dedans = (cx: number, cy: number) => cx >= x && cx < x + w && cy >= y && cy < y + h;
    const pres = (cx: number, cy: number) => Math.max(x - cx, 0, cx - (x + w - 1), y - cy, 0, cy - (y + h - 1)) <= rayon;
    // une graine à la fois : le champ ne se relie pas à travers le bâtiment (cf. `fillFields`)
    const vu = new Set<number>();
    for (const [px, py] of perimetre(x, y, w, h, W, H)) {
      const g = py * W + px;
      if (!libre(g) || vu.has(g)) continue;
      vu.add(g);
      const pris: number[] = [];
      // file par priorité : le pas depuis la ferme, plus cher loin du bord de l'île
      const file: number[][] = [];
      const pousser = (p: number, c: number) => (file[p] ??= []).push(c);
      const pas = new Map([[g, 0]]);
      pousser(0, g);
      for (let q = 0; q < file.length && pris.length < besoin; q++) for (let k = 0; k < (file[q]?.length ?? 0) && pris.length < besoin; k++) {
        const c = file[q][k], cx = c % W, cy = (c / W) | 0;
        pris.push(c);
        for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || dedans(nx, ny) || !pres(nx, ny)) continue;
          const n = ny * W + nx;
          if (!vu.has(n) && libre(n)) { vu.add(n); pas.set(n, pas.get(c)! + 1); pousser(Math.max(q, pas.get(n)! + Math.min(bord[n], 8)), n); }
        }
      }
      if (pris.length >= besoin) return pris.slice(0, besoin);
    }
    return null;
  };
  const poserSeul = (d: BuildingDef): boolean => {
    if (echecsSeul.has(d.id)) return false;
    reintegrer();
    const de = distanceEntrepot();
    const portee = d.transporterRange ?? 30;
    const besoin = d.field?.tiles ?? d.freeArea?.area ?? 0;
    const rayon = d.field ? d.radius?.range ?? 22 : d.freeArea?.radius ?? 0;
    // accès par une courte route neuve : `pas` cases libres jusqu'à une route à portée
    const pas = new Int32Array(N).fill(-1), vers = new Int32Array(N).fill(-1), racine = new Int32Array(N).fill(-1);
    let front: number[] = [];
    for (let c = 0; c < N; c++) if (route[c] && de[c] >= 0 && de[c] <= portee) { pas[c] = 0; racine[c] = c; front.push(c); }
    for (let k = 1; k <= ACCES_MAX && front.length; k++) {
      const next: number[] = [];
      for (const c of front) {
        const x = c % W;
        for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c >= W ? c - W : -1, c < N - W ? c + W : -1]) {
          if (n < 0 || pas[n] >= 0 || !libre(n)) continue;
          // la portée se compte jusqu'au bâtiment, route neuve comprise
          if (de[racine[c]] + k > portee) continue;
          pas[n] = k; vers[n] = c; racine[n] = racine[c]; next.push(n);
        }
      }
      front = next;
    }
    const cands: { x: number; y: number; rot: Rotation; d: number; cout: number; porte: number }[] = [];
    for (const rot of (d.rotatable && d.size.w !== d.size.h ? [0, 90] : [0]) as Rotation[]) {
      const [w, h] = dims(d, rot);
      for (let y = 0; y + h <= H; y++) for (let x = 0; x + w <= W; x++) {
        if (dist[y * W + x] < 0 || !boiteLibre(x, y, w, h)) continue;
        const porte = accesLePlusCourt(pas, x, y, w, h, W, H);
        const cout = porte < 0 ? -1 : pas[porte];
        if (cout >= 0) cands.push({ x, y, rot, d: dist[y * W + x], cout, porte });
      }
    }
    cands.sort((a, b) => a.cout - b.cout || a.d - b.d || a.y - b.y || a.x - b.x);
    for (const c of cands.slice(0, 300)) {
      const [w, h] = dims(d, c.rot);
      const acces: number[] = [];
      for (let p = c.porte; p >= 0 && !route[p]; p = vers[p]) acces.push(p);
      for (const p of acces) occ[p] = 1;
      const enclos = d.field?.enclos;
      const cases = enclos
        ? placerEnclos({ x: c.x, y: c.y, w, h }, enclos, (x, y) => x >= 0 && y >= 0 && x < W && y < H && libre(y * W + x)
          && (x < c.x || y < c.y || x >= c.x + w || y >= c.y + h))?.map((k) => k.y * W + k.x) ?? null
        : besoin ? terreContre(c.x, c.y, w, h, rayon, besoin) : [];
      for (const p of acces) occ[p] = 0;
      if (!cases) continue;
      poserRoutes(acces.map((p) => ({ x: p % W, y: (p / W) | 0 })));
      const b: PlacedBuilding = { uid: uid("prod"), defId: d.id, x: c.x, y: c.y, rotation: c.rot, locked: false };
      out.buildings.push(b);
      marquer(b);
      compter(d.id);
      for (const k of cases) {
        out.fields.push({ x: k % W, y: (k / W) | 0, ownerUid: b.uid, fieldType: d.field?.fieldType ?? AIRE_LIBRE });
        occ[k] = 1;
      }
      return true;
    }
    echecsSeul.add(d.id);
    return false;
  };
  /**
   * ═══ EN PRENANT DES CASES AUX CHAMPS ═════════════════════════════════════════════════
   *
   * Dernier recours, une fois tout le reste posé : les champs murent des poches entières
   * (mesuré le 2026-12-23, medium_01 : 933 des 2 501 cases vides en quatre poches sans route). Le
   * bâtiment ou son accès passe sur un champ, et la ferme lésée se resserre ailleurs, de proche
   * en proche, au compte exact et d'un seul tenant (`faireChamps`). Tout ou rien.
   */
  const poserEnCedant = (d: BuildingDef): boolean => {
    const tiles = d.field && !d.field.enclos ? d.field.tiles : 0;
    if (d.field?.enclos || d.freeArea) return false;
    const fermes: Ferme[] = [], proprio: string[] = [], depart: number[][] = [], rang = new Map<string, number>();
    for (const b of out.buildings) {
      const bd = lookup(b.defId);
      if (!bd?.field || bd.field.enclos) continue;
      const [w, h] = dims(bd, b.rotation);
      rang.set(b.uid, fermes.length);
      fermes.push({ x: b.x, y: b.y, w, h, cases: 0, rayon: bd.radius?.range ?? 22 });
      proprio.push(b.uid); depart.push([]);
    }
    const champ = new Uint8Array(N);
    for (const f of out.fields) {
      const k = rang.get(f.ownerUid);
      if (k === undefined) continue;
      const c = f.y * W + f.x;
      champ[c] = 1; depart[k].push(c); fermes[k].cases++;
    }
    const prenable = (c: number) => libre(c) || champ[c] === 1;
    const de = distanceEntrepot(), portee = d.transporterRange ?? 30;
    const pas = new Int32Array(N).fill(-1), vers = new Int32Array(N).fill(-1), long = new Int32Array(N);
    let front: number[] = [];
    for (let c = 0; c < N; c++) if (route[c] && de[c] >= 0 && de[c] <= portee) { pas[c] = 0; long[c] = de[c]; front.push(c); }
    for (let k = 1; k <= CESSION_ACCES && front.length; k++) {
      const next: number[] = [];
      for (const c of front) {
        const x = c % W;
        for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c >= W ? c - W : -1, c < N - W ? c + W : -1]) {
          if (n < 0 || pas[n] >= 0 || !prenable(n) || long[c] + 1 > portee) continue;
          pas[n] = k; vers[n] = c; long[n] = long[c] + 1; next.push(n);
        }
      }
      front = next;
    }
    // cases vides à deux pas : un bâtiment près du vide dérange le moins de champs
    const vide = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) for (let x = 0, l = 0; x < W; x++) {
      l += libre(y * W + x) ? 1 : 0;
      vide[(y + 1) * (W + 1) + x + 1] = vide[y * (W + 1) + x + 1] + l;
    }
    const vides = (x: number, y: number, x2: number, y2: number) => {
      x = Math.max(0, x); y = Math.max(0, y); x2 = Math.min(W, x2); y2 = Math.min(H, y2);
      return vide[y2 * (W + 1) + x2] - vide[y * (W + 1) + x2] - vide[y2 * (W + 1) + x] + vide[y * (W + 1) + x];
    };
    const m = tiles ? 8 : 3;
    const cands: { x: number; y: number; rot: Rotation; porte: number; note: number }[] = [];
    for (const rot of (d.rotatable && d.size.w !== d.size.h ? [0, 90] : [0]) as Rotation[]) {
      const [w, h] = dims(d, rot);
      for (let y = 0; y + h <= H; y++) suivant: for (let x = 0; x + w <= W; x++) {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!prenable((y + j) * W + x + i)) continue suivant;
        const porte = accesLePlusCourt(pas, x, y, w, h, W, H);
        if (porte < 0) continue;
        cands.push({ x, y, rot, porte, note: vides(x - m, y - m, x + w + m, y + h + m) - 2 * pas[porte] - (w * h - vides(x, y, x + w, y + h)) });
      }
    }
    cands.sort((a, b) => b.note - a.note || a.y - b.y || a.x - b.x);
    const terrainNu = new Uint8Array(N);
    for (let i = 0; i < N; i++) terrainNu[i] = prenable(i) ? FREE : BLOCKED;
    const refus: typeof cands = [];
    for (const c of cands) {
      if (refus.length >= CESSION_ESSAIS) break;
      if (refus.some((r) => Math.abs(r.x - c.x) + Math.abs(r.y - c.y) < REFUS_VOISIN)) continue;
      const [w, h] = dims(d, c.rot);
      const acces: number[] = [];
      for (let p = c.porte; p >= 0 && !route[p]; p = vers[p]) acces.push(p);
      const dedans = (p: number) => p % W >= c.x && p % W < c.x + w && ((p / W) | 0) >= c.y && ((p / W) | 0) < c.y + h;
      if (acces.some(dedans)) { refus.push(c); continue; }
      const cell = terrainNu.slice();
      for (const p of acces) cell[p] = BLOCKED;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cell[(c.y + j) * W + c.x + i] = BLOCKED;
      const neuf: PlacedBuilding = { uid: uid("prod"), defId: d.id, x: c.x, y: c.y, rotation: c.rot, locked: false };
      const parts = faireChamps(
        { w: W, h: H, cell },
        tiles ? [...fermes, { x: c.x, y: c.y, w, h, cases: tiles, rayon: d.radius?.range ?? 22 }] : fermes,
        depart,
      );
      if (!parts) { refus.push(c); continue; }
      for (const l of depart) for (const i of l) occ[i] = 0;
      const autres = out.fields.filter((f) => !rang.has(f.ownerUid));
      const types = new Map(out.fields.map((f) => [f.ownerUid, f.fieldType]));
      out.fields = [...autres, ...parts.flatMap((l, k) => {
        const ownerUid = proprio[k] ?? neuf.uid, fieldType = types.get(ownerUid) ?? d.field!.fieldType;
        return l.map((i) => { occ[i] = 1; return { x: i % W, y: (i / W) | 0, ownerUid, fieldType }; });
      })];
      poserRoutes(acces.map((p) => ({ x: p % W, y: (p / W) | 0 })));
      out.buildings.push(neuf);
      marquer(neuf);
      compter(d.id);
      return true;
    }
    return false;
  };
  /** Pose un à un ce qu'un lot n'a pas pu poser en blueprint ; rend ce qui reste. */
  const poserUnAUn = (lot: BasketLine[]): BasketLine[] =>
    lot.map((l) => {
      const d = lookup(l.defId);
      let n = l.count;
      while (d && n > 0 && poserSeul(d)) n--;
      return { defId: l.defId, count: n };
    }).filter((l) => l.count > 0);

  const entrepot = pickWarehouse(catalog, opts.region);
  const surfaceUtile = (lot: BasketLine[]) =>
    usefulArea(expandCopies({ items: lot, warehouseDefId: entrepot.id, lookup }), entrepot);
  /** Aire du plus grand rectangle de terre libre (histogramme par ligne, O(W·H)). */
  const plusGrandRectangleLibre = (): number => {
    const haut = new Int32Array(W);
    let best = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) haut[x] = libre(y * W + x) ? haut[x] + 1 : 0;
      const pile: number[] = [];
      for (let x = 0; x <= W; x++) {
        const hx = x < W ? haut[x] : 0;
        while (pile.length && haut[pile[pile.length - 1]] >= hx) {
          const hh = haut[pile.pop()!];
          const gauche = pile.length ? pile[pile.length - 1] + 1 : 0;
          best = Math.max(best, hh * (x - gauche));
        }
        pile.push(x);
      }
    }
    return best;
  };

  /** Pose un lot ; rend les deux moitiés à reprendre s'il n'a pas tenu d'un bloc. */
  const traiterLot = (lot: BasketLine[], profondeur: number): BasketLine[][] => {
    if (lot.reduce((n, l) => n + l.count, 0) <= SEUL_MAX) {
      lot = poserUnAUn(lot);
      if (!lot.length) return [];
    }
    // Un grand lot dont le seul contenu dépasse le plus grand rectangle libre ne tient pas en
    // blueprint (et n'est pas essayé dans la forme) : on le coupe sans calculer sa boîte.
    if (profondeur < DECOUPE_MAX && lot.reduce((n, l) => n + l.count, 0) > FORME_MAX && surfaceUtile(lot) > plusGrandRectangleLibre()) {
      const m = couper(lot);
      if (m) return m;
    }
    const variantes: BasketPlan[] = [];
    let refus = "";
    for (const side of EXIT_SIDES) {
      const r = blueprintDe(catalog, lot, side, opts.region);
      if ("refuse" in r) refus = r.raison || r.nonServis.map((u) => direUnmet(u, nom)).join(" · ");
      else variantes.push(r);
    }
    if (variantes.length && poserBlueprint(variantes)) return [];
    if (variantes.length && poserDansLaForme(lot, variantes[0].box)) return [];
    // Refusé, le plus souvent parce qu'un seul entrepôt ne dessert pas tout ; ou trop grand pour
    // la terre libre d'une petite île. On coupe en deux : chaque moitié a son entrepôt.
    const moities = profondeur < DECOUPE_MAX ? couper(lot) : null;
    if (moities) return moities;
    const restants = poserUnAUn(lot);
    for (const l of restants) signales.add(l.defId);
    if (variantes.length) for (const l of restants) sansPlace.set(l.defId, (sansPlace.get(l.defId) ?? 0) + l.count);
    else if (restants.length) out.manques.push(`Blueprint impossible (${restants.map((l) => nom(l.defId)).join(", ")}) : ${refus}`);
    return [];
  };
  /**
   * PAR NIVEAU DE TAILLE, pas un lot jusqu'au bout. Découpé en profondeur d'abord, le premier
   * lot se posait en petits morceaux partout et ne laissait plus un rectangle libre aux lots
   * suivants. Ici tous les lots sont essayés entiers, puis toutes les moitiés, puis les quarts :
   * les grandes boîtes passent tant qu'il reste de grands rectangles, et chaque bien a sa part.
   */
  const poserLots = (lots: BasketLine[][]) => {
    const file = lots.map((lot) => ({ lot, profondeur: 0 }));
    for (let k = 0; k < file.length; k++) {
      const { lot, profondeur } = file[k];
      for (const m of traiterLot(lot, profondeur)) file.push({ lot: m, profondeur: profondeur + 1 });
    }
  };

  // ─── EXPLOITATIONS SUR LES EMPLACEMENTS DE L'ÎLE ────────────────────────────────────
  if (terrain.length) {
    const existants = [...ville.buildings, ...out.buildings];
    const toutesRoutes: RoadTile[] = [];
    for (let c = 0; c < N; c++) if (route[c]) toutesRoutes.push({ x: c % W, y: (c / W) | 0 });
    const sp = planSlots(opts.reserves?.length ? { ...grid, slots: grid.slots!.filter((x) => !opts.reserves!.includes(x)) } : grid, catalog, lookup, existants, toutesRoutes, [], () => false, {
      region: opts.region, demandes: terrain.map((l) => ({ defId: l.defId, count: l.count })), pres: opts.centre, raccordMax: 400,
      // les boîtes des blueprints (champs, aires libres) et les conduites sont intouchables ;
      // les routes, elles, restent franchissables : planSlots les connaît comme routes
      bloquees: occ.map((v, c) => (v && !route[c] ? 1 : 0)),
    });
    for (const b of sp.buildings) {
      out.buildings.push(b);
      marquer(b);
      if (estEntrepot(lookup(b.defId))) out.entrepots++;
      else compter(b.defId);
    }
    poserRoutes(sp.roads);
    // HORS MARAIS. Les productions de marais portent `CanBePlacedOnNonMarsh=1` dans les fichiers
    // du jeu (`GAME_MECHANICS.md` §12) : à court d'emplacements de marais, elles se posent sur la
    // terre ordinaire. Ce qui manque part donc en blueprint, avec un avis, au lieu d'être perdu.
    const horsMarais = terrain
      .filter((l) => lookup(l.defId)?.slotType === "marsh")
      .map((l) => ({ defId: l.defId, count: l.count - (poses.get(l.defId) ?? 0) }))
      .filter((l) => l.count > 0);
    const manquesMarais = new Set(horsMarais.map((l) => nom(l.defId)));
    const dits = sp.gaps.filter((g) => ![...manquesMarais].some((n) => g.startsWith(`${n} :`)));
    out.manques.push(...dits);
    for (const l of terrain) if (dits.some((g) => g.startsWith(`${nom(l.defId)} :`))) signales.add(l.defId);
    if (horsMarais.length) {
      out.avertissements.push(`Posé(s) hors marais, faute d'emplacement : ${horsMarais.map((l) => `${l.count} × ${nom(l.defId)}`).join(", ")}`);
      poserLots(lotsDeProduction(horsMarais));
    }
  }

  // ─── BÂTIMENTS CÔTIERS ──────────────────────────────────────────────────────────────
  if (cotiers.length && grid.water) {
    const eau = grid.water;
    // pose sur l'eau acquise : quais et routes y vont aussi, et la distance à la ville s'y mesure
    const enMer = !!grid.surEau;
    const distCote = enMer ? distancesDeCroissance({ ...terre, usable: terre.usable.map((u, c) => u || eau[c]) }, graines) : dist;
    const toucheMer = (x: number, y: number, w: number, h: number) => {
      for (let i = -1; i <= w; i++) for (const yy of [y - 1, y + h]) {
        const xx = x + i;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && eau[yy * W + xx]) return true;
      }
      for (let j = 0; j < h; j++) for (const xx of [x - 1, x + w]) {
        const yy = y + j;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && eau[yy * W + xx]) return true;
      }
      return false;
    };
    /** Emprise et partie dans l'eau (débordement compris) libres de tout bâtiment, route, champ. */
    const libreDeTout = (x: number, y: number, w: number, h: number, p: { x: number; y: number; w: number; h: number }) => {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (occ[(y + j) * W + x + i]) return false;
      for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) {
        const xx = x + p.x + i, yy = y + p.y + j;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || occ[yy * W + xx]) return false;
      }
      return true;
    };
    /** Distance à la ville de la case de quai la plus proche (la terre de l'emprise), −1 sinon. */
    const distanceDuQuai = (x: number, y: number, w: number, h: number, p: { x: number; y: number; w: number; h: number }) => {
      let best = -1;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (i >= p.x && i < p.x + p.w && j >= p.y && j < p.y + p.h) continue;
        const v = distCote[(y + j) * W + x + i];
        if (v >= 0 && (best < 0 || v < best)) best = v;
      }
      return best;
    };
    // Un côtier n'expédie que si un entrepôt (ou le comptoir) est à portée de charrette : il est
    // déjà là, ou il se pose avec le bâtiment. Faux : cette place ne produirait rien.
    const wh = pickWarehouse(catalog, opts.region);
    const assurerEntrepot = (b: PlacedBuilding, d: BuildingDef): boolean => {
      const atteint = atteintes(route, W, H, b, d, d.transporterRange ?? 30);
      if ([...ville.buildings, ...out.buildings].some((r) => {
        const rd = lookup(r.defId);
        return !!rd?.roadRoot && perimetre(r.x, r.y, ...dims(rd, r.rotation), W, H).some(([x, y]) => atteint.has(y * W + x));
      })) return true;
      reintegrer();
      for (const c of [...atteint].sort((a, b2) => a - b2)) {
        const cx = c % W, cy = (c / W) | 0;
        for (const [x, y] of [[cx + 1, cy], [cx - wh.size.w, cy], [cx, cy + 1], [cx, cy - wh.size.h]] as const) {
          if (!boiteLibre(x, y, wh.size.w, wh.size.h)) continue;
          const e: PlacedBuilding = { uid: uid("wh"), defId: wh.id, x, y, rotation: 0, locked: false };
          out.buildings.push(e);
          marquer(e);
          out.entrepots++;
          return true;
        }
      }
      return false;
    };
    for (const l of cotiers) {
      const d = lookup(l.defId)!;
      // Places que le TERRAIN permet, la plus proche de la ville d'abord : elles ne changent pas
      // d'un exemplaire à l'autre, seule l'occupation se revérifie.
      reintegrer();
      const places: { x: number; y: number; rot: Rotation; d: number }[] = [];
      for (const rot of (d.rotatable ? [0, 90, 180, 270] : [0]) as Rotation[]) {
        const { w, h } = footprintSize(d, rot);
        const partie = partieEauPosee(d, rot);
        for (let y = 0; y + h <= H; y++) for (let x = 0; x + w <= W; x++) {
          let dd: number;
          if (partie) {
            // la vraie règle du jeu : sa partie dans l'eau sur l'eau constructible, le reste à
            // terre (le quai) ; la distance se lit sur le quai
            if (!terrainConvient(grid, d, x, y, rot, 1)) continue;
            dd = distanceDuQuai(x, y, w, h, partie);
          } else {
            if (rot === 180 || rot === 270) continue; // ancienne règle : deux orientations suffisent
            if (!boiteLibre(x, y, w, h) || !toucheMer(x, y, w, h)) continue;
            dd = dist[y * W + x];
          }
          if (dd >= 0) places.push({ x, y, rot, d: dd });
        }
      }
      places.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
      let n = 0;
      for (; n < l.count; n++) {
        // Une place d'où aucune route ne rejoint le réseau (un voisin côtier la mure, une plage
        // coupée) ou loin de tout entrepôt est rendue, et la suivante essayée : un côtier sans
        // route n'expédie rien (mesuré le 12/11, monde d'essai : quatre ramasseurs de coques).
        let pose = false;
        const refus: typeof places = [];
        for (const best of places) {
          // les voisines d'une place refusée le seraient aussi : elles épuisaient les essais
          if (refus.some((r) => Math.abs(r.x - best.x) + Math.abs(r.y - best.y) < REFUS_VOISIN)) continue;
          const taille = footprintSize(d, best.rot);
          if (!libreDeTout(best.x, best.y, taille.w, taille.h, partieEauPosee(d, best.rot) ?? { x: 0, y: 0, w: 0, h: 0 })) continue;
          if (refus.length >= COTE_ESSAIS) break;
          const b: PlacedBuilding = { uid: uid("cote"), defId: d.id, x: best.x, y: best.y, rotation: best.rot, locked: false };
          const { w, h } = taille;
          // emprise et partie dans l'eau (débordement compris : deux pêcheurs ne partagent pas
          // leur eau) marquées AVANT de chercher la route : sans cela le raccord les traversait.
          // Toutes ces cases étaient libres (`libreDeTout`, `boiteLibre`) : les rendre est sûr.
          const partie = partieEauPosee(d, best.rot);
          const prises: number[] = [];
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) prises.push((best.y + j) * W + best.x + i);
          if (partie) for (let j = 0; j < partie.h; j++) for (let i = 0; i < partie.w; i++) {
            const xx = best.x + partie.x + i, yy = best.y + partie.y + j;
            if (xx >= 0 && yy >= 0 && xx < W && yy < H) prises.push(yy * W + xx);
          }
          for (const c of prises) occ[c] = 1;
          let chemin: RoadTile[] | null = null;
          for (const [px, py] of perimetre(best.x, best.y, w, h, W, H)) {
            chemin = relier(py * W + px, enMer);
            if (chemin !== null) break;
          }
          if (chemin === null) { for (const c of prises) occ[c] = 0; refus.push(best); continue; }
          const cases = chemin.map((r) => r.y * W + r.x);
          for (const c of cases) { route[c] = 1; occ[c] = 1; }
          const servi = assurerEntrepot(b, d);
          for (const c of cases) { route[c] = 0; occ[c] = 0; }
          if (!servi) { for (const c of prises) occ[c] = 0; refus.push(best); continue; }
          out.buildings.push(b);
          compter(d.id);
          poserRoutes(chemin);
          pose = true;
          break;
        }
        if (!pose) break;
      }
      if (n < l.count) { out.manques.push(`${d.name} : ${l.count - n} sur ${l.count} sans place sur la côte`); signales.add(d.id); }
    }
  } else if (cotiers.length) {
    out.manques.push("L'île n'a pas de carte de la mer : bâtiments côtiers non posés");
  }
  // Les lots EN DERNIER : ils vont sur n'importe quelle terre, les côtiers et les exploitations
  // non. Posés avant, leurs champs muraient la côte (12/11, monde d'essai : ramasseurs de coques
  // sans route ou sans place) et les abords des emplacements.
  // Deux ordres, le meilleur gardé (`calculProduction`). Lots mêlés : une chaîne et son entrepôt
  // ensemble. Ou les ateliers d'abord, serrés à l'intérieur, puis les fermes par paquets, dont les
  // champs épousent la côte ; ils alternent selon la part déjà passée, aucun bien ne prend toute la
  // terre. Mesuré le 2026-12-23, medium_01 : 41 % des cases du bord étaient vides, 6 % à l'intérieur.
  const estFerme = (l: BasketLine) => !!lookup(l.defId)?.field;
  poserLots(lotsDeProduction(fermesApres ? reste.filter((l) => !estFerme(l)) : reste));
  if (fermesApres) poserLots(reste.filter(estFerme).flatMap((l) =>
    Array.from({ length: Math.ceil(l.count / PAQUET) }, (_, k) => {
      const count = Math.min(PAQUET, l.count - k * PAQUET);
      return { lot: [{ defId: l.defId, count }], part: (k * PAQUET + count) / l.count };
    })).sort((a, b) => a.part - b.part).map((p) => p.lot));

  // Ce qui reste, en prenant des cases aux champs : la ligne la moins servie d'abord, les fermes à
  // égalité. Un atelier ne dépasse pas la part d'un fournisseur sans place : il tournerait à vide.
  const part = (id: string) => (poses.get(id) ?? 0) / panier.lines.find((l) => l.defId === id)!.count;
  const plafond = new Map<string, number>();
  const plafonner = (id: string, p: number) => {
    if ((plafond.get(id) ?? Infinity) <= p) return;
    plafond.set(id, p);
    const biens = new Set(economy.buildingProd[id]?.outputs?.map((o) => o.good));
    for (const l of panier.lines) if (economy.buildingProd[l.defId]?.inputs?.some((e) => biens.has(e.good))) plafonner(l.defId, p);
  };
  for (;;) {
    const attente = [...sansPlace.keys()].filter((id) => part(id) < (plafond.get(id) ?? Infinity));
    if (!attente.length) break;
    const id = attente.reduce((a, b) => (part(b) < part(a) || (part(b) === part(a) && !!lookup(b)?.field && !lookup(a)?.field) ? b : a));
    const d = lookup(id)!, n = sansPlace.get(id)!;
    if (!poserSeul(d) && !poserEnCedant(d)) plafonner(id, part(id));
    else if (n > 1) sansPlace.set(id, n - 1);
    else sansPlace.delete(id);
  }

  out.lignes = panier.lines.map((l) => ({ defId: l.defId, nom: nom(l.defId), role: "production", demande: l.count, pose: poses.get(l.defId) ?? 0 }));
  if (sansPlace.size) {
    out.manques.push(`Aucune place libre sur l'île pour : ${[...sansPlace].map(([id, n]) => `${n} × ${nom(id)}`).join(", ")}`);
  }
  for (const l of out.lignes) {
    if (l.pose < l.demande && !signales.has(l.defId)) out.manques.push(`${l.nom} : ${l.pose} posé(s) sur ${l.demande}`);
  }
  return out;
}

const dims = (d: BuildingDef, rot: number): [number, number] => {
  const fp = footprintSize(d, rot as 0 | 90);
  return [fp.w, fp.h];
};

/** La case du périmètre d'une emprise au plus petit `pas` (négatif : hors d'atteinte), la première
 *  dans l'ordre de `perimetre` ; −1 sinon. Appelée sur chaque case de l'île : rien n'y est alloué. */
function accesLePlusCourt(pas: Int32Array, x: number, y: number, w: number, h: number, W: number, H: number): number {
  let porte = -1;
  const voir = (p: number) => { if (pas[p] >= 0 && (porte < 0 || pas[p] < pas[porte])) porte = p; };
  for (let i = 0; i < w; i++) {
    if (y > 0) voir((y - 1) * W + x + i);
    if (y + h < H) voir((y + h) * W + x + i);
  }
  for (let j = 0; j < h; j++) {
    if (x > 0) voir((y + j) * W + x - 1);
    if (x + w < W) voir((y + j) * W + x + w);
  }
  return porte;
}

/** Cases orthogonalement adjacentes à une emprise (sans les coins), dans la grille. */
function perimetre(x: number, y: number, w: number, h: number, W: number, H: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < w; i++) for (const yy of [y - 1, y + h]) if (yy >= 0 && yy < H && x + i >= 0 && x + i < W) out.push([x + i, yy]);
  for (let j = 0; j < h; j++) for (const xx of [x - 1, x + w]) if (xx >= 0 && xx < W && y + j >= 0 && y + j < H) out.push([xx, y + j]);
  return out;
}

/** Routes atteintes depuis un bâtiment, à `portee` près le long des routes. */
function atteintes(route: Uint8Array, W: number, H: number, b: PlacedBuilding, d: BuildingDef, portee: number): Set<number> {
  const [w, h] = dims(d, b.rotation);
  const vu = new Set<number>();
  let front: number[] = [];
  for (const [x, y] of perimetre(b.x, b.y, w, h, W, H)) {
    const c = y * W + x;
    if (route[c] && !vu.has(c)) { vu.add(c); front.push(c); }
  }
  for (let k = 1; k < portee && front.length; k++) {
    const next: number[] = [];
    for (const c of front) {
      const x = c % W;
      for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c >= W ? c - W : -1, c < W * H - W ? c + W : -1]) {
        if (n >= 0 && route[n] && !vu.has(n)) { vu.add(n); next.push(n); }
      }
    }
    front = next;
  }
  return vu;
}
