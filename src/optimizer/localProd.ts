import { uid } from "../model/factories";
import { footprintSize } from "../engine/geometry";
import { COMBUSTIBLE, combustibleDe, economy, effetsDeZone, goodName, pickProducerInWorld } from "../economy/economy";
import { inputRatePerMin, prodRatePerMin } from "../economy/solve";
import { VITAL_ATTRS } from "../economy/attributes";
import type { DefLookup } from "../engine/rules";
import type { BuildingDef, GridShape, PlacedBuilding, RoadTile } from "../model/types";

/**
 * PRODUCTION FINALE SUR L'ÎLE — dépenser le budget d'attributs.
 *
 * Une île d'import fait venir ses 27 biens tout faits. On peut aussi en produire une partie
 * sur place : chaque atelier posé retire son bien du manifeste et applique son effet de zone
 * aux maisons alentour — souvent positif pour les biens de luxe (Lyrier +1 Argent +1 Bonheur),
 * franchement négatif pour l'industrie sale (Graisse −2 Bonheur −2 Incendie, cumulable).
 *
 * La règle d'arrêt n'est pas une pondération inventée mais celle du jeu, telle que posée :
 * **on continue de bâtir tant que le bilan de l'île reste positif** sur le Bonheur, l'Argent,
 * la Santé et la Sécurité incendie. Le surplus accumulé — mesuré à +1 887 en Santé et
 * +50 000 en Argent sur une île moyenne — est précisément le budget que ces ateliers dépensent.
 *
 * Un atelier coûte aussi du sol : il remplace des maisons, donc des habitants. On ne le pose
 * que si le gain (un bien de moins à acheminer) vaut cette perte, et on traite les biens du
 * manifeste par débit décroissant — les plus lourds à importer d'abord.
 */

/** Un atelier qui tient entre les maisons. Champs, aires libres, côte et emplacements ne se posent pas ici. */
export const posableEnVille = (d: BuildingDef): boolean => !d.slotType && !d.field && !d.freeArea && !d.partieEau;

export interface LocalProdOptions {
  /** Région de l'île : on ne pose pas une chaîne celtique sur une île romaine. */
  region?: string;
  /** Nombre maximal d'ateliers posés (garde-fou de temps). Défaut 40. */
  maxBuildings?: number;
  /** Productivité par atelier (defId → multiplicateur), celle du dieu de l'île. */
  productivity?: Record<string, number>;
  /**
   * GRAND-LIVRE DE MAIN-D'ŒUVRE. Un atelier ne coûte pas que du sol et un effet de zone : il
   * réclame la main-d'œuvre d'un palier précis, qu'il faut produire en RÉTROGRADANT des
   * maisons. Le budget d'attributs paie donc les deux — l'effet de zone de l'atelier ET les
   * conversions qu'il impose. Sans ce devis, on posait des ateliers qu'aucun ouvrier ne peut
   * faire tourner en jeu.
   */
  workforce?: {
    quote(defIds: string[]): Record<string, number> | null;
    charge(defIds: string[]): void;
    /** attributs qu'emportent des maisons rasées */
    razeCost(uids: string[]): Record<string, number>;
  };
  /** Emplacements à essayer EN PRIORITÉ, dans l'ordre : du sol que l'appelant a réservé pour
   *  les ateliers en faisant bâtir le quartier autour. */
  preferred?: { x: number; y: number }[];
  /**
   * LISTE DE VŒUX : ateliers demandés explicitement, dans l'ORDRE DE PRIORITÉ.
   *
   * Elle amorce la file, en unités de BÂTIMENT plutôt que de bien. Chaque copie reste soumise
   * aux mêmes garde-fous que les autres — devis de main-d'œuvre, budget d'attributs, terrain
   * libre, recul sur pose — donc une demande qui ne tient pas est servie partiellement, et ce
   * qui a sauté est signalé plutôt que silencieusement abandonné.
   *
   * La file épuisée, le moteur enchaîne sur son choix automatique avec le budget restant.
   */
  requested?: { defId: string; count: number }[];
  /**
   * Biens à produire EN ENTIER, sans quota de copies ni de bâtiments : tous ceux de la demande, ou
   * ceux de la liste — les autres biens de la demande ne se produisent alors pas du tout.
   */
  biens?: "tous" | string[];
}

export interface LocalWorkshop {
  defId: string;
  name: string;
  good: string;
  goodName: string;
  /** débit couvert, u/min */
  perMin: number;
  copies: number;
  /** effet de zone cumulé sur les maisons à portée */
  attrs: Record<string, number>;
  /** bâtiments posés pour cet atelier — permet de DÉFAIRE la pose */
  placed: PlacedBuilding[];
  /** intrants consommés par ces copies, u/min — à produire ou à importer */
  inputs: { good: string; perMin: number }[];
  /** uid des résidences rasées sous leur emprise — idem */
  razed: string[];
}

export interface LocalProdResult {
  buildings: PlacedBuilding[];
  /** uids de résidences rasées pour faire place aux ateliers */
  removed: string[];
  workshops: LocalWorkshop[];

  /**
   * BILAN DU MANIFESTE, bien par bien : ce que l'île produit désormais elle-même (positif)
   * et ce qu'elle doit acheminer EN PLUS pour alimenter ses ateliers (négatif).
   *
   * Un atelier ne fait pas disparaître un besoin, il le DÉPLACE en amont : produire des
   * tuniques sur place, c'est cesser d'importer des tuniques et commencer à importer de la
   * laine. Ne soustraire que le bien fini surestimait le gain.
   */
  netPerMin: Record<string, number>;
  gaps: string[];
}

/** Débit d'un producteur en unités/minute, 0 si la donnée manque. */
function ratePerMin(defId: string, good: string): number {
  const p = economy.buildingProd[defId];
  return p ? prodRatePerMin(p, good) * (1 + (economy.productiviteAcquise?.[defId] ?? 0) / 100) : 0;
}

/**
 * Pose des ateliers de production finale tant que le bilan d'attributs de l'île le permet.
 *
 * `attrsTotal` est le bilan AVANT ateliers (rang de cité compris) ; il est consommé au fur
 * et à mesure. `demand` liste les biens à acheminer, en u/min.
 */
export function planLocalProduction(
  grid: GridShape,
  lookup: DefLookup,
  buildings: PlacedBuilding[],
  roads: RoadTile[],
  residenceIds: ReadonlySet<string>,
  demand: { good: string; perMin: number }[],
  attrsTotal: Readonly<Record<string, number>>,
  opts: LocalProdOptions = {},
): LocalProdResult {
  const W = grid.w, H = grid.h, N = W * H;
  const complet = opts.biens !== undefined;
  const maxBuildings = opts.maxBuildings ?? (complet ? Infinity : 40);
  const refuses = new Set(Array.isArray(opts.biens) ? demand.map((d) => d.good).filter((g) => !opts.biens!.includes(g)) : []);
  const out: LocalProdResult = { buildings: [], removed: [], workshops: [], netPerMin: {}, gaps: [] };

  // --- occupation courante ------------------------------------------------------------
  const roadAt = new Uint8Array(N);
  for (const r of roads) if (r.x >= 0 && r.y >= 0 && r.x < W && r.y < H) roadAt[r.y * W + r.x] = 1;
  const owner = new Int32Array(N).fill(-1);
  const all = [...buildings];
  const stamp = (b: PlacedBuilding, idx: number) => {
    const d = lookup(b.defId);
    if (!d) return;
    const fp = footprintSize(d, b.rotation);
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
      const x = b.x + i, y = b.y + j;
      if (x >= 0 && y >= 0 && x < W && y < H) owner[y * W + x] = idx;
    }
  };
  all.forEach(stamp);

  // centres des maisons — cibles des effets de zone (portée EUCLIDIENNE)
  const houses = buildings
    .map((b, i) => ({ b, i }))
    .filter((h) => residenceIds.has(h.b.defId))
    .map((h) => {
      const d = lookup(h.b.defId)!;
      const fp = footprintSize(d, h.b.rotation);
      return { uid: h.b.uid, x: h.b.x + fp.w / 2, y: h.b.y + fp.h / 2, alive: true };
    });

  const budget: Record<string, number> = {};
  for (const k of VITAL_ATTRS) budget[k] = attrsTotal[k] ?? 0;
  const removed = new Set<string>();

  /** Effet de zone d'un atelier posé en (x,y) sur les maisons encore debout. */
  const zoneImpact = (def: BuildingDef, x: number, y: number): Record<string, number> => {
    const acc: Record<string, number> = {};
    const fp = footprintSize(def, 0);
    const cx = x + fp.w / 2, cy = y + fp.h / 2;
    for (const fx of effetsDeZone(def.id)) {
      if (fx.scope !== "radius") continue;
      const r2 = fx.range * fx.range;
      let n = 0;
      for (const h of houses) {
        if (!h.alive) continue;
        const dx = h.x - cx, dy = h.y - cy;
        if (dx * dx + dy * dy <= r2) n++;
      }
      for (const [k, v] of Object.entries(fx.attrs)) acc[k] = (acc[k] ?? 0) + v * n;
    }
    return acc;
  };

  /** Emplacement libre ou occupé par des RÉSIDENCES seulement (elles seront rasées). */
  const fits = (def: BuildingDef, x: number, y: number): boolean => {
    const fp = footprintSize(def, 0);
    if (x < 0 || y < 0 || x + fp.w > W || y + fp.h > H) return false;
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
      const c = (y + j) * W + (x + i);
      if (!grid.usable[c] || roadAt[c]) return false;
      const o = owner[c];
      if (o >= 0 && !residenceIds.has(all[o].defId)) return false;
    }
    return true;
  };

  /** Emplacement RÉELLEMENT vide — aucune maison dessous, donc aucune démolition. */
  const vacant = (def: BuildingDef, x: number, y: number): boolean => {
    const fp = footprintSize(def, 0);
    if (x < 0 || y < 0 || x + fp.w > W || y + fp.h > H) return false;
    for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
      const c = (y + j) * W + (x + i);
      if (!grid.usable[c] || roadAt[c] || owner[c] >= 0) return false;
    }
    return true;
  };

  /** Une case de l'anneau touche-t-elle une route ? Sans accès, le bâtiment est INACTIF en
   *  jeu — contrainte gratuite au barycentre, où le peigne est partout, mais pas en bordure. */
  const roadAccess = (def: BuildingDef, x: number, y: number): boolean => {
    const fp = footprintSize(def, 0);
    for (let i = 0; i < fp.w; i++) {
      if (y > 0 && roadAt[(y - 1) * W + (x + i)]) return true;
      if (y + fp.h < H && roadAt[(y + fp.h) * W + (x + i)]) return true;
    }
    for (let j = 0; j < fp.h; j++) {
      if (x > 0 && roadAt[(y + j) * W + (x - 1)]) return true;
      if (x + fp.w < W && roadAt[(y + j) * W + (x + fp.w)]) return true;
    }
    return false;
  };

  // barycentre des maisons : on construit au plus près du tissu, là où les effets portent
  let gx = 0, gy = 0;
  for (const h of houses) { gx += h.x; gy += h.y; }
  gx = houses.length ? gx / houses.length : W / 2;
  gy = houses.length ? gy / houses.length : H / 2;

  /** Positions de l'île en anneaux autour du barycentre, un pas sur deux : l'ordre des recherches. */
  const enSpirale: { x: number; y: number }[] = [];
  for (let r = 0; r <= Math.max(W, H); r += 2) for (let dy = -r; dy <= r; dy += 2) {
    const y = Math.round(gy + dy);
    if (y < 0 || y >= H) continue;
    for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 2 : 2 * r) {
      const x = Math.round(gx + dx);
      if (x >= 0 && x < W) enSpirale.push({ x, y });
    }
  }
  // Rien ne se libère pendant la pose : une position refusée à une emprise l'est pour toujours,
  // et la recherche suivante reprend où la précédente s'est arrêtée.
  const curseurs = new Map<string, number>();
  const spiral = (cle: string, ok: (x: number, y: number) => boolean): { x: number; y: number } | null => {
    let i = curseurs.get(cle) ?? 0;
    while (i < enSpirale.length && !ok(enSpirale[i].x, enSpirale[i].y)) i++;
    curseurs.set(cle, i);
    return enSpirale[i] ?? null;
  };

  /**
   * TERRAIN LIBRE D'ABORD, démolition en dernier recours.
   *
   * La spirale partait du barycentre des maisons et retenait la PREMIÈRE position que `fits`
   * acceptait — or `fits` accepte les cases occupées par des résidences, qu'il rase. Le
   * moteur bulldozait donc le centre-ville plutôt que d'aller chercher du vide quelques
   * tuiles plus loin. Mesuré sur roman_island_medium_01 : 89 maisons rasées pour 9 ateliers,
   * soit ~2 158 habitants — 11,4 % du plan, et de loin le premier poste de perte de tout
   * l'aval (le comptoir n'en coûte aucun, les emplacements 1 %, la cascade de main-d'œuvre
   * est nette positive).
   *
   * S'écarter du barycentre ne coûte rien et rapporte deux fois : les maisons restent
   * debout, ET le malus de zone de l'atelier (Santé −2, portée euclidienne) frappe moins de
   * monde. Seule contrainte ajoutée : l'accès à la route, gratuit au centre mais pas au bord.
   */
  const place = (def: BuildingDef): { x: number; y: number } | null => {
    // SOL RÉSERVÉ. L'appelant peut avoir fait bâtir le quartier AUTOUR d'emplacements qu'il
    // destine aux ateliers (cf. la seconde passe d'`islandPlan`) : les y reposer est tout
    // l'intérêt de la manœuvre, sinon la spirale les ignore et va raser ailleurs. Pas de
    // comptabilité à tenir — une emprise posée rend ses cases non vides, donc la position
    // sort d'elle-même du jeu.
    for (const q of opts.preferred ?? []) {
      if (vacant(def, q.x, q.y) && roadAccess(def, q.x, q.y)) return { x: q.x, y: q.y };
    }
    const { w, h } = footprintSize(def, 0);
    return spiral(`vide ${w}x${h}`, (x, y) => vacant(def, x, y) && roadAccess(def, x, y))
      ?? spiral(`rase ${w}x${h}`, (x, y) => fits(def, x, y) && roadAccess(def, x, y));
  };

  // --- file de production : les VŒUX d'abord, puis le manifeste ------------------------
  // Un vœu porte un bâtiment et un nombre de copies ; une entrée de manifeste porte un bien et
  // un débit, dont le moteur déduit le producteur et le nombre. Les deux transitent par la
  // même file, et tout ce qui suit — devis, budget, pose, recul — les traite pareil.
  interface Want { good: string; perMin: number; defId?: string; copies?: number; wish?: boolean }
  const mainGoodOf = (defId: string): string | undefined =>
    economy.buildingProd[defId]?.outputs?.[0]?.good;
  const wishes: Want[] = [];
  for (const w of opts.requested ?? []) {
    const def = lookup(w.defId);
    const good = mainGoodOf(w.defId);
    if (!def || !good || w.count <= 0) {
      out.gaps.push(`${lookup(w.defId)?.name ?? w.defId} : demandé mais non productible ici`);
      continue;
    }
    if (!posableEnVille(def)) {
      out.gaps.push(`${def.name} : demandé, mais il lui faut un champ, une aire libre, une côte ou un emplacement`);
      continue;
    }
    wishes.push({ good, perMin: 0, defId: w.defId, copies: w.count, wish: true });
  }
  const wanted: Want[] = [
    ...wishes,
    ...demand.filter((d) => !refuses.has(d.good)).sort((a, b) => b.perMin - a.perMin || a.good.localeCompare(b.good))
      .map((d) => ({ good: d.good, perMin: d.perMin })),
  ];
  // La file s'allonge au fil de la remontée de chaîne (cf. plus bas). `queued` évite de
  // traiter deux fois un bien réclamé par plusieurs ateliers, et coupe les cycles.
  const queued = new Set(wanted.map((d) => d.good));
  const sansAtelier = new Set<string>();
  for (const [k, d] of wanted.entries()) {
    if (out.buildings.length >= maxBuildings) break;
    // `pickProducerInWorld`, pas `pickProducer` : ce dernier RETOMBE sur l'autre monde
    // quand la région ne produit pas le bien. On posait ainsi 12 ateliers romains sur une
    // île celtique — non constructibles en jeu, et réclamant une main-d'œuvre plébéienne
    // qu'Albion ne peut pas fournir. Le bien reste simplement au manifeste d'import.
    const defId = d.defId ?? (opts.region ? pickProducerInWorld(d.good, opts.region) : undefined);
    const def = defId ? lookup(defId) : undefined;
    // les productions à emplacement passent par slotPlan
    if (!defId || !def || !posableEnVille(def)) { sansAtelier.add(goodName(d.good)); continue; }
    // un atelier dopé par le dieu tourne plus vite : il produit ET consomme davantage
    const vitesse = opts.productivity?.[defId] ?? 1;
    const rate = ratePerMin(defId, d.good) * vitesse;
    if (rate <= 0) continue;
    // un vœu impose son nombre ; une entrée de manifeste le déduit du débit, borné pour ne
    // pas bétonner l'île
    const copies = d.copies ?? Math.min(complet ? Infinity : 4, Math.ceil(d.perMin / rate));
    const ws: LocalWorkshop = {
      defId, name: def.name, good: d.good, goodName: goodName(d.good),
      perMin: 0, copies: 0, attrs: {}, inputs: [], placed: [], razed: [],
    };
    // Pourquoi la pose s'est arrêtée — l'information existe à chaque point de sortie, elle
    // était simplement perdue. Un vœu non tenu doit dire ce qui a manqué, pas disparaître.
    let stopped = "";
    for (let c = 0; c < copies; c++) {
      if (out.buildings.length >= maxBuildings) { stopped = "quota de bâtiments atteint"; break; }
      const pos = place(def);
      if (!pos) { stopped = "plus de place sur l'île"; break; }
      const impact = zoneImpact(def, pos.x, pos.y);
      // DEVIS DE MAIN-D'ŒUVRE : ce que coûterait, en attributs, la rétrogradation des maisons
      // nécessaires pour armer cet atelier. `null` = demande insatisfiable (palier absent de
      // l'île, ou plus aucune maison convertible) — on renonce à ce bien.
      const wf = opts.workforce?.quote([defId]);
      if (opts.workforce && !wf) { stopped = "main-d'œuvre insuffisante"; break; }
      // Maisons qui disparaîtraient sous l'emprise — repérées AVANT de trancher : elles
      // emportent leurs propres bonus d'attributs, et les ignorer faisait dépenser un budget
      // déjà consommé. C'est ce qui rendait le plan non viable après coup.
      const fp = footprintSize(def, 0);
      // Un ensemble, pas une liste : une maison 3×3 occupe jusqu'à neuf cases de l'emprise
      // et serait sinon facturée neuf fois.
      const doomedSet = new Set<string>();
      for (let j = 0; j < fp.h; j++) for (let i = 0; i < fp.w; i++) {
        const cell = (pos.y + j) * W + (pos.x + i);
        const o = owner[cell];
        if (o >= 0 && residenceIds.has(all[o].defId) && !removed.has(all[o].uid)) doomedSet.add(all[o].uid);
      }
      const doomed = [...doomedSet];
      const razed = opts.workforce?.razeCost(doomed) ?? {};
      const total = (k: string) => (impact[k] ?? 0) + (wf?.[k] ?? 0) - (razed[k] ?? 0);
      // le budget tiendrait-il ? sinon on renonce à CE bien et on passe au suivant
      const short = VITAL_ATTRS.find((k) => budget[k] + total(k) < 0);
      if (short) { stopped = `budget ${short} épuisé`; break; }
      opts.workforce?.charge([defId]);
      // pose : les résidences sous l'emprise sont rasées
      for (const u of doomed) {
        removed.add(u);
        ws.razed.push(u);
        const h = houses.find((x) => x.uid === u);
        if (h) h.alive = false;
      }
      // Le budget encaisse AUSSI le coût des conversions et des maisons rasées. Seul
      // `impact` remonte dans `attrsDelta` : les deux autres sont comptés par le
      // grand-livre au règlement final, les additionner ici les compterait deux fois.
      for (const k of VITAL_ATTRS) budget[k] = (budget[k] ?? 0) + (wf?.[k] ?? 0) - (razed[k] ?? 0);
      const b: PlacedBuilding = { uid: uid("prod"), defId, x: pos.x, y: pos.y, rotation: 0, locked: false };
      const idx = all.length;
      all.push(b);
      stamp(b, idx);
      out.buildings.push(b);
      ws.placed.push(b);
      for (const [k, v] of Object.entries(impact)) {
        budget[k] = (budget[k] ?? 0) + v;
        ws.attrs[k] = (ws.attrs[k] ?? 0) + v;
      }
      ws.copies++;
      ws.perMin += rate;
    }
    // ÉTAT DU VŒU. Servi en entier, en partie, ou pas du tout — mais toujours dit.
    if (d.wish) {
      if (ws.copies < copies) {
        out.gaps.push(
          `${def.name} : ${ws.copies} posé(s) sur ${copies} demandé(s)`
          + (stopped ? ` — ${stopped}` : ""),
        );
      }
    }
    if (complet && !d.wish && ws.copies < copies) {
      const u = (v: number) => v.toLocaleString("fr", { maximumFractionDigits: 1 });
      out.gaps.push(`${ws.goodName} : ${u(ws.perMin)} produits sur ${u(d.perMin)} par minute${stopped ? ` — ${stopped}` : ""}`);
    }
    if (!ws.copies) continue;

    // ═══ REMONTÉE DE CHAÎNE ═══════════════════════════════════════════════════════════
    // Un atelier consomme. Produire des tuniques sur place, c'est cesser d'importer des
    // tuniques et commencer à importer de la laine — et jusqu'ici seule la première moitié
    // était comptée. On inscrit donc l'intrant au bilan, ET on l'ajoute à la file : s'il
    // reste du budget et de la place, son propre producteur sera posé au tour suivant, ce
    // qui referme la chaîne d'un cran de plus. Le budget d'attributs, le quota de bâtiments
    // et la main-d'œuvre bornent naturellement la remontée.
    const prod = economy.buildingProd[defId];
    if (prod) {
      const allure = vitesse * (1 + (economy.productiviteAcquise?.[defId] ?? 0) / 100);
      for (const { good, parAtelier } of [
        ...prod.inputs.map((i) => ({ good: i.good, parAtelier: inputRatePerMin(prod, i.amount) * allure })),
        { good: COMBUSTIBLE, parAtelier: combustibleDe(defId, allure) },
      ]) {
        const need = parAtelier * ws.copies;
        if (need <= 0) continue;
        ws.inputs.push({ good, perMin: Math.round(need * 100) / 100 });
        if (refuses.has(good)) continue;
        if (!queued.has(good)) { queued.add(good); wanted.push({ good, perMin: need }); continue; }
        if (!complet) continue;
        // un intrant partagé se produit pour TOUS ses ateliers
        const attente = wanted.slice(k + 1).find((w) => w.good === good && !w.wish);
        if (attente) attente.perMin += need; else wanted.push({ good, perMin: need });
      }
    }
    out.workshops.push(ws);
  }

  if (complet && sansAtelier.size) out.gaps.push(`Importés, faute d'atelier posable en ville : ${[...sansAtelier].join(", ")}`);
  out.removed = [...removed];
  if (!out.workshops.length) out.gaps.push("Aucun atelier local posable (place ou budget d'attributs insuffisant)");
  out.netPerMin = netOf(out.workshops);
  return out;
}

/**
 * BILAN DES BIENS d'un ensemble d'ateliers : positif = produit ici, négatif = à acheminer en
 * plus pour l'alimenter. Un atelier ne fait pas disparaître un besoin, il le DÉPLACE en amont.
 *
 * Dérivé des ateliers, donc juste par construction quand on en retire — le recul sur pose
 * recalculait sinon la même chose à côté, et les deux versions ne coïncidaient déjà plus :
 * l'une soustrayait l'intrant arrondi, l'autre sa valeur exacte.
 */
export function netOf(workshops: LocalWorkshop[]): Record<string, number> {
  const net: Record<string, number> = {};
  for (const w of workshops) {
    net[w.good] = (net[w.good] ?? 0) + w.perMin;
    for (const inp of w.inputs) net[inp.good] = (net[inp.good] ?? 0) - inp.perMin;
  }
  return net;
}
