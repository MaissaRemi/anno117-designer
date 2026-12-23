import { describe, expect, it } from "vitest";
import { nouvelleConfiguration, nouvelleIle } from "./configuration";
import { allerRetour, liaisons, NAVIRES } from "./navires";
import { islandById } from "../data/islands";

const [penteconter, trireme, quinquereme] = NAVIRES;
/** Deux îles dont les CENTRES sont à `d` cases. */
function monde(d: number, autre = "roman_island_medium_01") {
  const c = nouvelleConfiguration("Navires");
  const placer = (id: string, x: number) => {
    const t = islandById(id)!.size;
    return { ...nouvelleIle(id), position: { x: x - t.w / 2, y: -t.h / 2 } };
  };
  c.iles = [placer("roman_island_large_03", 0), placer(autre, d)];
  return c;
}

describe("navires par liaison", () => {
  it("retrouve la durée des routes mesurées dans les sauvegardes", () => {
    const [a, b] = monde(1534).iles, secondes = (n: typeof trireme, d = 1534) => {
      const [x, y] = d === 1534 ? [a, b] : monde(d).iles;
      return allerRetour(x, y, n)! * 60;
    };
    // Or, 1 534 cases en quinquérème : 963 s ; lin, 604 cases en pentécontère : 310 s
    expect(Math.abs(secondes(quinquereme) - 963) / 963).toBeLessThan(0.2);
    expect(Math.abs(secondes(penteconter, 604) - 310) / 310).toBeLessThan(0.25);
  });

  it("entre provinces, se passe des positions", () => {
    const c = monde(0, "celtic_island_large_02");
    c.iles.forEach((i) => delete i.position);
    // routes mesurées en trirème : 2 209 à 3 362 s
    const s = allerRetour(c.iles[0], c.iles[1], trireme)! * 60;
    expect(s).toBeGreaterThan(2209);
    expect(s).toBeLessThan(3362);
  });

  it("le sens le plus chargé décide, chaque bien prend ses cales", () => {
    const c = monde(1000), [a, b] = c.iles.map((i) => i.cle);
    const t = allerRetour(c.iles[0], c.iles[1], trireme)!;
    const plein = 50 / t; // une cale pleine par aller-retour
    const f = (de: string, vers: string, good: string, parMinute: number) => ({ de, vers, good, parMinute });
    expect(liaisons([f(a, b, "1", plein * 4.9)], c, trireme)[0].navires).toBe(1);
    expect(liaisons([f(a, b, "1", plein * 5.1)], c, trireme)[0].navires).toBe(2);
    // un module prend une cale ; la trirème en accepte trois au plus
    expect(liaisons([f(a, b, "1", plein * 4.9)], c, trireme, 1)[0].navires).toBe(2);
    expect(liaisons([f(a, b, "1", plein * 4.9)], c, trireme, 9)[0].navires).toBe(3);
    expect(liaisons([f(a, b, "1", plein * 4.9), f(b, a, "2", plein * 4.9)], c, trireme)).toHaveLength(1);
    expect(liaisons([f(a, b, "1", plein * 4.9), f(b, a, "2", plein * 4.9)], c, trireme)[0].navires).toBe(1);
    expect(liaisons(["1", "2", "3", "4", "5", "6"].map((g) => f(a, b, g, 0.01)), c, trireme)[0].navires).toBe(2);
  });

  it("sans position dans une même province, ne devine pas", () => {
    const c = monde(1000);
    delete c.iles[0].position;
    const [l] = liaisons([{ de: c.iles[0].cle, vers: c.iles[1].cle, good: "1", parMinute: 1 }], c, trireme);
    expect(l.navires).toBeUndefined();
  });
});
