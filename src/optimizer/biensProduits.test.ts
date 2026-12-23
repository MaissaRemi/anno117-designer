import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import type { BuildingDef } from "../model/types";
import { buildIslandGrid } from "../data/islandGrid";
import { heightsOf } from "../data/terrain";
import { goodName } from "../economy/economy";
import { makeLookup } from "../engine/rules";
import { downscaleGrid } from "./halfTileAdapter";
import { planIslandImport } from "./islandPlan";
import { posableEnVille } from "./localProd";

const catalog = rawCatalog as unknown as BuildingDef[], lookup = makeLookup(catalog);
const PAIN = "2137", TUNIQUES = "2141", ILE = "roman_island_small_06";
const plan = async (biensProduits?: "tous" | string[]) => planIslandImport({
  catalog, grid: downscaleGrid(buildIslandGrid(ILE)!), heights: (await heightsOf(ILE)) ?? undefined,
  tierGuid: "1498", coverageFloor: 0.8, roadType: "pavee", localProduction: true, ...(biensProduits ? { biensProduits } : {}),
});
const importe = (r: { importGoods: { good: string; perMin: number }[] }, good: string) => r.importGoods.find((g) => g.good === good)?.perMin ?? 0;
const resume = (nom: string, r: Awaited<ReturnType<typeof plan>>) => console.log(nom, r.residents, "habitants", r.houses, "maisons |",
  r.workshops.map((w) => `${w.copies} ${w.name} ${w.perMin.toFixed(1)} (-${w.razed.length})`).join(", "), "| importés", r.importGoods.map((g) => `${g.name} ${g.perMin}`).join(", "), "|", r.gaps.join(" / "));

describe("« Remplir l'île » : choisir ce qui est produit", () => {
  it("une liste : ces biens et leurs intrants seulement, en entier ou avec la raison", async () => {
    const r = await plan([PAIN, TUNIQUES]);
    resume("choisis", r);
    expect(r.workshops.map((w) => w.goodName).sort()).toEqual(["Farine", "Pain", "Tuniques"]);
    for (const g of [PAIN, TUNIQUES]) expect(importe(r, g) < 0.5 || r.gaps.some((x) => x.startsWith(`${goodName(g)} :`))).toBe(true);
  }, 300_000);

  it("tous : bien plus que le choix du moteur, et jamais une ferme sans champ ni un pêcheur à terre", async () => {
    const r = await plan("tous");
    resume("tous", r);
    const base = await plan();
    resume("moteur", base);
    const n = (p: typeof r) => new Set(p.workshops.map((w) => w.good)).size;
    expect(n(r)).toBeGreaterThan(n(base));
    for (const w of [...r.workshops, ...base.workshops]) expect(posableEnVille(lookup(w.defId)!)).toBe(true);
    expect(r.gaps.some((g) => g.startsWith("Importés"))).toBe(true);
  }, 300_000);
});
