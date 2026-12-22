import type { Tier } from "./economy";

/**
 * MODÈLE DE PALIER ET DE CAPACITÉ — la mécanique réelle d'Anno 117.
 *
 * Règle du jeu (`Residence7/UpgradeThreshold`, cf. GAME_MECHANICS.md §3) : le seuil porté par un
 * palier est celui pour le QUITTER. Une maison monte quand, **par catégorie de besoin**, la somme
 * des `SupplyWeight` de ses besoins **remplis** atteint le seuil de son palier ACTUEL. Infobulle du
 * jeu : « Fulfill enough Needs in each Category to upgrade this residence to the next level ». Le
 * sous-ensemble est libre — les besoins sont donc SUBSTITUABLES.
 *
 * Un palier s'atteint donc en franchissant le seuil de chacun de ses ANCÊTRES, jugé sur les
 * besoins de cet ancêtre ; ses propres seuils ne conditionnent rien. Neuf parties réelles,
 * services seuls : 86 à 100 % des maisons montées respectent cette règle, 0 à 51 % l'inverse.
 *
 * Et sa capacité vaut `Σ Population des NeedAttributes des besoins remplis` : elle n'est
 * PAS constante par palier, elle croît avec chaque besoin satisfait.
 *
 * Ce que faisait le code avant : un ET booléen sur TOUS les services du tier, et une
 * capacité constante lue dans `capacityDefault`. Deux conséquences mesurées sur une île
 * 320² visant les Patriciens :
 *  - il fallait couvrir les 12 types de service pour qu'une maison compte, alors que
 *    Public exige 15 points sur 34 disponibles et Wonders 12 sur 16 : ~30 % de l'île
 *    partait en services dont la moitié était superflue ;
 *  - le mode « seuils », qui écarte volontairement Temple et Bibliothèque, se retrouvait
 *    avec un masque insatisfiable → 0 maison au palier cible, par construction.
 *
 * Le modèle ci-dessous rend l'objectif CONTINU : chaque service supplémentaire qui couvre
 * une maison ajoute ses habitants, au lieu de tout jouer sur un franchissement de seuil.
 * C'est ce gradient qui rend le placement optimisable.
 *
 */

export interface TierReach {
  tier: Tier;
  /** rang dans la chaîne (0 = palier de base) */
  index: number;
  /** habitants de CETTE maison = Σ Population des besoins remplis */
  cap: number;
  /** argent/min de CETTE maison = Σ Money des besoins remplis */
  money: number;
}

export interface EvaluatorOptions {
  /** Les besoins en BIENS sont-ils satisfaits ? (île d'import : oui, tout est acheminé) */
  goodsMet?: boolean;
  /** Services pris en compte ; absent = tous. Un service hors de cet ensemble est ignoré
   *  partout : il ne compte ni pour les seuils ni pour la capacité. */
  relevant?: Set<string>;
  /** Biens NON livrés à ces maisons : ni points de besoin, ni habitants, ni argent. */
  prives?: ReadonlySet<string>;
  /** Besoins facultatifs du jeu (Hippodrome) à compter comme les autres : ceux que le plan pose. */
  facultatifs?: ReadonlySet<string>;
}

export interface TierEvaluator {
  chain: Tier[];
  /** defId de service → numéro de bit dans le masque de couverture */
  bitOf: Map<string, number>;
  /** defId de service par numéro de bit */
  serviceIds: string[];
  /** Palier et capacité d'une maison, d'après le masque des services ACTIFS qui la couvrent. */
  evaluate(mask: number): TierReach;
  /** Palier et capacité de référence si TOUS les services du palier k sont couverts.
   *  Sert aux chemins de repli qui raisonnent par palier et non par maison. */
  reference(index: number): TierReach;
  /** Masque des services du palier `index` (utile aux moteurs pour cibler leur couverture). */
  maskOf(index: number): number;
  /**
   * Attributs COMPLETS d'une maison (Bonheur, Santé, Incendie…) pour ce masque de
   * couverture : biens supposés remplis + services qui la couvrent effectivement, au
   * palier réellement atteint. Mémoïsé comme `evaluate`.
   *
   * ⚠ Ce sont les mêmes valeurs que les effets de zone des bâtiments de service — ne
   * jamais y ajouter `buildingEffects` pour ces bâtiments (cf. economy/attributes.ts).
   */
  attrsOf(mask: number): Readonly<Record<string, number>>;
  /**
   * Maison PLAFONNÉE au palier `index` — le cœur de la cascade de main-d'œuvre.
   *
   * `evaluate` renvoie le MEILLEUR palier qu'un masque autorise ; ici on demande ce que
   * vaudrait la même maison laissée volontairement à un palier inférieur (ou d'une lignée
   * parallèle). C'est un état de jeu parfaitement légal : la montée de palier est un acte
   * MANUEL du joueur (`Upgradable/PossibleUpgrades`), pas un automatisme.
   *
   * `null` si le masque ne franchit pas les seuils de ce palier. Le palier de base fait
   * exception : il est toujours atteignable.
   */
  evaluateAt(index: number, mask: number): TierReach | null;
  /** Attributs de cette même maison plafonnée. */
  attrsAt(index: number, mask: number): Readonly<Record<string, number>>;
}

/** Rangs des paliers par lesquels passe une maison pour arriver à chaque palier, dans SA lignée : en
 *  Albion la chaîne étendue en mêle deux, le palier précédent de la liste n'est pas le parent. */
function ancetresDe(chain: Tier[]): number[][] {
  const ancetres: number[][] = [];
  chain.forEach((t, k) => {
    ancetres[k] = [];
    chain.forEach((a, i) => {
      if (i < k && t.residenceId && a.upgradesTo?.includes(t.residenceId)) ancetres[k].push(...ancetres[i], i);
    });
  });
  return ancetres;
}

/**
 * Parmi `privations` (la plus utile d'abord), les biens dont une maison du dernier palier de `chain`
 * se passe SANS manquer un seuil : chaque ancêtre garde, par catégorie, de quoi le franchir avec ses
 * seuls biens restants (ou tous ses biens, si les services doivent de toute façon compléter).
 */
export function biensPrives(chain: Tier[], privations: readonly string[]): Set<string> {
  const prives = new Set<string>();
  const ancetres = (ancetresDe(chain)[chain.length - 1] ?? []).map((i) => chain[i]);
  for (const good of privations) {
    prives.add(good);
    const tient = ancetres.every((t) => Object.entries(t.upgradeThresholds || {}).every(([c, seuil]) => {
      const biens = t.goods.filter((g) => g.category === c);
      const somme = (l: typeof biens) => l.reduce((s, g) => s + (g.weight || 0), 0);
      return somme(biens.filter((g) => !g.good || !prives.has(g.good))) >= Math.min(seuil, somme(biens));
    }));
    if (!tient) prives.delete(good);
  }
  return prives;
}

interface CompiledTier {
  tier: Tier;
  /** score de besoins-BIENS par index de catégorie (constant : les biens sont importés) */
  goodsScore: Float64Array;
  goodsCap: number;
  goodsMoney: number;
  services: { bit: number; cat: number; weight: number; pop: number; money: number }[];
  /** seuils par index de catégorie ; -1 = pas de seuil */
  thresholds: Float64Array;
  /** masque de tous les services du palier (référence) */
  fullMask: number;
}

/**
 * Compile un évaluateur pour une chaîne résidentielle donnée. À faire UNE fois par plan :
 * `evaluate` est ensuite appelé une fois par emplacement de maison (des milliers de fois),
 * et mémoïse par masque — au plus 2^n entrées, n = nombre de types de service (≤ 12 en jeu).
 */
export function compileTierEvaluator(chain: Tier[], opts: EvaluatorOptions = {}): TierEvaluator {
  const goodsMet = opts.goodsMet !== false;
  const relevant = opts.relevant;
  const servicesDe = (t: Tier) => (opts.facultatifs?.size && t.optionalServices
    ? [...t.services, ...t.optionalServices.filter((s) => s.building && opts.facultatifs!.has(s.building))] : t.services);

  // index de bit par service, index par catégorie
  const bitOf = new Map<string, number>();
  const serviceIds: string[] = [];
  const catIndex = new Map<string, number>();
  const catOf = (c: string): number => {
    let i = catIndex.get(c);
    if (i === undefined) { i = catIndex.size; catIndex.set(c, i); }
    return i;
  };
  for (const t of chain) {
    for (const s of servicesDe(t)) {
      if (!s.building || (relevant && !relevant.has(s.building))) continue;
      if (!bitOf.has(s.building)) { bitOf.set(s.building, serviceIds.length); serviceIds.push(s.building); }
      catOf(s.category);
    }
    for (const g of t.goods) catOf(g.category);
    for (const c of Object.keys(t.upgradeThresholds || {})) catOf(c);
  }
  const nCat = Math.max(1, catIndex.size);

  const compiled: CompiledTier[] = chain.map((tier) => {
    const goodsScore = new Float64Array(nCat);
    let goodsCap = 0, goodsMoney = 0;
    if (goodsMet) {
      for (const g of tier.goods) {
        if (g.good && opts.prives?.has(g.good)) continue;
        goodsScore[catOf(g.category)] += g.weight || 0;
        goodsCap += g.pop || 0;
        goodsMoney += g.money || 0;
      }
    }
    const services: CompiledTier["services"] = [];
    let fullMask = 0;
    for (const s of servicesDe(tier)) {
      if (!s.building) continue;
      const bit = bitOf.get(s.building);
      if (bit === undefined) continue; // écarté par `relevant`
      services.push({ bit, cat: catOf(s.category), weight: s.weight || 0, pop: s.pop || 0, money: s.money || 0 });
      fullMask |= 1 << bit;
    }
    const thresholds = new Float64Array(nCat).fill(-1);
    for (const [c, v] of Object.entries(tier.upgradeThresholds || {})) thresholds[catOf(c)] = v;
    return { tier, goodsScore, goodsCap, goodsMoney, services, thresholds, fullMask };
  });

  const score = new Float64Array(nCat);
  const evalTier = (ct: CompiledTier, mask: number): { ok: boolean; cap: number; money: number } => {
    score.set(ct.goodsScore);
    let cap = ct.goodsCap, money = ct.goodsMoney;
    for (const s of ct.services) {
      if (!(mask & (1 << s.bit))) continue;
      score[s.cat] += s.weight;
      cap += s.pop;
      money += s.money;
    }
    let ok = true;
    for (let c = 0; c < nCat; c++) {
      const t = ct.thresholds[c];
      if (t >= 0 && score[c] < t) { ok = false; break; }
    }
    return { ok, cap, money };
  };

  const ancetres = ancetresDe(chain);
  const atteignable = (k: number, mask: number): boolean => ancetres[k].every((a) => evalTier(compiled[a], mask).ok);

  const base = (): TierReach => {
    const ct = compiled[0];
    const r = evalTier(ct, 0);
    return { tier: ct.tier, index: 0, cap: Math.max(1, Math.round(r.cap)), money: r.money };
  };

  const valeur = (k: number, mask: number): TierReach => {
    const r = evalTier(compiled[k], mask);
    return { tier: compiled[k].tier, index: k, cap: Math.max(1, Math.round(r.cap)), money: r.money };
  };

  const compute = (mask: number): TierReach => {
    for (let k = chain.length - 1; k > 0; k--) if (atteignable(k, mask)) return valeur(k, mask);
    return base();
  };

  /** Comme `compute`, mais pour UN palier imposé. `null` = seuils non franchis. */
  const computeAt = (k: number, mask: number): TierReach | null => {
    if (!atteignable(k, mask)) return null;
    return k === 0 ? base() : valeur(k, mask);
  };

  // attributs complets pour un masque, au palier atteint
  const computeAttrs = (mask: number, forced?: number): Record<string, number> => {
    const t = forced !== undefined ? chain[forced] : evaluateMask(mask).tier;
    const acc: Record<string, number> = {};
    const add = (from: Record<string, number> | undefined) => {
      if (!from) return;
      for (const [k, v] of Object.entries(from)) acc[k] = (acc[k] ?? 0) + v;
    };
    if (goodsMet) for (const g of t.goods) if (!g.good || !opts.prives?.has(g.good)) add(g.attrs);
    for (const s of servicesDe(t)) {
      if (!s.building) continue;
      const b = bitOf.get(s.building);
      if (b !== undefined && (mask & (1 << b))) add(s.attrs);
    }
    return acc;
  };

  // MÉMOÏSATION PAR MASQUE, en tables CREUSES.
  //
  // C'étaient des tableaux DENSES de 2^n entrées par palier, sous un garde-fou
  // `MAX_CACHED_BITS = 20` qui coupait purement le cache au-delà. Deux défauts : les tables
  // étaient occupées à 0,26 % (4 à 42 masques réellement vus, pour un million d'entrées
  // allouées d'un coup — ~42 Mo dans le worker au dernier palier autorisé), et le garde-fou
  // rendait les plans à plus de vingt types de service brutalement lents au lieu de
  // simplement les mémoïser. Une `Map` n'alloue que ce qui est vu, et supprime les deux.
  //
  // ⚠ Les caches PLAFONNÉS sont indexés [palier][masque], jamais par le seul masque : deux
  // maisons au même masque mais plafonnées différemment n'ont ni la même capacité ni les
  // mêmes attributs. Partager le cache ferait silencieusement mentir toute la cascade.
  const cache = new Map<number, TierReach>();
  const attrCache = new Map<number, Record<string, number>>();
  const capCache: Map<number, TierReach | null>[] = chain.map(() => new Map());
  const capAttrCache: Map<number, Record<string, number>>[] = chain.map(() => new Map());

  const evaluateMask = (mask: number): TierReach => {
    let hit = cache.get(mask);
    if (!hit) cache.set(mask, hit = compute(mask));
    return hit;
  };

  return {
    chain,
    bitOf,
    serviceIds,
    evaluate: evaluateMask,
    attrsOf(mask: number): Readonly<Record<string, number>> {
      let hit = attrCache.get(mask);
      if (!hit) attrCache.set(mask, hit = computeAttrs(mask));
      return hit;
    },
    evaluateAt(index: number, mask: number): TierReach | null {
      const k = Math.max(0, Math.min(chain.length - 1, index));
      const row = capCache[k];
      // `has`, pas la valeur : `computeAt` rend légitimement `null` (seuils non franchis),
      // et le tester par fausseté recalculerait ce cas à chaque appel.
      if (row.has(mask)) return row.get(mask)!;
      const v = computeAt(k, mask);
      row.set(mask, v);
      return v;
    },
    attrsAt(index: number, mask: number): Readonly<Record<string, number>> {
      const k = Math.max(0, Math.min(chain.length - 1, index));
      const row = capAttrCache[k];
      let hit = row.get(mask);
      if (!hit) row.set(mask, hit = computeAttrs(mask, k));
      return hit;
    },
    reference(index: number): TierReach {
      const k = Math.max(0, Math.min(chain.length - 1, index));
      const ct = compiled[k];
      const r = evalTier(ct, ct.fullMask);
      return { tier: ct.tier, index: k, cap: Math.max(1, Math.round(r.cap)), money: r.money };
    },
    maskOf(index: number): number {
      const k = Math.max(0, Math.min(chain.length - 1, index));
      return compiled[k].fullMask;
    },
  };
}
