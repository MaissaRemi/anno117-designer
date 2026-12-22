import type { Tier } from "../economy/economy";
import { compileTierEvaluator } from "../economy/needsModel";
import type { BuildingDef } from "../model/types";
import type { DefLookup } from "../engine/rules";
import { planningRange, type RoadType } from "../engine/roads";

/**
 * CHOIX DE LA RECETTE DE SERVICES.
 *
 * Les catégories de besoins sont pures : Public et Wonders sont couvertes à 100 % par des
 * SERVICES, Food/Fashion/Household/Culture à 100 % par des BIENS (acheminés, donc acquis en
 * mode import). Choisir un plan revient donc à choisir, pour chaque catégorie-service, un
 * sous-ensemble de bâtiments dont les `SupplyWeight` franchissent les seuils des paliers à
 * QUITTER pour arriver à la cible (`needsModel.ts`) : pour un Patricien, ceux des Liberti, des
 * Plébéiens et des Equites. Temple, Bibliothèque et Amphithéâtre ne sont donc pas exigés ; ils
 * ajoutent des habitants, et c'est au moteur de dire s'ils valent leur sol.
 *
 * COMBIEN ÇA VAUT : mesuré sur celtic_island_large_07 (46 967 tuiles, eau routée),
 * 12 types = 212 copies = 30,2 % du sol → 49 385 habitants ; 4 types = 21 copies = 9,5 %
 * du sol → 73 313 habitants. **×1,48.** Aucun autre levier du projet n'en approche : la
 * géométrie routière plafonne à +3 %.
 *
 * COMMENT ON CHOISIT : surtout pas avec un modèle analytique. La « taxe foncière »
 * τ = emprise / (2·(portée − pas du peigne)²), c'est-à-dire la fraction d'île mangée par le
 * lattice d'un type, est un bon PRÉ-FILTRE mais un mauvais sélecteur : confrontée au moteur
 * réel sur 24 recettes, sa corrélation de rang n'est que de 0,45 et elle classe 10ᵉ la
 * recette gagnante. Deux raisons : le moteur pose plus de copies que le pavage idéal, et
 * surtout le routage d'eau INVERSE le classement (chaque citerne coûte 10 u, une conduite
 * et un corridor réservé). Échanger Forum contre Bains, à capacité identique, vaut +5 %.
 *
 * D'où l'architecture : énumérer les recettes minimales, présélectionner par τ, puis
 * TRANCHER en faisant tourner le vrai moteur. Un plan complet coûtant 80 à 400 ms, une
 * poignée d'évaluations tient dans le budget — sans approximation ni garantie à démontrer,
 * et de façon parfaitement déterministe.
 */

/** Pas du peigne horizontal supposé pour l'estimation de portée effective (résidences 3×3). */
const COMB_STEP = 7;

export interface Recipe {
  /** defId des services de la recette. */
  serviceIds: string[];
  /** Fraction d'île estimée consommée par les lattices de ces services (0..1). */
  landTax: number;
  /** Capacité/maison si tous ces services couvrent la maison. */
  cap: number;
  /** Population estimée — sert UNIQUEMENT au pré-tri, jamais à la décision. */
  estimate: number;
  /** Recette ENRICHIE : des services en plus de ceux qu'exige la montée, pour leurs habitants. */
  enrichie?: boolean;
  /** Variante AUGMENTÉE pour rendre atteignables tous les paliers de la chaîne. */
  opens?: boolean;
}

/**
 * Taxe foncière d'un service : fraction d'île qu'occupent ses copies quand il pave l'île.
 * Un pavage en diamants L1 de rayon r couvre 2r² par copie, d'où `copies ≈ terre / 2r²`
 * et `sol occupé ≈ copies × emprise` — le facteur `terre` s'annule.
 */
export function landTax(def: BuildingDef, combStep = COMB_STEP, roadType?: RoadType): number {
  const range = planningRange(def, roadType);
  const r = Math.max(8, range - combStep);
  const area = def.size.w * def.size.h;
  // `unique` (Colisée) : un seul exemplaire, pas un lattice — coût rapporté à une île type.
  if (def.unique) return area / 46967;
  return area / (2 * r * r);
}

export interface RecipeOptions {
  /** Nombre de recettes conservées après pré-tri par estimation. Défaut 8. */
  keep?: number;
  /** Fraction d'île supposée en voirie (pour l'estimation seulement). Défaut 0,20. */
  roadShare?: number;
  /** Nombre de recettes ENRICHIES, réparties de la plus légère à la plus complète. Défaut 2. */
  keepEnrichies?: number;
  /**
   * Nombre de recettes AUGMENTÉES pour rendre atteignables TOUS les paliers de la chaîne,
   * lignées parallèles d'Albion comprises. Défaut 2 ; 0 pour s'en passer.
   */
  keepOpened?: number;
  /** Type des routes du plan : allonge les portées, donc allège la taxe foncière. */
  roadType?: RoadType;
}

/** La lignée d'un palier dans `chain`, sans lui : les paliers qu'une maison doit quitter. */
function lignee(tier: Tier, chain: Tier[]): Tier[] {
  const parents = tier.residenceId ? chain.filter((t) => t.upgradesTo?.includes(tier.residenceId!)) : [];
  return parents.flatMap((p) => [...lignee(p, chain), p]);
}

/** Ensembles de services MINIMAUX PAR INCLUSION qui mènent à `tier`, sans tri ni score. */
function minimalRecipesFor(tier: Tier, chain: Tier[], lookup: DefLookup): string[][] {
  const etapes = lignee(tier, chain);
  const utile = (id: string) => { const d = lookup(id); return !!d && !!(d.streetRange || d.radius?.range); };
  const parCategorie = new Map<string, Set<string>>();
  for (const t of etapes) for (const s of t.services) {
    if (!s.building || !utile(s.building) || !((t.upgradeThresholds?.[s.category] ?? 0) > 0)) continue;
    parCategorie.set(s.category, (parCategorie.get(s.category) ?? new Set()).add(s.building));
  }
  let combos: string[][] = [[]];
  for (const [cat, set] of parCategorie) {
    const ids = [...set];
    // poids de chaque service à chaque étape : un palier ne compte que ses propres services
    const poids = etapes.map((t) => ids.map((id) => t.services.find((s) => s.building === id && s.category === cat)?.weight ?? 0));
    const seuils = etapes.map((t) => t.upgradeThresholds?.[cat] ?? 0);
    const passe = (mask: number) => poids.every((p, k) => p.reduce((n, w, i) => n + (mask & (1 << i) ? w : 0), 0) >= seuils[k]);
    const minimaux: string[][] = [];
    for (let mask = 0; mask < 1 << ids.length; mask++) {
      if (passe(mask) && ids.every((_, i) => !(mask & (1 << i)) || !passe(mask & ~(1 << i)))) minimaux.push(ids.filter((_, i) => mask & (1 << i)));
    }
    // seuil hors d'atteinte (services absents du catalogue) : tout ce qui existe
    combos = combos.flatMap((base) => (minimaux.length ? minimaux : [ids]).map((m) => [...base, ...m]));
  }
  return combos;
}

/**
 * Recettes candidates pour un palier cible, triées par population ESTIMÉE décroissante.
 *
 * Un service sans portée exploitable ou absent du catalogue est ignoré : sa catégorie
 * retombe alors sur le sous-ensemble atteignable, et si le seuil devient hors d'atteinte on
 * renvoie la recette « tous les services disponibles » — best-effort plutôt qu'échec.
 */
export function candidateRecipes(
  chain: Tier[],
  lookup: DefLookup,
  opts: RecipeOptions = {},
): Recipe[] {
  const keep = Math.max(1, opts.keep ?? 8);
  const keepEnrichies = Math.max(0, opts.keepEnrichies ?? 2);
  const keepOpened = opts.keepOpened ?? 2;
  const roadShare = opts.roadShare ?? 0.20;
  const target = chain[chain.length - 1];
  if (!target) return [];

  const defOf = new Map<string, BuildingDef>();
  for (const t of chain) {
    for (const s of t.services) {
      if (!s.building || defOf.has(s.building)) continue;
      const d = lookup(s.building);
      if (d && (d.streetRange || d.radius?.range)) defOf.set(s.building, d);
    }
  }
  if (!defOf.size) return [];

  const combos = minimalRecipesFor(target, chain, lookup);
  const ev = compileTierEvaluator(chain, { goodsMet: true });
  const score = (ids: string[]): Recipe => {
    const tax = ids.reduce((s, id) => s + (defOf.has(id) ? landTax(defOf.get(id)!, COMB_STEP, opts.roadType) : 0), 0);
    let mask = 0;
    for (const id of ids) {
      const b = ev.bitOf.get(id);
      if (b !== undefined) mask |= 1 << b;
    }
    const cap = ev.evaluate(mask).cap;
    // estimation : le sol restant après voirie et services, divisé par l'emprise d'une
    // résidence, fois la capacité. Grossier — c'est un PRÉ-TRI, le moteur tranche.
    const free = Math.max(0, 1 - roadShare - tax);
    return { serviceIds: [...ids].sort(), landTax: tax, cap, estimate: (free / 9) * cap };
  };

  const scored = (combos.length ? combos : [[...defOf.keys()]]).map(score);
  // tri déterministe : estimation décroissante, puis taxe croissante, puis clé stable
  const parEstimation = (a: Recipe, b: Recipe) =>
    b.estimate - a.estimate || a.landTax - b.landTax
    || a.serviceIds.join(",").localeCompare(b.serviceIds.join(","));
  scored.sort(parEstimation);

  const seen = new Set<string>();
  const out: Recipe[] = [];
  const push = (r: Recipe): boolean => {
    const key = r.serviceIds.join(",");
    if (seen.has(key)) return false;
    seen.add(key);
    out.push(r);
    return true;
  };
  for (const r of scored) {
    if (out.length >= keep) break;
    push(r);
  }

  // --- RECETTES ENRICHIES -----------------------------------------------------------
  // Une recette minimale ouvre le palier mais laisse des habitants de côté. On lui ajoute un à un
  // les services qui en logent, le mieux estimé d'abord, et l'on propose des barreaux répartis sur
  // toute l'échelle. Ne garder que les mieux ESTIMÉES ne propose que les plus lourdes : route
  // pavée, elles logent 15 à 45 % de moins que les minimales en Latium, alors qu'en Albion c'est
  // le milieu de l'échelle qui gagne. Seul le moteur tranche.
  if (keepEnrichies > 0 && scored.length) {
    const echelle: Recipe[] = [];
    let base = scored[0].serviceIds;
    let restants = target.services.filter((s) => s.building && s.pop > 0 && defOf.has(s.building) && !base.includes(s.building)).map((s) => s.building!);
    while (restants.length) {
      const [mieux] = restants.map((id) => ({ id, r: score([...base, id]) })).sort((a, b) => parEstimation(a.r, b.r));
      base = mieux.r.serviceIds;
      restants = restants.filter((id) => id !== mieux.id);
      echelle.push({ ...mieux.r, enrichie: true });
    }
    const n = Math.min(keepEnrichies, echelle.length);
    for (let k = 1; k <= n; k++) push(echelle[Math.ceil((k * echelle.length) / n) - 1]);
  }
  // --- OUVERTURE DE TOUS LES PALIERS ------------------------------------------------
  // La lignée de la cible est ouverte par construction (il a fallu la traverser), pas les
  // lignées PARALLÈLES d'Albion : sans leurs services, la cascade de main-d'œuvre n'a aucune
  // maison à y convertir.
  if (keepOpened > 0 && chain.length > 1) {
    const opening = new Set<string>();
    for (const t of chain.slice(0, -1)) {
      const nets = minimalRecipesFor(t, chain, lookup).map(score)
        .sort((a, b) => a.landTax - b.landTax || a.serviceIds.join(",").localeCompare(b.serviceIds.join(",")));
      for (const id of nets[0]?.serviceIds ?? []) opening.add(id);
    }
    if (opening.size) {
      for (const base of out.slice(0, keepOpened)) {
        push({ ...score([...new Set([...base.serviceIds, ...opening])]), opens: true });
      }
    }
  }

  return out;
}
