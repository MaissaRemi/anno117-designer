import { describe, expect, it } from "vitest";
import rawCatalog from "../data/catalog.generated.json";
import { economy, residentialChain, residentialChainExtended, type Tier } from "./economy";
import { biensPrives, compileTierEvaluator } from "./needsModel";

/**
 * Tests de FIDÉLITÉ AUX RÈGLES DU JEU, dérivés directement de `economy.generated.json`.
 *
 * Ils ne verrouillent aucun comportement de moteur : ils affirment ce que le JEU fait.
 * C'est l'angle mort qui avait laissé passer le modèle « tous les services requis » —
 * les golden snapshots figeaient le comportement existant, pas le comportement correct.
 */

const nomDe = (id: string): string => rawCatalog.find((d) => d.id === id)?.name ?? id;
const tierByName = (n: string): Tier => economy.tiers.find((t) => t.name === n)!;
const t4 = tierByName("Patriciens");
const chain = residentialChain(t4.guid);

/** Masque de couverture à partir d'une liste de defId de service. */
const maskOf = (ev: { bitOf: Map<string, number> }, ids: string[]): number =>
  ids.reduce((m, id) => m | (1 << (ev.bitOf.get(id) ?? 31)), 0);

const svc = (t: Tier, cat: string) => t.services.filter((s) => s.category === cat && s.building);

describe("données d'upgrade : ce que le jeu exige réellement", () => {
  it("la chaîne résidentielle romaine va de Liberti à Patriciens", () => {
    expect(chain.map((t) => t.name)).toEqual(["Liberti", "Plébéiens", "Equites", "Patriciens"]);
  });

  it("les seuils sont des SOUS-ENSEMBLES : jamais la totalité des besoins du palier", () => {
    for (const t of chain) {
      for (const [cat, target] of Object.entries(t.upgradeThresholds)) {
        const dispo = [...t.goods, ...t.services]
          .filter((n) => n.category === cat)
          .reduce((s, n) => s + (n.weight || 0), 0);
        expect(dispo).toBeGreaterThanOrEqual(target); // seuil atteignable
        // c'est TOUT l'enjeu : le seuil est strictement en dessous du total disponible,
        // donc plusieurs recettes différentes y arrivent (besoins substituables)
        if (cat === "Public" || cat === "Wonders") expect(target).toBeLessThan(dispo);
      }
    }
  });
});

describe("compileTierEvaluator — palier atteint", () => {
  const ev = compileTierEvaluator(chain, { goodsMet: true });

  it("aucun service couvrant → palier de base", () => {
    const r = ev.evaluate(0);
    expect(r.index).toBe(0);
    expect(r.tier.name).toBe("Liberti");
    expect(r.cap).toBeGreaterThan(0); // la maison existe, elle n'est simplement pas montée
  });

  it("tous les services couvrants → palier cible, capacité = capacityDefault", () => {
    const all = maskOf(ev, ev.serviceIds);
    const r = ev.evaluate(all);
    expect(r.tier.guid).toBe(t4.guid);
    expect(r.cap).toBe(t4.capacityDefault); // Σ Population de TOUS les besoins
  });

  it("le seuil d'un palier est celui pour le QUITTER : Patricien sans Temple, Bibliothèque ni Amphithéâtre", () => {
    // Infobulle du jeu : « Fulfill enough Needs in each Category to upgrade this residence to the
    // next level ». 717 Patriciens réels vivent sur des îles sans Amphithéâtre en service.
    const services = ["Marché", "Grammaticus", "Théâtre", "Forum"].map((n) => t4.services.find((s) => new RegExp(n, "i").test(nomDe(s.building!)))!.building!);
    const r = ev.evaluate(maskOf(ev, services)); // Equites : Public 1+2+4 = 7, Wonders 4
    expect(r.tier.guid).toBe(t4.guid);
    // il vaut moins qu'un Patricien pleinement desservi : c'est l'arbitrage réel
    expect(r.cap).toBeLessThan(t4.capacityDefault);
    // sans merveille, la maison reste Equites
    expect(ev.evaluate(maskOf(ev, services.slice(0, 3))).tier.name).toBe("Equites");
  });

  it("une maison passe par TOUS les paliers de sa lignée", () => {
    // Théâtre + Citerne = 8 ouvriraient les Equites, mais une maison de Liberti ne les voit pas :
    // il lui faut un Marché ou une Taverne pour quitter son palier.
    const gros = t4.services.filter((s) => s.weight >= 4).map((s) => s.building!);
    expect(ev.evaluate(maskOf(ev, gros)).tier.name).toBe("Liberti");
    expect(ev.evaluateAt(chain.length - 1, maskOf(ev, gros))).toBeNull();
  });

  it("en Albion, chaque palier suit SA lignée, pas l'ordre de la liste", () => {
    const nobles = tierByName("Nobles"), mercators = tierByName("Mercators"), forgerons = tierByName("Forgerons");
    const large = residentialChainExtended(nobles.guid);
    const al = compileTierEvaluator(large, { goodsMet: true });
    const masque = maskOf(al, mercators.services.map((s) => s.building!)); // les services des Mercators, rien des Forgerons
    expect(al.evaluate(masque).tier.name).toBe("Nobles");
    // les Aldermen, avant les Nobles dans la liste, demandent la lignée des Forgerons
    const sansPublic2 = maskOf(al, forgerons.services.filter((s) => s.weight === 1).map((s) => s.building!));
    expect(al.evaluateAt(large.findIndex((t) => t.name === "Aldermen"), sansPublic2)).toBeNull();
    expect(al.evaluateAt(large.findIndex((t) => t.name === "Forgerons"), sansPublic2)).not.toBeNull();
  });

  it("monotonie : ajouter un service ne fait jamais baisser le palier ni la capacité", () => {
    const ids = ev.serviceIds;
    let mask = 0;
    let prev = ev.evaluate(0);
    for (const id of ids) {
      mask |= 1 << ev.bitOf.get(id)!;
      const r = ev.evaluate(mask);
      expect(r.index).toBeGreaterThanOrEqual(prev.index);
      expect(r.cap).toBeGreaterThanOrEqual(prev.cap);
      prev = r;
    }
  });

  it("la capacité est CONTINUE : elle croît avec les besoins remplis, pas par paliers seuls", () => {
    const mini = maskOf(ev, ["Marché", "Grammaticus", "Théâtre", "Forum"].map((n) => t4.services.find((x) => new RegExp(n, "i").test(nomDe(x.building!)))!.building!));
    const r0 = ev.evaluate(mini);
    // un service de plus, même sans changer de palier, ajoute ses habitants
    const extra = t4.services.find((s) => s.building && s.pop > 0 && !(mini & (1 << ev.bitOf.get(s.building)!)))!;
    const r1 = ev.evaluate(mini | (1 << ev.bitOf.get(extra.building!)!));
    expect(r1.tier.guid).toBe(r0.tier.guid);
    expect(r1.cap).toBeGreaterThan(r0.cap);
  });

  it("`relevant` restreint : un service écarté ne compte ni pour le seuil ni pour la capacité", () => {
    const keep = new Set(svc(t4, "Wonders").map((s) => s.building!));
    const ev2 = compileTierEvaluator(chain, { goodsMet: true, relevant: keep });
    expect(ev2.serviceIds.every((id) => keep.has(id))).toBe(true);
    const r = ev2.evaluate(maskOf(ev2, [...keep]));
    // Public reste sous son seuil (aucun service Public retenu) → palier cible hors d'atteinte
    expect(r.tier.guid).not.toBe(t4.guid);
  });

  it("reference(k) = palier k tous services couverts (repli par palier)", () => {
    const last = ev.reference(chain.length - 1);
    expect(last.tier.guid).toBe(t4.guid);
    expect(last.cap).toBe(t4.capacityDefault);
    const first = ev.reference(0);
    expect(first.tier.guid).toBe(chain[0].guid);
  });

  it("mémoïsation : même masque → même objet (chemin chaud des moteurs)", () => {
    const m = maskOf(ev, ev.serviceIds.slice(0, 3));
    expect(ev.evaluate(m)).toBe(ev.evaluate(m));
  });
});

describe("biensPrives : ce dont une maison se passe sans perdre son palier", () => {
  it("un Equite se passe des biens de son seul palier, pas de ce qui l'a fait monter", () => {
    const equites = residentialChainExtended(tierByName("Equites").guid);
    const guid = (nom: string) => Object.keys(economy.goodNames).find((g) => economy.goodNames[g] === nom)!;
    expect([...biensPrives(equites, [guid("Toges"), guid("Verres précieux")])]).toEqual([guid("Toges"), guid("Verres précieux")]);
    // privé de tout : chaque ancêtre garde de quoi franchir son seuil, par catégorie
    const prives = biensPrives(equites, equites.flatMap((t) => t.goods.map((g) => g.good!)));
    for (const t of equites.slice(0, -1)) {
      for (const [c, seuil] of Object.entries(t.upgradeThresholds)) {
        const biens = t.goods.filter((g) => g.category === c);
        const somme = (l: typeof biens) => l.reduce((s, g) => s + g.weight, 0);
        expect(somme(biens.filter((g) => !prives.has(g.good!))), `${t.name} ${c}`).toBeGreaterThanOrEqual(Math.min(seuil, somme(biens)));
      }
    }
    // la capacité suit : une maison sans toges loge moins de monde
    const ev = compileTierEvaluator(equites, { goodsMet: true, prives: new Set([guid("Toges")]) });
    expect(ev.reference(equites.length - 1).cap).toBeLessThan(compileTierEvaluator(equites, { goodsMet: true }).reference(equites.length - 1).cap);
  });
});
