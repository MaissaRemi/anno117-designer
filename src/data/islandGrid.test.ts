import { describe, expect, it } from "vitest";
import { buildIslandGrid, casesCoupees } from "./islandGrid";
import { islandById, islands } from "./islands";

describe("buildIslandGrid", () => {
  it("produit une grille ½-tuile (cellsPerTile=2) aux dims 2× de l'île", () => {
    const anyId = islands[0].id;
    const isl = islandById(anyId)!;
    const g = buildIslandGrid(anyId)!;
    expect(g.cellsPerTile).toBe(2);
    expect(g.w).toBe(isl.size.w * 2);
    expect(g.h).toBe(isl.size.h * 2);
    expect(g.islandId).toBe(anyId);
    expect(g.usable.length).toBe(g.w * g.h);
  });
  it("île inconnue → undefined", () => {
    expect(buildIslandGrid("nope")).toBeUndefined();
  });
});

it("un coin de côte est coupé en deux par le jeu : ni un bord droit, ni une pointe, ni un quai", () => {
  const lire = (l: string[], c: string) => l.join("").split("").map((x) => x === c);
  const carte = ["....", ".##.", ".##~", ".##."];
  const c = casesCoupees(lire(carte, "#"), lire(carte, "~"), 4, 4);
  expect(c.map((v, i) => (v ? `${i % 4},${(i / 4) | 0}` : "")).filter(Boolean)).toEqual(["1,1", "2,1", "1,3", "2,3"]);
});
