import type { BuildingDef, PlacedBuilding } from "../model/types";
import { cityStatusAttrs, economy, effetsDeZone, residentialChainExtended, tierByGuid } from "../economy/economy";
import { biensPrives, compileTierEvaluator } from "../economy/needsModel";
import { ATTRS_COMPTES } from "../economy/attributes";
import { verdictViable } from "../optimizer/viability";
import type { Nomenclature } from "./nomenclature";
import { effetsVoisins } from "../optimizer/effetsVoisins";
import type { DefLookup } from "../engine/rules";
import type { LignePosee, PlanQuartiers } from "./disposition";

/**
 * Ce que valent les maisons d'une ville posée : palier, habitants, impôts, bilan. Commun aux deux
 * moteurs de « Ma commande » (`ilots.ts`, `carres.ts`), pour qu'un même quartier y compte pareil.
 */

/** Ce que rend une maison habitée au palier `guid`. */
export interface Option { guid: string; defId: string; cap: number; money: number; attrs: Record<string, number> }

const TIER_DE_RESIDENCE = new Map(economy.tiers.filter((t) => t.residenceId).map((t) => [t.residenceId!, t]));

type Tier = NonNullable<ReturnType<typeof tierByGuid>>;

/**
 * Une option par palier DEMANDÉ, d'après les services qui couvrent la maison ; chacune jugée dans
 * sa propre lignée : en Albion, les ouvriers natifs ne sont pas dans la lignée romanisée des Nobles.
 */
export function evaluateurDeMaison(
  paliers: readonly Tier[], types: readonly { def: BuildingDef; institution: boolean }[],
  privations: readonly string[] = [],
): (couvrants: readonly string[]) => Option[] {
  const facultatifs = new Set(types.filter((t) => !t.institution).map((t) => t.def.id));
  const evals = paliers.map((t) => {
    const chaine = residentialChainExtended(t.guid);
    return { t, chaine, ev: compileTierEvaluator(chaine, { goodsMet: true, prives: biensPrives(chaine, privations), facultatifs }) };
  });
  const insts = types.filter((t) => t.institution)
    .flatMap((t) => effetsDeZone(t.def.id).filter((fx) => fx.scope === "street").map((fx) => ({ id: t.def.id, fx })));
  return (couvrants) => evals.flatMap(({ t, chaine, ev }): Option[] => {
    let masque = 0;
    for (const id of couvrants) {
      const bit = ev.bitOf.get(id);
      if (bit !== undefined) masque |= 1 << bit;
    }
    const r = ev.evaluateAt(chaine.length - 1, masque);
    if (!r || !t.residenceId) return [];
    const attrs: Record<string, number> = { ...ev.attrsAt(chaine.length - 1, masque) };
    for (const e of insts) {
      if (!couvrants.includes(e.id)) continue;
      if ((e.fx.minTier ?? 0) && (t.rank ?? 0) < (e.fx.minTier ?? 0)) continue;
      for (const [a, v] of Object.entries(e.fx.attrs)) attrs[a] = (attrs[a] ?? 0) + v;
    }
    return [{ guid: t.guid, defId: t.residenceId, cap: r.cap, money: r.money, attrs }];
  });
}

/** Comptes de la ville posée : `attribution` donne l'option de chaque maison, par `uid`. */
export function compterVille(
  buildings: readonly PlacedBuilding[], attribution: ReadonlyMap<string, Option>,
  nom: Nomenclature, regionDeCite: string,
) {
  const maisonsParPalier: Record<string, number> = {};
  const habitantsParPalier: Record<string, number> = {};
  let habitants = 0;
  let impots = 0;
  const somme: Record<string, number> = {};
  for (const k of ATTRS_COMPTES) somme[k] = 0;
  for (const b of buildings) {
    const o = attribution.get(b.uid);
    if (!o) continue;
    maisonsParPalier[o.guid] = (maisonsParPalier[o.guid] ?? 0) + 1;
    // le dieu ajoute ses habitants à CHAQUE maison, à la dévotion du devis (sa Foi)
    const pop = o.cap + Math.max(0, nom.dieu?.residence.Population ?? 0);
    habitants += pop;
    habitantsParPalier[o.guid] = (habitantsParPalier[o.guid] ?? 0) + pop;
    impots += o.money;
    for (const k of ATTRS_COMPTES) somme[k] += (o.attrs[k] ?? 0) + (nom.dieu?.residence[k] ?? 0);
  }
  const nMaisons = Object.values(maisonsParPalier).reduce((a, b) => a + b, 0);
  const rangCite = cityStatusAttrs(habitants, regionDeCite);
  const bilan: Record<string, number> = {};
  for (const k of ATTRS_COMPTES) bilan[k] = Math.round((somme[k] + nMaisons * (rangCite[k] ?? 0)) * 10) / 10;

  const poses = new Map<string, number>();
  for (const b of buildings) poses.set(b.defId, (poses.get(b.defId) ?? 0) + 1);
  const lignes: LignePosee[] = nom.lignes
    .filter((l) => l.role !== "production")
    .map((l) => {
      if (l.role === "residence" || l.role === "ouvriers") {
        const g = TIER_DE_RESIDENCE.get(l.defId)!.guid;
        const avant = nom.lignes.filter((x) => x !== l && x.defId === l.defId && x.role === "residence" && l.role === "ouvriers")
          .reduce((s, x) => s + x.nombre, 0);
        return { defId: l.defId, nom: l.nom, role: l.role, demande: l.nombre, pose: Math.max(0, Math.min(l.nombre, (maisonsParPalier[g] ?? 0) - avant)) };
      }
      return { defId: l.defId, nom: l.nom, role: l.role, demande: l.nombre, pose: poses.get(l.defId) ?? 0 };
    });
  const absents = lignes.filter((l) => (l.role === "service" || l.role === "institution") && l.pose === 0)
    .map((l) => `${l.nom} : aucun exemplaire posé`);
  for (const v of nom.lignes) {
    const pose = v.copies ? poses.get(v.defId) ?? 0 : 0;
    if (pose && pose < v.copies!) absents.push(`${v.nom} : ${pose} posé(s) sur ${v.copies} voulus`);
  }
  return { maisonsParPalier, habitantsParPalier, habitants, impots: Math.round(impots), bilan, viable: verdictViable(bilan, nMaisons, 0), lignes, absents };
}

/**
 * Les comptes de la ville, plus ce que les ateliers et les mines posés ensuite donnent aux maisons
 * voisines : une boulangerie rapporte 2 d'argent et coûte 2 de sécurité incendie à chacune.
 * shortcut: le rang de cité reste celui d'avant ces habitants-là, à revoir s'ils changent un seuil.
 */
export function avecVoisins(q: PlanQuartiers, buildings: readonly PlacedBuilding[], lookup: DefLookup): PlanQuartiers {
  const services = new Set(q.nomenclature.lignes.filter((l) => l.role === "service").map((l) => l.defId));
  const maisons = buildings.filter((b) => TIER_DE_RESIDENCE.has(b.defId));
  const effets = effetsVoisins(maisons, buildings.filter((b) => !services.has(b.defId)), lookup);
  const habitantsParPalier = { ...q.habitantsParPalier }, bilan = { ...q.bilan };
  let { habitants } = q, impots = q.impots ?? 0;
  for (const m of maisons) {
    const a = effets.get(m.uid);
    if (!a) continue;
    const g = TIER_DE_RESIDENCE.get(m.defId)!.guid, pop = a.Population ?? 0;
    habitants += pop;
    habitantsParPalier[g] = (habitantsParPalier[g] ?? 0) + pop;
    impots += a.Money ?? 0;
    for (const k of ATTRS_COMPTES) bilan[k] = Math.round(((bilan[k] ?? 0) + (a[k] ?? 0)) * 10) / 10;
  }
  return { ...q, habitants, habitantsParPalier, impots: Math.round(impots), bilan, viable: verdictViable(bilan, maisons.length, 0) };
}
