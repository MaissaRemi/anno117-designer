import { describe, expect, it } from "vitest";
import { seedCatalog } from "../data/seed";
import { makeLookup } from "../engine/rules";
import { AIRE_LIBRE } from "../model/types";
import { chaineDe } from "./chaine";
import { chercherFormes, surfaceUtile, type Forme, type LigneForme } from "./formes";

const lookup = makeLookup(seedCatalog());
const COTES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Toutes les règles du jeu qu'une forme promet, vérifiées sur le dessin rendu. */
function verifier(f: Forme, lignes: LigneForme[]) {
  const g = new Map<string, string>();
  const poser = (x: number, y: number, quoi: string) => {
    expect(x >= 0 && y >= 0 && x < f.w && y < f.h).toBe(true);
    expect(g.has(`${x},${y}`), `case ${x},${y} prise deux fois`).toBe(false);
    g.set(`${x},${y}`, quoi);
  };
  const rects = f.batiments.map((b) => {
    const { w, h } = lookup(b.defId)!.size;
    return { ...b, w: b.rotation ? h : w, h: b.rotation ? w : h };
  });
  for (const q of [...rects.map((b) => ({ ...b, nom: b.uid })), ...f.enclos.map((e) => ({ ...e, nom: `enclos ${e.ownerUid}` }))]) {
    for (let j = 0; j < q.h; j++) for (let i = 0; i < q.w; i++) poser(q.x + i, q.y + j, q.nom);
  }
  f.routes.forEach((c) => poser(c.x, c.y, "rue"));
  f.champs.forEach((c) => poser(c.x, c.y, `${c.fieldType === AIRE_LIBRE ? "libre" : "champ"} ${c.ownerUid}`));

  /** Cases atteintes de proche en proche sur une même matière. */
  const tenant = (x: number, y: number) => {
    const quoi = g.get(`${x},${y}`);
    const vus = new Set([`${x},${y}`]);
    for (const c of vus) {
      const [a, b] = c.split(",").map(Number);
      for (const [dx, dy] of COTES) if (g.get(`${a + dx},${b + dy}`) === quoi) vus.add(`${a + dx},${b + dy}`);
    }
    return vus;
  };
  expect(f.sortie.y).toBe(f.h - 1);
  expect(tenant(f.sortie.x, f.sortie.y).size).toBe(f.routes.length); // une seule rue, qui sort
  for (const l of lignes) expect(f.batiments.filter((b) => b.defId === l.defId).length).toBe(l.count);
  for (const b of rects) {
    const autour: string[] = [];
    for (let i = 0; i < b.w; i++) autour.push(`${b.x + i},${b.y - 1}`, `${b.x + i},${b.y + b.h}`);
    for (let j = 0; j < b.h; j++) autour.push(`${b.x - 1},${b.y + j}`, `${b.x + b.w},${b.y + j}`);
    expect(autour.some((c) => g.get(c) === "rue"), `${b.defId} sans rue`).toBe(true);
    const champ = f.champs.filter((c) => c.ownerUid === b.uid && c.fieldType !== AIRE_LIBRE);
    const tiles = lookup(b.defId)!.field?.tiles;
    if (!champ.length) continue;
    expect(champ.length).toBe(tiles);
    expect(tenant(champ[0].x, champ[0].y).size).toBe(champ.length);
    expect(autour.some((c) => g.get(c) === `champ ${b.uid}`)).toBe(true);
  }
  expect(f.vides).toBe(f.w * f.h - g.size);
}

describe("chercherFormes", () => {
  const PAIN = [{ defId: "g2693", count: 2 }, { defId: "g3075", count: 1 }, { defId: "g3174", count: 2 }];

  it("pain : plusieurs formes justes, presque sans perte, et toujours les mêmes", () => {
    const { formes, utile } = chercherFormes(PAIN, lookup, { essais: 60 });
    expect(utile).toBe(368);
    expect(formes.length).toBeGreaterThanOrEqual(3);
    for (const f of formes) verifier(f, PAIN);
    // 375 à la recherche complète ; le lot de `prodlayout` en prend 564 sans son entrepôt
    expect(formes[0].w * formes[0].h).toBeLessThanOrEqual(385);
    expect(chercherFormes(PAIN, lookup, { essais: 60 })).toEqual({ formes, utile, horsPortee: false });
  });

  it("élevage : ses enclos ont leur vraie taille", () => {
    const l = [{ defId: "g2786", count: 1 }, { defId: "g3187", count: 1 }];
    expect(surfaceUtile(lookup("g2786")!)).toBe(9 + 3 * 9);
    const { formes } = chercherFormes(l, lookup, { essais: 60 });
    expect(formes.length).toBeGreaterThan(0);
    for (const f of formes) { verifier(f, l); expect(f.enclos.length).toBe(3); }
  });

  it("aire libre d'une charbonnière, et maisons avec leur puits", () => {
    for (const l of [
      [{ defId: "g2880", count: 1 }, { defId: "g3170", count: 2 }],
      [{ defId: "g3087", count: 8 }, { defId: "g71264", count: 1 }],
    ]) {
      const r = chercherFormes(l, lookup, { essais: 60 });
      expect(r.formes.length).toBeGreaterThan(0);
      expect(r.horsPortee).toBe(false);
      for (const f of r.formes) verifier(f, l);
    }
  });

  it("dit quand un service ne peut pas atteindre toutes les maisons", () => {
    // un puits porte à 20 pas en terre : pas jusqu'au bout de 40 maisons
    const r = chercherFormes([{ defId: "g3087", count: 40 }, { defId: "g71264", count: 1 }], lookup, { routes: "terre", essais: 6 });
    expect(r.horsPortee).toBe(true);
  });
});

describe("chaineDe", () => {
  it("pain, deux boulangeries : deux fermes et un moulin", () => {
    expect(chaineDe("2137", 2, "Roman", lookup)).toEqual({
      lignes: [{ defId: "g2693", count: 2 }, { defId: "g3075", count: 1 }, { defId: "g3174", count: 2 }], ailleurs: [],
    });
  });
});
