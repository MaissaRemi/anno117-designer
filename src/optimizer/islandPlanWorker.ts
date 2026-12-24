import { hasHeights, heightsOf } from "../data/terrain";
import { mener } from "../calcul/equipe";
import { catalogueDePartie } from "../economy/recherche";
import { calculPlanIle, type IslandPlanRequest, type IslandPlanResult } from "./islandPlan";
import { downscaleGrid, scaleResultToHalfTile } from "./halfTileAdapter";

export type IslandPlanMsg =
  | { type: "progress"; step: number; total: number }
  | { type: "done"; result: IslandPlanResult }
  | { type: "error"; message: string };

/** `fils` : à qui confier les essais indépendants, 1 pour tout faire sur place. */
self.onmessage = async (e: MessageEvent<IslandPlanRequest & { fils?: number }>) => {
  const post = (m: IslandPlanMsg) => (self as unknown as Worker).postMessage(m);
  try {
    // hauteurs de l'île (pente des aqueducs) — décodées ici, hors thread UI (async)
    const id = e.data.grid.islandId;
    const wantHeights = !!(id && hasHeights(id));
    const heights = wantHeights ? await heightsOf(id!) : null;
    // ADAPTATEUR ½-tuile : la grille vivante est en ½-tuiles ; on résout en TUILES
    // (moteurs inchangés, routes 1 tuile = constructibles) puis on reprojette ×2.
    const halfTile = (e.data.grid.cellsPerTile ?? 1) === 2;
    const tileGrid = downscaleGrid(e.data.grid);
    // hauteurs valides seulement si leurs dims == la grille tuile. Après un RESIZE, islandId
    // reste mais grid.w/h changent → sans cette garde, waterPlan indexe heights[y*W+x] avec un
    // W décalé → lectures faussées voire HORS-BORNE (chemins d'aqueduc supprimés silencieusement).
    const heightsOk = heights && heights.length === tileGrid.w * tileGrid.h ? heights : null;
    const { fils = 1, ...req } = e.data;
    const planned = await mener(() => calculPlanIle(
      { ...req, catalog: catalogueDePartie(req.catalog, req.recherche), grid: tileGrid, heights: heightsOk ?? undefined },
      (step, total) => post({ type: "progress", step, total }),
    ), { fils, catalog: req.catalog, recherche: req.recherche });
    const result = scaleResultToHalfTile(planned, halfTile);
    // hauteurs attendues mais indisponibles (navigateur sans DecompressionStream, OU dims
    // désync après resize) : la pente d'aqueduc n'a pas pu être vérifiée → on le signale.
    if (wantHeights && !heightsOk && "gaps" in result && Array.isArray(result.gaps)) {
      result.gaps.push(
        "⚠ Hauteurs de terrain indisponibles dans ce navigateur — pente des aqueducs non vérifiée (réseau d'eau possiblement optimiste).",
      );
    }
    post({ type: "done", result });
  } catch (err) {
    post({ type: "error", message: (err as Error).message });
  }
};

export {};
