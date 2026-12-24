import { describe, expect, it } from "vitest";
import { ensemble, executer, executerAvec, type Calcul, type Tache } from "./taches";

const tache = (v: number): Tache => ({ nom: "trame", donnees: v, faire: () => v });

/** Deux tours de tâches ; le second dépend du premier. */
function* calcul(base: number, tours = 2): Calcul<number[]> {
  const vus: number[] = [];
  for (let t = 0; t < tours; t++) {
    vus.push(...(yield { taches: [tache(base), tache(base + vus.length + 1)], ensuite: [tache(99)] }) as number[]);
  }
  return vus;
}

describe("essais indépendants", () => {
  const attendu = [[10, 11, 10, 13], [20, 21], [30, 31, 30, 33]];
  const deFront = () => ensemble([calcul(10), calcul(20, 1), calcul(30)]);

  it("rend à chaque calcul ses résultats, même quand ils n'ont pas le même nombre de tours", () => {
    expect(executer(deFront())).toEqual(attendu);
  });

  it("ne dépend pas de l'ordre d'arrivée des autres fils", async () => {
    let n = 0;
    const confier = (t: Tache) => new Promise((ok) => setTimeout(() => ok(t.faire()), 12 - 2 * (n++ % 6)));
    expect(await executerAvec(deFront(), (f) => f(), confier)).toEqual(attendu);
  });

  it("remonte l'erreur d'une tâche attendue, pas celle d'une tâche prise d'avance", async () => {
    const confier = (rate: boolean) => (t: Tache, dAvance = false) =>
      (dAvance || rate ? Promise.reject(new Error("fil")) : Promise.resolve(t.faire()));
    expect(await executerAvec(calcul(1), (f) => f(), confier(false))).toEqual([1, 2, 1, 4]);
    await expect(executerAvec(calcul(1), (f) => f(), confier(true))).rejects.toThrow("fil");
  });
});
