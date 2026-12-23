import type { FieldSpec } from "../model/types";
import { at, FIELD, FREE, RESERVED, setAt, type Occ } from "./occupancy";

/**
 * CHAMPS ET AIRES LIBRES — les deux exigences de surface que le catalogue déclare.
 *
 * `field.tiles` : une ferme de céréales veut 140 cases de champ dans son rayon, sans quoi
 * elle tourne à rendement partiel. `freeArea` : un bûcheron produit en proportion des cases
 * LIBRES autour de lui, donc le serrer l'étrangle. Ni l'un ni l'autre n'exige de route.
 *
 * La distance est L∞ depuis l'emprise (« à N cases du bâtiment »), et le champ pousse en
 * largeur depuis la ferme pour que les cases proches partent en premier — deux fermes
 * voisines se partagent alors le terrain au lieu que la première rafle tout au loin.
 */

export interface FarmClaim {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  tiles: number;
  fieldType: string;
  ownerUid: string;
  /** Élevage : des rectangles entiers au lieu d'un champ libre. */
  enclos?: Enclos;
}

type Enclos = NonNullable<FieldSpec["enclos"]>;

/**
 * Les enclos d'un élevage, en rectangles entiers : chacun touche le bâtiment ou un enclos déjà
 * posé, le plus de contact d'abord pour ne pas émietter la terre. `null` si l'un ne tient pas.
 * `libre` rend faux hors de la grille ; rien n'est marqué, l'appelant occupe les cases rendues.
 */
export function placerEnclos(
  ferme: { x: number; y: number; w: number; h: number }, e: Enclos, libre: (x: number, y: number) => boolean,
): { x: number; y: number }[] | null {
  const cases: { x: number; y: number }[] = [];
  const pris = new Set<string>();
  const ok = (x: number, y: number) => libre(x, y) && !pris.has(`${x},${y}`);
  const poses = [ferme];
  for (let k = 0; k < e.n; k++) {
    let best: { x: number; y: number; w: number; h: number; note: number } | null = null;
    for (const [w, h] of e.w === e.h ? [[e.w, e.h]] : [[e.w, e.h], [e.h, e.w]]) for (const p of poses) {
      const essayer = (x: number, y: number) => {
        // le centre de l'enclos au rayon, comme dans les sauvegardes
        const loin = Math.max(Math.abs(x + w / 2 - ferme.x - ferme.w / 2) - ferme.w / 2, Math.abs(y + h / 2 - ferme.y - ferme.h / 2) - ferme.h / 2);
        if (loin > (e.rayon ?? Infinity)) return;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!ok(x + i, y + j)) return;
        let note = -loin / 100;
        for (let i = 0; i < w; i++) note += Number(!ok(x + i, y - 1)) + Number(!ok(x + i, y + h));
        for (let j = 0; j < h; j++) note += Number(!ok(x - 1, y + j)) + Number(!ok(x + w, y + j));
        if (!best || note > best.note) best = { x, y, w, h, note };
      };
      for (let x = p.x - w + 1; x < p.x + p.w; x++) { essayer(x, p.y - h); essayer(x, p.y + p.h); }
      for (let y = p.y - h + 1; y < p.y + p.h; y++) { essayer(p.x - w, y); essayer(p.x + p.w, y); }
    }
    if (!best) return null;
    const q: { x: number; y: number; w: number; h: number } = best;
    poses.push(q);
    for (let j = 0; j < q.h; j++) for (let i = 0; i < q.w; i++) { cases.push({ x: q.x + i, y: q.y + j }); pris.add(`${q.x + i},${q.y + j}`); }
  }
  return cases;
}

export interface FieldCell {
  x: number;
  y: number;
  ownerUid: string;
  fieldType: string;
}

/** Distance L∞ d'une case au rectangle. 0 si elle est dedans. */
const distToRect = (cx: number, cy: number, x: number, y: number, w: number, h: number): number =>
  Math.max(Math.max(x - cx, 0, cx - (x + w - 1)), Math.max(y - cy, 0, cy - (y + h - 1)));

/**
 * Le champ pousse D'UN SEUL TENANT depuis la ferme, en largeur : chaque case touche une case du
 * champ ou le bâtiment ([IN-GAME], `GAME_MECHANICS.md` §5, et `validateFields`). Le remplissage
 * par anneaux sautait les cases prises : mesuré le 2026-11-12, 18 fermes sur 19 d'une île de
 * production avaient un champ en morceaux, impossible à construire tel quel en jeu.
 */
export function fillFields(o: Occ, c: FarmClaim): FieldCell[] {
  if (c.enclos) {
    const cases = placerEnclos(c, c.enclos, (x, y) => at(o, x, y) === FREE) ?? [];
    for (const k of cases) setAt(o, k.x, k.y, FIELD);
    return cases.map((k) => ({ ...k, ownerUid: c.ownerUid, fieldType: c.fieldType }));
  }
  // Une graine par case libre contre la ferme : le champ ne se relie pas À TRAVERS le bâtiment.
  // La première graine qui atteint le quota l'emporte ; sinon, la plus grande pousse.
  const graines: [number, number][] = [];
  for (let i = 0; i < c.w; i++) graines.push([c.x + i, c.y - 1], [c.x + i, c.y + c.h]);
  for (let j = 0; j < c.h; j++) graines.push([c.x - 1, c.y + j], [c.x + c.w, c.y + j]);
  let best: FieldCell[] = [];
  for (const [gx, gy] of graines) {
    if (at(o, gx, gy) !== FREE) continue;
    const out: FieldCell[] = [];
    const prendre = (cx: number, cy: number) => {
      if (out.length >= c.tiles || at(o, cx, cy) !== FREE || distToRect(cx, cy, c.x, c.y, c.w, c.h) > c.radius) return;
      setAt(o, cx, cy, FIELD);
      out.push({ x: cx, y: cy, ownerUid: c.ownerUid, fieldType: c.fieldType });
    };
    prendre(gx, gy);
    for (let k = 0; k < out.length && out.length < c.tiles; k++) {
      const { x, y } = out[k];
      prendre(x, y - 1); prendre(x - 1, y); prendre(x + 1, y); prendre(x, y + 1);
    }
    if (out.length >= c.tiles) {
      for (const f of best) setAt(o, f.x, f.y, FREE);
      return out;
    }
    if (out.length > best.length) {
      for (const f of best) setAt(o, f.x, f.y, FREE);
      best = out;
    } else for (const f of out) setAt(o, f.x, f.y, FREE);
  }
  return best;
}

/**
 * Réserve les cases libres à `radius` du bâtiment : plus rien ne s'y bâtira. Rend le
 * nombre de cases réservées, pour que l'appelant sache si l'aire exigée est atteinte.
 */
export function reserveFreeArea(
  o: Occ, x: number, y: number, w: number, h: number, radius: number,
  opts: {
    /** Cases à réserver au plus, les plus proches d'abord. Absent : toutes celles du rayon. */
    max?: number;
    /** Reçoit les cases réservées par cet appel, pour qui veut les montrer. */
    cases?: { x: number; y: number }[];
  } = {},
): number {
  const libres: { x: number; y: number; d: number }[] = [];
  for (let cy = y - radius; cy <= y + h - 1 + radius; cy++) {
    for (let cx = x - radius; cx <= x + w - 1 + radius; cx++) {
      const d = distToRect(cx, cy, x, y, w, h);
      if (d > radius || at(o, cx, cy) !== FREE) continue;
      libres.push({ x: cx, y: cy, d });
    }
  }
  // tri stable : à distance égale, l'ordre de balayage (haut-gauche d'abord) est gardé
  libres.sort((a, b) => a.d - b.d);
  const gardees = libres.slice(0, opts.max ?? libres.length);
  for (const c of gardees) {
    setAt(o, c.x, c.y, RESERVED);
    opts.cases?.push({ x: c.x, y: c.y });
  }
  return gardees.length;
}

/** Cases libres disponibles à `radius` du rectangle — sonde avant réservation. */
export function freeAround(
  o: Occ, x: number, y: number, w: number, h: number, radius: number,
): number {
  let n = 0;
  for (let cy = y - radius; cy <= y + h - 1 + radius; cy++) {
    for (let cx = x - radius; cx <= x + w - 1 + radius; cx++) {
      if (distToRect(cx, cy, x, y, w, h) > radius) continue;
      if (at(o, cx, cy) === FREE) n++;
    }
  }
  return n;
}

/**
 * Cases DÉJÀ réservées à `radius` du rectangle. Elles comptent dans l'aire libre : une
 * case réservée est libre par construction, c'est la réservation qui la garde telle.
 * Sans cette sonde, un bâtiment à `freeArea` échouerait son propre contrôle dès que sa
 * réservation aurait été posée.
 */
export function reservedAround(
  o: Occ, x: number, y: number, w: number, h: number, radius: number,
): number {
  let n = 0;
  for (let cy = y - radius; cy <= y + h - 1 + radius; cy++) {
    for (let cx = x - radius; cx <= x + w - 1 + radius; cx++) {
      if (distToRect(cx, cy, x, y, w, h) > radius) continue;
      if (at(o, cx, cy) === RESERVED) n++;
    }
  }
  return n;
}
