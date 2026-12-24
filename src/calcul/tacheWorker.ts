import type { BuildingDef } from "../model/types";
import { avecRecherche, catalogueDePartie } from "../economy/recherche";
import { makeLookup } from "../engine/rules";
import { faireTache } from "./faire-tache";
import type { Tache } from "./taches";

export type TacheMsg = { valeur: unknown } | { erreur: string };

let duJoueur: BuildingDef[] = [];
let lookup = makeLookup(duJoueur);
let recherche: readonly string[] | undefined;
let commun: unknown;

/** Un fil de `equipe.ts` : le catalogue d'abord, puis une tâche à la fois. */
self.onmessage = (e: MessageEvent<{ catalog: BuildingDef[]; recherche?: readonly string[] } | Pick<Tache, "nom" | "donnees" | "commun">>) => {
  const m = e.data;
  if ("catalog" in m) {
    recherche = m.recherche;
    duJoueur = catalogueDePartie(m.catalog, m.recherche);
    lookup = makeLookup(duJoueur);
    return;
  }
  if (m.commun) commun = m.commun;
  const post = (r: TacheMsg) => (self as unknown as Worker).postMessage(r);
  try {
    post({ valeur: avecRecherche(recherche, () => faireTache({ ...m, commun }, duJoueur, lookup)) });
  } catch (err) {
    post({ erreur: (err as Error).message });
  }
};
