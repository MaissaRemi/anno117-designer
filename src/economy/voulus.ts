import type { BuildingDef } from "../model/types";
import { planningRange } from "../engine/roads";
import { dieuParId } from "./dieux";
import { economy, worldOf } from "./economy";
import { SHRINE_TYPE } from "./attributes";

/**
 * BÂTIMENTS VOULUS : ceux que le joueur ajoute à une ville alors que la recette s'en passe (un
 * Théâtre, l'Hippodrome, une Bibliothèque, une Caserne). Le moteur les pose AVANT les maisons, là
 * où ils en servent le plus ; aucune maison n'en dépend pour son palier.
 */
export interface Voulu {
  id: string;
  /** Exemplaires à poser. Absent : autant qu'il en faut pour couvrir toute la ville. */
  copies?: number;
}

export const COPIES_MAX = 20;

/** Tous les besoins de service du jeu, facultatifs compris. */
const BESOINS = new Set(economy.tiers.flatMap((t) => [...t.services, ...(t.optionalServices ?? [])]).map((s) => s.building));
/** Remplit-il un besoin de maison ? Sinon il n'agit que par son effet de zone, comme une institution. */
export const estUnBesoin = (id: string): boolean => BESOINS.has(id);

/** Se pose-t-il à la demande dans une ville : une portée le long des rues, une route, un sol ordinaire ? */
const posable = (d: BuildingDef): boolean =>
  (d.category === "public" || d.category === "militaire") && d.needsRoad && !d.slotType && planningRange(d) > 0;

/** Bâtiment que le joueur peut ajouter sur cette île. Un seul dieu par île : le seul autel est le sien. */
export function voulable(d: BuildingDef, province: string, dieu?: string): boolean {
  if (!posable(d) || !d.region || worldOf(d.region) !== worldOf(province)) return false;
  if (d.uniqueType !== SHRINE_TYPE) return true;
  const p = dieuParId(dieu);
  return !!p && (p.shrineDefId === d.id || !!p.shrines?.includes(d.id));
}

export function batimentsVoulables(catalog: readonly BuildingDef[], province: string, dieu?: string): BuildingDef[] {
  return catalog.filter((d) => voulable(d, province, dieu)).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Frontière (stockage, fichier importé) : bâtiments connus, sans doublon, en nombre raisonnable. */
export function normaliserVoulus(brut: unknown): Voulu[] {
  const vus = new Set<string>();
  return (Array.isArray(brut) ? brut : []).flatMap((v: unknown): Voulu[] => {
    const { id, copies } = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    if (typeof id !== "string" || vus.has(id) || !(economy.buildingRegion[id] || BESOINS.has(id))) return [];
    vus.add(id);
    return [typeof copies === "number" && Number.isFinite(copies)
      ? { id, copies: Math.max(1, Math.min(COPIES_MAX, Math.trunc(copies))) } : { id }];
  });
}
