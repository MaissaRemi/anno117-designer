import { expect, it } from "vitest";
import { cadrer } from "./draw";

it("cadre la terre et non la mer autour", () => {
  const w = 100, h = 60;
  const usable = Array.from({ length: w * h }, (_, i) => i % w >= 60 && i % w < 80 && i >= 20 * w && i < 30 * w);
  const v = cadrer({ w, h, usable } as Parameters<typeof cadrer>[0], 400, 400, 0);
  expect(v.cell).toBe(20); // 20 cases de terre dans 400 px
  expect(v.originX + 60 * v.cell).toBe(0);
  expect(v.originY + 25 * v.cell).toBe(200);
});

it("une grille sans terre se cadre en entier", () => {
  const v = cadrer({ w: 10, h: 10, usable: Array(100).fill(false) } as Parameters<typeof cadrer>[0], 200, 100, 0);
  expect(v.cell).toBe(10);
});
