import type { BuildingDef, GridShape } from "../model/types";
import type { DefLookup } from "../engine/rules";
import { faireVille, type CommunVille, type DonneesVille } from "../commande/carres";
import { disposerDansLOrdre, type DonneesProduction } from "../commande/production";
import { planLattice, type LatticeOpts } from "../optimizer/planLattice";
import type { Tache } from "./taches";

export interface CommunTrame { grid: GridShape; heights?: Int8Array }
export interface DonneesTrame { tierGuid: string; opts: Omit<LatticeOpts, "heights"> }

/** Une tâche reçue d'un autre fil, aiguillée vers sa fonction. */
export function faireTache({ nom, donnees, commun }: Pick<Tache, "nom" | "donnees" | "commun">, catalog: BuildingDef[], lookup: DefLookup): unknown {
  switch (nom) {
    case "trame": {
      const d = donnees as DonneesTrame, { grid, heights } = commun as CommunTrame;
      return planLattice(grid, d.tierGuid, lookup, { ...d.opts, heights });
    }
    case "ville": return faireVille(commun as CommunVille, donnees as DonneesVille, lookup);
    case "production": { const d = donnees as DonneesProduction; return disposerDansLOrdre(d.grid, d.base, d.ville, d.lignes, catalog, lookup, d.opts); }
  }
}
