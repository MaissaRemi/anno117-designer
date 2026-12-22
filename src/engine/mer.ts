import type { GridShape } from "../model/types";

/**
 * CE QUE L'ARBRE DE TECHNOLOGIE OUVRE EN MER (22/12/2026, lu dans `assets.xml`).
 *
 * - La zone où l'on bâtit en mer s'arrête à 14 cases du rivage (`HarborAreaDistanceStart`), à 21
 *   avec « Excellence portuaire » (`HarborAreaDistanceHalf`), et « Invocation des abysses » ouvre
 *   toute l'eau que la carte de l'île marque constructible (28 cases environ).
 * - `AllowWaterPlacement` : « Sanctuaires » au Latium et « Art de la capitainerie » en Albion
 *   posent les bâtiments de production côtiers entièrement sur l'eau. Une route ordinaire tracée
 *   sur l'eau y devient un pont (`Style` de chaque route) : c'est elle qui les raccorde.
 *
 * Vérifié sur trois sauvegardes : des bâtiments posés à 14 cases tout juste, et chaque côtier de
 * production sans terre sous lui touche une route posée sur l'eau.
 */
export type ZoneMer = "depart" | "agrandie" | "maximale";
export const PORTEE_MER: Record<ZoneMer, number> = { depart: 14, agrandie: 21, maximale: Infinity };

/** L'île telle que la partie la laisse bâtir en mer. */
export function avecMer(g: GridShape, zone: ZoneMer, surEau: boolean): GridShape {
  const portee = PORTEE_MER[zone] * (g.cellsPerTile ?? 1);
  if (!g.water || portee === Infinity) return { ...g, surEau };
  const { w, h } = g, eau = g.water;
  const terre = (c: number) => g.usable[c] || !!g.relief?.[c] || !!g.rivers?.[c];
  const water = new Array<boolean>(w * h).fill(false);
  for (let c = 0; c < w * h; c++) {
    if (!terre(c)) continue;
    const x = c % w, y = (c / w) | 0;
    // le rivage suffit : une case de terre entourée de terre est plus loin de toute eau
    if (x > 0 && x < w - 1 && y > 0 && y < h - 1 && terre(c - 1) && terre(c + 1) && terre(c - w) && terre(c + w)) continue;
    for (let dy = -portee; dy <= portee; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      const dx = Math.floor(Math.sqrt(portee * portee - dy * dy));
      for (let xx = Math.max(0, x - dx); xx <= Math.min(w - 1, x + dx); xx++) if (eau[yy * w + xx]) water[yy * w + xx] = true;
    }
  }
  return { ...g, water, surEau };
}
