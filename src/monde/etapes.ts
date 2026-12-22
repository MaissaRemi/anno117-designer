import { economy, pickProducer, residentialChain, type Tier } from "../economy/economy";
import { palierParDefaut, provinceDe, type ConfigurationMonde } from "./configuration";
import type { ResultatMonde } from "./calcul";
import type { BienDebit } from "./repartition";

/**
 * ORDRE DE CONSTRUCTION. Une maison ne quitte un palier que si les biens de CE palier arrivent :
 * chaque palier des villes fait une étape, qui réunit les productions qu'il est le premier à
 * réclamer, matières et biens d'ouvriers compris.
 *
 * shortcut: débits du plan FINAL, et ni argent de départ ni matériaux de construction ; à revoir
 * si le joueur veut des quantités par étape.
 */

export interface EtapeMonde {
  /** Paliers atteints par les villes à cette étape (deux provinces : deux noms possibles). */
  paliers: string[];
  /** Îles à lancer ou à compléter, fournisseurs d'abord. */
  iles: { cle: string; biens: BienDebit[] }[];
  /** Biens de cette étape que le monde ne produit pas assez. */
  manquants: BienDebit[];
}

/** Toutes les matières d'un bien, chaîne entière. */
function ingredients(good: string, region: string, vus = new Set<string>()): Set<string> {
  const def = pickProducer(good, region);
  for (const i of (def && economy.buildingProd[def]?.inputs) || []) {
    if (!vus.has(i.good)) { vus.add(i.good); ingredients(i.good, region, vus); }
  }
  return vus;
}

export function etapesDuMonde(c: ConfigurationMonde, r: ResultatMonde): EtapeMonde[] {
  const ile = new Map(c.iles.map((i) => [i.cle, i]));
  const villes = r.iles.filter((i) => i.role === "principale" && ile.has(i.cle));
  const chaines: Tier[][] = villes.map((v) => {
    const i = ile.get(v.cle)!;
    return residentialChain(i.palier ?? palierParDefaut(provinceDe(i)));
  });
  const nombre = Math.max(0, ...chaines.map((x) => x.length));
  if (!nombre) return [];

  const rang = new Map<string, number>();
  const avancer = (good: string, k: number): boolean => {
    if (k >= (rang.get(good) ?? Infinity)) return false;
    rang.set(good, k);
    return true;
  };
  villes.forEach((v, n) => {
    for (const b of v.consomme) {
      const k = chaines[n].findIndex((t) => t.goods.some((x) => x.good === b.good));
      avancer(b.good, k < 0 ? chaines[n].length - 1 : k);
    }
  });
  // ce qu'une île de production fait venir suit ce qu'elle produit
  const productrices = r.iles.filter((i) => i.role === "production" && ile.has(i.cle)).map((i) => {
    const region = provinceDe(ile.get(i.cle)!);
    return { i, matieres: i.produit.map((p) => [p.good, ingredients(p.good, region)] as const), chaine: residentialChain(palierParDefaut(region)) };
  });
  for (let change = true; change;) {
    change = false;
    for (const { i, matieres, chaine } of productrices) {
      const debut = Math.min(...i.produit.map((p) => rang.get(p.good) ?? Infinity));
      if (debut === Infinity) continue;
      for (const b of i.consomme) {
        const usages = matieres.filter(([, m]) => m.has(b.good)).map(([g]) => rang.get(g) ?? Infinity);
        // bien d'ouvrier : pas avant que l'île tourne, ni avant le palier qui le réclame
        const palier = chaine.findIndex((t) => t.goods.some((x) => x.good === b.good));
        if (palier >= 0) usages.push(Math.max(debut, palier));
        if (avancer(b.good, Math.min(nombre - 1, ...usages))) change = true;
      }
    }
  }

  return Array.from({ length: nombre }, (_, k) => {
    const reste = r.iles
      .map((i) => ({ cle: i.cle, biens: i.produit.filter((b) => (rang.get(b.good) ?? nombre - 1) === k) }))
      .filter((x) => x.biens.length)
      .sort((x, y) => y.biens.reduce((s, b) => s + b.parMinute, 0) - x.biens.reduce((s, b) => s + b.parMinute, 0));
    const iles: EtapeMonde["iles"] = [];
    while (reste.length) {
      // la première dont aucun fournisseur de l'étape n'attend encore ; deux îles qui se servent
      // l'une l'autre : la plus grosse d'abord
      const attend = (cle: string) => r.flux.some((f) => f.vers === cle && rang.get(f.good) === k && reste.some((x) => x.cle === f.de && x.cle !== cle));
      iles.push(...reste.splice(Math.max(0, reste.findIndex((x) => !attend(x.cle))), 1));
    }
    return {
      paliers: [...new Set(chaines.flatMap((x) => (x[k] ? [x[k].name] : [])))],
      iles,
      manquants: r.deficits.filter((d) => rang.get(d.good) === k).map(({ good, parMinute }) => ({ good, parMinute })),
    };
  });
}
