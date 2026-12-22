import type { BuildingDef, GridShape, GridSlot, Layout } from "../model/types";
import type { DefLookup } from "../engine/rules";
import { consommateursASec, MAX_RUN, planWater } from "../optimizer/waterPlan";
import { routeVersReseau } from "./ilots";

/**
 * ═══ AMENER L'EAU AUX FERMES ET AUX MINES ═════════════════════════════════════════════
 *
 * Une fois la production posée : des citernes au bord des rues, sur les cases restées vides, et
 * des sources sur les emplacements de montagne libres. Le réseau de la ville (Bains, Forum) est
 * retracé avec, ses gros consommateurs d'abord ; s'il y perdait, on ne touche à rien.
 */
export interface Irrigation {
  layout: Layout;
  /** Par atelier : exemplaires servis par une citerne reliée. */
  servis: Record<string, number>;
}

const CHAMP = "champ";

/**
 * Les emplacements de montagne gardés pour les sources quand des mines boivent aussi : ceux qui en
 * ont le plus d'autres à portée de conduite, puis au plus près. Sans cela, il ne restait aux
 * sources que l'emplacement le plus à l'écart, et aucune mine n'était servie.
 */
export function emplacementsDesSources(
  grid: GridShape, eau: { sources: number; ateliers: Record<string, unknown> }, lookup: DefLookup,
): GridSlot[] {
  if (!Object.keys(eau.ateliers).some((id) => lookup(id)?.slotType === "mountain")) return [];
  const libres = (grid.slots ?? []).filter((s) => s.type === "mountain"), gardes: GridSlot[] = [];
  while (gardes.length < eau.sources && libres.length > 1) {
    const note = (s: GridSlot) => {
      const d = libres.filter((x) => x !== s).map((x) => Math.hypot(x.x - s.x, x.y - s.y)).filter((v) => v <= MAX_RUN / 2);
      return d.length * 1e4 - d.reduce((a, b) => a + b, 0);
    };
    const s = libres.reduce((a, b) => (note(b) > note(a) ? b : a));
    gardes.push(s);
    libres.splice(libres.indexOf(s), 1);
  }
  return gardes;
}

export function irriguer(
  layout: Layout, consos: Record<string, number>, lookup: DefLookup,
  opts: { heights?: Int8Array | null; comptoir?: { x: number; y: number; w: number; h: number } },
): Irrigation | null {
  const { roadType } = layout;
  const estSource = (id: string) => lookup(id)?.template === "AqueductProducerSlot";
  // un champ ou une aire libre arrête conduites et citernes : on n'en retire aucune case
  const champ = { id: CHAMP, name: "", template: "", category: "", size: { w: 1, h: 1 } } as unknown as BuildingDef;
  const arroses = new Map(Object.entries(consos).map(([id, eauConso]) => [id, { ...lookup(id)!, eauConso }]));
  const lk: DefLookup = (id) => (id === CHAMP ? champ : arroses.get(id) ?? lookup(id));
  const batiments = layout.buildings.filter((b) => !estSource(b.defId));
  const obstacles = [...batiments, ...layout.fields.map((f, i) => ({ uid: `champ${i}`, defId: CHAMP, x: f.x, y: f.y, rotation: 0 as const, locked: false }))];

  let grid = layout.grid;
  for (let essai = 0; essai < 4; essai++) {
    const eau = planWater(grid, obstacles, layout.roads, lk, opts.heights, opts.comptoir, "volume", false, true, roadType);
    if (!eau.sources.length) return null;
    // chaque source a besoin d'une route ; celle qui n'en trouve pas rend son emplacement
    const roads = [...layout.roads];
    const tous = [...obstacles, ...eau.sources, ...eau.citernes];
    const muree = eau.sources.find((s) => {
      const d = lookup(s.defId)!, { w, h } = s.rotation % 180 ? { w: d.size.h, h: d.size.w } : d.size;
      const chemin = routeVersReseau(grid, { x: s.x, y: s.y, w, h }, tous, roads, eau.aqueducts, lk);
      if (chemin) roads.push(...chemin);
      return !chemin;
    });
    if (muree) {
      const loin = (s: { x: number; y: number }) => Math.hypot(s.x - muree.x, s.y - muree.y);
      const place = (grid.slots ?? []).filter((s) => s.type === "mountain").sort((a, b) => loin(a) - loin(b))[0];
      grid = { ...grid, slots: grid.slots!.filter((s) => s !== place) };
      continue;
    }
    const pose: Layout = { ...layout, buildings: [...batiments, ...eau.sources, ...eau.citernes], roads, aqueducts: eau.aqueducts };
    // juge indépendant du tracé : obligatoires de la ville tous servis, et le compte des ateliers
    const secs = consommateursASec(pose, lk, roadType);
    const refuses = new Set(eau.consumers.filter((c) => !c.connected).map((c) => c.uid));
    for (const b of secs) refuses.add(b.uid);
    if (batiments.some((b) => refuses.has(b.uid) && !arroses.has(b.defId))) return null;
    const servis: Record<string, number> = {};
    for (const b of batiments) if (arroses.has(b.defId) && !refuses.has(b.uid)) servis[b.defId] = (servis[b.defId] ?? 0) + 1;
    return { layout: pose, servis };
  }
  return null;
}
