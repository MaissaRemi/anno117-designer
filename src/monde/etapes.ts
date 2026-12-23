import donnees from "../data/couts.generated.json";
import { economy, intrantsDe, pickProducer, residentialChain, type Tier } from "../economy/economy";
import { DEFAULT_ROAD_TYPE } from "../engine/roads";
import { FACTEUR_CONSOMMATION, palierParDefaut, provinceDe, type ConfigurationMonde } from "./configuration";
import type { IleCalculee, ResultatMonde } from "./calcul";
import type { BienDebit } from "./repartition";

/**
 * ORDRE DE CONSTRUCTION. Une maison ne quitte un palier que si les biens de CE palier arrivent :
 * chaque palier des villes fait une étape, qui réunit les productions qu'il est le premier à
 * réclamer, matières et biens d'ouvriers compris.
 *
 * shortcut: les productions sont au débit du plan FINAL ; `demande` dit ce que les villes consomment
 * vraiment à l'étape.
 */

type Cout = Record<string, number>;
const COUTS = donnees as unknown as {
  batiments: Record<string, Cout>; citernes: string[]; maisons: Record<string, Cout>;
  routes: Record<string, Record<string, Cout>>; aqueducs: Record<string, Cout>; depart: number[];
};
/** Argent de départ d'une partie, selon son réglage : du plus généreux au plus dur. */
export const ARGENT_DE_DEPART: readonly number[] = COUTS.depart;
/** Le bien « Deniers » des coûts : l'argent. */
export const ARGENT = "1010017";

export interface EtapeMonde {
  /** Paliers atteints par les villes à cette étape (deux provinces : deux noms possibles). */
  paliers: string[];
  /** Îles à lancer ou à compléter, fournisseurs d'abord. */
  iles: { cle: string; biens: BienDebit[] }[];
  /** Biens de cette étape que le monde ne produit pas assez. */
  manquants: BienDebit[];
  /** Ce que les villes consomment à cette étape, chaque maison au plus haut palier déjà ouvert. */
  demande: BienDebit[];
  /** Ce que coûtent les bâtiments, routes et conduites de l'étape (GUID de bien → quantité, `ARGENT` compris). */
  cout: Cout;
}

const PALIER_DE = new Map(economy.tiers.filter((t) => t.residenceId).map((t) => [t.residenceId!, t]));

/**
 * Le coût de chaque étape pour une île. Une maison paie sa construction, puis chaque amélioration à
 * l'étape de son palier ; un atelier attend l'étape de son bien, un service celle du palier qui le
 * réclame ; le reste (rues en terre, entrepôts) vient au début de l'île.
 */
function coutDeLIle(i: IleCalculee, region: string, chaine: Tier[], rang: ReadonlyMap<string, number>, etapes: Cout[]): void {
  if (!i.plan) return;
  const fin = etapes.length - 1;
  const debut = i.role === "principale" ? 0 : Math.min(fin, ...i.produit.map((p) => rang.get(p.good) ?? fin));
  // une matière faite sur place suit le bien livré le plus tôt qui l'emploie
  const matieres = i.produit.map((p) => [rang.get(p.good) ?? fin, ingredients(p.good, region)] as const);
  const etapeDuBien = (g: string) => Math.min(rang.get(g) ?? Infinity, ...matieres.filter(([, m]) => m.has(g)).map(([k]) => k));
  const payer = (k: number, c: Cout | undefined, n = 1) => {
    if (!n) return;
    const e = etapes[Math.min(fin, Math.max(debut, k))];
    for (const [bien, q] of Object.entries(c ?? {})) e[bien] = (e[bien] ?? 0) + q * n;
  };
  const deLEau = Math.max(0, chaine.findIndex((t) => t.services.some((s) => s.building && COUTS.citernes.includes(s.building))));
  for (const b of i.plan.buildings) {
    const palier = PALIER_DE.get(b.defId);
    if (palier) {
      residentialChain(palier.guid).forEach((t, k) => payer(k, k ? COUTS.maisons[t.residenceId!] : COUTS.batiments[t.residenceId!]));
      continue;
    }
    const bien = economy.buildingProd[b.defId]?.outputs?.[0]?.good;
    const service = chaine.findIndex((t) => t.services.some((s) => s.building === b.defId));
    const k = bien ? etapeDuBien(bien) : service;
    payer(k === Infinity ? 0 : k, COUTS.batiments[b.defId]);
  }
  // on trace en terre, puis on pave dès qu'un service ou une maison de la ville emploie le matériau
  payer(0, COUTS.routes[region]?.terre, i.plan.roads.length);
  const type = i.plan.roadType ?? DEFAULT_ROAD_TYPE;
  if (type !== "terre") {
    const pave = COUTS.routes[region]?.[type], materiau = Object.keys(pave ?? {}).find((g) => g !== ARGENT)!;
    const k = chaine.findIndex((t) => COUTS.maisons[t.residenceId!]?.[materiau] || t.services.some((s) => s.building && COUTS.batiments[s.building]?.[materiau]));
    payer(k < 0 ? fin : k, pave, i.plan.roads.length);
  }
  payer(deLEau, COUTS.aqueducs[region], i.plan.aqueducts.length);
}

/** Toutes les matières d'un bien, chaîne entière. */
function ingredients(good: string, region: string, vus = new Set<string>()): Set<string> {
  const def = pickProducer(good, region);
  for (const g of def ? intrantsDe(def) : []) {
    if (!vus.has(g)) { vus.add(g); ingredients(g, region, vus); }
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

  const couts: Cout[] = Array.from({ length: nombre }, () => ({}));
  for (const i of r.iles) {
    const x = ile.get(i.cle);
    if (x) coutDeLIle(i, provinceDe(x), residentialChain(x.palier ?? palierParDefaut(provinceDe(x))), rang, couts);
  }
  const demandeA = (k: number): BienDebit[] => {
    const d = new Map<string, number>();
    for (const v of villes) for (const b of v.plan?.buildings ?? []) {
      const palier = PALIER_DE.get(b.defId);
      const ch = palier ? residentialChain(palier.guid) : [];
      for (const g of ch[Math.min(k, ch.length - 1)]?.goods ?? []) if (g.good) d.set(g.good, (d.get(g.good) ?? 0) + g.rate * FACTEUR_CONSOMMATION[c.reglages.consommation]);
    }
    return [...d].map(([good, parMinute]) => ({ good, parMinute })).sort((a, b) => b.parMinute - a.parMinute);
  };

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
      demande: demandeA(k),
      cout: couts[k],
    };
  });
}
