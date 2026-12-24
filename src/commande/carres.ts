import type { AqueductTile, BuildingDef, GridShape, Layout, PlacedBuilding, RoadTile } from "../model/types";
import type { DefLookup } from "../engine/rules";
import { rootedRoadSet, roadConnected } from "../engine/rules";
import { footprintSize, routeSeule } from "../engine/geometry";
import { planningRange, type RoadType } from "../engine/roads";
import { economy, tierByGuid } from "../economy/economy";
import { uid } from "../model/factories";
import { blockMountains, estCiterne, needsWater, planWater } from "../optimizer/waterPlan";
import { keepMainLandmass, pickKontorDef, reserveKontor } from "../optimizer/kontor";
import { planQuality } from "../optimizer/planQuality";
import { nomenclature, type Commande } from "./nomenclature";
import type { DispositionOpts, PlanQuartiers } from "./disposition";
import { compterVille, evaluateurDeMaison, type Option } from "./comptes";
import { couvrirAuMoindreCout, maisonsVues, type Candidat } from "./couvrir";
import { routeVersReseau } from "./ilots";
import type { Calcul, Tache } from "../calcul/taches";
import { CARRE, remplirCarre, type Bloc, type Remplissage } from "./remplissage";

/**
 * ═══ LA VILLE EN CARRÉS : LES SERVICES D'ABORD ════════════════════════════════════════
 *
 * Second moteur de « Ma commande » (22/12/2026). `ilots.ts` trace une trame pour les maisons puis
 * y fait entrer les services ; ici c'est l'inverse :
 *  1. une trame de blocs — carrés de 9 × 9 (huit maisons autour d'une cour) ou deux rangées dos à
 *     dos (`BLOCS`) —, sur la partie de l'île qui suffit à la commande, d'un seul tenant ;
 *  2. chaque type de service, du plus grand au plus petit, au moins de copies possible
 *     (`couvrir.ts`) sur la couverture réelle le long des rues ;
 *  3. l'eau et la route de ses sources, AVANT les maisons ;
 *  4. les maisons (`remplissage.ts`), puis les corrections : un service qui ne sert que quelques
 *     maisons du bord part, et ces maisons sont reposées là où tout arrive déjà.
 *
 * Le tirage du calage et du centre fait varier le plan : on en calcule quelques-uns et on garde
 * le meilleur. Tout est tiré d'une graine fixe : une même commande donne le même plan.
 *
 * TOUTES les maisons posées reçoivent TOUS les services de la recette, ouvriers compris.
 */

/** `copies` : bâtiment voulu en nombre fixe, qu'aucune maison n'exige. */
interface Service { def: BuildingDef; w: number; h: number; portee: number; copies?: number }
interface Rect { x: number; y: number; w: number; h: number }
interface Pose extends Rect { service: Service }

/** Une ville posée ; les maisons sont des cases (coin haut-gauche). */
interface Ville {
  services: Pose[];
  maisons: number[];
  rues: RoadTile[];
  aqueducs: AqueductTile[];
  sources: PlacedBuilding[];
  /** Les bâtiments voulus en nombre fixe qui servent chaque maison. */
  voulus: Map<number, string[]>;
}

interface Terrain {
  grid: GridShape;
  heights?: Int8Array;
  routes?: RoadType;
  lookup: DefLookup;
  comptoir: PlacedBuilding & Rect;
  /** Cases où l'on bâtit, et où une rue passe, le comptoir ôté : les mêmes pour tous les essais. */
  terre: Uint8Array;
  routable: Uint8Array;
}

/**
 * Formats de bloc mis en concurrence, un par essai. Deux rangées dos à dos (6 × 12 à 6 × 18) n'ont pas
 * de cour : 79 à 81 % du sol en maisons, contre 72 % pour le carré, qui garde l'avantage quand un petit
 * service occupe sa cour. Île remplie, maisons, carrés seuls → tous formats : small_06 343 → 375,
 * medium_01 821 → 869, celtic_medium_01 585 → 640 (23/12/2026).
 */
const BLOCS: Bloc[] = [CARRE, { w: 6, h: 15 }, { w: 15, h: 6 }, { w: 6, h: 18 }, { w: 18, h: 6 }, { w: 6, h: 12 }, { w: 12, h: 6 }];
/** Prix d'une copie de service de plus, en maisons laissées découvertes. */
const PRIX_COPIE = 6;
/** Ce que vaut, pour un bâtiment voulu, une maison servie de plus contre une place de maison perdue. */
const PLACE_CONTRE_SERVIE = 3;
/** Plans calculés par commande : davantage sur les petites villes, plus rapides et plus variables. */
const nombreDEssais = (maisons: number) => Math.max(4 * BLOCS.length, Math.min(60, Math.round(2_400_000 / Math.max(1, maisons * maisons))));
/** Quartier d'ouvriers d'une île de production : un monde en pose une dizaine par calcul. */
const ESSAIS_OUVRIERS = 16;

/** Générateur à graine (mulberry32) : le plan ne dépend que de la commande. */
function generateur(graine: number): () => number {
  let s = graine;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Maisons de chaque bloc d'une trame, l'île nue : elles ne dépendent que de l'île, du comptoir et du
 * tirage. « Produire le maximum » repose la même île dix fois et plus.
 */
const capacites = new WeakMap<GridShape, Map<string, ReadonlyMap<number, number>>>();

/** Cases vides entre deux emprises. */
const ecart = (a: Rect, b: Rect) => Math.max(a.x - b.x - b.w, b.x - a.x - a.w, a.y - b.y - b.h, b.y - a.y - a.h, 0);

function batirVille(terrain: Terrain, services: Service[], cible: number, graine: number, bloc: Bloc): Ville | null {
  const L = bloc.w, C = bloc.h, PX = L + 1, PY = C + 1;
  /** Trop grand pour un bloc : il en couvre plusieurs, et leurs rues. */
  const grand = (s: Service) => Math.max(s.w, s.h) > Math.max(L, C) || Math.min(s.w, s.h) > Math.min(L, C);
  const { grid, lookup, comptoir, terre, routable } = terrain;
  const W = grid.w, H = grid.h, N = W * H;
  const hasard = generateur(graine);
  const voisins = (c: number) => [c - 1, c + 1, c - W, c + W];
  /** Les quatre mêmes, en écarts : pour les parcours, où un tableau par case coûterait cher. */
  const PAS = [-1, 1, -W, W];

  const tamponner = (a: Uint8Array, r: Rect, v: number) => {
    for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) a[(r.y + j) * W + r.x + i] = v;
  };
  const bord = (r: Rect): number[] => {
    const o: number[] = [];
    const met = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < W && y < H) o.push(y * W + x); };
    for (let i = 0; i < r.w; i++) { met(r.x + i, r.y - 1); met(r.x + i, r.y + r.h); }
    for (let j = 0; j < r.h; j++) { met(r.x - 1, r.y + j); met(r.x + r.w, r.y + j); }
    return o;
  };
  const bordComptoir = new Set(bord(comptoir));

  // ─── TRAME ──────────────────────────────────────────────────────────────────────────
  const ox = 2 + Math.floor(hasard() * PX), oy = 2 + Math.floor(hasard() * PY);
  const nI = Math.floor((W - ox - PX - 2) / PX), nJ = Math.floor((H - oy - PY - 2) / PY);
  const coin = (m: number) => ({ x: ox + (m % nI) * PX, y: oy + Math.floor(m / nI) * PY });

  /** Les rues autour des carrés, reliées entre elles et au comptoir ; null si c'est impossible. */
  const tracerRues = (carres: Iterable<number>, bloque: Uint8Array): Uint8Array | null => {
    const rue = new Uint8Array(N);
    const met = (c: number) => { if (routable[c] && !bloque[c]) rue[c] = 1; };
    for (const m of carres) {
      const { x, y } = coin(m);
      for (let i = -1; i <= L; i++) { met((y - 1) * W + x + i); met((y + C) * W + x + i); }
      for (let j = -1; j <= C; j++) { met((y + j) * W + x - 1); met((y + j) * W + x + L); }
    }
    const morceau = new Int32Array(N), avant = new Int32Array(N), file = new Int32Array(N);
    for (;;) {
      morceau.fill(-1);
      const taille: number[] = [];
      for (let c = 0; c < N; c++) {
        if (!rue[c] || morceau[c] >= 0) continue;
        const id = taille.length;
        let bout = 1;
        file[0] = c;
        morceau[c] = id;
        for (let p = 0; p < bout; p++) for (let k = 0; k < 4; k++) { const n = file[p] + PAS[k]; if (rue[n] && morceau[n] < 0) { morceau[n] = id; file[bout++] = n; } }
        taille.push(bout);
      }
      if (!taille.length) return null;
      const chef = taille.indexOf(Math.max(...taille));
      const auComptoir = [...bordComptoir].some((c) => morceau[c] === chef);
      // du plus gros morceau vers le comptoir, ou vers un autre morceau qui vaille un raccord
      avant.fill(-2);
      let bout = 0;
      for (let c = 0; c < N; c++) if (morceau[c] === chef) { avant[c] = -1; file[bout++] = c; }
      let fin = -1;
      for (let p = 0; p < bout && fin < 0; p++) for (let k = 0; k < 4; k++) {
        const n = file[p] + PAS[k];
        if (avant[n] !== -2 || !routable[n] || bloque[n]) continue;
        avant[n] = file[p];
        if ((rue[n] && taille[morceau[n]] >= 25) || (!auComptoir && bordComptoir.has(n))) { fin = n; break; }
        file[bout++] = n;
      }
      if (fin < 0) {
        if (!auComptoir) return null;
        for (let c = 0; c < N; c++) if (morceau[c] !== chef) rue[c] = 0; // miettes et poches murées
        return rue;
      }
      for (let c = fin; c >= 0; c = avant[c]) rue[c] = 1;
    }
  };

  const bloque = new Uint8Array(N); // services, conduites, sources
  const libre = new Uint8Array(L * C), autour = new Uint8Array((L + 2) * (C + 2));
  const remplir = (m: number, rue: Uint8Array, sans?: Rect): Remplissage => {
    const { x, y } = coin(m);
    for (let j = 0; j < C; j++) for (let i = 0; i < L; i++) {
      const c = (y + j) * W + x + i;
      const pris = sans && x + i >= sans.x && x + i < sans.x + sans.w && y + j >= sans.y && y + j < sans.y + sans.h;
      libre[j * L + i] = terre[c] && !rue[c] && !bloque[c] && !pris ? 1 : 0;
    }
    for (let j = 0; j < C + 2; j++) for (let i = 0; i < L + 2; i++) autour[j * (L + 2) + i] = rue[(y - 1 + j) * W + x - 1 + i];
    return remplirCarre(libre, autour, bloc);
  };

  // ─── LA PARTIE DE L'ÎLE QUI SUFFIT ──────────────────────────────────────────────────
  let connues = capacites.get(grid);
  if (!connues) capacites.set(grid, (connues = new Map()));
  const cle = `${comptoir.defId} ${comptoir.x},${comptoir.y} ${graine} ${L}x${C}`;
  const capacite = new Map(connues.get(cle));
  if (!connues.has(cle)) {
    const utiles: number[] = [];
    for (let m = 0; m < nI * nJ; m++) {
      const { x, y } = coin(m);
      let n = 0;
      for (let j = 0; j < C; j++) for (let i = 0; i < L; i++) n += terre[(y + j) * W + x + i];
      if (n >= 24) utiles.push(m);
    }
    const rue = tracerRues(utiles, bloque);
    if (!rue) return null;
    for (const m of utiles) { const n = remplir(m, rue).maisons.length; if (n) capacite.set(m, n); }
    connues.set(cle, capacite);
  }
  if (!capacite.size) return null;
  const solDesGrands = services.reduce((s, v) => s + (grand(v) ? v.w * v.h * (v.copies ?? 1) : 0), 0);
  // la marge paie les services, l'eau et les maisons abandonnées au bord ; tirée, car elle varie
  const besoin = cible * (1.08 + 0.22 * hasard()) + solDesGrands / 12;
  let region = [...capacite.keys()];
  if ([...capacite.values()].reduce((a, b) => a + b, 0) > besoin * 1.08) {
    // le centre : beaucoup de terre autour, le comptoir pas trop loin
    const plein = Math.floor(L / 3) * Math.floor(C / 3) - (L > 6 && C > 6 ? 1 : 0); // la cour
    const rayon = Math.sqrt((besoin / plein) * PX * PY) * 0.055; // en dizaines de cases
    let centre = region[0], note = -Infinity;
    for (let e = 0; e < 40; e++) {
      const m = region[Math.floor(hasard() * region.length)];
      const a = m % nI, b = Math.floor(m / nI), { x, y } = coin(m);
      let s = hasard() * 40 - 6 * Math.max(0, (Math.abs(x - comptoir.x) + Math.abs(y - comptoir.y)) / 10 - rayon);
      for (const [n, v] of capacite) if (Math.max(Math.abs((n % nI) - a) * PX, Math.abs(Math.floor(n / nI) - b) * PY) <= rayon * 10) s += v;
      if (s > note) { note = s; centre = m; }
    }
    // la ville pousse du centre vers les carrés les plus proches et les plus pleins
    const loin = (m: number) => {
      const dx = (Math.abs((m % nI) - (centre % nI)) * PX) / 10, dy = (Math.abs(Math.floor(m / nI) - Math.floor(centre / nI)) * PY) / 10;
      return dx + dy + 0.6 * Math.max(dx, dy) + (plein - capacite.get(m)!) * 0.15;
    };
    const pris = new Set<number>(), lisiere = new Set([centre]);
    for (let s = 0; s < besoin && lisiere.size;) {
      const m = [...lisiere].reduce((a, b) => (loin(b) < loin(a) ? b : a));
      lisiere.delete(m);
      pris.add(m);
      s += capacite.get(m)!;
      for (const n of [m % nI ? m - 1 : -1, (m + 1) % nI ? m + 1 : -1, m - nI, m + nI]) if (capacite.has(n) && !pris.has(n)) lisiere.add(n);
    }
    region = [...pris];
  }

  // ─── PORTÉE LE LONG DES RUES ────────────────────────────────────────────────────────
  const dist = new Int16Array(N);
  const atteintes = new Int32Array(N);
  let nbAtteintes = 0;
  /** Remplit `atteintes` : les cases de rue à `portee` au plus, la première comptant pour une. */
  const parcourir = (depart: number[], rue: Uint8Array, portee: number) => {
    for (let p = 0; p < nbAtteintes; p++) dist[atteintes[p]] = 0;
    let bout = 0;
    for (const c of depart) if (rue[c] && !dist[c]) { dist[c] = 1; atteintes[bout++] = c; }
    for (let p = 0; p < bout; p++) {
      const c = atteintes[p], d = dist[c];
      if (d >= portee) break; // la file est en distances croissantes
      for (let k = 0; k < 4; k++) { const n = c + PAS[k]; if (rue[n] && !dist[n]) { dist[n] = d + 1; atteintes[bout++] = n; } }
    }
    nbAtteintes = bout;
  };
  const carreDe = (c: number): Rect => ({ x: c % W, y: Math.floor(c / W), w: 3, h: 3 });
  /** Les maisons que donnerait la région en l'état, et les rues avec leurs voies d'accès. */
  const peupler = (rue: Uint8Array) => {
    const maisons: number[] = [], rues = rue.slice();
    for (const m of region) {
      const { x, y } = coin(m), f = remplir(m, rue);
      for (const [i, j] of f.maisons) maisons.push((y + j) * W + x + i);
      for (const [i, j] of f.voie) rues[(y + j) * W + x + i] = 1;
    }
    return { maisons, rues };
  };

  // ─── LES SERVICES, DU PLUS GRAND AU PLUS PETIT ──────────────────────────────────────
  const montagnes = (grid.slots ?? []).filter((s) => s.type === "mountain");
  const rangDe = (s: Service) => (grand(s) ? 0 : s.w * s.h > 8 ? 1 : 2);
  const ordre = [...services].sort((a, b) => rangDe(a) - rangDe(b) || (grand(a) ? b.w * b.h - a.w * a.h : a.portee - b.portee));
  const poses: Pose[] = [];
  const abandonnees = new Set<number>(); // déjà hors de portée d'un type : inutile de payer pour elles
  const dansRegion = new Set(region);
  const auxAbords = new Set(region.flatMap((m) => [m, m - 1, m + 1, m - 2, m - 3, m - nI, m + nI, m - 2 * nI, m - 3 * nI]).filter((m) => m >= 0 && m < nI * nJ));
  /** Un très grand bâtiment voulu (Hippodrome, 28 × 60) borde la région par son côté le plus lointain. */
  const abordsDe = (s: Service) => {
    const k = Math.ceil((Math.max(s.w, s.h) + 1) / Math.min(PX, PY));
    if (!s.copies || k <= 3) return auxAbords;
    const l = new Set(auxAbords);
    for (const m of region) for (let a = 0; a <= k; a++) for (let b = 0; b <= k; b++) {
      if (m % nI >= a && m - a - b * nI >= 0) l.add(m - a - b * nI);
    }
    return l;
  };
  const obligatoires = services.filter((s) => !s.copies);
  for (const s of ordre) {
    const rue = tracerRues(region, bloque);
    if (!rue) return null;
    const { maisons, rues } = peupler(rue);
    if (!maisons.length) return null;
    const mots = (maisons.length + 31) >> 5;
    const portes: (number[] | undefined)[] = new Array(N); // case de rue → maisons qui la touchent
    const vivantes = new Uint32Array(mots);
    maisons.forEach((c, i) => {
      if (!abandonnees.has(c)) vivantes[i >> 5] |= 1 << (i & 31);
      for (const r of bord(carreDe(c))) if (rues[r]) (portes[r] ??= []).push(i);
    });
    const logees = new Map(region.map((m) => [m, remplir(m, rue).maisons.length]));

    const rects: Rect[] = [], candidats: Candidat[] = [];
    const proposer = (r: Rect, m: number) => {
      if (r.x + r.w >= W - 2 || r.y + r.h >= H - 2) return;
      for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) {
        const c = (r.y + j) * W + r.x + i;
        if (!terre[c] || bloque[c] || (!grand(s) && rue[c])) return;
      }
      const facade = bord(r).filter((c) => rue[c]);
      if (facade.length < (grand(s) ? 6 : 2)) return;
      let perte = hasard() * 0.05; // départage
      if (grand(s)) {
        for (const [n, v] of logees) {
          const p = coin(n);
          const a = Math.max(0, Math.min(p.x + L, r.x + r.w) - Math.max(p.x, r.x)) * Math.max(0, Math.min(p.y + C, r.y + r.h) - Math.max(p.y, r.y));
          perte += v * Math.min(1, a / (0.75 * L * C));
        }
      } else perte += logees.get(m)! - remplir(m, rue, r).maisons.length;
      // pas de pâté (exigence E2) : un voisin se tolère, deux font un groupe
      const colles = poses.filter((p) => ecart(p, r) <= 1).length;
      perte += colles === 0 ? 0 : colles === 1 ? 1.5 : 6;
      if (needsWater(s.def) && montagnes.length) perte += 0.03 * Math.min(...montagnes.map((t) => Math.abs(t.x - r.x) + Math.abs(t.y - r.y)));
      parcourir(facade, rues, s.portee - 1); // une case de marge : la ville finie détourne un peu
      const vues = new Uint32Array(mots);
      for (let p = 0; p < nbAtteintes; p++) {
        const l = portes[atteintes[p]];
        if (l) for (let q = 0; q < l.length; q++) vues[l[q] >> 5] |= 1 << (l[q] & 31);
      }
      rects.push(r);
      candidats.push({ vues, perte });
    };
    const cale = (place: number, cote: number) => new Set([0, place - cote, ...(cote <= 3 ? [3] : []), ...(cote <= 2 ? [4] : [])]);
    for (const m of grand(s) ? abordsDe(s) : dansRegion) for (const [w, h] of s.w === s.h ? [[s.w, s.h]] : [[s.w, s.h], [s.h, s.w]]) {
      const { x, y } = coin(m);
      const pw = Math.ceil((w + 1) / PX) * PX - 1, ph = Math.ceil((h + 1) / PY) * PY - 1;
      for (const dx of cale(pw, w)) for (const dy of cale(ph, h)) proposer({ x: x + dx, y: y + dy, w, h }, m);
    }
    if (s.copies) {
      const reste = new Uint32Array(mots).fill(0xffffffff);
      const pris: number[] = [];
      while (pris.length < s.copies) {
        let mieux = -1, valeur = -Infinity;
        candidats.forEach((k, i) => {
          if (pris.some((j) => ecart(rects[i], rects[j]) <= 1)) return;
          const v = maisonsVues(k.vues, reste) - PLACE_CONTRE_SERVIE * k.perte;
          if (v > valeur) { valeur = v; mieux = i; }
        });
        if (mieux < 0) break;
        pris.push(mieux);
        candidats[mieux].vues.forEach((v, m) => { reste[m] &= ~v; });
      }
      for (const k of pris) { poses.push({ ...rects[k], service: s }); tamponner(bloque, rects[k], 1); }
      continue;
    }
    if (!candidats.length) return null;
    const { choix, decouvertes } = couvrirAuMoindreCout(candidats, vivantes, PRIX_COPIE, (a, b) => ecart(rects[a], rects[b]) <= 1, hasard);
    maisons.forEach((c, i) => { if (decouvertes[i >> 5] & (1 << (i & 31))) abandonnees.add(c); });
    for (const k of choix) { poses.push({ ...rects[k], service: s }); tamponner(bloque, rects[k], 1); }
  }

  // ─── L'EAU, AVANT LES MAISONS ───────────────────────────────────────────────────────
  const rue = tracerRues(region, bloque);
  if (!rue) return null;
  const enListe = (r: Uint8Array) => { const l: RoadTile[] = []; for (let c = 0; c < N; c++) if (r[c]) l.push({ x: c % W, y: Math.floor(c / W) }); return l; };
  const batiments = [comptoir, ...poses.map((p, i): PlacedBuilding => ({ uid: String(i), defId: p.service.def.id, x: p.x, y: p.y, rotation: p.w === p.service.w && p.h === p.service.h ? 0 : 90, locked: false }))];
  let eau: ReturnType<typeof planWater> | null = null;
  if (poses.some((p) => needsWater(p.service.def))) {
    const essais = (["volume", "petits"] as const).map((o) => planWater(grid, batiments, enListe(rue), lookup, terrain.heights, comptoir, o, false, terrain.routes));
    const secs = (w: ReturnType<typeof planWater>) => w.consumers.filter((c) => !c.connected).length;
    eau = secs(essais[1]) < secs(essais[0]) ? essais[1] : essais[0];
    for (const a of eau.aqueducts) if (!rue[a.y * W + a.x]) bloque[a.y * W + a.x] = 1;
  }
  // une citerne ajoutée par le réseau d'eau est un service comme un autre
  for (const c of eau?.citernes ?? []) {
    const def = lookup(c.defId)!, r = { x: c.x, y: c.y, ...footprintSize(def, c.rotation) };
    poses.push({ ...r, service: services.find((s) => s.def.id === c.defId) ?? { def, w: r.w, h: r.h, portee: planningRange(def, terrain.routes) } });
    tamponner(bloque, r, 1);
  }
  const sources = (eau?.sources ?? []).map((b) => ({ ...b, ...footprintSize(lookup(b.defId)!, b.rotation) }));
  for (const src of sources) tamponner(bloque, src, 1);
  // une source se raccorde comme un atelier ; son chemin se trace tant que la terre est libre
  for (const src of sources) {
    const chemin = routeVersReseau(grid, src, [...batiments, ...sources, ...eau!.citernes], enListe(rue), eau!.aqueducts, lookup);
    if (!chemin) return null;
    for (const r of chemin) rue[r.y * W + r.x] = 1;
  }
  const secs = new Set((eau?.consumers ?? []).filter((c) => !c.connected).map((c) => Number(c.uid)));
  for (const i of secs) tamponner(bloque, poses[i], 0);
  const gardes = poses.filter((_, i) => !secs.has(i));

  // ─── LES MAISONS, ET LES CORRECTIONS ────────────────────────────────────────────────
  const ville = peupler(rue);
  const rues = ville.rues;
  let maisons = ville.maisons;
  const vueDe = (p: Pose, r: Uint8Array) => {
    parcourir(bord(p), r, p.service.portee);
    const v = new Uint8Array(N);
    for (let k = 0; k < nbAtteintes; k++) v[atteintes[k]] = 1;
    return v;
  };
  const vue = new Map(gardes.map((p) => [p, vueDe(p, rues)]));
  const copiesDe = (s: Service) => gardes.filter((p) => p.service === s);
  if (obligatoires.some((s) => !copiesDe(s).length)) return null;
  const bords: (number[] | undefined)[] = new Array(N);
  const contacts = (c: number) => (bords[c] ??= bord(carreDe(c)));
  const voit = (p: Pose, cs: number[]) => cs.some((c) => vue.get(p)![c]);
  const complete = (c: number) => { const cs = contacts(c); return obligatoires.every((s) => copiesDe(s).some((p) => voit(p, cs))); };
  const voisines = (c: number, set: ReadonlySet<number>) => {
    const l: number[] = [];
    for (let d = -2; d <= 2; d++) for (const v of [d * W + 3, d * W - 3, 3 * W + d, d - 3 * W]) if (set.has(c + v)) l.push(c + v);
    return l;
  };
  const collees = (c: number, set: ReadonlySet<number>) => voisines(c, set).length;
  /** Ôte les maisons mal servies, puis celles qui restent sans voisine. */
  const epurer = () => {
    maisons = maisons.filter(complete);
    for (let n = -1; n !== maisons.length;) { n = maisons.length; const set = new Set(maisons); maisons = maisons.filter((c) => collees(c, set)); }
  };
  /** Repose des maisons là où tout arrive déjà, contre une maison et une rue. */
  const completer = () => {
    const pris = new Uint8Array(N);
    for (let c = 0; c < N; c++) if (!terre[c] || bloque[c] || rues[c]) pris[c] = 1;
    for (const c of maisons) tamponner(pris, carreDe(c), 1);
    const tient = (c: number) => { for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (pris[c + j * W + i]) return false; return true; };
    const essais = new Set<number>();
    for (let c = 0; c < N; c++) if (rues[c]) {
      const x = c % W, y = Math.floor(c / W);
      for (let d = -2; d <= 0; d++) for (const [a, b] of [[x + 1, y + d], [x - 3, y + d], [x + d, y + 1], [x + d, y - 3]]) {
        if (a > 0 && b > 0 && a < W - 4 && b < H - 4) essais.add(b * W + a);
      }
    }
    const places = [...essais].filter((c) => tient(c) && complete(c));
    const set = new Set(maisons);
    for (;;) {
      let mieux = -1, n = 0;
      for (const c of places) if (tient(c)) { const v = collees(c, set); if (v > n) { n = v; mieux = c; } }
      if (mieux < 0) return;
      maisons.push(mieux);
      set.add(mieux);
      tamponner(pris, carreDe(mieux), 1);
    }
  };
  epurer();
  completer();
  /** Bains, Forum… restent à portée de rue d'une citerne, `sans` ôtée. */
  const abreuves = (vues: ReadonlyMap<Pose, Uint8Array>, sans?: Pose) => {
    const citernes = gardes.filter((p) => p !== sans && estCiterne(p.service.def)).map((p) => vues.get(p)!);
    return gardes.every((p) => !needsWater(p.service.def) || estCiterne(p.service.def) || bord(p).some((c) => citernes.some((v) => v[c])));
  };
  // Le service qui sert seul le moins de maisons part avec elles, tant que la commande y tient.
  for (;;) {
    let retire: Pose | null = null, seul = Infinity;
    const cs = maisons.map(contacts);
    for (const p of gardes) {
      if (p.service.copies) continue;
      const autres = copiesDe(p.service).filter((q) => q !== p);
      if (!autres.length || (estCiterne(p.service.def) && !abreuves(vue, p))) continue;
      const n = cs.filter((c) => voit(p, c) && !autres.some((q) => voit(q, c))).length;
      if (n <= Math.max(0, maisons.length - cible) && n < seul) { seul = n; retire = p; }
    }
    if (!retire) break;
    gardes.splice(gardes.indexOf(retire), 1);
    tamponner(bloque, retire, 0);
    epurer();
    completer();
  }
  // L'excédent part par les maisons les moins entourées.
  while (maisons.length > cible) {
    const set = new Set(maisons);
    let pire = 0, n = Infinity;
    maisons.forEach((c, i) => {
      const autour = voisines(c, set);
      let v = autour.length * 0.5;
      if (autour.some((a) => collees(a, set) === 1)) v += 1000; // elle laisserait sa voisine seule
      for (let j = -9; j <= 9; j++) for (let k = -9; k <= 9; k++) if (set.has(c + j * W + k)) v++;
      if (v < n) { n = v; pire = i; }
    });
    maisons.splice(pire, 1);
  }

  // ─── NETTOYAGE : CONDUITES ET RUES SANS USAGE ───────────────────────────────────────
  const buveurs = new Uint8Array(N);
  for (const r of [...sources, ...gardes.filter((p) => estCiterne(p.service.def))]) for (const c of bord(r)) buveurs[c] = 1;
  const conduite = new Uint8Array(N);
  for (const a of eau?.aqueducts ?? []) conduite[a.y * W + a.x] = 1;
  const degre = (a: Uint8Array, c: number) => voisins(c).reduce((n, v) => n + (a[v] ? 1 : 0), 0);
  const elaguer = (a: Uint8Array, utile: (c: number) => boolean) => {
    for (let change = true; change;) {
      change = false;
      for (let c = 0; c < N; c++) if (a[c] && degre(a, c) <= 1 && !utile(c)) { a[c] = 0; change = true; }
    }
  };
  elaguer(conduite, (c) => !!buveurs[c]);

  const mur = new Uint8Array(N);
  for (const c of maisons) tamponner(mur, carreDe(c), 1);
  for (const r of [...gardes, ...sources, comptoir]) tamponner(mur, r, 1);
  const inutile = (c: number) => !!rues[c] && !degre(mur, c) && degre(rues, c) <= 2;
  elaguer(rues, (c) => degre(mur, c) > 0);
  let vuesIntactes = new Map<Pose, Uint8Array>();
  /**
   * Toutes les rues tiennent au comptoir et chaque maison garde ses services. `retirees` : cases
   * ôtées depuis le dernier oui ; un service qui n'en voyait aucune voit toujours la même chose.
   */
  const intacte = (retirees?: number[]) => {
    parcourir([...bordComptoir], rues, 0x7fff);
    let total = 0;
    for (let c = 0; c < N; c++) total += rues[c];
    if (nbAtteintes !== total) return false;
    const change = (p: Pose) => !retirees || retirees.some((c) => vuesIntactes.get(p)![c]);
    const apres = new Map(gardes.map((p) => [p, change(p) ? vueDe(p, rues) : vuesIntactes.get(p)!]));
    if (!abreuves(apres)) return false;
    for (const s of obligatoires) {
      const copies = copiesDe(s);
      if (retirees && copies.every((p) => apres.get(p) === vuesIntactes.get(p))) continue;
      const vues = copies.map((p) => apres.get(p)!);
      if (!maisons.every((m) => { const cs = contacts(m); return vues.some((v) => cs.some((c) => v[c])); })) return false;
    }
    vuesIntactes = apres;
    return true;
  };
  if (!intacte()) return null;
  const vus = new Uint8Array(N);
  for (let c = 0; c < N; c++) {
    if (vus[c] || !inutile(c)) continue;
    const troncon = [c];
    vus[c] = 1;
    for (let p = 0; p < troncon.length; p++) for (const n of voisins(troncon[p])) if (!vus[n] && inutile(n)) { vus[n] = 1; troncon.push(n); }
    if (troncon.length < 3) continue;
    for (const k of troncon) rues[k] = 0;
    if (!intacte(troncon)) for (const k of troncon) rues[k] = 1;
  }
  elaguer(rues, (c) => degre(mur, c) > 0);
  const voulus = new Map<number, string[]>();
  for (const p of gardes) if (p.service.copies) {
    const v = vueDe(p, rues);
    for (const c of maisons) if (contacts(c).some((r) => v[r])) voulus.set(c, [...(voulus.get(c) ?? []), p.service.def.id]);
  }
  return {
    voulus,
    services: gardes, maisons, rues: enListe(rues), sources: eau?.sources ?? [],
    aqueducs: (eau?.aqueducts ?? []).filter((a) => conduite[a.y * W + a.x]),
  };
}

/** Un essai de `batirVille`, tel qu'il part vers un autre fil. */
export interface CommunVille { terrain: Omit<Terrain, "lookup">; services: Service[]; cible: number }
export interface DonneesVille { graine: number; bloc: Bloc }
export const faireVille = (c: CommunVille, d: DonneesVille, lookup: DefLookup): Ville | null =>
  batirVille({ ...c.terrain, lookup }, c.services, c.cible, d.graine, d.bloc);

/** Pose les quartiers d'une commande en carrés ; null si l'île ou la commande ne s'y prête pas. */
export function* calculCarres(
  grid: GridShape, commande: Commande, catalog: BuildingDef[], lookup: DefLookup, opts: DispositionOpts = {},
): Calcul<PlanQuartiers | null> {
  const W = grid.w;
  const terre = grid.usable.reduce((n, u) => n + (u ? 1 : 0), 0);
  const devis = (maisons = commande.maisons) => nomenclature({ ...commande, maisons, terre: commande.terre ?? terre }, catalog, lookup);
  let nom = devis();
  const kontorDef = pickKontorDef(catalog, commande.region);
  const kontor = kontorDef ? reserveKontor(grid, kontorDef) : null;
  const logements = () => nom.lignes.filter((l) => l.role === "residence" || l.role === "ouvriers");
  const nombre = () => logements().reduce((s, l) => s + l.nombre, 0);
  const cible = commande.remplir ? Infinity : nombre();
  if (!kontor || !cible) return null;

  const base = blockMountains(keepMainLandmass(kontor.grid, kontor));
  const comptoir = { uid: uid("kontor"), defId: kontor.def.id, x: kontor.x, y: kontor.y, rotation: kontor.rotation, locked: false, ...footprintSize(kontor.def, kontor.rotation) };
  const types = nom.lignes
    .filter((l) => l.role === "service" || l.role === "institution")
    .map((l) => ({ def: lookup(l.defId)!, institution: l.role === "institution", copies: l.copies }))
    .filter((t) => !!t.def && planningRange(t.def, commande.routes) > 0);
  const services = types.map((t): Service => ({ def: t.def, w: t.def.size.w, h: t.def.size.h, portee: planningRange(t.def, commande.routes), copies: t.copies }));

  const sousLeComptoir = (c: number) => c % W >= comptoir.x && c % W < comptoir.x + comptoir.w && Math.floor(c / W) >= comptoir.y && Math.floor(c / W) < comptoir.y + comptoir.h;
  const terrain: CommunVille["terrain"] = {
    grid, heights: opts.heights, comptoir, routes: commande.routes,
    terre: Uint8Array.from(base.usable, (u, c) => (u && !sousLeComptoir(c) ? 1 : 0)),
    routable: Uint8Array.from(base.usable, (u, c) => ((u || routeSeule(base, c)) && !sousLeComptoir(c) ? 1 : 0)),
  };
  let ville: Ville | null = null;
  // d'abord loger la commande (exigence E3), puis le moins de copies (E1) et de pâtés (E2), puis
  // le moins de rues
  const enPate = (v: Ville) => v.services.filter((a) => v.services.filter((b) => b !== a && ecart(a, b) <= 1).length > 1).length;
  /** Les deux copies les plus proches d'un même service, en part de l'écart que leur portée permet (E1). */
  const espacement = (v: Ville) => Math.min(1, ...v.services.flatMap((a, i) => v.services.slice(i + 1).filter((b) => b.service === a.service && !a.service.copies)
    .map((b) => (Math.abs(a.x + a.w / 2 - b.x - b.w / 2) + Math.abs(a.y + a.h / 2 - b.y - b.h / 2)) / (2 * a.service.portee))));
  const demandes = services.reduce((n, s) => n + (s.copies ?? 0), 0);
  /** Un bâtiment voulu absent est une commande non tenue ; servi par peu de maisons, il départage. */
  const manqueVoulu = (v: Ville) => (demandes - v.services.filter((p) => p.service.copies).length) * 200 - (5 * v.voulus.size) / Math.max(1, v.maisons.length);
  const note = (v: Ville) => v.maisons.length * 10 - manqueVoulu(v) - v.services.length - 3 * enPate(v) - v.rues.length / 1000 + 40 * Math.min(0.75, espacement(v));
  const essais = commande.objectif?.length ? Math.min(ESSAIS_OUVRIERS, nombreDEssais(cible)) : nombreDEssais(cible);
  const commun: CommunVille = { terrain, services, cible };
  const villes = yield {
    taches: Array.from({ length: essais }, (_, g): Tache => {
      const donnees: DonneesVille = { graine: 7919 * g + 13, bloc: BLOCS[g % BLOCS.length] };
      return { nom: "ville", commun, donnees, faire: () => faireVille(commun, donnees, lookup) };
    }),
  };
  for (const v of villes as (Ville | null)[]) {
    if (v && (!ville || note(v) > note(ville))) ville = v;
  }
  if (!ville?.maisons.length) return null;
  if (commande.remplir) {
    // les ouvriers des exploitations prennent leur part des maisons posées
    const { tierGuid } = commande.maisons[0];
    let n = ville.maisons.length;
    do nom = devis([{ tierGuid, maisons: n }]); while (nombre() > ville.maisons.length && n-- > 1);
  }
  const demandees = logements();

  // ─── QUI HABITE OÙ ──────────────────────────────────────────────────────────────────
  const paliers = [...new Set(demandees.map((l) => l.defId))].map((id) => tierByGuid(economy.tiers.find((t) => t.residenceId === id)!.guid)!);
  const evaluer = evaluateurDeMaison(paliers, types, commande.privations);
  const communs = types.filter((t) => !t.copies).map((t) => t.def.id);
  const options = evaluer(communs);
  const optionDe = (c: number, defId: string) => {
    const siens = ville!.voulus.get(c);
    return (siens ? evaluer([...communs, ...new Set(siens)]) : options).find((o) => o.defId === defId)!;
  };
  const centre = {
    x: Math.round(ville.maisons.reduce((s, c) => s + (c % W), 0) / ville.maisons.length),
    y: Math.round(ville.maisons.reduce((s, c) => s + Math.floor(c / W), 0) / ville.maisons.length),
  };
  const loin = (c: number) => Math.abs((c % W) - centre.x) + Math.abs(Math.floor(c / W) - centre.y);
  const libres = [...ville.maisons].sort((a, b) => loin(a) - loin(b));
  const manques: string[] = [];
  const attribution = new Map<string, Option>();
  const { x, y, rotation } = comptoir;
  const buildings: PlacedBuilding[] = [{ uid: comptoir.uid, defId: comptoir.defId, x, y, rotation, locked: false }, ...ville.sources];
  for (const p of ville.services) {
    buildings.push({ uid: uid("carre"), defId: p.service.def.id, x: p.x, y: p.y, rotation: p.w === p.service.w && p.h === p.service.h ? 0 : 90, locked: false });
  }
  // le palier le plus dense d'abord, au centre
  const capacite = (l: (typeof demandees)[number]) => options.find((o) => o.defId === l.defId)?.cap ?? 0;
  for (const l of [...demandees].sort((a, b) => capacite(b) - capacite(a) || a.role.localeCompare(b.role))) {
    const o = options.find((v) => v.defId === l.defId);
    const prises = o ? libres.splice(0, l.nombre) : [];
    for (const c of prises) {
      const b: PlacedBuilding = { uid: uid("carre"), defId: l.defId, x: c % W, y: Math.floor(c / W), rotation: 0, locked: false };
      buildings.push(b);
      attribution.set(b.uid, optionDe(c, l.defId));
    }
    if (prises.length < l.nombre) manques.push(`${l.nombre - prises.length} ${l.nom} non logée(s) à leur palier sur ${l.nombre}`);
  }

  const layout: Layout = { grid, buildings, roads: ville.rues, fields: [], aqueducts: ville.aqueducs };
  const { set: racine } = rootedRoadSet(layout, lookup);
  const coupees = buildings.filter((b) => attribution.has(b.uid) && !roadConnected(layout, lookup, b, racine));
  if (coupees.length) manques.push(`${coupees.length} maison(s) sans accès au comptoir`);

  const sommet = [...paliers].sort((a, b) => b.capacityDefault - a.capacityDefault)[0];
  const { absents, ...comptes } = compterVille(buildings, attribution, nom, sommet.region);
  manques.push(...absents);
  // la zone bâtie : les cases à une case au plus d'une maison, d'un service ou d'une rue
  const zone = new Array<boolean>(W * grid.h).fill(false);
  const marquer = (r: Rect) => {
    for (let j = Math.max(0, r.y - 1); j <= Math.min(grid.h - 1, r.y + r.h); j++) for (let i = Math.max(0, r.x - 1); i <= Math.min(W - 1, r.x + r.w); i++) if (base.usable[j * W + i]) zone[j * W + i] = true;
  };
  for (const b of buildings) marquer({ x: b.x, y: b.y, ...footprintSize(lookup(b.defId)!, b.rotation) });
  for (const r of ville.rues) marquer({ ...r, w: 1, h: 1 });
  return {
    layout, nomenclature: nom, ...comptes,
    zone: { usable: zone, cases: zone.reduce((n, u) => n + (u ? 1 : 0), 0), passes: 1 },
    ile: { base, centre, comptoir: { x, y, w: comptoir.w, h: comptoir.h } },
    qualite: planQuality(layout, { ...grid, usable: zone }, lookup),
    servi: manques.length === 0, manques, avertissements: [...nom.avertissements],
  };
}
