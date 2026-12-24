/**
 * ═══ ESSAIS INDÉPENDANTS, SUR UN OU PLUSIEURS FILS ════════════════════════════════════
 *
 * Les moteurs calculent beaucoup d'essais qui ne dépendent pas les uns des autres (recettes, calages,
 * tirages de la ville) puis gardent le meilleur. Ils sont écrits en générateurs : `yield` cède des
 * tâches et reçoit leurs résultats, DANS L'ORDRE DEMANDÉ. Le plan ne dépend donc pas de qui calcule :
 * `executer` les fait l'une après l'autre (tests), `executerAvec` les confie à d'autres fils (`equipe.ts`).
 */
export interface Tache {
  /** La fonction à appeler dans l'autre fil (`tacheWorker.ts`). */
  nom: "trame" | "ville" | "production";
  /** Ses arguments, copiables d'un fil à l'autre : ni fonction, ni comparaison par référence. */
  donnees: unknown;
  /** Ce qu'elle partage avec ses voisines (l'île…) : un même objet n'est envoyé qu'une fois à chaque fil. */
  commun?: unknown;
  /** Le même calcul, sur place. */
  faire: () => unknown;
  /** Appelée à la fin de la tâche : la progression affichée. */
  finie?: () => void;
}
export interface Demande {
  taches: Tache[];
  /** Tâches sans doute demandées ensuite : à prendre d'avance si un fil est libre. */
  ensuite?: Tache[];
}
export type Calcul<T> = Generator<Demande, T, unknown[]>;

export function executer<T>(calcul: Calcul<T>): T {
  let r = calcul.next();
  while (!r.done) r = calcul.next(r.value.taches.map((t) => { const v = t.faire(); t.finie?.(); return v; }));
  return r.value;
}

/** `segment` entoure chaque reprise du calcul : les réglages globaux de la recherche ne survivent pas à une attente. */
export async function executerAvec<T>(
  calcul: Calcul<T>, segment: <R>(f: () => R) => R, confier: (t: Tache, dAvance?: boolean) => Promise<unknown>,
): Promise<T> {
  let r = segment(() => calcul.next());
  while (!r.done) {
    const { taches, ensuite } = r.value;
    const attente = taches.map((t) => confier(t).then((v) => { t.finie?.(); return v; }));
    for (const t of ensuite ?? []) confier(t, true).catch(() => undefined); // redemandée, elle rendra son erreur
    const faites = await Promise.all(attente);
    r = segment(() => calcul.next(faites));
  }
  return r.value;
}

/** Mène plusieurs calculs de front : leurs tâches partent ensemble. */
export function* ensemble<T>(calculs: Calcul<T>[]): Calcul<T[]> {
  const pas = calculs.map((c) => c.next());
  for (;;) {
    const taches = pas.map((p) => (p.done ? [] : p.value.taches));
    if (pas.every((p) => p.done)) return pas.map((p) => p.value as T);
    const faites = yield { taches: taches.flat(), ensuite: pas.flatMap((p) => (p.done ? [] : p.value.ensuite ?? [])) };
    let k = 0;
    for (let i = 0; i < calculs.length; i++) if (!pas[i].done) pas[i] = calculs[i].next(faites.slice(k, (k += taches[i].length)));
  }
}
