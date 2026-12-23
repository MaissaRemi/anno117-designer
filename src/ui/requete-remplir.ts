import type { BuildingDef, Layout } from "../model/types";
import { makeLookup } from "../engine/rules";
import type { RoadType } from "../engine/roads";
import type { Voulu } from "../economy/voulus";
import { facteursDePartie, grilleDePartie, type ReglagesPartie } from "../monde/configuration";
import { gridWithObstacles } from "../optimizer/halfTileAdapter";
import type { IslandPlanRequest } from "../optimizer/islandPlan";
import type { ChoixDevotion } from "./components/DieuSelect";

/** Choix des services : recette cherchée pour les habitants, pour les maisons, ou tous les services. */
export type NeedMode = "auto" | "maisons" | "all";

/** Ce que le joueur a réglé dans « Remplir l'île » ; pourcentages de 0 à 100. */
export interface ChoixRemplir {
  tierGuid: string;
  needMode: NeedMode;
  floor: number;
  exploitSlots: boolean;
  roadType: RoadType;
  localProduction: boolean;
  /** Ce que l'île produit : quelques ateliers au choix du moteur, tous les besoins, ou ceux de `biens`. */
  partProduite: "moteur" | "tous" | "choisis";
  biens: string[];
  autoTier: boolean;
  essayerDiagonale: boolean;
  strictBilan: boolean;
  tolerance: number;
  prixBilan: number;
  dieu: string;
  devotion: ChoixDevotion;
  voulus: Voulu[];
  wishes: { defId: string; count: number }[];
  slotWish: Record<string, string>;
}

/** La requête du moteur : l'île sans les bâtiments verrouillés, aux réglages de la partie. */
export function requeteRemplir(layout: Layout, catalog: BuildingDef[], reglages: ReglagesPartie, c: ChoixRemplir): IslandPlanRequest {
  const verrouilles = layout.buildings.filter((b) => b.locked);
  return {
    catalog, grid: gridWithObstacles(grilleDePartie(layout.grid, reglages), verrouilles, makeLookup(catalog)),
    tierGuid: c.tierGuid, coverageFloor: c.floor / 100,
    needMode: c.needMode === "maisons" ? "auto" : c.needMode,
    objectif: c.needMode === "maisons" ? "maisons" : "habitants",
    exploitSlots: c.exploitSlots, roadType: c.roadType, localProduction: c.localProduction, autoTier: c.autoTier,
    ...(c.localProduction && c.partProduite !== "moteur" ? { biensProduits: c.partProduite === "tous" ? "tous" as const : c.biens } : {}),
    ...(c.essayerDiagonale ? { essayerDiagonale: true } : {}),
    ...(c.strictBilan
      ? { viability: "strict" as const, ...(c.tolerance > 0 ? { tolerance: c.tolerance } : {}) }
      : { viability: "indicatif" as const, prixDuBilan: c.prixBilan / 100 }),
    ...facteursDePartie(reglages),
    ...(c.dieu ? { dieu: c.dieu } : {}),
    ...(c.voulus.length ? { voulus: c.voulus } : {}),
    ...(c.devotion === "foi" ? { devotionSelonFoi: true } : { devotion: c.devotion }),
    ...(c.wishes.length || Object.keys(c.slotWish).length ? { wanted: { workshops: c.wishes, slots: c.slotWish } } : {}),
  };
}
