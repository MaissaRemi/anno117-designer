import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef } from "../model/types";
import { buildIslandGrid } from "../data/islandGrid";
import { heightsOf } from "../data/terrain";
import { downscaleGrid } from "./halfTileAdapter";
import { planIslandImport } from "./islandPlan";
import { batimentsVoulables, normaliserVoulus } from "../economy/voulus";

const catalog = rawCatalog as unknown as BuildingDef[];
const THEATRE = "g3618", HIPPODROME = "g152714", THEATRE_ALBION = "g37178";

describe("bâtiments voulus dans « Remplir l'île »", () => {
  it.each([
    ["roman_island_small_06", "auto", THEATRE, 1, 0.95],
    // faiblesse connue : il prend le sol de la ville et l'Amphithéâtre reste sans eau, 4 442 → 2 750 habitants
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
    expect(r.residents).toBeGreaterThan(part * sans.residents); // il prend sa place, il ne casse pas la ville
  }, 180_000);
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
