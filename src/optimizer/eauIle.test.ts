import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef } from "../model/types";
import { buildIslandGrid } from "../data/islandGrid";
import { heightsOf } from "../data/terrain";
import { downscaleGrid } from "./halfTileAdapter";
import { planIslandImport } from "./islandPlan";
import { planningRange } from "../engine/roads";

const catalog = rawCatalog as unknown as BuildingDef[];
const byId = new Map(catalog.map((d) => [d.id, d]));
const PATRICIENS = "1498", AMPHI = "g3621", CITERNE = "g19753";

const plan = async (id: string, needMode: "auto" | "all" = "auto") => planIslandImport({
  catalog, needMode, grid: downscaleGrid(buildIslandGrid(id)!), tierGuid: PATRICIENS, coverageFloor: 0.8,
  roadType: "pavee", heights: (await heightsOf(id)) ?? undefined,
});

describe("l'eau du palier des Patriciens", () => {
  // Le palier n'exige pas l'Amphithéâtre (seuil des Equites, 22/12/2026) : tous les services sont
  // demandés pour qu'il soit posé. Unique et gourmand en eau, il restait sec sur ces deux îles — prise ouverte sur la côte, poche fermée
  // par une falaise.
  for (const id of ["roman_island_small_01", "roman_island_medium_05"]) {
    it(`${id} : l'Amphithéâtre est raccordé, des maisons atteignent le palier`, async () => {
      const r = await plan(id, "all");
      const amphi = r.buildings.find((b) => b.defId === AMPHI);
      expect(amphi).toBeDefined();
      expect(r.water?.consumers.find((c) => c.uid === amphi!.uid)?.connected).toBe(true);
      expect(r.fullyCovered).toBeGreaterThan(r.houses / 2);
    }, 300_000);
  }

  it("le rapport de couverture compte les portées du type de route du plan", async () => {
    // il les comptait en chemin de terre : Citernes « à 48 % » sur un plan en routes pavées
    const r = await plan("roman_island_medium_01");
    const citerne = r.coverage.services.find((s) => s.serviceId === CITERNE);
    expect(citerne?.range).toBe(planningRange(byId.get(CITERNE)!, "pavee"));
  }, 300_000);
});

describe("prix du bilan", () => {
  it("roman_island_medium_04 : un bilan incendie sain pour quelques habitants", async () => {
    // sans prix, −4,6 de sécurité incendie par maison ; avec, les Bains reviennent
    const id = "roman_island_medium_04";
    const req = {
      catalog, grid: downscaleGrid(buildIslandGrid(id)!), tierGuid: PATRICIENS, coverageFloor: 0.8,
      roadType: "pavee" as const, heights: (await heightsOf(id)) ?? undefined,
    };
    const brut = planIslandImport({ ...req, prixDuBilan: 0 });
    const sain = planIslandImport(req);
    const feu = (r: typeof brut) => (r.attrsTotal.FireSafety ?? 0) / r.houses;
    expect(feu(sain)).toBeGreaterThan(feu(brut) + 2);
    expect(sain.residents).toBeGreaterThan(brut.residents * 0.9);
  }, 300_000);
});
