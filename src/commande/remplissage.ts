/**
 * REMPLIR UN BLOC (9 × 9, 6 × 18…) : le plus de maisons 3 × 3 contre une rue, au choix avec une voie
 * d'accès qui entre depuis le bord. Exact (programmation dynamique) et mis en mémoire : sur une
 * ville, presque tous les carrés sont l'un de quelques dizaines de motifs.
 */
/** Côtés d'un bloc entre quatre rues ; `w` ne dépasse pas 9 (occupation sur 27 bits), voir `remplirCarre`. */
export interface Bloc { w: number; h: number }
export const CARRE: Bloc = { w: 9, h: 9 };

export interface Remplissage {
  /** Coins haut-gauche des maisons, en [colonne, rangée] dans le carré. */
  maisons: [number, number][];
  /** Cases de la voie d'accès, même repère. */
  voie: [number, number][];
}

/** Longueurs de voie d'accès essayées, case par case. */
const VOIES = [[0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 3, 4, 5]];

const memoire = new Map<string, Remplissage>();
const MEMOIRE_MAX = 50_000;

// États déjà calculés de la recherche : table à adressage ouvert, vidée en changeant de tampon.
const TABLE = 1 << 16, TABLE_PLEINE = TABLE * 0.75;
const tampons = new Int32Array(TABLE), cases = new Int32Array(TABLE), occupations = new Int32Array(TABLE), valeurs = new Int32Array(TABLE);
let tampon = 0;

// Tampons de travail d'un essai, réutilisés : il y en a des dizaines par bloc.
const CASES_MAX = 9 * 27;
const f = new Uint8Array(CASES_MAX), r = new Uint8Array(11 * 29), couvertes = new Uint8Array(CASES_MAX), valeur = new Int16Array(CASES_MAX);

/** Les cases à 0 ou 1 en texte compact, 15 par caractère. */
const enTexte = (a: Uint8Array): string => {
  let s = "", m = 1;
  for (let i = 0; i < a.length; i++) { m = (m << 1) | a[i]; if (m & 0x8000) { s += String.fromCharCode(m & 0x7fff); m = 1; } }
  return s + String.fromCharCode(m);
};

/**
 * @param libre les cases du bloc, 1 = constructible et libre
 * @param rue le bloc et sa bordure d'une case, 1 = rue
 */
export function remplirCarre(libre: Uint8Array, rue: Uint8Array, { w: L, h: H }: Bloc = CARRE): Remplissage {
  if (L > 9) { // couché : on remplit son miroir debout
    const miroir = (a: Uint8Array, w: number, h: number) => { const m = new Uint8Array(w * h); for (let k = 0; k < m.length; k++) m[(k % w) * h + Math.floor(k / w)] = a[k]; return m; };
    const r = remplirCarre(miroir(libre, L, H), miroir(rue, L + 2, H + 2), { w: H, h: L });
    const echange = (l: [number, number][]) => l.map(([x, y]): [number, number] => [y, x]);
    return { maisons: echange(r.maisons), voie: echange(r.voie) };
  }
  const BORD = L + 2;
  // une maison en tête de rangée, sur l'occupation glissante des trois rangées suivantes
  const EMPREINTE = 7 | (7 << L) | (7 << (2 * L));
  const DERNIERE = (H - 2) * L; // au-delà, une maison sortirait du bloc
  const cle = `${L} ${H} ${enTexte(libre)}${enTexte(rue)}`;
  const connu = memoire.get(cle);
  if (connu) return connu;

  let meilleur = 0;
  let resultat: Remplissage = { maisons: [], voie: [] };
  const essayer = (voie: [number, number][]) => {
    if (voie.length) {
      const [x0, y0] = voie[0];
      const k = (y0 + 1) * BORD + x0 + 1;
      if (!(rue[k - 1] || rue[k + 1] || rue[k - BORD] || rue[k + BORD])) return;
      for (const [x, y] of voie) if (!libre[y * L + x]) return;
    }
    f.set(libre);
    r.set(rue);
    if (voie.length) {
      for (const [x, y] of voie) {
        f[y * L + x] = 0;
        r[(y + 1) * BORD + x + 1] = 1;
      }
    }
    // valeur de chaque coin : 100 la maison, un rien de plus quand elle s'aligne sur la trame de 3
    valeur.fill(0);
    couvertes.fill(0);
    let surface = 0;
    for (let y = 0; y <= H - 3; y++) for (let x = 0; x <= L - 3; x++) {
      let tient = true, touche = false;
      for (let j = 0; j < 3 && tient; j++) for (let i = 0; i < 3; i++) if (!f[(y + j) * L + x + i]) { tient = false; break; }
      if (!tient) continue;
      for (let i = 0; i < 3; i++) {
        if (r[y * BORD + x + 1 + i] || r[(y + 4) * BORD + x + 1 + i] || r[(y + 1 + i) * BORD + x] || r[(y + 1 + i) * BORD + x + 4]) touche = true;
      }
      if (!touche) continue;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (!couvertes[(y + j) * L + x + i]) { couvertes[(y + j) * L + x + i] = 1; surface++; }
      valeur[y * L + x] = 100 + (x % 3 ? 0 : 2) + (y % 3 ? 0 : 2);
    }
    // une voie ne vaut que par une maison de plus : pas la peine de chercher si la place manque
    if (Math.floor(surface / 9) <= resultat.maisons.length) return;

    tampon++;
    let remplies = 0;
    const mieux = (c: number, occ: number): number => {
      while (c < DERNIERE && (!valeur[c] || occ & 1)) { c++; occ >>>= 1; }
      if (c >= DERNIERE) return 0;
      let e = Math.imul(occ ^ (c << 24) ^ c, 0x9e3779b1) >>> 16;
      while (tampons[e] === tampon) {
        if (cases[e] === c && occupations[e] === occ) return valeurs[e];
        e = (e + 1) & (TABLE - 1);
      }
      let v = mieux(c + 1, occ >>> 1);
      if (!(occ & EMPREINTE)) v = Math.max(v, valeur[c] + mieux(c + 1, (occ | EMPREINTE) >>> 1));
      if (remplies < TABLE_PLEINE) { // pleine : on recalcule, le résultat est le même
        remplies++;
        while (tampons[e] === tampon) e = (e + 1) & (TABLE - 1); // les appels ci-dessus ont pu la prendre
        tampons[e] = tampon; cases[e] = c; occupations[e] = occ; valeurs[e] = v;
      }
      return v;
    };
    const total = mieux(0, 0) - voie.length;
    if (total <= meilleur) return;
    meilleur = total;
    const maisons: [number, number][] = [];
    for (let c = 0, occ = 0; c < DERNIERE; c++, occ >>>= 1) {
      if (!valeur[c] || occ & EMPREINTE) continue;
      if (valeur[c] + mieux(c + 1, (occ | EMPREINTE) >>> 1) >= mieux(c + 1, occ >>> 1)) {
        maisons.push([c % L, Math.floor(c / L)]);
        occ |= EMPREINTE;
      }
    }
    resultat = { maisons, voie };
  };

  essayer([]);
  const place = libre.reduce((a, b) => a + b, 0);
  for (const pas of VOIES) for (let c = 0; c < Math.max(L, H); c++) {
    const longueur = pas.length;
    if (resultat.maisons.length * 9 + 9 > place) break; // plus une maison à gagner
    if (c < L && longueur <= H) { essayer(pas.map((k) => [c, k])); essayer(pas.map((k) => [c, H - 1 - k])); }
    if (c < H && longueur <= L) { essayer(pas.map((k) => [k, c])); essayer(pas.map((k) => [L - 1 - k, c])); }
  }
  if (memoire.size > MEMOIRE_MAX) memoire.clear();
  memoire.set(cle, resultat);
  return resultat;
}
