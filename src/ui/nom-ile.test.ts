import { describe, expect, it } from "vitest";
import { islands, regionOfIsland, WORLDS } from "../data/islands";
import { ilesParTaille, nomIle } from "./nom-ile";

describe("noms d'île affichés", () => {
  it("aucun identifiant technique ni nom de province anglais", () => {
    for (const i of islands) expect(nomIle(i.id)).not.toMatch(/_|Roman|Celtic/);
    expect(nomIle("roman_dlc01_island_continental_01")).toBe("Continentale 01 (DLC)");
  });

  it("le classement par taille n'oublie aucune île", () => {
    for (const w of WORLDS) {
      const rangees = ilesParTaille(w.region).flatMap((g) => g.iles);
      expect(rangees.length).toBe(islands.filter((i) => regionOfIsland(i.id) === w.region).length);
    }
  });
});
