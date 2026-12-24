import { hasHeights, heightsOf } from "../data/terrain";
import type { BuildingDef, GridShape } from "../model/types";
import { catalogueDePartie } from "../economy/recherche";
import { makeLookup } from "../engine/rules";
import { downscaleGrid, scaleResultToHalfTile } from "../optimizer/halfTileAdapter";
import type { Commande } from "./nomenclature";
import { mener } from "../calcul/equipe";
import { calculCommande, resumer, type ResultatCommande } from "./planifier";
import { calculMaximum } from "./maximum";

export interface CommandeRequete {
  grid: GridShape;
  commande: Commande;
  catalog: BuildingDef[];
  /** Les débits de l'objectif sont des proportions : poser le plus grand multiple qui tient. */
  maximum?: boolean;
  /** Fils à qui confier les essais indépendants. Défaut 1. */
  fils?: number;
}

export type CommandeMsg =
  | { type: "done"; result: ResultatCommande }
  | { type: "error"; message: string };

/** Trois poses de front, deux ordres chacune : en dessous, elles se gêneraient. */
const FILS_D_AVANCE = 6;

/**
 * Planifie une commande hors du fil de l'interface : une grande île demande plusieurs secondes.
 * Même adaptateur que le plan d'île — on résout en TUILES, on rend en ½-tuiles.
 */
self.onmessage = async (e: MessageEvent<CommandeRequete>) => {
  const post = (m: CommandeMsg) => (self as unknown as Worker).postMessage(m);
  try {
    const { grid, commande, catalog, maximum, fils = 1 } = e.data;
    const tuile = downscaleGrid(grid);
    const id = grid.islandId;
    const h = id && hasHeights(id) ? await heightsOf(id) : null;
    const heights = h && h.length === tuile.w * tuile.h ? h : undefined;
    const duJoueur = catalogueDePartie(catalog, commande.recherche);
    const r = resumer(await mener(
      () => (maximum
        ? calculMaximum(tuile, commande, duJoueur, makeLookup(duJoueur), { heights }, fils >= FILS_D_AVANCE)
        : calculCommande(tuile, commande, duJoueur, makeLookup(duJoueur), { heights })),
      { fils, catalog, recherche: commande.recherche },
    ));
    post({ type: "done", result: scaleResultToHalfTile(r, (grid.cellsPerTile ?? 1) === 2) });
  } catch (err) {
    post({ type: "error", message: (err as Error).message });
  }
};

export {};
