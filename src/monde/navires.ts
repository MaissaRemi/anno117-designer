import donnees from "../data/navires.generated.json";
import { islandById } from "../data/islands";
import { provinceDe, type ConfigurationMonde, type IleDuMonde } from "./configuration";
import type { Flux } from "./calcul";
import type { BienDebit } from "./repartition";

/**
 * NAVIRES PAR LIAISON. Durée d'un aller-retour réglée sur les heures de passage au port que le jeu
 * enregistre (17 sauvegardes, 50 routes à deux escales et un navire) : droite de régression
 * `119 s + 1,01 × 2 × distance / vitesse`, écart médian 12 %. Vent, détours et chargement compris.
 */

export interface Navire { guid: string; nom: string; vitesse: number; cales: number; entretien: number; /** Modules au plus ; chacun occupe une cale [FICHIERS]. */ modules: number }
export const NAVIRES: readonly Navire[] = donnees.navires;
/** La trirème : la coque la plus employée dans les sauvegardes mesurées. */
export const NAVIRE_PAR_DEFAUT = "37223";

/** Temps aux deux ports, par aller-retour, en secondes [SAUVEGARDES]. */
const ESCALES = 120;
/** Entre provinces, chemin parcouru sur les deux cartes, en cases et par trajet [SAUVEGARDES : quatre routes]. */
const APPROCHE = 3000;

export interface Liaison {
  a: string;
  b: string;
  /** Ce qui part de `a`, puis de `b`. */
  aller: BienDebit[];
  retour: BienDebit[];
  /** Durée d'un aller-retour en minutes ; absente quand la position d'une île est inconnue. */
  minutes?: number;
  navires?: number;
}

function centre(i: IleDuMonde): { x: number; y: number } | undefined {
  const t = islandById(i.ileId)?.size;
  return i.position && t ? { x: i.position.x + t.w / 2, y: i.position.y + t.h / 2 } : undefined;
}

/** Durée d'un aller-retour entre deux îles, en minutes. */
export function allerRetour(a: IleDuMonde, b: IleDuMonde, n: Navire): number | undefined {
  if (provinceDe(a) !== provinceDe(b)) {
    const passage = donnees.passage.secondes * donnees.passage.vitesse / n.vitesse;
    return (ESCALES + 2 * (passage + APPROCHE / n.vitesse)) / 60;
  }
  const p = centre(a), q = centre(b);
  return p && q ? (ESCALES + 2 * Math.hypot(p.x - q.x, p.y - q.y) / n.vitesse) / 60 : undefined;
}

/**
 * Une cale porte un seul bien et une pile au plus : chaque bien occupe donc au moins une cale. Le
 * même navire sert l'aller et le retour, le sens le plus chargé décide.
 */
export function liaisons(flux: readonly Flux[], c: ConfigurationMonde, n: Navire, modules = 0): Liaison[] {
  const libres = n.cales - Math.min(modules, n.modules);
  const ile = new Map(c.iles.map((i) => [i.cle, i]));
  const par = new Map<string, Liaison>();
  for (const f of flux) {
    const [a, b] = [f.de, f.vers].sort();
    const l = par.get(`${a}>${b}`) ?? { a, b, aller: [], retour: [] };
    (f.de === a ? l.aller : l.retour).push({ good: f.good, parMinute: f.parMinute });
    par.set(`${a}>${b}`, l);
  }
  for (const l of par.values()) {
    const a = ile.get(l.a), b = ile.get(l.b);
    const minutes = a && b ? allerRetour(a, b, n) : undefined;
    if (minutes === undefined) continue;
    const cales = (biens: BienDebit[]) => biens.reduce((s, x) => s + Math.ceil(x.parMinute * minutes / donnees.pile), 0);
    l.minutes = minutes;
    l.navires = Math.ceil(Math.max(cales(l.aller), cales(l.retour)) / libres);
  }
  const total = (l: Liaison) => [...l.aller, ...l.retour].reduce((s, x) => s + x.parMinute, 0);
  return [...par.values()].sort((x, y) => total(y) - total(x));
}
