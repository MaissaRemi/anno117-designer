import { describe, expect, it } from "vitest";
import raw from "../data/catalog.generated.json";
import { avecRecherche } from "../economy/recherche";
import { makeLookup } from "../engine/rules";
import type { BuildingDef, PlacedBuilding } from "../model/types";
import { effetsVoisins } from "./effetsVoisins";

const lookup = makeLookup(raw as unknown as BuildingDef[]);
const bat = (uid: string, defId: string, x: number, y = 0): PlacedBuilding => ({ uid, defId, x, y, rotation: 0, locked: false });
const MAISON = "g3142", BOULANGERIE = "g3174", FILAGE = "g3187", VIGILES = "g30754", PECHEUR = "g2955";

describe("effets des bâtiments voisins sur les maisons", () => {
  it("portée à vol d'oiseau, cumul des boulangeries, jamais celui des ateliers de filage", () => {
    const maisons = [bat("pres", MAISON, 10), bat("loin", MAISON, 60)];
    const e = effetsVoisins(maisons, [bat("a", BOULANGERIE, 0), bat("b", BOULANGERIE, 0, 6), bat("c", FILAGE, 0, 12), bat("d", FILAGE, 5, 12)], lookup);
    expect(e.get("pres")).toEqual({ Money: 2 * 2 + 1, FireSafety: -4 });
    expect(e.has("loin")).toBe(false);
  });

  it("la recherche ajoute ses bonus ; un effet le long de la rue n'est pas compté ici", () => {
    const maisons = [bat("m", MAISON, 10)], sources = [bat("p", PECHEUR, 0), bat("v", VIGILES, 0, 8)];
    expect(effetsVoisins(maisons, sources, lookup).size).toBe(0);
    // Marchés aux poissons, Mesures de précaution (rue), Les Vigiles de Vulcain (rayon)
    expect(avecRecherche(["37861", "31675", "145377"], () => effetsVoisins(maisons, sources, lookup)).get("m")).toEqual({ Money: 3, FireSafety: 1 });
  });
});
