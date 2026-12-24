import type { BuildingDef, GridShape, Layout, RoadTile } from "../model/types";
import type { DefLookup } from "../engine/rules";
import { rootedRoadSet, roadConnected } from "../engine/rules";
import { planQuality, type PlanQuality } from "../optimizer/planQuality";
import { pruneDeadEnds } from "../optimizer/roadCleanup";
import type { Commande, ImportObjectif, LigneObjectif } from "./nomenclature";
import type { DispositionOpts, LignePosee, PlanQuartiers } from "./disposition";
import { disposerQuartiers } from "./ilots";
import { executer, type Calcul } from "../calcul/taches";
import { calculCarres } from "./carres";
import { avecVoisins } from "./comptes";
import { emplacementsDesSources, irriguer } from "./irrigation";
import { acquisDe } from "../economy/recherche";
import { calculProduction, type PlanProduction } from "./production";
import { economy, tierByGuid, upkeepOf } from "../economy/economy";
import { workforceGrant, type Difficulty } from "../economy/workforce";

/** L'entretien se compte sur les bâtiments réellement posés, comme pour une île principale. */
function argentDe(impots: number, buildings: Layout["buildings"], facteurEntretien = 1): Argent {
  const entretien = Math.round(buildings.reduce((s, b) => s + upkeepOf(b.defId), 0) * facteurEntretien);
  return { impots, entretien, net: impots - entretien };
}

export interface MainOeuvre { demande: Record<string, number>; offre: Record<string, number>; manque: Record<string, number> }

/**
 * La main-d'œuvre du plan POSÉ, par palier : ce que réclament les bâtiments posés, ce qu'offrent
 * les maisons posées et le comptoir. Le devis la calculait sur ses propres comptes ; or la pose
 * met plus de services que lui (35 pour 23 sur une petite île), des entrepôts qu'il ignore, et
 * parfois moins de maisons : en jeu, les ateliers tournaient au ralenti sans que le plan le dise.
 */
export function mainOeuvrePosee(
  buildings: Layout["buildings"], habitantsParPalier: Record<string, number>, facteurEntretien = 1,
  ouvriersComptoir?: Difficulty,
): MainOeuvre {
  const demande: Record<string, number> = {}, offre: Record<string, number> = {}, manque: Record<string, number> = {};
  for (const b of buildings) {
    for (const w of economy.buildingWorkforce[b.defId] ?? []) demande[w.tier] = (demande[w.tier] ?? 0) + w.amount * facteurEntretien;
    for (const [g, n] of Object.entries(workforceGrant(b.defId, ouvriersComptoir))) offre[g] = (offre[g] ?? 0) + n;
  }
  for (const [g, pop] of Object.entries(habitantsParPalier)) offre[g] = (offre[g] ?? 0) + pop * (tierByGuid(g)?.factor ?? 0);
  for (const [g, d] of Object.entries(demande)) {
    const m = Math.ceil(d - (offre[g] ?? 0) - 1e-6);
    if (m > 0) manque[g] = m;
  }
  return { demande, offre, manque };
}

/**
 * ═══ PLANIFIER UNE COMMANDE : LA PORTE D'ENTRÉE ═══════════════════════════════════════
 *
 * Le joueur commande, le moteur dispose. Nomenclature (`nomenclature.ts`), quartiers en îlots
 * (`ilots.ts`), puis production posée autour de la ville (`production.ts`), sur la même île
 * et le même réseau routier. Le résultat est un `Layout` d'île en grille TUILE, et un rapport
 * qui dit, ligne par ligne, ce qui était demandé et ce qui est posé.
 */

/** Un bien de l'objectif, et le débit que le plan POSÉ en tire. */
export interface ObjectifPose extends LigneObjectif {
  /** Débit posé : le produit sur l'île, réduit par le maillon de sa chaîne le moins posé. */
  pose: number;
}

export interface Argent { impots: number; entretien: number; net: number }

export interface PlanCommande {
  layout: Layout;
  quartiers: PlanQuartiers;
  production: PlanProduction;
  /** Toutes les lignes de la nomenclature : demandé, posé. */
  lignes: LignePosee[];
  /** Usage du sol de toute l'île constructible. */
  qualite: PlanQuality;
  /** Objectif de production (île de production) : demandé, produit, posé ; et les imports. */
  objectif: ObjectifPose[];
  imports: ImportObjectif[];
  /** Argent par minute : impôts des maisons, entretien de TOUS les bâtiments posés. */
  argent: Argent;
  /** Main-d'œuvre de ce qui est posé (et non du devis). */
  mainOeuvre: MainOeuvre;
  /** Fermes et mines que l'aqueduc sert, sur celles que la recherche permet de servir. */
  arrosage?: Record<string, { servis: number; poses: number }>;
  /** Tout est posé, servi, et relié au comptoir. */
  servi: boolean;
  manques: string[];
  avertissements: string[];
}

/** Emplacements de terrain de l'île, par type. */
export function compterEmplacements(grid: GridShape): Record<string, number> {
  const n: Record<string, number> = {};
  for (const s of grid.slots ?? []) n[s.type] = (n[s.type] ?? 0) + 1;
  return n;
}

/** Part de l'objectif posée, sur le bien le moins bien tenu. */
export const tenue = (p: PlanCommande): number =>
  p.objectif.reduce((m, o) => Math.min(m, o.parMinute > 0 ? o.pose / o.parMinute : 1), 1);

/**
 * Planifie une commande. Quand la recherche amène l'eau aux fermes et aux mines, le devis la
 * suppose et la pose dit ce qui est servi : si l'objectif n'est plus tenu, on repose avec la part
 * vraiment servie, trois fois au plus, puis sans eau, et le meilleur plan reste.
 */
export function* calculCommande(
  grid: GridShape, commande: Commande, catalog: BuildingDef[], lookup: DefLookup, opts: DispositionOpts = {},
): Calcul<PlanCommande> {
  const mieux = yield* arroser(grid, commande, catalog, lookup, opts);
  // une citerne sert les fermes groupées : si l'eau est abandonnée, l'autre ordre de pose les rassemble
  if (mieux.arrosage || commande.arrosage || !mieux.objectif.length || !Object.keys(acquisDe(commande.recherche).irrigation).length) return mieux;
  const p = yield* arroser(grid, commande, catalog, lookup, { ...opts, fermesApres: true });
  return p.arrosage && tenue(p) >= tenue(mieux) && p.manques.length <= mieux.manques.length ? p : mieux;
}

/** `calculCommande` sur place, d'un seul fil. */
export const planifierCommande = (...a: Parameters<typeof calculCommande>): PlanCommande => executer(calculCommande(...a));

function* arroser(
  grid: GridShape, commande: Commande, catalog: BuildingDef[], lookup: DefLookup, opts: DispositionOpts,
): Calcul<PlanCommande> {
  let mieux = yield* poserCommande(grid, commande, catalog, lookup, opts);
  if (!mieux.arrosage || commande.arrosage) return mieux;
  let dernier = mieux;
  for (let essai = 1; essai <= 4 && !(tenue(mieux) >= 0.98 && !mieux.manques.length); essai++) {
    // chaque pose déplace les fermes et en sert une autre part : on suit la dernière, un peu en dessous
    const servies = Object.entries(dernier.arrosage ?? {}).filter(([, a]) => a.servis).map(([id, a]) => [id, (a.servis / a.poses) * (essai > 1 ? 0.8 : 1)]);
    const parts = essai < 4 ? Object.fromEntries(servies) : {};
    const p = yield* poserCommande(grid, { ...commande, arrosage: parts }, catalog, lookup, opts);
    if (tenue(p) > tenue(mieux) + 1e-6 || (tenue(p) > tenue(mieux) - 1e-6 && p.manques.length < mieux.manques.length)) mieux = p;
    if (!Object.keys(parts).length) break;
    dernier = p;
  }
  return mieux;
}

function* poserCommande(
  grid: GridShape,
  commande: Commande,
  catalog: BuildingDef[],
  lookup: DefLookup,
  opts: DispositionOpts,
): Calcul<PlanCommande> {
  // L'objectif de production se borne aux emplacements de l'île : ce qui n'y tient pas s'importe.
  if (commande.objectif?.length && !commande.emplacements) commande = { ...commande, emplacements: compterEmplacements(grid) };
  // La ville en carrés ne se prête pas à toute commande (aucune maison, pas de littoral) : les
  // îlots prennent alors le relais, et le plan le dit.
  let enCarres = commande.trame === "carres" ? yield* calculCarres(grid, commande, catalog, lookup, opts) : null;
  // un quartier d'ouvriers incomplet laisse des ateliers à l'arrêt : les îlots le logent peut-être
  if (enCarres?.manques.length && commande.objectif?.length) {
    const ilots = disposerQuartiers(grid, commande, catalog, lookup, opts);
    if (ilots.manques.length < enCarres.manques.length) enCarres = ilots;
  }
  let q = enCarres ?? disposerQuartiers(grid, commande, catalog, lookup, opts);
  if (commande.trame === "carres" && !enCarres && commande.maisons.some((l) => l.maisons > 0)) {
    q.avertissements.push("Aucun plan en carrés trouvé sur cette île : ville disposée en îlots");
  }
  const W = grid.w;
  const lignesProd = q.nomenclature.lignes
    .filter((l) => l.role === "production")
    .map((l) => ({ defId: l.defId, count: l.nombre }));

  // Une commande sans maison n'a pas de réseau : on amorce une case de route contre le
  // comptoir, pour que la production ait de quoi s'y raccorder.
  let routesVille: RoadTile[] = q.layout.roads;
  const k = q.ile.comptoir;
  if (!routesVille.length && k) {
    const bord: [number, number][] = [];
    for (let i = 0; i < k.w; i++) bord.push([k.x + i, k.y - 1], [k.x + i, k.y + k.h]);
    for (let j = 0; j < k.h; j++) bord.push([k.x - 1, k.y + j], [k.x + k.w, k.y + j]);
    const amorce = bord.find(([x, y]) => x >= 0 && y >= 0 && x < W && y < grid.h && q.ile.base.usable[y * W + x]);
    if (amorce) routesVille = [{ x: amorce[0], y: amorce[1] }];
  }

  const eau = q.nomenclature.arrosage;
  const p = yield* calculProduction(
    grid, q.ile.base, { buildings: q.layout.buildings, roads: routesVille, aqueducts: q.layout.aqueducts },
    lignesProd, catalog, lookup, { region: commande.region, centre: q.ile.centre, fermesApres: opts.fermesApres, ...(eau ? { reserves: emplacementsDesSources(grid, eau, lookup) } : {}) },
  );

  const buildings = [...q.layout.buildings, ...p.buildings];
  q = avecVoisins(q, buildings, lookup);
  const vus = new Set<number>();
  const roads: RoadTile[] = [];
  for (const r of [...routesVille, ...p.roads]) {
    const c = r.y * W + r.x;
    if (!vus.has(c)) { vus.add(c); roads.push(r); }
  }
  let layout: Layout = {
    grid, buildings, roads: pruneDeadEnds(grid, buildings, roads, lookup).roads,
    fields: [...q.layout.fields, ...p.fields], aqueducts: q.layout.aqueducts ?? [],
    roadType: commande.routes,
  };

  const manques = [...q.manques, ...p.manques];
  const irrigation = eau && irriguer(layout, Object.fromEntries(Object.entries(eau.ateliers).map(([id, a]) => [id, a.conso])), lookup, {
    heights: opts.heights, ...(k ? { comptoir: k } : {}),
  });
  if (irrigation) layout = irrigation.layout;
  // Le verdict d'accès porte sur le plan ENTIER : la production se raccorde au réseau de la
  // ville, la ville au comptoir.
  const { set: racine, hasRoot } = rootedRoadSet(layout, lookup);
  if (hasRoot) {
    const coupes = layout.buildings.filter((b) => !roadConnected(layout, lookup, b, racine));
    const prod = new Set(p.buildings.map((b) => b.uid));
    const coupesProd = coupes.filter((b) => prod.has(b.uid));
    if (coupesProd.length) {
      const noms = [...new Set(coupesProd.map((b) => lookup(b.defId)?.name ?? b.defId))].slice(0, 4);
      manques.push(`${coupesProd.length} bâtiment(s) de production sans accès au comptoir (${noms.join(", ")})`);
    }
  } else if (layout.buildings.length) {
    manques.push("Aucun comptoir : le réseau routier n'a pas de racine");
  }

  // La main-d'œuvre se lit sur ce qui est posé. « Loger » promettait de la loger : ce qui manque
  // est un manque du plan ; « signaler » demandait seulement de le dire.
  const mainOeuvre = mainOeuvrePosee(layout.buildings, q.habitantsParPalier, commande.facteurEntretien, commande.ouvriersComptoir);
  const avertissements = [...q.avertissements, ...p.avertissements];
  for (const [g, m] of Object.entries(mainOeuvre.manque)) {
    const texte = `Main-d'œuvre ${tierByGuid(g)?.name ?? g} : ${m} manquante(s) pour ce qui est posé (${Math.round(mainOeuvre.offre[g] ?? 0)} pour ${Math.round(mainOeuvre.demande[g])})`;
    (commande.mainOeuvre === "signaler" ? avertissements : manques).push(texte);
  }

  const posee = new Map(p.lignes.map((l) => [l.defId, l]));
  const objectif: ObjectifPose[] = q.nomenclature.objectif.map((o) => {
    let part = 1;
    for (const id of o.chaine) {
      const l = posee.get(id);
      if (!l || !(l.demande > 0)) continue;
      const a = eau?.ateliers[id];
      // l'aqueduc compte pour ce qu'il sert vraiment, le devis en supposait une part
      const servi = a ? (l.pose + (irrigation?.servis[id] ?? 0) * a.gain) / (l.demande * (1 + a.part * a.gain)) : l.pose / l.demande;
      part = Math.min(part, servi);
    }
    return { ...o, pose: Math.round(o.produit * part * 100) / 100 };
  });

  const arrosage = eau && Object.fromEntries(Object.keys(eau.ateliers).map((id) => [id, { servis: irrigation?.servis[id] ?? 0, poses: posee.get(id)?.pose ?? 0 }]));
  if (arrosage) {
    const [servis, poses] = Object.values(arrosage).reduce(([s, n], a) => [s + a.servis, n + a.poses], [0, 0]);
    avertissements.push(`Aqueduc : ${servis} ferme(s) et mine(s) sur ${poses} servies par une citerne`);
  }

  return {
    layout,
    ...(arrosage ? { arrosage } : {}),
    quartiers: q,
    production: p,
    objectif,
    imports: q.nomenclature.imports,
    argent: argentDe(q.impots ?? 0, layout.buildings, commande.facteurEntretien),
    mainOeuvre,
    lignes: [...q.lignes, ...p.lignes],
    qualite: planQuality(layout, grid, lookup),
    servi: manques.length === 0,
    manques,
    avertissements,
  };
}

/**
 * Ce qui traverse la frontière du worker : le plan à poser et le rapport, sans les masques
 * de grille (zone, île) qui pèsent plusieurs centaines de milliers de cases pour rien.
 */
export interface ResultatCommande {
  buildings: Layout["buildings"];
  roads: Layout["roads"];
  fields: Layout["fields"];
  aqueducts: NonNullable<Layout["aqueducts"]>;
  roadType: Layout["roadType"];
  lignes: LignePosee[];
  manques: string[];
  avertissements: string[];
  servi: boolean;
  habitants: number;
  maisonsParPalier: Record<string, number>;
  bilan: Record<string, number>;
  viable: boolean;
  argent: Argent;
  nomenclature: PlanQuartiers["nomenclature"];
  production: { blueprints: number; entrepots: number };
  objectif: ObjectifPose[];
  imports: ImportObjectif[];
  qualite: PlanQuality;
  zone: number;
}

export function resumer(p: PlanCommande): ResultatCommande {
  return {
    buildings: p.layout.buildings,
    roads: p.layout.roads,
    fields: p.layout.fields,
    aqueducts: p.layout.aqueducts ?? [],
    roadType: p.layout.roadType,
    lignes: p.lignes,
    manques: p.manques,
    avertissements: p.avertissements,
    servi: p.servi,
    habitants: p.quartiers.habitants,
    maisonsParPalier: p.quartiers.maisonsParPalier,
    bilan: p.quartiers.bilan,
    viable: p.quartiers.viable,
    argent: p.argent,
    nomenclature: p.quartiers.nomenclature,
    production: { blueprints: p.production.blueprints, entrepots: p.production.entrepots },
    objectif: p.objectif,
    imports: p.imports,
    qualite: p.qualite,
    zone: p.quartiers.zone.cases,
  };
}
