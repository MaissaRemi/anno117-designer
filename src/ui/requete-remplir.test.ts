import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef, Layout } from "../model/types";
import { buildIslandGrid } from "../data/islandGrid";
import { reglagesPartieParDefaut } from "../monde/configuration";
import { requeteRemplir, type ChoixRemplir } from "./requete-remplir";

const catalog = rawCatalog as unknown as BuildingDef[];
const grid = buildIslandGrid("roman_island_small_06")!;
const layout = (locked: boolean): Layout => {
  const c = grid.usable.findIndex((u, k) => u && grid.usable[k + 1]);
  return { grid, roads: [], fields: [], buildings: [{ uid: "a", defId: "g71264", x: c % grid.w, y: Math.floor(c / grid.w), rotation: 0, locked }] };
};
const CHOIX: ChoixRemplir = {
  tierGuid: "1498", needMode: "auto", floor: 80, exploitSlots: false, roadType: "pavee", localProduction: false, partProduite: "moteur", biens: [], autoTier: false,
  essayerDiagonale: false, strictBilan: false, tolerance: 1, prixBilan: 20, dieu: "", devotion: "foi", voulus: [], wishes: [], slotWish: {},
};
const requete = (c: Partial<ChoixRemplir> = {}, locked = false) => requeteRemplir(layout(locked), catalog, reglagesPartieParDefaut(), { ...CHOIX, ...c });

describe("requête de « Remplir l'île »", () => {
  it("réglages de la partie, pourcentages en fractions, rien de superflu", () => {
    const r = requete();
    expect(r).toMatchObject({ coverageFloor: 0.8, needMode: "auto", objectif: "habitants", viability: "indicatif", prixDuBilan: 0.2, devotionSelonFoi: true, consommation: 1.5, facteurEntretien: 1.22 });
    for (const k of ["tolerance", "dieu", "voulus", "wanted", "devotion", "essayerDiagonale"]) expect(r).not.toHaveProperty(k);
  });
  it("« maisons » est un objectif, pas un jeu de services", () => {
    expect(requete({ needMode: "maisons" })).toMatchObject({ needMode: "auto", objectif: "maisons" });
    expect(requete({ needMode: "all" })).toMatchObject({ needMode: "all", objectif: "habitants" });
  });
  it("ce que l'île produit : au choix du moteur, tout, ou une liste", () => {
    const r = (c: Partial<ChoixRemplir>) => requete({ localProduction: true, biens: ["2178"], ...c }).biensProduits;
    expect([r({}), r({ partProduite: "tous" }), r({ partProduite: "choisis" })]).toEqual([undefined, "tous", ["2178"]]);
    expect(r({ partProduite: "tous", localProduction: false })).toBeUndefined();
  });
  it("bilan strict : la tolérance remplace le prix", () => {
    const r = requete({ strictBilan: true });
    expect(r).toMatchObject({ viability: "strict", tolerance: 1 });
    expect(r).not.toHaveProperty("prixDuBilan");
  });
  it("seul un bâtiment verrouillé retire de la terre", () => {
    const terre = (locked: boolean) => requete({}, locked).grid.usable.filter(Boolean).length;
    expect(terre(true)).toBeLessThan(terre(false));
  });
});
