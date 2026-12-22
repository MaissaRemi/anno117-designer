import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import { buildIslandGrid } from "../data/islandGrid";
import { heightsOf } from "../data/terrain";
import { economy } from "../economy/economy";
import { avecRecherche, catalogueDePartie } from "../economy/recherche";
import { footprintSize } from "../engine/geometry";
import { makeLookup, rootedRoadSet, roadConnected } from "../engine/rules";
import type { BuildingDef } from "../model/types";
import { downscaleGrid } from "../optimizer/halfTileAdapter";
import { consommateursASec } from "../optimizer/waterPlan";
import { planifierCommande, tenue, type PlanCommande } from "./planifier";

const catalog = rawCatalog as unknown as BuildingDef[];
const CANAUX = "26909", LESSIVAGE = "26917", RESERVOIRS = "38702", PORTEES = "37916";
const PAIN = "2137", TUNIQUES = "2141";
const FER = Object.entries(economy.goodNames).find(([, n]) => n === "Minerai de fer")![0];

async function planifier(ile: string, objectif: [string, number][], recherche: string[], fertilites?: string[]) {
  const grid = downscaleGrid(buildIslandGrid(ile)!), heights = (await heightsOf(ile))!, cat = catalogueDePartie(catalog, recherche);
  return avecRecherche(recherche, () => planifierCommande(
    grid, { region: "Roman", maisons: [], routes: "pavee", objectif: objectif.map(([good, parMinute]) => ({ good, parMinute })), recherche, ...(fertilites ? { fertilites } : {}) },
    cat, makeLookup(cat), { heights },
  ));
}
const poses = (p: PlanCommande, role: string) => p.lignes.filter((l) => l.role === role).reduce((s, l) => s + l.pose, 0);

/** Tout recalculé depuis le plan : aucune case prise deux fois, tout relié, et les ateliers dits servis le sont. */
function controler(p: PlanCommande) {
  const { layout: l } = p, W = l.grid.w, lookup = makeLookup(catalog);
  const eau = new Map(Object.keys(p.arrosage ?? {}).map((id) => [id, { ...lookup(id)!, eauConso: 5 }]));
  const pris = new Set<number>();
  let doubles = 0;
  const prendre = (c: number) => { if (pris.has(c)) doubles++; pris.add(c); };
  for (const b of l.buildings) { const { w, h } = footprintSize(lookup(b.defId)!, b.rotation); for (let k = 0; k < w * h; k++) prendre((b.y + Math.floor(k / w)) * W + b.x + (k % w)); }
  for (const f of l.fields) prendre(f.y * W + f.x);
  const rues = new Set(l.roads.map((r) => r.y * W + r.x));
  for (const c of rues) prendre(c);
  for (const a of l.aqueducts ?? []) if (!rues.has(a.y * W + a.x)) prendre(a.y * W + a.x);
  const { set } = rootedRoadSet(l, lookup);
  const secs = consommateursASec(l, (id) => eau.get(id) ?? lookup(id), "pavee").length;
  const annonces = Object.values(p.arrosage ?? {}).reduce((s, a) => s + a.poses - a.servis, 0);
  return { doubles, coupes: l.buildings.filter((b) => !roadConnected(l, lookup, b, set)).length, annoncesATort: Math.max(0, secs - annonces) };
}

describe("l'eau aux fermes et aux mines", () => {
  it.each(["roman_island_small_06", "roman_island_medium_01"])("%s : même débit, moins de fermes et moins d'ouvriers", async (ile) => {
    const objectif: [string, number][] = ile.includes("small") ? [[PAIN, 15], [TUNIQUES, 10]] : [[PAIN, 30], [TUNIQUES, 20]];
    const sec = await planifier(ile, objectif, []);
    const p = await planifier(ile, objectif, [CANAUX]);
    console.log(ile, `${poses(sec, "production")} → ${poses(p, "production")} ateliers`, `${poses(sec, "ouvriers")} → ${poses(p, "ouvriers")} maisons`, JSON.stringify(p.arrosage));
    expect(sec.arrosage).toBeUndefined();
    expect(tenue(p)).toBeGreaterThanOrEqual(0.98);
    expect(p.manques).toEqual([]);
    expect(poses(p, "production")).toBeLessThan(poses(sec, "production") * 0.93);
    expect(poses(p, "ouvriers")).toBeLessThan(poses(sec, "ouvriers"));
    expect(controler(p)).toEqual({ doubles: 0, coupes: 0, annoncesATort: 0 });
  }, 120_000);

  it("mines : une source prend un emplacement et fait extraire davantage aux autres", async () => {
    // medium_01 : sept emplacements de montagne, un débit qu'ils ne tiennent pas
    const sec = await planifier("roman_island_medium_01", [[FER, 200]], []);
    const p = await planifier("roman_island_medium_01", [[FER, 200]], [LESSIVAGE]);
    console.log("fer", sec.objectif[0].pose, "→", p.objectif[0].pose, JSON.stringify(p.arrosage), p.manques.join(" ; "));
    expect(p.objectif[0].pose).toBeGreaterThan(sec.objectif[0].pose * 1.1);
    expect(controler(p)).toEqual({ doubles: 0, coupes: 0, annoncesATort: 0 });
  }, 120_000);

  it("une fertilité acquise par la recherche rend moitié moins, au lieu d'être importée", async () => {
    const MARAIS = economy.buildingProd; // « Arbres adultes » donne la fertilité 2210 à toute île
    const [id] = Object.entries(MARAIS).find(([, x]) => x.fertility === "2210")!;
    const good = MARAIS[id].outputs[0].good;
    const f = ["0"]; // aucune fertilité sur l'île
    expect((await planifier("roman_island_small_06", [[good, 2]], [], f)).objectif[0].produit).toBe(0);
    const p = await planifier("roman_island_small_06", [[good, 2]], ["154471"], f);
    const plein = await planifier("roman_island_small_06", [[good, 2]], [], ["2210"]);
    expect(p.objectif[0].produit).toBe(2);
    expect(p.lignes.find((l) => l.defId === id)!.demande).toBeGreaterThanOrEqual(2 * plein.lignes.find((l) => l.defId === id)!.demande - 1);
  }, 120_000);

  it("les réservoirs et les portées de la recherche ne cassent pas le plan", async () => {
    const p = await planifier("roman_island_small_06", [[PAIN, 15], [TUNIQUES, 10]], [CANAUX, RESERVOIRS, PORTEES]);
    expect(p.manques).toEqual([]);
    expect(tenue(p)).toBeGreaterThanOrEqual(0.98);
  }, 120_000);
});
