import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef } from "../model/types";
import { economy } from "./economy";
import { acquisDe, avecRecherche, catalogueDePartie, normaliserRecherche, TECHNOLOGIES } from "./recherche";

const catalog = rawCatalog as unknown as BuildingDef[];
const TOUT = TECHNOLOGIES.map((t) => t.guid);
const RESERVOIRS = "38702", GESTION_EAU = "37896", ECONOMIE_EAU = "153965", CANAUX = "26909", FINANCEMENT = "37916", PORTITORES = "37902", VULCAIN = "145377", PRECAUTION = "31675";
const parNom = (n: string, region = "Roman") => catalog.find((d) => d.name === n && d.region === region)!;

describe("l'arbre de recherche", () => {
  it("frontière : GUID inconnus et doublons écartés", () => {
    expect(normaliserRecherche([CANAUX, CANAUX, "0", 26909])).toEqual([CANAUX]);
    expect(normaliserRecherche("x")).toEqual([]);
  });

  it("sans recherche, rien ne change", () => {
    expect(catalogueDePartie(catalog, [])).toBe(catalog);
    const avant = economy.buildingUpkeep;
    avecRecherche([], () => expect(economy.buildingUpkeep).toBe(avant));
    expect(acquisDe([])).toEqual({ productivite: {}, fertilite: {}, irrigation: {}, combustible: {} });
  });

  it("portées, eau des sources, eau des fermes", () => {
    const vigiles = parNom("Vigiles"), source = parNom("Source d'aqueduc");
    const c = new Map(catalogueDePartie(catalog, [FINANCEMENT, RESERVOIRS]).map((d) => [d.id, d]));
    expect(c.get(vigiles.id)!.streetRange).toBeCloseTo(vigiles.streetRange! * 1.2);
    expect(c.get(source.id)!.eauFournie).toBe(150);
    const cereales = parNom("Ferme de céréales").id;
    expect(acquisDe([CANAUX]).irrigation[cereales]).toEqual({ conso: 5, gain: 50 });
    expect(acquisDe([CANAUX, GESTION_EAU, ECONOMIE_EAU]).irrigation[cereales].conso).toBeCloseTo(3); // −20 % et −20 %, additionnés
    expect(acquisDe([ECONOMIE_EAU]).productivite[cereales]).toBe(10);
  });

  it("les tables du moteur reviennent à leur état, même après une erreur", () => {
    const { buildingUpkeep, buildingWorkforce, buildingEffects } = economy;
    const entrepot = parNom("Entrepôt").id, vigiles = parNom("Vigiles").id;
    avecRecherche([PORTITORES, VULCAIN, PRECAUTION], () => {
      expect(economy.buildingUpkeep[entrepot]).toBeCloseTo(buildingUpkeep[entrepot] * 0.9);
      // « Mesures de précaution » renforce l'effet à portée de rue ; celui de Vulcain, en rayon, reste à part
      expect(economy.buildingEffects[vigiles].attrs.FireSafety).toBe(buildingEffects[vigiles].attrs.FireSafety + 1);
      expect(economy.buildingEffects[vigiles].plus).toEqual([{ scope: "radius", range: 26, attrs: { FireSafety: 1 }, stackable: false }]);
    });
    expect(() => avecRecherche(TOUT, () => { throw new Error("x"); })).toThrow("x");
    expect(economy.buildingUpkeep).toBe(buildingUpkeep);
    expect(economy.buildingWorkforce).toBe(buildingWorkforce);
    expect(economy.buildingEffects).toBe(buildingEffects);
  });
});
