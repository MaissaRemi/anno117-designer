import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef, Layout } from "../model/types";
import { buildIslandGrid } from "../data/islandGrid";
import { hasHeights, heightsOf } from "../data/terrain";
import { downscaleGrid } from "../optimizer/halfTileAdapter";
import { regroupement, roleOf } from "../optimizer/planQuality";
import { consommateursASec, estCiterne } from "../optimizer/waterPlan";
import { makeLookup, roadConnected, rootedRoadSet } from "../engine/rules";
import { footprintSize, routeSeule } from "../engine/geometry";
import { planningRange } from "../engine/roads";
import { planifierCommande } from "./planifier";
import { remplirCarre } from "./remplissage";
import type { Commande } from "./nomenclature";

const catalog = rawCatalog as unknown as BuildingDef[];
const lookup = makeLookup(catalog);
// Patriciens 1498, Plébéiens 1496, Nobles 1504 ; Boulangerie g3174
const PATRICIENS = "1498", PLEBEIENS = "1496", NOBLES = "1504", BOULANGERIE = "g3174";

async function planifier(ile: string, commande: Omit<Commande, "trame" | "routes">) {
  const grid = downscaleGrid(buildIslandGrid(ile)!);
  const heights = hasHeights(ile) ? await heightsOf(ile) : undefined;
  return planifierCommande(grid, { ...commande, trame: "carres", routes: "pavee" }, catalog, lookup, { heights: heights ?? undefined });
}

/** Contrôle indépendant du moteur : tout est recalculé depuis le plan rendu. Aucune maison n'exige les `voulus`. */
function controler(l: Layout, voulus: readonly string[] = [], citerneCommandee = true) {
  const W = l.grid.w;
  const pris = new Set<number>();
  const fautes = { chevauchements: 0, horsTerre: 0, malServies: 0, isolees: 0, sansEau: 0, coupes: [] as string[] };
  const prendre = (c: number) => { if (pris.has(c)) fautes.chevauchements++; pris.add(c); };
  const cases = (b: Layout["buildings"][number]) => {
    const { w, h } = footprintSize(lookup(b.defId)!, b.rotation);
    return Array.from({ length: w * h }, (_, k) => (b.y + Math.floor(k / w)) * W + b.x + (k % w));
  };
  const autour = (b: Layout["buildings"][number]) => cases(b).flatMap((c) => [c - 1, c + 1, c - W, c + W]);
  for (const b of l.buildings) {
    const d = lookup(b.defId)!;
    const surTerre = roleOf(d) === "residence" || roleOf(d) === "service";
    for (const c of cases(b)) { prendre(c); if (surTerre && !l.grid.usable[c]) fautes.horsTerre++; }
  }
  const rues = new Set(l.roads.map((r) => r.y * W + r.x));
  for (const c of rues) { prendre(c); if (!l.grid.usable[c] && !routeSeule(l.grid, c) && !l.grid.relief?.[c]) fautes.horsTerre++; }
  for (const f of l.fields) prendre(f.y * W + f.x);
  // une conduite croise une rue, elle ne traverse aucun bâtiment
  const conduites = new Set((l.aqueducts ?? []).map((a) => a.y * W + a.x));
  for (const c of conduites) if (!rues.has(c)) prendre(c);

  const { set } = rootedRoadSet(l, lookup);
  fautes.coupes = l.buildings.filter((b) => !roadConnected(l, lookup, b, set)).map((b) => lookup(b.defId)!.name);

  // chaque citerne rejoint une source par des conduites qui se touchent, et sert par la rue les autres
  const mouillees = new Set<number>();
  const file = l.buildings.filter((b) => lookup(b.defId)!.template === "AqueductProducerSlot").flatMap(autour).filter((c) => conduites.has(c));
  while (file.length) { const c = file.pop()!; if (mouillees.has(c)) continue; mouillees.add(c); for (const n of [c - 1, c + 1, c - W, c + W]) if (conduites.has(n)) file.push(n); }
  fautes.sansEau = l.buildings.filter((b) => estCiterne(lookup(b.defId)!) && !autour(b).some((c) => mouillees.has(c))).length
    + consommateursASec(l, lookup, "pavee").length;

  const maisons = l.buildings.filter((b) => roleOf(lookup(b.defId)!) === "residence");
  const parType = new Map<string, Set<number>>();
  for (const b of l.buildings) {
    const d = lookup(b.defId)!;
    // une citerne hors commande n'est là que pour les Bains ou le Forum
    if (roleOf(d) !== "service" || voulus.includes(d.id) || (estCiterne(d) && !citerneCommandee)) continue;
    const portee = planningRange(d, "pavee");
    const vues = parType.get(d.id) ?? new Set<number>();
    parType.set(d.id, vues);
    let front = [...new Set(autour(b).filter((c) => rues.has(c)))];
    const vu = new Set(front);
    for (let pas = 1; front.length && pas <= portee; pas++) {
      const suite: number[] = [];
      for (const c of front) { vues.add(c); for (const n of [c - 1, c + 1, c - W, c + W]) if (rues.has(n) && !vu.has(n)) { vu.add(n); suite.push(n); } }
      front = suite;
    }
  }
  const casesMaisons = new Set(maisons.flatMap(cases));
  for (const m of maisons) {
    const a = autour(m), soi = new Set(cases(m));
    if (![...parType.values()].every((v) => a.some((c) => v.has(c)))) fautes.malServies++;
    if (!a.some((c) => casesMaisons.has(c) && !soi.has(c))) fautes.isolees++;
  }
  return fautes;
}
const citerneCommandee = (p: { lignes: { defId: string }[] }) => p.lignes.some((l) => estCiterne(lookup(l.defId)!));
const SAIN = { chevauchements: 0, horsTerre: 0, malServies: 0, isolees: 0, sansEau: 0, coupes: [] };

describe("remplir un carré", () => {
  const rue = new Uint8Array(121).map((_, k) => (k % 11 === 0 || k % 11 === 10 || k < 11 || k >= 110 ? 1 : 0));
  it("huit maisons autour d'une cour, sans voie d'accès", () => {
    const r = remplirCarre(new Uint8Array(81).fill(1), rue);
    expect(r.maisons).toHaveLength(8);
    expect(r.voie).toHaveLength(0);
  });
  it("un service au milieu d'un côté : huit maisons encore, une voie mène à celle du centre", () => {
    // un puits de 2 × 2 dans le creux, la troisième colonne laisse passer la voie
    const libre = new Uint8Array(81).fill(1);
    for (const c of [3, 4, 12, 13]) libre[c] = 0;
    const r = remplirCarre(libre, rue);
    expect(r.maisons).toHaveLength(8);
    expect(r.voie.length).toBeGreaterThan(0);
  });
  it("deux rangées dos à dos : dix maisons en 6 × 15, aucune cour, debout ou couché", () => {
    for (const [w, h] of [[6, 15], [15, 6]]) {
      const autour = new Uint8Array((w + 2) * (h + 2)).map((_, k) => (k % (w + 2) === 0 || k % (w + 2) === w + 1 || k < w + 2 || k >= (w + 2) * (h + 1) ? 1 : 0));
      const { maisons } = remplirCarre(new Uint8Array(w * h).fill(1), autour, { w, h });
      expect(new Set(maisons.flatMap(([x, y]) => Array.from({ length: 9 }, (_, k) => (y + Math.floor(k / 3)) * w + x + (k % 3)))).size).toBe(90);
    }
  });
  it("sans rue, aucune maison", () => {
    expect(remplirCarre(new Uint8Array(81).fill(1), new Uint8Array(121)).maisons).toHaveLength(0);
  });
});

/**
 * Cliquet de « Ma commande » (exigences E1, E2, E3) : services au plus, part en pâté au plus,
 * pire espacement au moins, toutes les maisons posées. Relâchés d'un service par ville le 23/12/2026, accord de Rémi :
 * la citerne que réclame le Forum, à sec avant (`.claude/decisions.md`). Entre parenthèses, ce que pose `ilots.ts` pour la même commande.
 */
const ILES = [
  { ile: "roman_island_medium_01", region: "Roman", palier: PATRICIENS, maisons: 450, services: 36, enPate: 0, espacement: 0.5 }, // (46 ; 7 %)
  { ile: "roman_island_small_06", region: "Roman", palier: PATRICIENS, maisons: 200, services: 18, enPate: 0, espacement: 0.88 }, // (35 pour 165 maisons ; 60 %)
  { ile: "celtic_island_large_07", region: "Celtic", palier: NOBLES, maisons: 700, services: 42, enPate: 0, espacement: 0.68 }, // (71 ; 25 %)
  { ile: "roman_island_extralarge_02", region: "Roman", palier: PATRICIENS, maisons: 665, services: 44, enPate: 0, espacement: 0.67 }, // (100 ; 58 %)
];

describe("ville en carrés", () => {
  for (const c of ILES) {
    it(`${c.ile} : ${c.maisons} maisons, au plus ${c.services} services`, async () => {
      const debut = Date.now();
      const p = await planifier(c.ile, { region: c.region, maisons: [{ tierGuid: c.palier, maisons: c.maisons }] });
      const r = regroupement(p.layout, lookup, "pavee");
      const logees = p.lignes.find((l) => l.role === "residence")!.pose;
      console.log(c.ile, `${logees}/${c.maisons} maisons`, `${r.services} services`, `${r.enPate} % en pâté`, `espacement ${r.espacement}`, `${Date.now() - debut} ms`, p.manques.join(" ; "));
      expect(controler(p.layout, [], citerneCommandee(p))).toEqual(SAIN);
      expect(p.manques).toEqual([]);
      expect(logees).toBe(c.maisons);
      expect(r.services).toBeLessThanOrEqual(c.services);
      expect(r.enPate).toBeLessThanOrEqual(c.enPate);
      expect(r.espacement).toBeGreaterThanOrEqual(c.espacement);
    }, 120_000);
  }

  // Théâtre g3618, Hippodrome g152714 (28 × 60, unique)
  it.each([
    ["roman_island_medium_01", 450, 1, "g3618"], ["roman_island_medium_01", 300, 2, "g3618"],
    ["roman_island_small_06", 150, 1, "g3618"], ["roman_island_medium_01", 300, 1, "g152714"],
  ])("bâtiment voulu : %s, %i maisons et %i × %s", async (ile, maisons, copies, id) => {
    const commande = { region: "Roman", maisons: [{ tierGuid: PATRICIENS, maisons }] };
    const sans = await planifier(ile, commande);
    const p = await planifier(ile, { ...commande, voulus: [{ id, copies }] });
    const r = regroupement(p.layout, lookup, "pavee");
    console.log(ile, id, `${p.lignes.find((l) => l.role === "residence")!.pose}/${maisons}`, `habitants ${sans.quartiers.habitants} → ${p.quartiers.habitants}`, `prestige ${sans.quartiers.bilan.Prestige} → ${p.quartiers.bilan.Prestige}`, `${r.services} services`, `${r.enPate} %`, p.manques.join(" ; "));
    expect(sans.layout.buildings.some((b) => b.defId === id)).toBe(false);
    expect(p.layout.buildings.filter((b) => b.defId === id)).toHaveLength(copies);
    expect(p.manques).toEqual([]);
    expect(p.lignes.find((l) => l.role === "residence")!.pose).toBe(maisons);
    expect(p.quartiers.bilan.Prestige).toBeGreaterThan(sans.quartiers.bilan.Prestige); // les maisons servies en tiennent compte
    expect(controler(p.layout, [id], citerneCommandee(p))).toEqual(SAIN);
  }, 180_000);

  it("deux paliers et une chaîne de pain : ouvriers logés, production raccordée", async () => {
    const p = await planifier("roman_island_medium_01", {
      region: "Roman", maisons: [{ tierGuid: PATRICIENS, maisons: 120 }, { tierGuid: PLEBEIENS, maisons: 60 }],
      production: [{ defId: BOULANGERIE, count: 2 }], completerProduction: true,
    });
    expect(p.manques).toEqual([]);
    expect(controler(p.layout, [], citerneCommandee(p))).toEqual(SAIN);
    for (const l of p.lignes) if (l.role === "residence" || l.role === "ouvriers" || l.role === "production") expect(l.pose, l.nom).toBe(l.demande);
  }, 120_000);

  it.each([["roman_island_medium_01", 20], ["roman_island_small_06", 10]])("les ouvriers d'une île de production sont tous logés : %s", async (ile, pains) => {
    const p = await planifier(ile, { region: "Roman", maisons: [], objectif: [{ good: "2137", parMinute: pains }] });
    expect(p.manques).toEqual([]);
    expect(p.mainOeuvre.manque).toEqual({});
  }, 60_000);

  it("remplir : autant de maisons que l'île en loge", async () => {
    const p = await planifier("roman_island_small_06", { region: "Roman", maisons: [{ tierGuid: PATRICIENS, maisons: 1 }], remplir: true });
    expect(p.quartiers.maisonsParPalier[PATRICIENS]).toBeGreaterThanOrEqual(350); // mesuré : 358 le 22/12/2026
    expect(p.manques).toEqual([]);
    expect(controler(p.layout, [], citerneCommandee(p))).toEqual(SAIN);
  }, 120_000);

  it("une même commande donne le même plan", async () => {
    const c = { region: "Roman", maisons: [{ tierGuid: PLEBEIENS, maisons: 60 }] };
    const lire = (l: Layout) => l.buildings.map((b) => `${b.defId} ${b.x} ${b.y}`);
    expect(lire((await planifier("roman_island_small_06", c)).layout)).toEqual(lire((await planifier("roman_island_small_06", c)).layout));
  }, 120_000);

  it("sans maison, les îlots prennent le relais", async () => {
    const p = await planifier("roman_island_medium_01", { region: "Roman", maisons: [], production: [{ defId: BOULANGERIE, count: 1 }], completerProduction: true });
    expect(p.lignes.find((l) => l.defId === BOULANGERIE)?.pose).toBe(1);
  }, 120_000);
});
