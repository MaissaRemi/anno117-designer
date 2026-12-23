import { effetsDeZone } from "../economy/economy";
import { addAttrs, type Attrs } from "../economy/attributes";
import { footprintSize } from "../engine/geometry";
import type { DefLookup } from "../engine/rules";
import type { PlacedBuilding } from "../model/types";

/**
 * Ce que les bâtiments alentour (ateliers, mines, fermes) donnent à chaque maison, à vol d'oiseau
 * de centre à centre. Les effets qui suivent la rue se comptent avec la couverture des services.
 * Vérifié sur l'argent de 33 îles de joueurs dans les sauvegardes (`GAME_MECHANICS.md` §3).
 */
export function effetsVoisins(
  maisons: readonly PlacedBuilding[], sources: readonly PlacedBuilding[], lookup: DefLookup,
): Map<string, Attrs> {
  const centre = (b: PlacedBuilding) => {
    const d = lookup(b.defId);
    const fp = d ? footprintSize(d, b.rotation) : { w: 1, h: 1 };
    return { x: b.x + fp.w / 2, y: b.y + fp.h / 2 };
  };
  const out = new Map<string, Attrs>();
  const points = maisons.map((m) => ({ uid: m.uid, ...centre(m) }));
  const vus = new Set<string>();
  for (const b of sources) {
    const c = centre(b);
    effetsDeZone(b.defId).forEach((fx, rang) => {
      if (fx.scope !== "radius") return;
      for (const m of points) {
        if ((m.x - c.x) ** 2 + (m.y - c.y) ** 2 > fx.range ** 2) continue;
        if (!fx.stackable) {
          const cle = `${b.defId}:${rang}:${m.uid}`;
          if (vus.has(cle)) continue;
          vus.add(cle);
        }
        const a = out.get(m.uid) ?? {};
        addAttrs(a, fx.attrs);
        out.set(m.uid, a);
      }
    });
  }
  return out;
}
