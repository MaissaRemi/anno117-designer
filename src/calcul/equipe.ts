import type { BuildingDef } from "../model/types";
import { avecRecherche } from "../economy/recherche";
import { executer, executerAvec, type Calcul, type Tache } from "./taches";
import type { TacheMsg } from "./tacheWorker";

interface Attente { tache: Tache; dAvance: boolean; reussir: (v: unknown) => void; echouer: (e: Error) => void }

/**
 * Mène un calcul en confiant ses essais à `fils` Web Workers. `catalog` est celui d'avant la recherche.
 * Un seul fil, ou un navigateur sans worker imbriqué : tout se fait sur place, le résultat est le même.
 */
export async function mener<T>(
  calcul: () => Calcul<T>, { fils, catalog, recherche }: { fils: number; catalog: BuildingDef[]; recherche?: readonly string[] },
): Promise<T> {
  const segment = <R>(f: () => R): R => avecRecherche(recherche, f);
  if (fils <= 1 || typeof Worker === "undefined") return segment(() => executer(calcul()));

  const libres: Worker[] = [], tous: Worker[] = [], file: Attente[] = [];
  const connu = new Map<Worker, unknown>();
  const promesses = new Map<Tache, Promise<unknown>>();
  const servir = () => {
    while (file.length && (libres.length || tous.length < fils)) {
      let w = libres.shift();
      if (!w) {
        w = new Worker(new URL("./tacheWorker.ts", import.meta.url), { type: "module" });
        w.postMessage({ catalog, recherche });
        tous.push(w);
      }
      // une tâche attendue passe avant une tâche prise d'avance
      const a = file.splice(Math.max(0, file.findIndex((x) => !x.dAvance)), 1)[0], ouvrier = w;
      ouvrier.onmessage = (e: MessageEvent<TacheMsg>) => {
        libres.push(ouvrier);
        if ("erreur" in e.data) a.echouer(new Error(e.data.erreur)); else a.reussir(e.data.valeur);
        servir();
      };
      ouvrier.onerror = (e) => a.echouer(new Error(e.message || "Erreur d'un fil de calcul"));
      const { nom, donnees, commun } = a.tache;
      ouvrier.postMessage({ nom, donnees, ...(commun && connu.get(ouvrier) !== commun ? { commun } : {}) });
      if (commun) connu.set(ouvrier, commun);
    }
  };
  const confier = (tache: Tache, dAvance = false): Promise<unknown> => {
    let p = promesses.get(tache);
    if (!p) {
      p = new Promise((reussir, echouer) => file.push({ tache, dAvance, reussir, echouer }));
      promesses.set(tache, p);
      servir();
    } else if (!dAvance) {
      for (const a of file) if (a.tache === tache) a.dAvance = false;
    }
    return p;
  };
  try {
    return await executerAvec(segment(calcul), segment, confier);
  } finally {
    for (const w of tous) w.terminate();
  }
}
