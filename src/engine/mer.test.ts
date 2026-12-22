import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import { buildIslandGrid } from "../data/islandGrid";
import { capaciteCote } from "../monde/calcul";
import { planifierCommande } from "../commande/planifier";
import type { BuildingDef } from "../model/types";
import { downscaleGrid } from "../optimizer/halfTileAdapter";
import { footprintSize } from "./geometry";
import { avecMer } from "./mer";
import { makeLookup, rootedRoadSet, roadConnected, terrainConvient } from "./rules";

const catalog = rawCatalog as unknown as BuildingDef[];
const lookup = makeLookup(catalog);
const PECHEUR = "g2955";

describe("recherche maritime", () => {
  // terre x < 5, eau constructible partout ailleurs
  const W = 60, H = 12;
  const usable = Array.from({ length: W * H }, (_, c) => c % W < 5);
  const cote = { w: W, h: H, usable, water: usable.map((u) => !u) };
  const large = (g: { w: number; water?: boolean[] }) => Math.max(...g.water!.flatMap((e, c) => (e ? [c % g.w] : [])));

  it("la zone s'arrête à 14 cases du rivage, à 21 avec la première technologie, puis partout", () => {
    expect(large(avecMer(cote, "depart", false)) - 4).toBe(14);
    expect(large(avecMer(cote, "agrandie", false)) - 4).toBe(21);
    expect(large(avecMer(cote, "maximale", false))).toBe(W - 1);
    expect(cote.water.filter(Boolean).length).toBe(W * H - 5 * H); // l'île d'origine n'est pas modifiée
  });

  it("un bâtiment de production côtier ne flotte qu'une fois la technologie acquise ; un comptoir, jamais", () => {
    const d = lookup(PECHEUR)!, k = lookup("g3403")!;
    expect(terrainConvient(cote, d, 10, 2, 0, 1)).toBe(false);
    expect(terrainConvient(avecMer(cote, "depart", true), d, 10, 2, 0, 1)).toBe(true);
    expect(terrainConvient(avecMer(cote, "depart", true), k, 10, 2, 0, 1)).toBe(false);
  });

  it("sur une vraie île : plus de pêcheurs avec la recherche, tous raccordés, dans la zone permise", () => {
    const ile = downscaleGrid(buildIslandGrid("roman_island_small_06")!);
    const poser = (surEau: boolean) => {
      const grid = avecMer(ile, "agrandie", surEau);
      const p = planifierCommande(grid, { region: "Roman", maisons: [], production: [{ defId: PECHEUR, count: 60 }] }, catalog, lookup);
      const pecheurs = p.layout.buildings.filter((b) => b.defId === PECHEUR);
      const racine = rootedRoadSet(p.layout, lookup).set;
      expect(pecheurs.filter((b) => !roadConnected(p.layout, lookup, b, racine))).toEqual([]);
      expect(pecheurs.filter((b) => !terrainConvient(grid, lookup(PECHEUR)!, b.x, b.y, b.rotation, 1))).toEqual([]);
      expect(p.layout.roads.filter((r) => { const c = r.y * grid.w + r.x; return !grid.usable[c] && !(surEau && grid.water![c]) && !grid.rivers?.[c] && !grid.voies?.[c]; })).toEqual([]);
      const flottants = pecheurs.filter((b) => {
        const f = footprintSize(lookup(PECHEUR)!, b.rotation);
        for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) if (grid.usable[(b.y + j) * grid.w + b.x + i]) return false;
        return true;
      }).length;
      console.log(`sur l'eau ${surEau} : ${pecheurs.length} posés dont ${flottants} sans terre, capacité ${capaciteCote(grid, lookup(PECHEUR)!)}, manques ${p.manques.join(" ; ")}`);
      return { n: pecheurs.length, flottants };
    };
    const sans = poser(false), avec = poser(true);
    expect(sans.flottants).toBe(0);
    expect(avec.n).toBeGreaterThan(sans.n);
    expect(avec.flottants).toBeGreaterThan(0);
  }, 300_000);
});
