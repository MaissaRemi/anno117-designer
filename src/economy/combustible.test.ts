import { describe, expect, it } from "vitest";
import { COMBUSTIBLE, combustibleDe, economy, goodName } from "./economy";
import { avecRecherche } from "./recherche";
import { solve } from "./solve";

const BOULANGERIE = "g3174", CHARBONNIERE = "g2880", PAIN = "2137";

describe("charbon des ateliers", () => {
  it("une charge dure 120 s à 100 %, allongée par la productivité et la recherche : relevés de sauvegardes", () => {
    expect(goodName(COMBUSTIBLE)).toBe("Charbon");
    expect(economy.buildingProd[BOULANGERIE].outputs[0].good).toBe(PAIN);
    expect(3 * combustibleDe(BOULANGERIE)).toBeCloseTo(1.5, 5);
    expect(2 * combustibleDe(BOULANGERIE, 1.6)).toBeCloseTo(0.625, 5); // relevé 0,62
    const deux = ["38708", "38706"];
    // 3 ateliers à 100 % et 4 à 140 % : relevé 1,95
    expect(avecRecherche(deux, () => 3 * combustibleDe(BOULANGERIE) + 4 * combustibleDe(BOULANGERIE, 1.4))).toBeCloseTo(1.95, 2);
    expect(combustibleDe(CHARBONNIERE)).toBe(0);
    expect(combustibleDe(BOULANGERIE)).toBe(0.5); // la table est rendue
  });

  it("la nomenclature compte les charbonnières : une pour quatre boulangeries", () => {
    const pose = (productivity?: Record<string, number>) => solve([], { includeProduction: true, includeServices: false, includeWorkforce: false, capacities: {}, region: "Roman", strictWorld: true, productivity }, { [PAIN]: 80 }).productionCounts;
    const n = pose();
    expect(n[CHARBONNIERE] / n[BOULANGERIE]).toBeCloseTo(0.25, 5);
    // à productivité double, moitié moins de boulangeries, qui brûlent chacune moitié moins
    expect(pose({ [BOULANGERIE]: 2 })[CHARBONNIERE]).toBeCloseTo(n[CHARBONNIERE] / 4, 5);
  });
});
