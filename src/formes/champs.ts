import { FIELD, FREE, type Occ } from "../prodlayout/occupancy";

/**
 * PARTAGE DU TERRAIN LIBRE ENTRE LES FERMES : à chacune un champ d'un seul tenant, au compte exact.
 *
 * `prodlayout/fields.ts` fait pousser les champs l'un après l'autre : le premier coupe la place du
 * suivant, et il faut une boîte plus grande. Ici ils poussent ensemble, puis une ferme à court
 * reçoit des cases de proche en proche : sa voisine lui en cède une, et se sert plus loin.
 */

export interface Ferme { x: number; y: number; w: number; h: number; cases: number; rayon: number }

/**
 * Rend les cases de chaque ferme (et les marque FIELD), ou `null` si l'une n'est pas servie.
 * `depart` : champs déjà là, à garder autant que possible (leurs cases sont FREE dans `o`).
 */
export function faireChamps(o: Occ, fermes: Ferme[], depart?: number[][]): number[][] | null {
  const n = o.w * o.h;
  const voisines = (i: number): number[] => {
    const x = i % o.w;
    const v: number[] = [];
    if (x > 0) v.push(i - 1);
    if (x < o.w - 1) v.push(i + 1);
    if (i >= o.w) v.push(i - o.w);
    if (i + o.w < n) v.push(i + o.w);
    return v;
  };
  let libres = 0;
  for (let i = 0; i < n; i++) if (o.cell[i] === FREE) libres++;
  if (libres < fermes.reduce((s, f) => s + f.cases, 0)) return null;

  const aPortee = (i: number, f: Ferme) => {
    const x = i % o.w, y = (i / o.w) | 0;
    return Math.max(f.x - x, x - f.x - f.w + 1, f.y - y, y - f.y - f.h + 1) <= f.rayon;
  };
  const bords = fermes.map((f) => {
    const b: number[] = [];
    const voir = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < o.w && y < o.h && o.cell[y * o.w + x] === FREE) b.push(y * o.w + x); };
    for (let i = 0; i < f.w; i++) { voir(f.x + i, f.y - 1); voir(f.x + i, f.y + f.h); }
    for (let j = 0; j < f.h; j++) { voir(f.x - 1, f.y + j); voir(f.x + f.w, f.y + j); }
    return new Set(b);
  });
  if (bords.some((b) => !b.size)) return null;

  const a = new Int16Array(n).fill(-1); // ferme propriétaire
  // marques et file des parcours ci-dessous, une valeur de `tour` par parcours
  const marque = new Int32Array(n), file = new Int32Array(n);
  let tour = 0;
  const parts = fermes.map(() => new Set<number>());
  const prendre = (k: number, i: number) => { a[i] = k; parts[k].add(i); };
  const rendre = (k: number, i: number) => { a[i] = -1; parts[k].delete(i); };
  const libre = (i: number) => o.cell[i] === FREE && a[i] < 0;

  // 1. pousse simultanée, la moins servie d'abord
  const files = bords.map((b, k) => {
    // d'un champ entamé, seul le plus grand morceau encore contre la ferme est gardé
    tour++;
    for (const i of depart?.[k] ?? []) if (o.cell[i] === FREE) marque[i] = tour;
    let garde: number[] = [];
    for (const g of b) {
      if (marque[g] !== tour) continue;
      marque[g] = 0;
      const m = [g];
      for (let q = 0; q < m.length; q++) {
        const i = m[q], x = i % o.w;
        if (x > 0 && marque[i - 1] === tour) { marque[i - 1] = 0; m.push(i - 1); }
        if (x < o.w - 1 && marque[i + 1] === tour) { marque[i + 1] = 0; m.push(i + 1); }
        if (i >= o.w && marque[i - o.w] === tour) { marque[i - o.w] = 0; m.push(i - o.w); }
        if (i + o.w < n && marque[i + o.w] === tour) { marque[i + o.w] = 0; m.push(i + o.w); }
      }
      if (m.length > garde.length) garde = m;
    }
    for (const i of garde) prendre(k, i);
    if (garde.length) return garde.flatMap(voisines);
    const g = [...b];
    return [g[g.length >> 1]];
  });
  const tete = fermes.map(() => 0);
  for (;;) {
    let k = -1;
    for (let j = 0; j < fermes.length; j++) {
      if (parts[j].size >= fermes[j].cases || tete[j] >= files[j].length) continue;
      if (k < 0 || parts[j].size / fermes[j].cases < parts[k].size / fermes[k].cases) k = j;
    }
    if (k < 0) break;
    const i = files[k][tete[k]++];
    if (!libre(i) || !aPortee(i, fermes[k])) continue;
    prendre(k, i);
    files[k].push(...voisines(i));
  }

  /** Le champ k est-il d'un seul tenant et contre sa ferme ? */
  const entier = (k: number): boolean => {
    const p = parts[k];
    if (!p.size) return true;
    let fin = 0, contre = false;
    tour++;
    const voir = (i: number) => { if (a[i] === k && marque[i] !== tour) { marque[i] = tour; file[fin++] = i; } };
    for (const i of p) { voir(i); break; }
    for (let q = 0; q < fin; q++) {
      const i = file[q], x = i % o.w;
      contre ||= bords[k].has(i);
      if (x > 0) voir(i - 1);
      if (x < o.w - 1) voir(i + 1);
      if (i >= o.w) voir(i - o.w);
      if (i + o.w < n) voir(i + o.w);
    }
    return contre && fin === p.size;
  };
  /** Cases où le champ k peut s'étendre. */
  const lisiere = (k: number): number[] => {
    const s: number[] = parts[k].size ? [] : [...bords[k]];
    tour++;
    const voir = (v: number) => { if (a[v] !== k && o.cell[v] === FREE && marque[v] !== tour) { marque[v] = tour; s.push(v); } };
    for (const i of parts[k]) {
      const x = i % o.w;
      if (x > 0) voir(i - 1);
      if (x < o.w - 1) voir(i + 1);
      if (i >= o.w) voir(i - o.w);
      if (i + o.w < n) voir(i + o.w);
    }
    return s.filter((i) => aPortee(i, fermes[k]));
  };

  // 2. les manques, case par case, par une chaîne de cessions jusqu'à du terrain libre
  for (let k = 0; k < fermes.length; k++) while (parts[k].size < fermes[k].cases) {
    const venu = new Map<number, { de: number; cede: number }>([[k, { de: -1, cede: -1 }]]);
    let fini = false;
    for (const [j] of venu) {
      const bord = lisiere(j);
      const l = bord.find((i) => a[i] < 0);
      if (l !== undefined) {
        const faits: { k: number; i: number; pris: boolean }[] = [];
        prendre(j, l); faits.push({ k: j, i: l, pris: true });
        for (let c = j; venu.get(c)!.de >= 0; c = venu.get(c)!.de) {
          const { de, cede } = venu.get(c)!;
          rendre(c, cede); faits.push({ k: c, i: cede, pris: false });
          prendre(de, cede); faits.push({ k: de, i: cede, pris: true });
        }
        if ([...venu.keys()].every(entier)) { fini = true; break; }
        for (const f of faits.reverse()) if (f.pris) rendre(f.k, f.i); else prendre(f.k, f.i);
        continue;
      }
      for (const i of bord) {
        const v = a[i];
        if (v < 0 || venu.has(v)) continue;
        rendre(v, i);
        const ok = parts[v].size > 0 && entier(v);
        prendre(v, i);
        if (ok) venu.set(v, { de: j, cede: i });
      }
    }
    if (!fini) return null;
  }
  for (const p of parts) for (const i of p) o.cell[i] = FIELD;
  return parts.map((p) => [...p]);
}
