import type { DefLookup } from "../engine/rules";
import { combustibleDe, COMBUSTIBLE, economy, pickProducerInWorld } from "../economy/economy";
import { posable, type LigneForme } from "./formes";

export interface Chaine {
  lignes: LigneForme[];
  /** Bâtiments de la chaîne à poser sur leur emplacement (mine, côte, rivière, marais). */
  ailleurs: LigneForme[];
}

/**
 * La chaîne qui alimente `ateliers` bâtiments du bien voulu, au plus juste : deux boulangeries
 * demandent deux fermes, pas les trois qu'un moulin à plein régime pourrait moudre
 * (`completeBasket` compte ce plein régime, il sert à une île entière).
 */
export function chaineDe(good: string, ateliers: number, monde: string, lookup: DefLookup): Chaine {
  const final = pickProducerInWorld(good, monde);
  if (!final) return { lignes: [], ailleurs: [] };
  const parBatiment = new Map<string, number>();
  const demander = (bien: string, nombre: number | null, debit: number, amont: string[]) => {
    const id = pickProducerInWorld(bien, monde);
    const p = id ? economy.buildingProd[id] : undefined;
    const sortie = p?.outputs.find((o) => o.good === bien);
    if (!id || !p?.cycleTime || !sortie || amont.includes(id)) return;
    const n = nombre ?? (debit * p.cycleTime) / (60 * sortie.amount);
    parBatiment.set(id, (parBatiment.get(id) ?? 0) + n);
    for (const e of p.inputs) demander(e.good, null, (n * e.amount * 60) / p.cycleTime, [...amont, id]);
  };
  demander(good, ateliers, 0, []);
  // de l'amont à l'atelier final, comme on lit une chaîne ; l'arrondi des débits ne coûte pas un bâtiment
  const lignes = [...parBatiment].reverse().map(([defId, n]) => ({ defId, count: Math.ceil(n - 1e-6) }));
  const ici = (l: LigneForme) => { const d = lookup(l.defId); return !!d && posable(d); };
  return { lignes: lignes.filter(ici), ailleurs: lignes.filter((l) => !ici(l)) };
}

/** Charbon brûlé et charbon produit par ces bâtiments, par minute. */
export function charbonDe(lignes: LigneForme[]): { brule: number; produit: number } {
  let brule = 0, produit = 0;
  for (const l of lignes) {
    brule += l.count * combustibleDe(l.defId);
    const p = economy.buildingProd[l.defId];
    for (const o of p?.outputs ?? []) if (o.good === COMBUSTIBLE && p.cycleTime) produit += (l.count * o.amount * 60) / p.cycleTime;
  }
  return { brule, produit };
}
