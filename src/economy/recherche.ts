import donnees from "../data/recherche.generated.json";
import type { BuildingDef } from "../model/types";
import { economy, type BuildingEffect } from "./economy";

/**
 * ═══ L'ARBRE DE RECHERCHE ════════════════════════════════════════════════════════════
 *
 * Les technologies qui changent un plan, extraites du jeu (`tools/extraire_recherche.py`). Une
 * partie en a acquis une liste (des GUID) ; ce module en tire ce que les moteurs lisent :
 *  - `acquisDe` : productivité, fertilités ajoutées, eau, en chiffres ;
 *  - `catalogueDePartie` : le catalogue aux portées et aux débits d'eau de la partie ;
 *  - `avecRecherche` : entretien, ouvriers, combustible et effets de voisinage, le temps d'un calcul.
 * Sans recherche, rien ne change : les moteurs restent au jeu de base.
 */
interface Effet {
  type: "portee" | "productivite" | "combustible" | "fertilite" | "entretien" | "ouvriers" | "eauSource" | "eauConso" | "irrigation" | "voisinage";
  cibles: string[];
  valeur?: number;
  fertilite?: string;
  effet?: BuildingEffect;
}
export interface Technologie { guid: string; nom: string; cout: number; repetable?: boolean; effets: Effet[] }
interface Eau { conso: number; obligatoire: boolean; gain?: number }

export const TECHNOLOGIES = donnees.techs as Technologie[];
const EAU = donnees.eau as Record<string, Eau>;
const parGuid = new Map(TECHNOLOGIES.map((t) => [t.guid, t]));

/** Frontière : les GUID connus, sans doublon, dans l'ordre de l'arbre. */
export function normaliserRecherche(brut: unknown): string[] {
  const s = new Set(Array.isArray(brut) ? brut.map(String) : []);
  return TECHNOLOGIES.filter((t) => s.has(t.guid)).map((t) => t.guid);
}

export interface Acquis {
  /** Points de productivité par atelier ; s'ajoutent au dieu et à la saisie. */
  productivite: Record<string, number>;
  /** Fertilité que la recherche donne à toute île, et part de rendement (0,5) si l'île ne l'a pas. */
  fertilite: Record<string, number>;
  /** Fermes et mines que l'aqueduc peut servir : unités d'eau et points de productivité gagnés. */
  irrigation: Record<string, { conso: number; gain: number }>;
  /** Durée du combustible, en facteur (1,2 = +20 %). */
  combustible: Record<string, number>;
}

const cache = new Map<string, Acquis>();
export function acquisDe(techs: readonly string[] = []): Acquis {
  const cle = techs.join();
  const deja = cache.get(cle);
  if (deja) return deja;
  const productivite: Acquis["productivite"] = {}, fertilite: Acquis["fertilite"] = {}, irrigation: Acquis["irrigation"] = {}, combustible: Acquis["combustible"] = {};
  const conso = pourcentages(techs, "eauConso");
  for (const e of effetsDe(techs)) {
    if (e.type === "fertilite") fertilite[e.fertilite!] = Math.max(fertilite[e.fertilite!] ?? 0, e.valeur! / 100);
    for (const id of e.cibles) {
      if (e.type === "productivite") productivite[id] = (productivite[id] ?? 0) + e.valeur!;
      if (e.type === "combustible") combustible[id] = (combustible[id] ?? 1) + e.valeur! / 100;
      if (e.type === "irrigation") irrigation[id] = { conso: EAU[id].conso * (conso[id] ?? 1), gain: EAU[id].gain! };
    }
  }
  const out = { productivite, fertilite, irrigation, combustible };
  cache.set(cle, out);
  return out;
}

const effetsDe = (techs: readonly string[]): Effet[] => techs.flatMap((g) => parGuid.get(g)?.effets ?? []);

/** Facteur par bâtiment d'un type d'effet en pourcentage ; plusieurs technologies s'additionnent. */
function pourcentages(techs: readonly string[], type: Effet["type"]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of effetsDe(techs)) if (e.type === type) for (const id of e.cibles) out[id] = (out[id] ?? 1) + e.valeur! / 100;
  return out;
}

/** Le catalogue tel que la recherche le laisse : portées, eau fournie, eau consommée. */
export function catalogueDePartie(catalog: BuildingDef[], techs: readonly string[] = []): BuildingDef[] {
  const portee = pourcentages(techs, "portee"), source = pourcentages(techs, "eauSource"), conso = pourcentages(techs, "eauConso");
  if (![portee, source, conso].some((x) => Object.keys(x).length)) return catalog;
  return catalog.map((d) => {
    const k = portee[d.id];
    const eau = EAU[d.id]?.obligatoire && conso[d.id];
    if (!k && !source[d.id] && !eau) return d;
    return {
      ...d,
      ...(k && d.streetRange ? { streetRange: d.streetRange * k } : {}),
      ...(k && d.radius ? { radius: { ...d.radius, range: d.radius.range * k } } : {}),
      ...(source[d.id] ? { eauFournie: EAU_PAR_SOURCE * source[d.id] } : {}),
      ...(eau ? { eauConso: EAU[d.id].conso * eau } : {}),
    };
  });
}
/** `WaterVolumeSupply` d'une source d'aqueduc. */
export const EAU_PAR_SOURCE = 100;
/** Ce qu'une citerne prélève pour elle-même (sauvegardes : 10 par citerne). */
export const EAU_PAR_CITERNE = 10;

/**
 * Exécute `f` avec les tables d'`economy` (entretien, ouvriers, effets de voisinage, productivité
 * des mines) à la recherche donnée, puis les rend. `f` est SYNCHRONE : rien d'autre ne lit les
 * tables pendant ce temps, dans un worker comme sur le fil de l'interface.
 */
export function avecRecherche<T>(techs: readonly string[] | undefined, f: () => T): T {
  if (!techs?.length) return f();
  const { buildingUpkeep, buildingWorkforce, buildingEffects, productiviteAcquise, dureeCombustible } = economy;
  const entretien = pourcentages(techs, "entretien"), ouvriers = pourcentages(techs, "ouvriers"), portee = pourcentages(techs, "portee");
  const upkeep = { ...buildingUpkeep }, workforce = { ...buildingWorkforce }, effets: Record<string, BuildingEffect> = { ...buildingEffects };
  for (const [id, k] of Object.entries(entretien)) if (id in upkeep) upkeep[id] *= k;
  for (const [id, k] of Object.entries(ouvriers)) if (workforce[id]) workforce[id] = workforce[id].map((w) => ({ ...w, amount: w.amount * k }));
  for (const e of effetsDe(techs)) if (e.effet) for (const id of e.cibles) effets[id] = ajouterEffet(effets[id], e.effet);
  for (const [id, k] of Object.entries(portee)) if (effets[id]) effets[id] = { ...effets[id], range: effets[id].range * k };
  Object.assign(economy, { buildingUpkeep: upkeep, buildingWorkforce: workforce, buildingEffects: effets, productiviteAcquise: acquisDe(techs).productivite, dureeCombustible: acquisDe(techs).combustible });
  try {
    return f();
  } finally {
    Object.assign(economy, { buildingUpkeep, buildingWorkforce, buildingEffects, productiviteAcquise, dureeCombustible });
  }
}

/** Joint un effet à celui d'un bâtiment ; de nature différente (portée, cumul), il reste à part dans `plus`. */
function ajouterEffet(base: BuildingEffect | undefined, e: BuildingEffect): BuildingEffect {
  if (!base) return e;
  if (base.scope !== e.scope || base.stackable !== e.stackable || base.range !== e.range || base.minTier) return { ...base, plus: [...(base.plus ?? []), e] };
  const attrs = { ...base.attrs };
  for (const [k, v] of Object.entries(e.attrs)) attrs[k] = (attrs[k] ?? 0) + v;
  return { ...base, attrs };
}
