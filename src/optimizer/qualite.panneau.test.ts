import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef } from "../model/types";
import { buildIslandGrid } from "../data/islandGrid";
import { hasHeights, heightsOf } from "../data/terrain";
import { makeLookup } from "../engine/rules";
import { planifierCommande } from "../commande/planifier";
import { downscaleGrid } from "./halfTileAdapter";
import { planIslandImport } from "./islandPlan";
import { regroupement, type Regroupement } from "./planQuality";

/**
 * ═══ PANNEAU DE QUALITÉ : LES EXIGENCES DE RÉMI, EN TESTS ═════════════════════════════
 *
 * Les autres tests vérifient qu'un plan est VALIDE. Celui-ci vérifie qu'il ne devient pas PIRE
 * sur ce que Rémi exige (`.claude/exigences.md`) : peu de copies d'un même service, espacées
 * selon leur portée, pas de pâtés, et rien qui manque. Audit : `docs/AUDIT-2026-11-10.md`.
 *
 * Les seuils sont les valeurs MESURÉES le 2026-11-10, pas des cibles : c'est un cliquet. Une
 * correction qui améliore une valeur resserre son seuil dans le même commit ; un seuil ne se
 * relâche que sur une cause mesurée et écrite (`.claude/exigences.md`), jamais pour faire passer un gain d'habitants.
 *
 * Trois îles, « Remplir l'île » (« Ma commande » a son cliquet dans `commande/carres.test.ts`),
 * route pavée (le défaut de l'interface) ; un cas en
 * chemin de terre pour « Remplir l'île », où les portées courtes changent la donne.
 *
 * 2026-11-10, étapes 1 et 2 de l'audit — « Ma commande » : îlots partiels en dernier recours,
 * petits services collés à la colonne de route, gain minimal d'une copie de plus, recouvrement
 * une fois la ville faite, et le choix entre trois façons de poser. Avant → après, hauteurs de
 * l'île comprises : medium_01 61 % en pâté / 0,2 / 333 logées → 7 % / 0,37 / 450 ; small_06
 * 74 % / 0,4 / 91 → 60 % / 0,38 / 165 ; celtic_large_07 39 % / 0,29 / 700 → 25 % / 0,38 / 700.
 * « Remplir l'île » : une grappe de petits services par tranche de portée (`TRANCHE` = 1,25,
 * choisi par Rémi sur mesure : moins de pâtés, au prix de seuils relâchés avec son accord) et
 * jamais deux copies d'un même service côte à côte. Avant → après : medium_01 pavée 75 % /
 * 0,59 / 563 → 65 % / 0,53 / 516 ; medium_01 terre 86 % / 0,52 / 336 → 37 % / 0,69 / 337 ;
 * small_06 81 % / 0,49 / 217 → 64 % / 0,47 / 226 ; celtic_large_07 83 % / 0,55 / 888 → 40 % /
 * 0,42 / 1 013.
 * 2026-11-12, « Remplir l'île » : la recette gagnante rejouée sous deux calages du peigne, gardés
 * seulement sans recul d'aucune exigence (`DÉCALAGE DU PEIGNE`, `islandPlan.ts`). Pavée :
 * medium_01 65 % / 0,53 / 516 → 41 % / 0,59 / 536 ; small_06 64 % / 0,47 / 226 → 54 % / 0,61 / 253.
 * Puis deux calages « sur la grille », services sans anneau : celtic_large_07 40 % / 0,42 /
 * 1 013 → 29 % / 0,63 / 1 080.
 * 2026-12-22, règle de palier corrigée : d'autres recettes, plus de maisons au palier partout. Avec
 * l'accord de Rémi, espacement relâché sur medium_01 pavée (0,59 → 0,44) et small_06 (0,61 →
 * 0,54), et sur medium_01 en terre pâtés (37 → 49 %) et espacement (0,69 → 0,63).
 * 2026-12-23, règle de l'eau corrigée (seule la citerne se relie), accord de Rémi. Relâché : medium_01
 * pavée pâtés 31 → 37 % ; small_06 espacement 0,54 → 0,43, au palier 318 → 256 ; celtic_large_07
 * 0,75 → 0,72 et 1 122 → 1 051. Resserré : medium_01 au palier 682 → 729, small_06 pâtés 43 → 41 %.
 * 2026-12-24, seuils réglés sur les plans constructibles (`.claude/decisions.md`, « Seuils réglés ») : medium_01
 * pavée pâtés 37 → 39 %, au palier 729 → 692 ; terre 462 → 441 ; celtic_large_07 28 → 31 %, 0,72 → 0,67, 1 053 → 1 052.
 */
const catalog = rawCatalog as unknown as BuildingDef[];
const lookup = makeLookup(catalog);

interface Seuils {
  /** part des services dans un pâté, en % : ne doit pas monter */
  enPate: number;
  /** pire rapport espacement / espacement permis : ne doit pas baisser */
  espacement: number;
  /** maisons au palier demandé : ne doit pas baisser */
  auPalier: number;
}

/** Palier sommet de chaque monde : Patriciens (1498) au Latium, Nobles (1504) en Albion. */
const ILES: { ile: string; region: string; palier: string; remplir: Seuils; terre?: Seuils }[] = [
  {
    ile: "roman_island_medium_01", region: "Roman", palier: "1498",
    remplir: { enPate: 39, espacement: 0.51, auPalier: 692 },
    terre: { enPate: 47, espacement: 0.72, auPalier: 441 },
  },
  {
    ile: "roman_island_small_06", region: "Roman", palier: "1498",
    remplir: { enPate: 23, espacement: 0.5, auPalier: 274 },
  },
  {
    ile: "celtic_island_large_07", region: "Celtic", palier: "1504",
    remplir: { enPate: 31, espacement: 0.67, auPalier: 1052 },
  },
];

const ligne = (ile: string, moteur: string, r: Regroupement, auPalier: string, extra = "") => console.log([
  ile, moteur, `${r.services} services`, `${r.enPate} % en pâté (max ${r.plusGros})`,
  `espacement ${r.espacement}${r.parService[0] ? ` (${r.parService[0].nom} : ${r.parService[0].voisin} pour ${r.parService[0].permis})` : ""}`,
  `au palier ${auPalier}`, extra,
].filter(Boolean).join(" | "));

const tenir = (r: Regroupement, auPalier: number, s: Seuils) => {
  expect(r.enPate, "part des services dans un pâté").toBeLessThanOrEqual(s.enPate);
  expect(r.espacement, "pire espacement d'un même service, rapporté à sa portée").toBeGreaterThanOrEqual(s.espacement);
  expect(auPalier, "maisons au palier demandé").toBeGreaterThanOrEqual(s.auPalier);
};

describe("panneau de qualité : pâtés, espacement, maisons au palier", () => {
  for (const c of ILES) {
    const grid = downscaleGrid(buildIslandGrid(c.ile)!);

    for (const [roadType, seuils] of [["pavee", c.remplir], ["terre", c.terre]] as const) {
      if (!seuils) continue;
      it(`${c.ile} — Remplir l'île, ${roadType}`, async () => {
        const h = hasHeights(c.ile) ? await heightsOf(c.ile) : null;
        const heights = h && h.length === grid.w * grid.h ? h : undefined;
        const p = planIslandImport({
          catalog, grid, tierGuid: c.palier, coverageFloor: 0.8, needMode: "auto", roadType, heights,
        });
        const r = regroupement(p, lookup, roadType);
        ligne(c.ile, `remplir ${roadType}`, r, `${p.fullyCovered} / ${p.houses}`);
        tenir(r, p.fullyCovered, seuils);
      }, 300_000);
    }
  }
});

/**
 * ═══ ÎLE DE PRODUCTION (exigence E6) ══════════════════════════════════════════════════
 *
 * Des biens et leur débit sur une île sans ville, hauteurs comprises. Le seuil est la part de
 * l'objectif réellement POSÉE ; la ligne imprimée donne aussi la terre laissée vide et le sol
 * pris par bâtiment de production, qui dépendent trop du mélange de biens pour faire un seuil.
 *
 * 2026-11-11, étape 3 de l'audit — lots coupés en demi-chaînes et traités par niveau de taille,
 * pose dans la forme de la terre libre quand aucun rectangle n'est libre. Avant → après :
 * medium_01 71 → 83 % de l'objectif posé (43 → 30 % de terre vide), small_06 40 → 100 %,
 * celtic_large_02 100 → 100 %.
 *
 * 2026-11-12 — champs d'un seul tenant (`prodlayout/fields.ts`), et ce qu'un lot ne pose pas posé
 * un à un sur les entrepôts déjà là (`commande/production.ts`) : medium_01 83 → 100 % (30 → 22 %
 * de terre vide, 78 → 72 cases par bâtiment de production).
 */
const PAIN = "2137", TUNIQUES = "2141", SAUCISSES = "8405";
const PRODUCTIONS: { ile: string; region: string; objectif: { good: string; parMinute: number }[]; pose: number }[] = [
  { ile: "roman_island_medium_01", region: "Roman", objectif: [{ good: PAIN, parMinute: 40 }, { good: TUNIQUES, parMinute: 30 }], pose: 90 }, // 100 avant le charbon des ateliers, 97 avant la vraie taille des champs de chanvre (23/12/2026)
  { ile: "roman_island_small_06", region: "Roman", objectif: [{ good: PAIN, parMinute: 15 }, { good: TUNIQUES, parMinute: 10 }], pose: 100 },
  { ile: "celtic_island_large_02", region: "Celtic", objectif: [{ good: PAIN, parMinute: 30 }, { good: SAUCISSES, parMinute: 15 }], pose: 100 },
];

describe("panneau de qualité : île de production", () => {
  for (const c of PRODUCTIONS) {
    it(`${c.ile} — ${c.objectif.map((o) => `${o.parMinute}/min`).join(" + ")}`, async () => {
      const grid = downscaleGrid(buildIslandGrid(c.ile)!);
      const h = hasHeights(c.ile) ? await heightsOf(c.ile) : null;
      const heights = h && h.length === grid.w * grid.h ? h : undefined;
      const p = planifierCommande(grid, { region: c.region, maisons: [], routes: "pavee", objectif: c.objectif }, catalog, lookup, { heights });
      const demande = p.objectif.reduce((s, o) => s + o.parMinute, 0);
      const pose = Math.round((100 * p.objectif.reduce((s, o) => s + o.pose, 0)) / demande);
      const prises = Math.round((p.qualite.land * (100 - p.qualite.pct.free)) / 100);
      console.log([
        c.ile, "production", p.objectif.map((o) => `${o.nom} ${o.pose}/${o.parMinute}`).join(", "), `${pose} % de l'objectif posé`,
        `${p.qualite.pct.free} % de terre vide`, `${Math.round(prises / Math.max(1, p.qualite.counts.production))} cases par bâtiment de production`,
        p.manques.join(" ; "),
      ].filter(Boolean).join(" | "));
      expect(pose, "part de l'objectif de production posée").toBeGreaterThanOrEqual(c.pose);
    }, 300_000);
  }
});
