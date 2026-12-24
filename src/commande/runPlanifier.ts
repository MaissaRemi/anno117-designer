import type { CommandeMsg, CommandeRequete } from "./planifierWorker";
import type { ResultatCommande } from "./planifier";
import { filsDisponibles } from "../calcul/fils";

/** Lance la planification d'une commande dans un Web Worker (interface non bloquée). */
export function runPlanifier(req: CommandeRequete, fils = filsDisponibles()): { promise: Promise<ResultatCommande>; cancel: () => void } {
  const worker = new Worker(new URL("./planifierWorker.ts", import.meta.url), { type: "module" });
  const promise = new Promise<ResultatCommande>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<CommandeMsg>) => {
      if (e.data.type === "error") reject(new Error(e.data.message));
      else resolve(e.data.result);
      worker.terminate();
    };
    worker.onerror = (e) => {
      reject(new Error(e.message || "Erreur de planification"));
      worker.terminate();
    };
    worker.postMessage({ ...req, fils });
  });
  return { promise, cancel: () => worker.terminate() };
}
