import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import { makeGrid } from "../model/factories";
import type { BuildingDef, GridShape, PlacedBuilding } from "../model/types";
import { makeLookup } from "../engine/rules";
import { blockMountains, consommateursASec, DEBORD_AQUEDUC, planWater, WATER_CAPACITY } from "./waterPlan";

const catalog = rawCatalog as unknown as BuildingDef[];
const lookup = makeLookup(catalog);

const BAINS = "g3620"; // 12x21, conso 25
const FORUM = "g3617"; // 18x12, conso 15
const CITERNE = "g19753"; // 4x4, raccordement requis

/** Une rue horizontale, contre laquelle les bâtiments d'un essai se posent. */
const rue = (y: number, x0: number, x1: number) => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, y }));
const pb = (defId: string, x: number, y: number): PlacedBuilding =>
  ({ uid: `t-${defId}-${x}-${y}`, defId, x, y, rotation: 0, locked: false });

function gridWithMountain(w = 140, h = 140, slots = [{ type: "mountain", x: 20, y: 20 }]): GridShape {
  const g = makeGrid(w, h);
  return { ...g, slots };
}

describe("raccordement par un côté", () => {
  it("une conduite qui ne touche la citerne que par un coin ne la relie pas", () => {
    const grid = gridWithMountain(), roads = rue(60, 40, 120);
    const buildings = [pb(BAINS, 60, 40), pb(CITERNE, 64, 61)];
    const { w, h } = lookup(CITERNE)!.size;
    const avec = (x: number, y: number) => consommateursASec({ grid, buildings, roads, aqueducts: [{ x, y }] }, lookup).length;
    expect(avec(64 + w, 61 + h - 1)).toBe(0); // contre le côté droit
    expect(avec(64 + w, 61 + h)).toBe(1); // contre le coin
    // et le moteur ne trace que des contacts par un côté
    const r = planWater(grid, buildings, roads, lookup);
    expect(consommateursASec({ grid, buildings: [...buildings, ...r.sources], roads, aqueducts: r.aqueducts }, lookup)).toEqual([]);
  });
});

describe("planWater", () => {
  it("pose une source, relie les citernes, et sert Bains et Forum par la rue", () => {
    const grid = gridWithMountain();
    // rue y = 60 : Bains (11 × 20) et Forum (17 × 12) au-dessus, citernes au-dessous
    const buildings = [pb(BAINS, 60, 40), pb(FORUM, 80, 48), pb(CITERNE, 64, 61), pb(CITERNE, 100, 61)];
    const roads = rue(60, 40, 120);
    const r = planWater(grid, buildings, roads, lookup);
    expect(r.sources.length).toBe(1);
    expect(r.used).toBe(25 + 15 + 10 + 10); // citernes = 10u chacune (WaterConsumption template)
    for (const c of r.consumers) expect(c.connected).toBe(true);
    expect(r.citernes).toEqual([]);
    expect(r.gaps).toEqual([]);
    expect(consommateursASec({ grid, buildings: [...buildings, ...r.sources], roads, aqueducts: r.aqueducts }, lookup)).toEqual([]);
  });

  it("sans citerne à portée de rue, en ajoute une ; sans rue, le consommateur reste sec", () => {
    const grid = gridWithMountain();
    const roads = rue(60, 40, 130);
    // la citerne est à 60 cases de rue des Bains : hors de portée en terre (36), à portée en pavée (54)
    const buildings = [pb(BAINS, 50, 40), pb(CITERNE, 109, 61)];
    const terre = planWater(grid, buildings, roads, lookup);
    expect(terre.citernes.length).toBe(1);
    expect(terre.consumers.every((c) => c.connected)).toBe(true);
    const plan = { grid, buildings: [...buildings, ...terre.sources, ...terre.citernes], roads, aqueducts: terre.aqueducts };
    expect(consommateursASec(plan, lookup)).toEqual([]);
    expect(consommateursASec({ ...plan, buildings: plan.buildings.filter((b) => b !== terre.citernes[0]) }, lookup).length).toBe(1);
    const pavee = planWater(grid, buildings, roads, lookup, null, undefined, "volume", false, "pavee");
    expect(pavee.citernes).toEqual([]);
    expect(pavee.consumers.every((c) => c.connected)).toBe(true);
    expect(planWater(grid, [pb(BAINS, 50, 40)], [], lookup).consumers[0].connected).toBe(false);
  });

  it("conduites jamais sur un bâtiment ni hors-terre", () => {
    const grid = gridWithMountain();
    const buildings = [pb(BAINS, 60, 60), pb(CITERNE, 100, 100)];
    const r = planWater(grid, buildings, [], lookup);
    const all = [...buildings, ...r.sources];
    const occ = new Set<string>();
    for (const b of all) {
      const d = lookup(b.defId)!;
      const w = b.rotation === 90 ? d.size.h : d.size.w, h = b.rotation === 90 ? d.size.w : d.size.h;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) occ.add(`${b.x + i},${b.y + j}`);
    }
    for (const a of r.aqueducts) {
      expect(occ.has(`${a.x},${a.y}`)).toBe(false);
    }
  });

  it("sans slot montagne : gap explicite, rien de posé", () => {
    const grid = makeGrid(100, 100);
    const r = planWater(grid, [pb(BAINS, 40, 40)], [], lookup);
    expect(r.sources.length).toBe(0);
    expect(r.consumers[0].connected).toBe(false);
    expect(r.gaps.length).toBeGreaterThan(0);
  });

  it("budget : 5 Bains (125 u) dépassent une source → 2e source activée", () => {
    const grid = gridWithMountain(200, 200, [
      { type: "mountain", x: 20, y: 20 },
      { type: "mountain", x: 60, y: 140 },
    ]);
    const buildings = [0, 1, 2, 3, 4].map((i) => pb(BAINS, 50 + 12 * i, 40));
    const r = planWater(grid, buildings, rue(60, 45, 120), lookup);
    expect(r.used).toBe(125 + 10 * r.citernes.length);
    expect(r.sources.length).toBe(2);
    expect(r.citernes.length).toBeGreaterThanOrEqual(2); // chacune sur sa source
    for (const c of r.consumers) expect(c.connected).toBe(true);
  });

  it("blockMountains : réserve l'emprise de l'emplacement et sa façade, pas la prairie autour", () => {
    const grid = gridWithMountain(60, 60, [{ type: "mountain", x: 30, y: 30 }]);
    const blocked = blockMountains(grid);
    // terrain plat : pose couchée 8 × 3 centrée (x 26..33, y 29..31), façade au-dessus (y 28)
    expect(blocked.usable[30 * 60 + 30]).toBe(false);
    expect(blocked.usable[29 * 60 + 26]).toBe(false);
    expect(blocked.usable[28 * 60 + 30]).toBe(false);
    expect(blocked.voies?.[28 * 60 + 30]).toBe(true); // la façade reste à la route
    expect(blocked.usable[30 * 60 + 34]).toBe(true); // à côté de l'emprise
    expect(blocked.usable[30 * 60 + 36]).toBe(true); // l'ancien carré de 13 × 13 n'est plus bloqué
    expect(grid.usable[30 * 60 + 30]).toBe(true); // l'original intact
  });

  it("capacité exportée cohérente", () => {
    expect(WATER_CAPACITY).toBe(100);
  });

  it("hauteurs : l'eau ne monte pas — une crête plus haute que la source bloque la conduite", () => {
    const W = 100;
    const grid = gridWithMountain(W, W, [{ type: "mountain", x: 15, y: 50 }]);
    // source en plaine (q=10 partout), crête verticale q=50 en x=50..53, Citerne derrière
    const heights = new Int8Array(W * W).fill(10);
    for (let y = 0; y < W; y++) for (let x = 50; x <= 53; x++) heights[y * W + x] = 50;
    const blocked = planWater(grid, [pb(CITERNE, 70, 40)], [], lookup, heights);
    expect(blocked.consumers[0].connected).toBe(false);
    // même config SANS hauteurs : passe
    const flat = planWater(grid, [pb(CITERNE, 70, 40)], [], lookup, null);
    expect(flat.consumers[0].connected).toBe(true);
    // source HAUTE (q=60 autour du slot) : la crête (50) devient franchissable
    const high = new Int8Array(heights);
    for (let y = 40; y < 60; y++) for (let x = 5; x < 25; x++) high[y * W + x] = 60;
    const ok = planWater(grid, [pb(CITERNE, 70, 40)], [], lookup, high);
    expect(ok.consumers[0].connected).toBe(true);
  });

  it("B1 — pente PAR SOURCE : une source basse ne tire pas l'eau au-dessus de sa tête, même si une source haute existe ailleurs", () => {
    const W = 200;
    // 2 slots : bas (20,100) en plaine, haut (180,20) sur relief
    const grid = gridWithMountain(W, W, [
      { type: "mountain", x: 20, y: 100 },
      { type: "mountain", x: 180, y: 20 },
    ]);
    const base = new Int8Array(W * W).fill(5); // plaine q=5 (tête source basse)
    for (let y = 0; y < 70; y++) for (let x = 155; x < W; x++) base[y * W + x] = 60; // relief q=60 (source haute + Citerne A)
    const bump = new Int8Array(base);
    for (let y = 0; y < W; y++) for (let x = 30; x <= 34; x++) bump[y * W + x] = 20; // crête q=20 entre source basse et Citerne B
    // A près du relief (→ source haute), B près de la plaine derrière la crête (→ source basse)
    const A = pb(CITERNE, 178, 35), B = pb(CITERNE, 40, 100);

    const r = planWater(grid, [A, B], [], lookup, bump);
    expect(r.sources.length).toBe(1); // la source basse, ouverte pour B sans le servir, rend son emplacement
    const byUid = Object.fromEntries(r.consumers.map((c) => [c.uid, c.connected]));
    expect(byUid[A.uid]).toBe(true); // A : tout en q=60, raccordé
    expect(byUid[B.uid]).toBe(false); // B : la source basse (q=5) ne franchit pas la crête q=20
    expect(r.gaps.some((g) => /non raccord/i.test(g))).toBe(true);

    // contrôle : SANS la crête, B se raccorde (la pente est bien la cause, pas la distance)
    const r2 = planWater(grid, [A, B], [], lookup, base);
    const byUid2 = Object.fromEntries(r2.consumers.map((c) => [c.uid, c.connected]));
    expect(byUid2[B.uid]).toBe(true);
  });

  it("Colisée (50u) + Bains + Forum = 90u, et la citerne 10 : plein, sur une seule source", () => {
    const grid = gridWithMountain(160, 160, [
      { type: "mountain", x: 20, y: 20 },
      { type: "mountain", x: 140, y: 140 },
    ]);
    // rue y = 80 : Colisée, Bains et Forum au-dessus, citerne au-dessous
    const buildings = [
      pb("g3621", 40, 54), // Colisée 30×26, 50u Mandatory
      pb(BAINS, 72, 60), pb(FORUM, 85, 68), pb(CITERNE, 70, 81),
    ];
    const r = planWater(grid, buildings, rue(80, 35, 110), lookup);
    expect(r.used).toBe(50 + 25 + 15 + 10 + 10 * r.citernes.length);
    for (const c of r.consumers) expect(c.connected).toBe(true);
    expect(r.sources.length).toBe(1);
  });

  it("no-merge : 2 réseaux ne partagent jamais une case (pas de cumul d'eau)", () => {
    // 2 sources et 16 citernes entremêlées (160u total > 100/source) → les 2 réseaux
    // doivent rester physiquement disjoints
    const grid = gridWithMountain(200, 200, [
      { type: "mountain", x: 30, y: 100 },
      { type: "mountain", x: 170, y: 100 },
    ]);
    const buildings = Array.from({ length: 16 }, (_, i) => pb(CITERNE, 60 + 25 * (i % 4), 50 + 30 * (i >> 2)));
    const r = planWater(grid, buildings, [], lookup);
    expect(r.sources.length).toBe(2);
    // best-effort : ≥ 13 citernes raccordées (les conduites d'un réseau sont des
    // obstacles pour l'autre — conséquence directe du no-merge)
    expect(r.used).toBeGreaterThanOrEqual(130);
    // chaque case de conduite appartient à UN réseau : reconstituer les réseaux par
    // flood-fill 4-adj des tuiles (+sources) → chaque composante touche 1 SEULE source
    const tiles = new Set(r.aqueducts.map((a) => `${a.x},${a.y}`));
    const srcCells = r.sources.map((s) => {
      const d = lookup(s.defId)!;
      const w = s.rotation === 90 ? d.size.h : d.size.w, h = s.rotation === 90 ? d.size.w : d.size.h;
      const set = new Set<string>();
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set.add(`${s.x + i},${s.y + j}`);
      return set;
    });
    const seen = new Set<string>();
    for (const start of tiles) {
      if (seen.has(start)) continue;
      // flood-fill d'une composante de conduites
      const comp: string[] = [start];
      seen.add(start);
      for (let i = 0; i < comp.length; i++) {
        const [x, y] = comp[i].split(",").map(Number);
        for (const k of [`${x - 1},${y}`, `${x + 1},${y}`, `${x},${y - 1}`, `${x},${y + 1}`]) {
          if (tiles.has(k) && !seen.has(k)) { seen.add(k); comp.push(k); }
        }
      }
      // sources adjacentes à cette composante
      let touched = 0;
      for (const si of srcCells) {
        const adj = comp.some((c) => {
          const [x, y] = c.split(",").map(Number);
          return si.has(`${x - 1},${y}`) || si.has(`${x + 1},${y}`) || si.has(`${x},${y - 1}`) || si.has(`${x},${y + 1}`);
        });
        if (adj) touched++;
      }
      expect(touched).toBeLessThanOrEqual(1); // jamais 2 sources sur la même composante
    }
  });

  it("routes : croisement en ligne droite uniquement, jamais le long, terminus hors route", () => {
    // emplacement hors des routes : une source ne se pose jamais sur une route
    const grid = gridWithMountain(140, 140, [{ type: "mountain", x: 20, y: 40 }]);
    // mur de routes vertical x=60 séparant source (gauche) et Citerne (droite),
    // + route horizontale y=70 : la conduite DOIT croiser au moins le mur x=60
    const roads: { x: number; y: number }[] = [];
    for (let y = 0; y < 140; y++) roads.push({ x: 60, y });
    for (let x = 0; x < 140; x++) if (x !== 60) roads.push({ x, y: 70 });
    const buildings = [pb(CITERNE, 90, 60)];
    const r = planWater(grid, buildings, roads, lookup);
    expect(r.consumers[0].connected).toBe(true);
    const roadSet = new Set(roads.map((t) => `${t.x},${t.y}`));
    const aq = new Set(r.aqueducts.map((a) => `${a.x},${a.y}`));
    for (const a of r.aqueducts) {
      if (!roadSet.has(`${a.x},${a.y}`)) continue;
      // case partagée avec une route = croisement STRICT : les deux voisins opposés
      // (gauche/droite OU haut/bas) sont aussi des conduites — jamais un terminus/virage
      const horiz = aq.has(`${a.x - 1},${a.y}`) && aq.has(`${a.x + 1},${a.y}`);
      const vert = aq.has(`${a.x},${a.y - 1}`) && aq.has(`${a.x},${a.y + 1}`);
      expect(horiz || vert).toBe(true);
    }
  });

  // Une falaise (relief, hors terre constructible) coupe l'île en deux bandes : la source au
  // nord, la Citerne au sud. Le jeu laisse l'aqueduc déborder de la grille constructible
  // (`AllowedCliffDistance` = 5) : une falaise étroite se franchit, une large non.
  const falaise = (largeur: number): GridShape => {
    const g = gridWithMountain(120, 120, [{ type: "mountain", x: 60, y: 15 }]);
    const usable = g.usable.slice(), relief = new Array<boolean>(120 * 120).fill(false);
    for (let y = 50; y < 50 + largeur; y++) for (let x = 0; x < 120; x++) {
      usable[y * 120 + x] = false; relief[y * 120 + x] = true;
    }
    return { ...g, usable, relief };
  };
  it("l'aqueduc franchit une falaise étroite, pas une large", () => {
    const etroite = planWater(falaise(2 * DEBORD_AQUEDUC), [pb(CITERNE, 58, 75)], [], lookup);
    expect(etroite.consumers[0].connected).toBe(true);
    const large = planWater(falaise(2 * DEBORD_AQUEDUC + 3), [pb(CITERNE, 58, 75)], [], lookup);
    expect(large.consumers[0].connected).toBe(false);
  });

  it("un consommateur emmuré est DÉPLACÉ contre une route où il se raccorde, s'il est permis", () => {
    // une Citerne entourée de bâtiments sur ses quatre côtés : aucune conduite n'y entre
    const grid = gridWithMountain(120, 120, [{ type: "mountain", x: 20, y: 20 }]);
    const c = pb(CITERNE, 60, 60);
    const d = lookup(CITERNE)!;
    const murs = [
      pb(BAINS, 60 - 12, 50), pb(BAINS, 60 + d.size.w, 50),
      pb(FORUM, 50, 60 - 12), pb(FORUM, 50, 60 + d.size.h),
    ];
    const route = Array.from({ length: 40 }, (_, i) => ({ x: 40 + i, y: 80 }));
    const fige = planWater(grid, [c, ...murs], route, lookup);
    const reste = fige.consumers.find((k) => k.uid === c.uid)!;
    expect(reste.connected).toBe(false); // emmurée là où elle est
    const r = planWater(grid, [c, ...murs], route, lookup, undefined, undefined, "volume", true);
    expect(r.consumers.find((k) => k.uid === c.uid)!.connected).toBe(true);
    const m = r.moved?.find((k) => k.uid === c.uid);
    expect(m).toBeDefined();
    expect(Math.abs(m!.x - 60) + Math.abs(m!.y - 60)).toBeLessThanOrEqual(48);
  });
});

describe("planWater et les routes diagonales", () => {
  // Une route en biais d'un bord à l'autre, en losanges (k, 140 − k) : chaque case de la
  // diagonale x + y = 139 en est à moitié couverte. Le jeu permet de croiser (Q3), mais la forme
  // du franchissement n'est pas connue : règle prudente, une conduite n'entre pas sous un losange.
  const enBiais = Array.from({ length: 141 }, (_, k) => ({ x: k, y: 140 - k, losange: true as const }));

  it("une conduite ne franchit pas une route diagonale", () => {
    const grid = gridWithMountain();
    const citerne = [pb(CITERNE, 45, 100)]; // de l'autre côté de la diagonale x + y = 139
    expect(planWater(grid, citerne, [], lookup).consumers[0].connected).toBe(true);
    const r = planWater(grid, citerne, enBiais, lookup);
    expect(r.consumers[0].connected).toBe(false);
    for (const a of r.aqueducts) expect(a.x + a.y).not.toBe(139);
  });

  it("une route droite, elle, se franchit à angle droit", () => {
    const grid = gridWithMountain();
    const droite = Array.from({ length: 140 }, (_, x) => ({ x, y: 70 }));
    expect(planWater(grid, [pb(CITERNE, 45, 100)], droite, lookup).consumers[0].connected).toBe(true);
  });
});
