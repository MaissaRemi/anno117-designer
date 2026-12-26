import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef } from "../model/types";
import { buildIslandGrid } from "../data/islandGrid";
import { heightsOf } from "../data/terrain";
import { downscaleGrid } from "./halfTileAdapter";
import { planIslandImport } from "./islandPlan";
import { batimentsVoulables, normaliserVoulus } from "../economy/voulus";

const catalog = rawCatalog as unknown as BuildingDef[];
const THEATRE = "g3618", HIPPODROME = "g152714", AMPHITHEATRE = "g3621", THEATRE_ALBION = "g37178";

describe("bâtiments voulus dans « Remplir l'île »", () => {
  it.each([
    ["roman_island_small_06", "auto", THEATRE, 1, 0.95],
    // l'île ne peut pas porter l'Hippodrome ET l'Amphithéâtre (test de géométrie plus bas) : 4 442 → 2 750 habitants
    ["roman_island_small_06", "all", HIPPODROME, 1, 0.61],
    ["roman_island_medium_01", "all", HIPPODROME, 1, 0.89], ["roman_island_medium_01", "auto", THEATRE, 2, 0.96],
  ] as const)("%s, services %s : %s × %i", async (ile, needMode, id, copies, part) => {
    const grid = downscaleGrid(buildIslandGrid(ile)!);
    const req = { catalog, grid, tierGuid: "1498", coverageFloor: 0.8, needMode, roadType: "pavee" as const, heights: (await heightsOf(ile)) ?? undefined, recipeCount: 2 };
    const sans = planIslandImport(req);
    const r = planIslandImport({ ...req, voulus: [{ id, copies }] });
    const nb = (p: typeof r) => p.buildings.filter((b) => b.defId === id).length;
    console.log(ile, id, `${nb(sans)} → ${nb(r)}`, `habitants ${sans.residents} → ${r.residents}`, `au palier ${sans.fullyCovered} → ${r.fullyCovered}`, `prestige ${sans.attributes.Prestige} → ${r.attributes.Prestige}`, r.gaps.slice(0, 3).join(" ; "));
    expect(nb(r)).toBe(copies);
    expect(r.gaps.filter((g) => g.includes("voulu"))).toEqual([]);
    // jamais posé n'est pas « sans eau » : le message dit la vraie cause
    if (needMode === "all" && !r.buildings.some((b) => b.defId === AMPHITHEATRE)) {
      expect(r.gaps.join("\n")).toContain("Amphithéâtre : aucune place dans ce plan à côté des bâtiments ajoutés");
    }
    expect(r.residents).toBeGreaterThan(part * sans.residents); // il prend sa place, il ne casse pas la ville
  }, 180_000);
});

describe("Hippodrome et Amphithéâtre sur la même île", () => {
  /** Positions de l'Hippodrome, et celles qui laissent une place à l'Amphithéâtre, sur la carte nue en demi-cases. */
  const positions = (ile: string) => {
    const { w: W, h: H, usable } = buildIslandGrid(ile)!;
    const sat = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      sat[(y + 1) * (W + 1) + x + 1] = Number(usable[y * W + x]) + sat[y * (W + 1) + x + 1] + sat[(y + 1) * (W + 1) + x] - sat[y * (W + 1) + x];
    }
    const places = (id: string) => {
      const { w, h } = catalog.find((d) => d.id === id)!.size, out: { x: number; y: number; w: number; h: number }[] = [];
      for (const [a, b] of [[2 * w, 2 * h], [2 * h, 2 * w]]) for (let y = 0; y + b <= H; y++) for (let x = 0; x + a <= W; x++) {
        const libres = sat[(y + b) * (W + 1) + x + a] - sat[y * (W + 1) + x + a] - sat[(y + b) * (W + 1) + x] + sat[y * (W + 1) + x];
        if (libres === a * b) out.push({ x, y, w: a, h: b });
      }
      return out;
    };
    const hippo = places(HIPPODROME), amphi = places(AMPHITHEATRE);
    // deux emprises sont disjointes si l'une est tout entière d'un côté de l'autre : les extrêmes suffisent
    let droite = Infinity, gauche = -1, bas = Infinity, haut = -1;
    for (const a of amphi) {
      droite = Math.min(droite, a.x + a.w); gauche = Math.max(gauche, a.x);
      bas = Math.min(bas, a.y + a.h); haut = Math.max(haut, a.y);
    }
    return { hippo: hippo.length, ensemble: hippo.filter((q) => droite <= q.x || gauche >= q.x + q.w || bas <= q.y || haut >= q.y + q.h).length };
  };
  it("small_06 porte l'un ou l'autre, jamais les deux ; small_03 porte les deux", () => {
    const petite = positions("roman_island_small_06");
    expect(petite.hippo).toBeGreaterThan(0);
    expect(petite.ensemble).toBe(0);
    expect(positions("roman_island_small_03").ensemble).toBeGreaterThan(0);
  });
});

describe("choix des bâtiments voulus", () => {
  it("par province, sans autel tant qu'aucun dieu n'est choisi", () => {
    const latium = batimentsVoulables(catalog, "Roman").map((d) => d.id);
    expect(latium).toContain(THEATRE);
    expect(latium).toContain(HIPPODROME);
    expect(latium).not.toContain(THEATRE_ALBION);
    expect(batimentsVoulables(catalog, "Celtic").map((d) => d.id)).toContain(THEATRE_ALBION);
    expect(batimentsVoulables(catalog, "Roman").some((d) => d.uniqueType === "Shrine")).toBe(false);
  });
  it("une liste abîmée est nettoyée", () => {
    expect(normaliserVoulus([{ id: THEATRE, copies: 99 }, { id: THEATRE }, { id: "inconnu" }, null, { id: HIPPODROME, copies: "x" }]))
      .toEqual([{ id: THEATRE, copies: 20 }, { id: HIPPODROME }]);
    expect(normaliserVoulus("rien")).toEqual([]);
  });
});
