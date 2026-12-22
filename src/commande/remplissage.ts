/**
 * REMPLIR UN CARRÉ DE 9 × 9 : le plus de maisons 3 × 3 contre une rue, au choix avec une voie
 * d'accès qui entre depuis le bord. Exact (programmation dynamique) et mis en mémoire : sur une
 * ville, presque tous les carrés sont l'un de quelques dizaines de motifs.
 */
export const COTE = 9;
const BORD = COTE + 2;

export interface Remplissage {
  /** Coins haut-gauche des maisons, en [colonne, rangée] dans le carré. */
  maisons: [number, number][];
  /** Cases de la voie d'accès, même repère. */
  voie: [number, number][];
}

const memoire = new Map<string, Remplissage>();
const MEMOIRE_MAX = 50_000;

/** Une maison en tête de rangée, sur l'occupation glissante des trois rangées suivantes. */
const EMPREINTE = 7 | (7 << COTE) | (7 << (2 * COTE));
const DERNIERE = 7 * COTE; // au-delà, une maison sortirait du carré

/**
 * @param libre 81 cases du carré, 1 = constructible et libre
 * @param rue 11 × 11 cases, le carré et sa bordure, 1 = rue
 */
export function remplirCarre(libre: Uint8Array, rue: Uint8Array): Remplissage {
  const cle = libre.join("") + rue.join("");
  const connu = memoire.get(cle);
  if (connu) return connu;

  let meilleur = 0;
  let resultat: Remplissage = { maisons: [], voie: [] };
  const essayer = (voie: [number, number][]) => {
    const f = libre.slice(), r = rue.slice();
    if (voie.length) {
      const [x0, y0] = voie[0];
      const k = (y0 + 1) * BORD + x0 + 1;
      if (!(rue[k - 1] || rue[k + 1] || rue[k - BORD] || rue[k + BORD])) return;
      for (const [x, y] of voie) {
        if (!f[y * COTE + x]) return;
        f[y * COTE + x] = 0;
        r[(y + 1) * BORD + x + 1] = 1;
      }
    }
    // valeur de chaque coin : 100 la maison, un rien de plus quand elle s'aligne sur la trame de 3
    const valeur = new Int16Array(COTE * COTE);
    const couvertes = new Uint8Array(COTE * COTE);
    for (let y = 0; y <= COTE - 3; y++) for (let x = 0; x <= COTE - 3; x++) {
      let tient = true, touche = false;
      for (let j = 0; j < 3 && tient; j++) for (let i = 0; i < 3; i++) if (!f[(y + j) * COTE + x + i]) { tient = false; break; }
      if (!tient) continue;
      for (let i = 0; i < 3; i++) {
        if (r[y * BORD + x + 1 + i] || r[(y + 4) * BORD + x + 1 + i] || r[(y + 1 + i) * BORD + x] || r[(y + 1 + i) * BORD + x + 4]) touche = true;
      }
      if (!touche) continue;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) couvertes[(y + j) * COTE + x + i] = 1;
      valeur[y * COTE + x] = 100 + (x % 3 ? 0 : 2) + (y % 3 ? 0 : 2);
    }
    // une voie ne vaut que par une maison de plus : pas la peine de chercher si la place manque
    if (Math.floor(couvertes.reduce((a, b) => a + b, 0) / 9) <= resultat.maisons.length) return;

    const vu = new Map<number, number>();
    const mieux = (c: number, occ: number): number => {
      while (c < DERNIERE && (!valeur[c] || occ & 1)) { c++; occ >>>= 1; }
      if (c >= DERNIERE) return 0;
      const etat = occ * 64 + c;
      const deja = vu.get(etat);
      if (deja !== undefined) return deja;
      let v = mieux(c + 1, occ >>> 1);
      if (!(occ & EMPREINTE)) v = Math.max(v, valeur[c] + mieux(c + 1, (occ | EMPREINTE) >>> 1));
      vu.set(etat, v);
      return v;
    };
    const total = mieux(0, 0) - voie.length;
    if (total <= meilleur) return;
    meilleur = total;
    const maisons: [number, number][] = [];
    for (let c = 0, occ = 0; c < DERNIERE; c++, occ >>>= 1) {
      if (!valeur[c] || occ & EMPREINTE) continue;
      if (valeur[c] + mieux(c + 1, (occ | EMPREINTE) >>> 1) >= mieux(c + 1, occ >>> 1)) {
        maisons.push([c % COTE, Math.floor(c / COTE)]);
        occ |= EMPREINTE;
      }
    }
    resultat = { maisons, voie };
  };

  essayer([]);
  const place = libre.reduce((a, b) => a + b, 0);
  for (const longueur of [3, 4, 6]) for (let c = 0; c < COTE; c++) {
    if (resultat.maisons.length * 9 + 9 > place) break; // plus une maison à gagner
    const pas = Array.from({ length: longueur }, (_, k) => k);
    essayer(pas.map((k) => [c, k]));
    essayer(pas.map((k) => [c, COTE - 1 - k]));
    essayer(pas.map((k) => [k, c]));
    essayer(pas.map((k) => [COTE - 1 - k, c]));
  }
  if (memoire.size > MEMOIRE_MAX) memoire.clear();
  memoire.set(cle, resultat);
  return resultat;
}
