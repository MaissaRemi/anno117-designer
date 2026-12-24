import { describe, expect, it } from "vitest";
import { placerInfobulle } from "./placer-infobulle";

const ecran = { l: 1000, h: 600 }, bulle = { l: 300, h: 100 };

describe("place de l'infobulle", () => {
  it("dessous, ou dessus en bas de l'écran", () => {
    expect(placerInfobulle({ gauche: 50, haut: 20, droite: 90, bas: 50 }, bulle, ecran)).toEqual({ x: 50, y: 58 });
    expect(placerInfobulle({ gauche: 50, haut: 540, droite: 90, bas: 570 }, bulle, ecran)).toEqual({ x: 50, y: 432 });
  });
  it("à côté d'une colonne, sans sortir par le bas", () => {
    expect(placerInfobulle({ gauche: 16, haut: 560, droite: 350, bas: 590 }, bulle, ecran, 372)).toEqual({ x: 380, y: 492 });
  });
  it("ramenée dans l'écran à droite, et sous l'ancre si la colonne ne laisse pas la place", () => {
    expect(placerInfobulle({ gauche: 950, haut: 20, droite: 990, bas: 50 }, bulle, ecran).x).toBe(692);
    expect(placerInfobulle({ gauche: 16, haut: 20, droite: 750, bas: 50 }, bulle, ecran, 760)).toEqual({ x: 16, y: 58 });
  });
});
