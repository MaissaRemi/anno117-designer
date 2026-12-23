import { makeLookup } from "../engine/rules";
import type { RoadType } from "../engine/roads";
import type { BuildingDef } from "../model/types";
import { chercherFormes, type LigneForme, type ResultatFormes } from "./formes";

export interface FormesRequete { lignes: LigneForme[]; catalog: BuildingDef[]; routes: RoadType; part: number }
export type FormesMsg = { type: "done"; result: ResultatFormes } | { type: "error"; message: string };

self.onmessage = (e: MessageEvent<FormesRequete>) => {
  const post = (m: FormesMsg) => (self as unknown as Worker).postMessage(m);
  try {
    const { lignes, catalog, routes, part } = e.data;
    post({ type: "done", result: chercherFormes(lignes, makeLookup(catalog), { routes, part }) });
  } catch (err) {
    post({ type: "error", message: (err as Error).message });
  }
};

export {};
