import type { ResourceProfile } from "../economy/resources";
import { normaliserReglagesPartie, reglagesPartieParDefaut, type ReglagesPartie } from "../monde/configuration";

// Config de PARTIE (îles, profils de ressources, réglages) — clé PROPRE, indépendante du layout (v8).
const KEY = "anno117-designer:party:v1";

export interface PartyState {
  partyIslands: string[];
  islandProfiles: Record<string, ResourceProfile>;
  /** Réglages de la partie pour l'onglet Planifier ; un monde a les siens. */
  reglages: ReglagesPartie;
}

export const emptyParty = (): PartyState => ({ partyIslands: [], islandProfiles: {}, reglages: reglagesPartieParDefaut() });

/** Normalise une valeur brute en PartyState valide (défauts si champs manquants/invalides). */
export function normalizeParty(data: unknown): PartyState {
  const p = (data ?? {}) as Partial<PartyState>;
  return {
    partyIslands: Array.isArray(p.partyIslands) ? p.partyIslands : [],
    islandProfiles: p.islandProfiles && typeof p.islandProfiles === "object" && !Array.isArray(p.islandProfiles)
      ? (p.islandProfiles as Record<string, ResourceProfile>)
      : {},
    reglages: normaliserReglagesPartie(p.reglages),
  };
}

export function loadParty(): PartyState {
  try {
    return normalizeParty(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return emptyParty();
  }
}

export function saveParty(p: PartyState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* quota/mode privé : ignore */
  }
}
