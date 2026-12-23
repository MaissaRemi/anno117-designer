import { AIRE_LIBRE, type BuildingDef, type FieldTile, type PlacedBuilding } from "../model/types";
import type { DefLookup } from "../engine/rules";
import { planningRange, type RoadType } from "../engine/roads";
import { reserveFreeArea } from "../prodlayout/fields";
import { at, BUILDING, count, fill, fits, FREE, makeOcc, ROAD, type Occ } from "../prodlayout/occupancy";
import { adjacentRoads, roadDistances } from "../prodlayout/roads";
import donnees from "../data/enclos.generated.json";
import { faireChamps, type Ferme } from "./champs";

/**
 * FORMES : les agencements les plus compacts d'un petit groupe de bâtiments, sans île.
 *
 * Outil à part (demandé par Rémi le 23/12/2026) : aucun moteur de plan ne l'appelle. À la
 * différence de `prodlayout`, ni entrepôt imposé ni trame de rues fixe : pour chaque largeur, on
 * cherche la plus petite hauteur où tout tient, en tirant au sort la rue intérieure (droite,
 * coudée, en T, en peigne) et l'ordre de pose. Graine fixe : même demande, mêmes formes.
 *
 * Une forme rendue est toujours constructible : chaque bâtiment touche la rue, la rue est d'un
 * seul tenant et sort par le bord BAS, chaque champ est complet et d'un seul tenant.
 */

export interface LigneForme { defId: string; count: number }

/** Enclos d'un élevage : un bâtiment à part entière, sans route. */
export interface Enclos { x: number; y: number; w: number; h: number; ownerUid: string }

export interface Forme {
  w: number;
  h: number;
  batiments: PlacedBuilding[];
  enclos: Enclos[];
  routes: { x: number; y: number }[];
  /** Champs, et aires libres à garder nues (`AIRE_LIBRE`). */
  champs: FieldTile[];
  sortie: { x: number; y: number };
  rue: "droite" | "coudée" | "en T" | "en peigne";
  /** Cases du rectangle qui ne servent à rien. */
  vides: number;
  /** Pas de rue qui restent entre la sortie et l'entrepôt ; absent si la forme a le sien. */
  entrepotA?: number;
}

export interface ResultatFormes {
  formes: Forme[];
  /** Cases occupées quoi qu'il arrive : emprises, enclos, champs, aires libres. */
  utile: number;
  /** Aucune forme ne met tout à portée (service ou entrepôt) : celles rendues l'ignorent. */
  horsPortee: boolean;
}

interface DonneesEnclos {
  enclos: Record<string, { n: number; w: number; h: number; rayon?: number }>;
  champs: Record<string, number>;
}
const { enclos: ENCLOS, champs: CHAMPS } = donnees as DonneesEnclos;
/** Portée de charrette par défaut du jeu (`GAME_MECHANICS.md` §5). */
const PORTEE_CHARRETTE = 30;
const RAYON_CHAMP = 22;
/** Une forme plus longue que trois fois sa largeur se loge mal sur une île. */
const ALLONGEMENT = 3;
const FORMES_MAX = 6;
/** Largeurs essayées, et plans gardés par taille avant de choisir le plus simple. */
const LARGEURS_MAX = 20;
const REUSSITES = 25;
/** Parts de la recherche, une par calcul parallèle. Fixe : le résultat ne dépend pas de la machine. */
export const PARTS = 6;
/** Terrain exigé qu'une forme libre ne peut pas promettre. */
const TERRAINS_EXCLUS = ["mountain", "river", "coastal", "marsh"];

export const posable = (d: BuildingDef): boolean => !TERRAINS_EXCLUS.includes(d.slotType ?? "");

const casesDeChamp = (d: BuildingDef): number => (ENCLOS[d.id] ? 0 : d.field?.tiles ?? CHAMPS[d.id] ?? 0);

/** Cases qu'un bâtiment occupe avec ce qui l'accompagne. */
export const surfaceUtile = (d: BuildingDef): number => {
  const e = ENCLOS[d.id];
  return d.size.w * d.size.h + casesDeChamp(d) + (d.freeArea?.area ?? 0) + (e ? e.n * e.w * e.h : 0);
};

/** Générateur à graine (mulberry32). */
function generateur(graine: number): () => number {
  let s = graine;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Alea = () => number;
const entier = (r: Alea, a: number, b: number) => a + Math.floor(r() * (b - a + 1));

/** Peint un tronc depuis le bord bas, et zéro à plusieurs branches. Rend la case de sortie. */
function tracerRue(o: Occ, profondeurs: number[], r: Alea): number {
  const p = entier(r, 0, o.w - 1);
  const haut = r() < 0.4 ? 0 : entier(r, 0, o.h - 1);
  fill(o, p, haut, 1, o.h - haut, ROAD);
  const branche = (y: number) => {
    const a = r() < 0.5 ? 0 : entier(r, 0, p);
    const b = r() < 0.5 ? o.w - 1 : entier(r, p, o.w - 1);
    fill(o, a, y, b - a + 1, 1, ROAD);
  };
  const genre = r();
  if (genre < 0.4) {
    // peigne régulier : deux rangées de bâtiments dos à dos entre deux rues
    const d = () => profondeurs[entier(r, 0, profondeurs.length - 1)];
    for (let y = r() < 0.3 ? 0 : d(); y < o.h; y += d() + d() + 1) if (y >= haut) branche(y);
  } else if (genre < 0.75) branche(entier(r, haut, o.h - 1));
  return (o.h - 1) * o.w + p;
}

interface Rect { x: number; y: number; w: number; h: number }

/** Bord du rectangle au contact de quelque chose, la rue comptée à part. */
function contact(o: Occ, q: Rect, poidsRue: number): number {
  let note = 0;
  const voir = (x: number, y: number) => {
    const v = at(o, x, y);
    if (v === ROAD) note += poidsRue; else if (v !== FREE) note++;
  };
  for (let i = 0; i < q.w; i++) { voir(q.x + i, q.y - 1); voir(q.x + i, q.y + q.h); }
  for (let j = 0; j < q.h; j++) { voir(q.x - 1, q.y + j); voir(q.x + q.w, q.y + j); }
  return note;
}

/** Places d'un rectangle a × b contre un côté de l'un des rectangles `contre`. */
function placesContre(contre: Rect[], a: number, b: number): Rect[] {
  const out: Rect[] = [];
  for (const c of contre) {
    for (let x = c.x - a + 1; x < c.x + c.w; x++) out.push({ x, y: c.y - b, w: a, h: b }, { x, y: c.y + c.h, w: a, h: b });
    for (let y = c.y - b + 1; y < c.y + c.h; y++) out.push({ x: c.x - a, y, w: a, h: b }, { x: c.x + c.w, y, w: a, h: b });
  }
  return out;
}

/** La meilleure place d'un rectangle : le plus de contact, au plus près de la sortie. */
function placer(
  o: Occ, w: number, h: number, contre: Rect[], accepte: (q: Rect) => boolean,
  poidsRue: number, attrait: number, sortie: number, r: Alea,
): Rect | null {
  const sx = sortie % o.w;
  let best: Rect | null = null;
  let noteMax = -Infinity;
  for (const [a, b] of w === h ? [[w, h]] : [[w, h], [h, w]]) for (const q of placesContre(contre, a, b)) {
    if (at(o, q.x, q.y) !== FREE || !fits(o, q.x, q.y, a, b) || !accepte(q)) continue;
    const loin = Math.abs(q.x + a / 2 - sx) + (o.h - q.y - b / 2);
    const note = contact(o, q, poidsRue) / (a + b) - attrait * loin + r() * 0.3;
    if (note > noteMax) { noteMax = note; best = q; }
  }
  if (best) fill(o, best.x, best.y, best.w, best.h, BUILDING);
  return best;
}

/** Retire les bouts de rue dont aucun bâtiment n'a besoin. */
function elaguer(o: Occ, sortie: number, exigeants: Rect[]): void {
  const voisines = (i: number) => {
    const x = i % o.w, y = (i / o.w) | 0;
    return [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => at(o, a, b) === ROAD).map(([a, b]) => b * o.w + a);
  };
  const pile: number[] = [];
  for (let i = 0; i < o.cell.length; i++) if (o.cell[i] === ROAD) pile.push(i);
  while (pile.length) {
    const i = pile.pop()!;
    if (i === sortie || o.cell[i] !== ROAD) continue;
    const v = voisines(i);
    if (v.length > 1) continue;
    o.cell[i] = FREE;
    if (exigeants.some((q) => !adjacentRoads(o, q.x, q.y, q.w, q.h).length)) o.cell[i] = ROAD;
    else pile.push(...v);
  }
}

function genreDeRue(routes: { x: number; y: number }[]): Forme["rue"] {
  const cle = new Set(routes.map((c) => `${c.x},${c.y}`));
  const croisements = routes.filter((c) =>
    [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => cle.has(`${c.x + a},${c.y + b}`)).length > 2).length;
  if (croisements > 1) return "en peigne";
  if (croisements) return "en T";
  return new Set(routes.map((c) => c.x)).size > 1 && new Set(routes.map((c) => c.y)).size > 1 ? "coudée" : "droite";
}

/** Un essai : une rue, un ordre de pose. Rend `null` si quoi que ce soit manque. */
function essayer(w: number, h: number, copies: BuildingDef[], routes: RoadType, strict: boolean, r: Alea): Forme | null {
  const o = makeOcc(w, h);
  const sortie = tracerRue(o, copies.flatMap((d) => [d.size.w, d.size.h]), r);
  const poidsRue = r() * 1.5 - 0.5;
  const attrait = r() * 0.06;
  const rue: Rect[] = [];
  o.cell.forEach((v, i) => { if (v === ROAD) rue.push({ x: i % w, y: (i / w) | 0, w: 1, h: 1 }); });
  // les grands d'abord, avec un peu de désordre
  const ordre = copies.map((def) => ({ def, cle: def.size.w * def.size.h * (0.6 + r() * 0.8) })).sort((a, b) => b.cle - a.cle);
  const poses: { q: Rect; b: PlacedBuilding; def: BuildingDef }[] = [];
  for (const { def } of ordre) {
    const q = placer(o, def.size.w, def.size.h, rue, () => true, poidsRue, attrait, sortie, r);
    if (!q) return null;
    const b: PlacedBuilding = { uid: `f${poses.length}`, defId: def.id, x: q.x, y: q.y, rotation: q.w === def.size.w ? 0 : 90, locked: false };
    poses.push({ q, b, def });
  }

  elaguer(o, sortie, poses.map((p) => p.q));

  const enclos: Enclos[] = [];
  for (const { q, b, def } of poses) {
    const e = ENCLOS[def.id];
    if (!e) continue;
    const siens: Rect[] = [q];
    const rayon = e.rayon ?? RAYON_CHAMP;
    for (let k = 0; k < e.n; k++) {
      // contre l'élevage ou un enclos déjà posé, et le centre dans le rayon : les deux lectures de la règle tiennent
      const auRayon = (c: Rect) => Math.max(Math.abs(c.x + c.w / 2 - q.x - q.w / 2) - q.w / 2, Math.abs(c.y + c.h / 2 - q.y - q.h / 2) - q.h / 2) <= rayon;
      const c = placer(o, e.w, e.h, siens, auRayon, 1, 0, sortie, r);
      if (!c) return null;
      siens.push(c);
      enclos.push({ ...c, ownerUid: b.uid });
    }
  }

  const champs: FieldTile[] = [];
  for (const { q, b, def } of poses) {
    if (!def.freeArea) continue;
    const cases: { x: number; y: number }[] = [];
    if (reserveFreeArea(o, q.x, q.y, q.w, q.h, def.freeArea.radius, { max: def.freeArea.area, cases }) < def.freeArea.area) return null;
    for (const c of cases) champs.push({ ...c, ownerUid: b.uid, fieldType: AIRE_LIBRE });
  }
  const fermes: Ferme[] = poses.filter((p) => casesDeChamp(p.def)).map((p) => ({
    ...p.q, cases: casesDeChamp(p.def), rayon: p.def.radius?.range ?? RAYON_CHAMP,
  }));
  if (fermes.length) {
    const parts = faireChamps(o, fermes);
    if (!parts) return null;
    const proprios = poses.filter((p) => casesDeChamp(p.def));
    parts.forEach((cases, k) => {
      for (const i of cases) champs.push({
        x: i % w, y: (i / w) | 0, ownerUid: proprios[k].b.uid, fieldType: proprios[k].def.field?.fieldType ?? "champ",
      });
    });
  }

  const depuisSortie = roadDistances(o, [sortie]);
  const pas = (dist: Int32Array, q: Rect) => Math.min(...adjacentRoads(o, q.x, q.y, q.w, q.h).map((c) => (dist[c] < 0 ? Infinity : dist[c])));
  const distancesDe = (de: { q: Rect }[]) => roadDistances(o, de.flatMap((p) => adjacentRoads(o, p.q.x, p.q.y, p.q.w, p.q.h)));
  const ateliers = poses.filter((p) => p.def.production && p.def.needsRoad);
  const charrette = (p: { def: BuildingDef }) => p.def.transporterRange ?? PORTEE_CHARRETTE;
  const entrepots = poses.filter((p) => p.def.roadRoot);
  let entrepotA: number | undefined;
  if (entrepots.length) {
    const dist = distancesDe(entrepots);
    if (strict && ateliers.some((p) => pas(dist, p.q) > charrette(p))) return null;
  } else if (ateliers.length) {
    entrepotA = Math.min(...ateliers.map((p) => charrette(p) - pas(depuisSortie, p.q)));
    if (strict && entrepotA < 1) return null;
  }
  const maisons = poses.filter((p) => p.def.category === "residentiel");
  if (strict && maisons.length) {
    for (const id of new Set(poses.filter((p) => p.def.category !== "residentiel" && planningRange(p.def)).map((p) => p.def.id))) {
      const copiesDuService = poses.filter((p) => p.def.id === id);
      const dist = distancesDe(copiesDuService);
      const portee = planningRange(copiesDuService[0].def, routes);
      if (maisons.some((m) => pas(dist, m.q) > portee)) return null;
    }
  }

  const rues: { x: number; y: number }[] = [];
  o.cell.forEach((v, i) => { if (v === ROAD) rues.push({ x: i % w, y: (i / w) | 0 }); });
  return {
    w, h, batiments: poses.map((p) => p.b), enclos, routes: rues, champs,
    sortie: { x: sortie % w, y: h - 1 }, rue: genreDeRue(rues), vides: count(o, FREE),
    ...(entrepotA === undefined ? {} : { entrepotA }),
  };
}

const aire = (f: Forme) => f.w * f.h;
/** Longueur des lisières entre champs : un champ tortueux est pénible à dessiner en jeu. */
function lisieres(f: Forme): number {
  const a = new Map(f.champs.map((c) => [c.y * f.w + c.x, c.ownerUid]));
  let n = 0;
  for (const c of f.champs) {
    const droite = c.x + 1 < f.w ? a.get(c.y * f.w + c.x + 1) : undefined;
    const bas = a.get((c.y + 1) * f.w + c.x);
    if (droite && droite !== c.ownerUid) n++;
    if (bas && bas !== c.ownerUid) n++;
  }
  return n;
}
/** À surface égale : peu de rue, et des champs aux contours simples. */
const peine = (f: Forme) => f.routes.length + lisieres(f) / 4;
const mieux = (a: Forme, b: Forme) => aire(a) - aire(b) || peine(a) - peine(b) || Math.abs(a.w - a.h) - Math.abs(b.w - b.h);

function chercher(copies: BuildingDef[], utile: number, routes: RoadType, strict: boolean, essais: number, part?: number): Forme[] {
  const trouvees: Forme[] = [];
  let record = Infinity;
  const mini = Math.max(3, Math.ceil(Math.sqrt(utile / ALLONGEMENT)));
  const maxi = Math.ceil(Math.sqrt(utile * ALLONGEMENT)) + 2;
  // le carré d'abord : son record borne la recherche des formes allongées
  const saut = Math.max(1, Math.round((maxi - mini) / LARGEURS_MAX));
  const largeurs = Array.from({ length: Math.floor((maxi - mini) / saut) + 1 }, (_, i) => mini + i * saut)
    .sort((a, b) => Math.abs(Math.log(a * a / utile)) - Math.abs(Math.log(b * b / utile)))
    .filter((_, i) => part === undefined || i % PARTS === part);
  for (const w of largeurs) {
    // au moins une demi-case de rue par bâtiment : une case en dessert deux
    for (let h = Math.ceil((utile + copies.length / 2) / w); w * h <= Math.min(record * 1.12, utile * 2 + 60); h++) {
      const r = generateur(w * 1009 + h);
      const parRue = new Map<Forme["rue"], Forme>();
      for (let k = 0, reussites = 0; k < essais && reussites < REUSSITES; k++) {
        const f = essayer(w, h, copies, routes, strict, r);
        if (!f) continue;
        reussites++;
        const deja = parRue.get(f.rue);
        if (!deja || mieux(f, deja) < 0) parRue.set(f.rue, f);
      }
      if (!parRue.size) continue;
      trouvees.push(...parRue.values());
      record = Math.min(record, w * h);
      break;
    }
  }
  return trouvees;
}

/** Garde les meilleures formes réellement différentes : une autre rue, ou d'autres proportions. */
function varier(formes: Forme[]): Forme[] {
  const gardees: Forme[] = [];
  for (const f of [...formes].sort(mieux)) {
    if (aire(f) > aire(gardees[0] ?? f) * 1.12) break;
    const proche = gardees.some((g) => Math.abs(g.w - f.w) < 3 && Math.abs(g.h - f.h) < 3 && g.rue === f.rue);
    if (!proche) gardees.push(f);
    if (gardees.length === FORMES_MAX) break;
  }
  return gardees;
}

/** Réunit les parts d'une recherche : ce qui met tout à portée l'emporte sur le reste. */
export function reunir(parts: ResultatFormes[]): ResultatFormes {
  const strictes = parts.filter((p) => !p.horsPortee && p.formes.length);
  const gardees = strictes.length ? strictes : parts;
  return { formes: varier(gardees.flatMap((p) => p.formes)), utile: parts[0].utile, horsPortee: !strictes.length && gardees.some((p) => p.formes.length > 0) };
}

/** Les formes les plus compactes d'un groupe de bâtiments, la meilleure en tête. */
export function chercherFormes(
  lignes: LigneForme[], lookup: DefLookup, opts: { routes?: RoadType; essais?: number; part?: number } = {},
): ResultatFormes {
  const copies = lignes.flatMap((l) => {
    const d = lookup(l.defId);
    return d && posable(d) ? Array.from({ length: l.count }, () => d) : [];
  });
  const utile = copies.reduce((s, d) => s + surfaceUtile(d), 0);
  if (!copies.length) return { formes: [], utile, horsPortee: false };
  const routes = opts.routes ?? "pavee";
  // un essai coûte à peu près bâtiments × cases : on en fait moins quand le groupe est grand
  const essais = opts.essais ?? Math.max(30, Math.min(1500, Math.round(10_000_000 / (copies.length * (utile + 100)))));
  const strictes = chercher(copies, utile, routes, true, essais, opts.part);
  if (strictes.length) return { formes: varier(strictes), utile, horsPortee: false };
  const formes = varier(chercher(copies, utile, routes, false, essais, opts.part));
  return { formes, utile, horsPortee: formes.length > 0 };
}
