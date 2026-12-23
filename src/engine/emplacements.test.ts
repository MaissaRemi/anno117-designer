import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef } from "../model/types";
import { buildIslandGrid } from "../data/islandGrid";
import { downscaleGrid } from "../optimizer/halfTileAdapter";
import { posesSurEmplacement } from "../optimizer/emplacements";
import { terrainConvient } from "./rules";

const catalog = rawCatalog as unknown as BuildingDef[];
const def = (f: (d: BuildingDef) => boolean) => catalog.find((d) => d.region === "Roman" && f(d))!;

describe("terrain d'un bâtiment d'emplacement, en demi-cases comme dans l'éditeur", () => {
  const grid = buildIslandGrid("roman_island_medium_01")!, cases = downscaleGrid(grid);
  for (const [type, d] of [
    ["mountain", def((x) => x.template === "AqueductProducerSlot")],
    ["mountain", def((x) => x.slotType === "mountain")],
    ["river", def((x) => x.slotType === "river")],
  ] as const) {
    it(`${d.name} : accepté là où les moteurs le posent, refusé hors de l'emplacement`, () => {
      const slots = cases.slots!.filter((s) => s.type === type);
      expect(slots.length).toBeGreaterThan(0);
      for (const s of slots) {
        const p = posesSurEmplacement(cases, d, s)[0];
        expect(terrainConvient(grid, d, p.x * 2, p.y * 2, p.rot, 2)).toBe(true);
      }
      expect(terrainConvient(grid, d, 0, 0, 0, 2)).toBe(false); // en pleine mer
    });
  }
});
