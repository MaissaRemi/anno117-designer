import { PARTS, reunir, type ResultatFormes } from "./formes";
import type { FormesMsg, FormesRequete } from "./formesWorker";

/** Cherche les formes hors du fil de l'interface, une part de la recherche par Web Worker. */
export function runFormes(req: Omit<FormesRequete, "part">): { promise: Promise<ResultatFormes>; cancel: () => void } {
  const workers = Array.from({ length: PARTS }, () => new Worker(new URL("./formesWorker.ts", import.meta.url), { type: "module" }));
  const cancel = () => workers.forEach((w) => w.terminate());
  const promise = Promise.all(workers.map((worker, part) => new Promise<ResultatFormes>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<FormesMsg>) => {
      if (e.data.type === "error") reject(new Error(e.data.message));
      else resolve(e.data.result);
    };
    worker.onerror = (e) => reject(new Error(e.message || "Erreur de recherche"));
    worker.postMessage({ ...req, part } satisfies FormesRequete);
  }))).then(reunir).finally(cancel);
  return { promise, cancel };
}
