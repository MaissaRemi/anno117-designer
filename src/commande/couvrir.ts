/**
 * COUVRIR LES MAISONS D'UN SERVICE AU MOINDRE COÛT : quelles positions retenir parmi les
 * candidates. Glouton, puis « détruire et réparer » : on retire quelques copies voisines, on
 * recouvre autrement, on garde si ce n'est pas pire. Une maison trop chère à couvrir reste
 * découverte : elle coûte 1, une copie de plus coûte `copie`.
 */
export interface Candidat {
  /** Maisons vues, un bit par maison. */
  vues: Uint32Array;
  /** Ce que la position coûte en plus d'une copie, en maisons. */
  perte: number;
}

const TOURS = 260;

const bits = (v: number): number => {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

/** Combien de maisons de `parmi` sont dans `vues`. */
export const maisonsVues = (vues: Uint32Array, parmi: Uint32Array): number => vues.reduce((n, v, m) => n + bits(v & parmi[m]), 0);

export function couvrirAuMoindreCout(
  candidats: readonly Candidat[], aCouvrir: Uint32Array, copie: number,
  /** Deux positions qui ne peuvent pas être retenues ensemble. */
  incompatibles: (a: number, b: number) => boolean,
  hasard: () => number,
): { choix: number[]; decouvertes: Uint32Array } {
  const mots = aCouvrir.length;
  const reste = aCouvrir.slice();
  const nb = new Uint8Array(mots * 32);
  // toutes les vues bout à bout, et les seuls mots où il reste une maison à couvrir : cette boucle
  // est la plus chaude du moteur
  const plat = new Uint32Array(candidats.length * mots);
  candidats.forEach((c, k) => plat.set(c.vues, k * mots));
  const pertes = Float64Array.from(candidats, (c) => c.perte);
  const actifs = new Int32Array(mots);
  let choix: number[] = [];

  const compter = (k: number, sens: 1 | -1) => {
    for (let m = 0; m < mots; m++) {
      let b = candidats[k].vues[m];
      while (b) {
        const l = b & -b;
        const i = m * 32 + 31 - Math.clz32(l);
        b ^= l;
        nb[i] += sens;
        if (nb[i]) reste[m] &= ~l;
        else if (aCouvrir[m] & l) reste[m] |= l;
      }
    }
  };
  const reparer = (bruit: number) => {
    for (;;) {
      // la première copie se pose toujours : une ville a au moins un exemplaire de chaque type
      let meilleur = -1, valeur = choix.length ? 0 : -Infinity, nbActifs = 0;
      for (let m = 0; m < mots; m++) if (reste[m]) actifs[nbActifs++] = m;
      for (let k = 0; k < candidats.length; k++) {
        let gain = 0;
        for (let a = 0; a < nbActifs; a++) { const m = actifs[a], vus = plat[k * mots + m] & reste[m]; if (vus) gain += bits(vus); }
        const v = gain * (1 - bruit * hasard()) - copie - pertes[k];
        if (v > valeur && !choix.some((j) => incompatibles(j, k))) { valeur = v; meilleur = k; }
      }
      if (meilleur < 0) return;
      choix.push(meilleur);
      compter(meilleur, 1);
    }
  };
  const cout = () => {
    let n = 0;
    for (let m = 0; m < mots; m++) n += bits(reste[m]);
    return choix.reduce((s, k) => s + copie + candidats[k].perte, n);
  };

  reparer(0);
  let moindre = cout();
  for (let t = 0; choix.length > 1 && t < TOURS; t++) {
    const avant = choix.slice();
    const depart = candidats[choix[Math.floor(hasard() * choix.length)]].vues;
    const commun = (k: number) => { let n = 0; for (let m = 0; m < mots; m++) n += bits(candidats[k].vues[m] & depart[m]); return n; };
    const n = 1 + Math.floor(hasard() * Math.min(4, choix.length));
    const retirees = new Set(choix.map((k) => ({ k, c: commun(k) + hasard() })).sort((a, b) => b.c - a.c).slice(0, n).map((x) => x.k));
    choix = choix.filter((k) => !retirees.has(k));
    for (const k of retirees) compter(k, -1);
    reparer(t % 2 ? 0.25 : 0.1);
    const c = cout();
    if (c <= moindre) { moindre = c; continue; }
    for (const k of choix) compter(k, -1);
    choix = avant;
    for (const k of choix) compter(k, 1);
  }
  return { choix, decouvertes: reste };
}
