import { describe, expect, it } from "vitest";
import { residentialChain } from "../economy/economy";
import type { IleCalculee, ResultatMonde } from "./calcul";
import { nouvelleConfiguration, nouvelleIle, palierParDefaut } from "./configuration";
import { ARGENT, ARGENT_DE_DEPART, etapesDuMonde } from "./etapes";

const SARDINES = "2088", PAIN = "2137", BLE = "2069";
const chaine = residentialChain(palierParDefaut("Roman"));
/** Un bien que le premier palier ne réclame pas. */
const TARDIF = chaine[chaine.length - 1].goods.find((x) => !chaine[0].goods.some((y) => y.good === x.good))!.good as string;
const etapeDe = (good: string) => chaine.findIndex((t) => t.goods.some((x) => x.good === good));

function monde(iles: Partial<IleCalculee>[], flux: ResultatMonde["flux"] = [], deficits: ResultatMonde["deficits"] = []) {
  const c = nouvelleConfiguration("Etapes");
  c.iles = iles.map((i) => ({ ...nouvelleIle("roman_island_large_03"), cle: i.cle!, role: i.role === "principale" ? "principale" as const : "production" as const }));
  const r = {
    calculeLe: "", flux, deficits, avertissements: [], bilan: { habitants: 0, argent: 0, maisons: 0, surplus: [] },
    iles: iles.map((i) => ({ habitants: 0, maisons: 0, produit: [], consomme: [], affecte: [], manques: [], avertissements: [], ...i })),
  } as unknown as ResultatMonde;
  return etapesDuMonde(c, r);
}
const b = (good: string, parMinute = 1) => ({ good, parMinute });

describe("ordre de construction", () => {
  it("argent de départ lu dans le jeu, du plus généreux au plus dur", () => expect(ARGENT_DE_DEPART).toEqual([30000, 20000, 15000]));

  it("une étape par palier, chaque bien au premier palier qui le réclame", () => {
    const e = monde([
      { cle: "ville", role: "principale", consomme: [b(SARDINES), b(TARDIF)] },
      { cle: "p", role: "production", produit: [b(SARDINES), b(TARDIF)] },
    ], [], [{ good: TARDIF, parMinute: 1, raison: "" }]);
    expect(e.map((x) => x.paliers[0])).toEqual(chaine.map((t) => t.name));
    expect(etapeDe(TARDIF)).toBeGreaterThan(0);
    expect(e[0].iles).toEqual([{ cle: "p", biens: [b(SARDINES)] }]);
    expect(e[etapeDe(TARDIF)].iles).toEqual([{ cle: "p", biens: [b(TARDIF)] }]);
    expect(e[etapeDe(TARDIF)].manquants).toEqual([b(TARDIF)]);
  });

  it("coût : la maison se paie palier par palier, l'atelier à l'étape de son bien, champs compris", () => {
    const maison = (k: number) => ({ uid: `m${k}`, defId: chaine[k].residenceId!, x: 0, y: 0, rotation: 0 as const, locked: false });
    const plan = (buildings: ReturnType<typeof maison>[], roads: { x: number; y: number }[] = []) =>
      ({ buildings, roads, fields: [], aqueducts: [], roadType: "terre" }) as unknown as IleCalculee["plan"];
    const e = monde([
      { cle: "ville", role: "principale", consomme: [b(PAIN)], plan: plan([maison(3)], [{ x: 1, y: 1 }]) },
      { cle: "ferme", role: "production", produit: [b(PAIN), b(BLE)], plan: plan([{ ...maison(0), defId: "g2693" }]) },
    ]);
    const k = etapeDe(PAIN);
    // coûts du jeu : ferme de céréales 3 planches, 1 tuile et 140 cases de champ à 3 deniers ; route de terre 5 deniers
    expect(e[k].cout[ARGENT]).toBe((k === 0 ? 5 : 0) + 420);
    expect(e[0].cout[ARGENT]).toBeGreaterThanOrEqual(5);
    const total = (g: string) => e.reduce((s, x) => s + (x.cout[g] ?? 0), 0);
    // une maison de Patriciens : 1 + 1 + 1 + 1 planches, 2 tuiles, 1 béton, 1 marbre
    expect([total("2174"), total("2176"), total("2178"), total("2179")]).toEqual([4 + 3, 2 + 1, 1, 1]);
    // une route pavée se trace en terre, puis se pave quand la ville emploie du béton
    const pavee = { ...plan([], [{ x: 1, y: 1 }])!, roadType: "pavee" as const };
    const p = monde([{ cle: "ville", role: "principale", consomme: [b(PAIN)], plan: pavee }]);
    expect(p[0].cout).toEqual({ [ARGENT]: 5 });
    expect(p.slice(1).filter((x) => x.cout["2178"]).map((x) => x.cout)).toEqual([{ [ARGENT]: 40, "2178": 1 }]);
    // la demande suit le palier ouvert : la même maison consomme plus de biens à la fin
    expect(e[3].demande.length).toBeGreaterThan(e[0].demande.length);
  });

  it("la matière suit le bien fini, et son île passe avant", () => {
    const e = monde([
      { cle: "ville", role: "principale", consomme: [b(PAIN)] },
      { cle: "boulanger", role: "production", produit: [b(PAIN, 9)], consomme: [b(BLE)] },
      { cle: "ferme", role: "production", produit: [b(BLE)] },
    ], [{ de: "ferme", vers: "boulanger", good: BLE, parMinute: 1 }]);
    expect(e[etapeDe(PAIN)].iles.map((x) => x.cle)).toEqual(["ferme", "boulanger"]);
  });

  it("deux îles qui se servent l'une l'autre ne bloquent pas, et sans ville il n'y a pas d'ordre", () => {
    const e = monde([
      { cle: "ville", role: "principale", consomme: [b(PAIN), b(SARDINES)] },
      { cle: "x", role: "production", produit: [b(SARDINES, 5)], consomme: [b(SARDINES)] },
      { cle: "y", role: "production", produit: [b(SARDINES)], consomme: [b(SARDINES)] },
    ], [{ de: "x", vers: "y", good: SARDINES, parMinute: 1 }, { de: "y", vers: "x", good: SARDINES, parMinute: 1 }]);
    expect(e[0].iles.map((x) => x.cle)).toEqual(["x", "y"]);
    expect(monde([{ cle: "y", role: "production", produit: [b(SARDINES)] }])).toEqual([]);
  });
});
