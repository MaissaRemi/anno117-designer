import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CircleCheck, LoaderCircle, PackageOpen, Plus, Table2, TriangleAlert, Wheat, X } from "lucide-react";
import { useStore } from "../state/store";
import { economy, pickProducerInWorld, worldOf } from "../economy/economy";
import { makeLookup } from "../engine/rules";
import { regionOfIsland } from "../data/islands";
import { facteursDePartie, grilleDePartie } from "../monde/configuration";
import { gridWithObstacles } from "../optimizer/halfTileAdapter";
import { nomenclature, type Commande } from "../commande/nomenclature";
import { resumeEffets } from "../economy/dieux";
import { runPlanifier } from "../commande/runPlanifier";
import type { ResultatCommande } from "../commande/planifier";
import { RunPanel } from "./components/RunPanel";
import { PlanPreview } from "./components/PlanPreview";
import { RoadTypeSelect } from "./components/RoadTypeSelect";
import { DieuSelect, type ChoixDevotion } from "./components/DieuSelect";
import { ChipMultiSelect } from "./components/ChipMultiSelect";
import { Biens } from "./components/Biens";
import { Chiffres } from "./components/Chiffres";
import { EtatVide } from "./components/EtatVide";
import type { RoadType } from "../engine/roads";

/**
 * ÎLE DE PRODUCTION — le joueur demande des biens et un débit, le moteur de la commande pose.
 *
 * Conception : `docs/superpowers/specs/2026-10-30-ile-de-production-design.md`. Les biens
 * deviennent les bâtiments de leurs chaînes (`nomenclature`, objectif), avec la productivité du
 * dieu et celle que le joueur saisit (recherche, objets). Les matières que l'île ne peut pas
 * produire — fertilité non déclarée, emplacements de montagne ou de rivière trop peu nombreux —
 * sont importées, et le rapport dit pourquoi. La pose est celle de « Ma commande ».
 */

interface LigneBien { good: string; parMinute: number }

const ROLES: Record<string, string> = {
  ouvriers: "Maisons ouvrières", service: "Services", institution: "Institutions",
  production: "Production", comptoir: "Comptoir",
};

export function ProductionPlanner() {
  const catalog = useStore((s) => s.catalog);
  const grid = useStore((s) => s.layout.grid);
  const islandId = grid.islandId;
  const world = useStore((s) => s.world);
  const applyOptimization = useStore((s) => s.applyOptimization);
  const setUiMode = useStore((s) => s.setUiMode);
  const reglages = useStore((s) => s.reglagesPartie);
  const storedProfile = useStore((s) => (islandId ? s.islandProfiles[islandId] : undefined));
  const setIslandProfile = useStore((s) => s.setIslandProfile);
  const lookup = useMemo(() => makeLookup(catalog), [catalog]);
  const region = islandId ? worldOf(regionOfIsland(islandId)) : world;
  const fertilites = useMemo(() => storedProfile?.fertilities ?? [], [storedProfile]);

  /** Biens qu'un bâtiment de ce monde produit, par nom. */
  const biensDuMonde = useMemo(
    () => Object.keys(economy.producers)
      .filter((g) => pickProducerInWorld(g, region))
      .map((g) => ({ good: g, nom: economy.goodNames[g] || g }))
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
    [region],
  );
  const optionsFertilites = useMemo(
    () => Object.entries(economy.fertilities).map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr")),
    [],
  );

  const [biens, setBiens] = useState<LigneBien[]>([]);
  /** Produire le maximum : les débits saisis ne sont plus que des proportions. */
  const [maximum, setMaximum] = useState(false);
  /** Le résultat affiché vient-il d'une recherche du maximum ? */
  const [resultatMaximum, setResultatMaximum] = useState(false);
  // changer de monde invalide les biens d'un autre monde
  useEffect(() => {
    setBiens((l) => l.filter((b) => biensDuMonde.some((x) => x.good === b.good)));
  }, [biensDuMonde]);
  const [routes, setRoutes] = useState<RoadType>("pavee");
  const [dieu, setDieu] = useState("");
  const [devotion, setDevotion] = useState<ChoixDevotion>("foi");
  const [prodGlobale, setProdGlobale] = useState(0);
  const [prodParAtelier, setProdParAtelier] = useState<Record<string, number>>({});

  // Les emplacements de terrain de l'île bornent mines et exploitations de rivière.
  const emplacements = useMemo(() => {
    const n: Record<string, number> = {};
    for (const s of grid.slots ?? []) n[s.type] = (n[s.type] ?? 0) + 1;
    return n;
  }, [grid.slots]);
  const commande: Commande = useMemo(() => {
    const parAtelier = Object.fromEntries(Object.entries(prodParAtelier).filter(([, v]) => v));
    return {
      region,
      maisons: [],
      objectif: biens.filter((b) => b.parMinute > 0),
      routes,
      ...(prodGlobale || Object.keys(parAtelier).length ? { productivite: { globale: prodGlobale, parAtelier } } : {}),
      ...(fertilites.length ? { fertilites } : {}),
      ...(islandId ? { emplacements } : {}),
      ...facteursDePartie(reglages),
      ...(dieu ? { dieu } : {}),
      ...(devotion === "foi" ? {} : { devotion }),
    };
  }, [region, biens, routes, prodGlobale, prodParAtelier, fertilites, islandId, emplacements, dieu, devotion, reglages]);
  const devis = useMemo(() => nomenclature(commande, catalog, lookup), [commande, catalog, lookup]);
  const ateliers = devis.lignes.filter((l) => l.role === "production");

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultatCommande | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []);

  const lancer = () => {
    const s = useStore.getState();
    setRunning(true); setError(null); setResult(null);
    cancelRef.current?.();
    const locked = s.layout.buildings.filter((b) => b.locked);
    const g = gridWithObstacles(grilleDePartie(s.layout.grid, s.reglagesPartie), locked, makeLookup(s.catalog));
    const { promise, cancel } = runPlanifier({ grid: g, commande, catalog: s.catalog, maximum });
    cancelRef.current = cancel;
    promise
      .then((r) => { setResult(r); setResultatMaximum(maximum); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => { setRunning(false); cancelRef.current = null; });
  };

  const poser = () => {
    if (!result) return;
    applyOptimization({
      buildings: result.buildings, roads: result.roads, fields: result.fields, aqueducts: result.aqueducts,
      roadType: result.roadType,
      placed: result.buildings.length, requested: result.buildings.length, placedByDef: {}, score: 0,
      breakdown: { count: result.buildings.length, roadLen: result.roads.length, bboxArea: 0, coverage: 1 },
    });
    setUiMode("editor");
  };

  const nomBien = (g: string) => economy.goodNames[g] || g;
  const libres = biensDuMonde.filter((b) => !biens.some((x) => x.good === b.good));

  return (
    <div className="mode-pane">
      <div className="pane-config">
        {!islandId && <div className="warn">Choisis d'abord une île, en haut à gauche.</div>}

        <section className="bloc">
        <h4 tabIndex={0} data-aide="Les biens finis voulus et leur débit. Matières premières et ouvriers s'ajoutent tout seuls.">Biens à produire</h4>
        {biens.map((l, i) => (
          <div className="ligne-commande" key={l.good}>
            <select value={l.good} onChange={(e) => setBiens((b) => b.map((x, k) => (k === i ? { ...x, good: e.target.value } : x)))}>
              {[{ good: l.good, nom: nomBien(l.good) }, ...libres].map((b) => <option key={b.good} value={b.good}>{b.nom}</option>)}
            </select>
            <input type="number" aria-label={`${nomBien(l.good)} par minute`} min={0} step={0.5} value={l.parMinute}
              onChange={(e) => setBiens((b) => b.map((x, k) => (k === i ? { ...x, parMinute: Math.max(0, Number(e.target.value) || 0) } : x)))} />
            <span className="muted">/min</span>
            <button type="button" className="icon-btn" data-aide="Retirer" aria-label="Retirer" onClick={() => setBiens((b) => b.filter((_, k) => k !== i))}><X size={16} /></button>
          </div>
        ))}
        <button type="button" disabled={!libres.length}
          onClick={() => setBiens((b) => [...b, { good: libres[0].good, parMinute: 10 }])}><Plus size={16} aria-hidden />Ajouter un bien</button>
        <label className="checkbox"
          data-aide="Remplit l'île. Les débits saisis ne donnent plus que les proportions : 10 et 5, deux fois plus du premier. Calcul plus long.">
          <input type="checkbox" checked={maximum} onChange={(e) => setMaximum(e.target.checked)} />
          <span>Produire le maximum</span>
        </label>
        </section>

        <section className="bloc">
        <h4>Île</h4>

        <RoadTypeSelect value={routes} onChange={setRoutes} />
        <DieuSelect dieu={dieu} onDieu={setDieu} devotion={devotion} onDevotion={setDevotion} vide="aucun" />

        <div className="field haut"
          data-aide="Ce que cette île offre dans ta partie. Une matière absente est importée. Liste vide : tout est supposé présent.">
          <span>Fertilités et gisements</span>
          {islandId && (
            <ChipMultiSelect options={optionsFertilites} selected={fertilites}
              onChange={(f) => setIslandProfile(islandId, { ...(storedProfile ?? { fertilities: [], mountainSlots: 0 }), fertilities: f })}
              placeholder="Tous supposés présents" />
          )}
        </div>

        <details>
          <summary data-aide="Ceux de tes objets et spécialistes, à reporter du jeu. Ils s'ajoutent à ceux du dieu."><span>Bonus de productivité</span></summary>
          <div className="ligne-commande">
            <span className="nom">Tous les ateliers</span>
            <input type="number" step={5} value={prodGlobale} onChange={(e) => setProdGlobale(Number(e.target.value) || 0)} />
            <span className="muted">%</span>
          </div>
          {ateliers.map((l) => (
            <div className="ligne-commande" key={l.defId}>
              <span className="nom" data-aide={l.nom}>{l.nom}</span>
              <input type="number" step={5} value={prodParAtelier[l.defId] ?? 0}
                onChange={(e) => setProdParAtelier((p) => ({ ...p, [l.defId]: Number(e.target.value) || 0 }))} />
              <span className="muted">%</span>
            </div>
          ))}
        </details>

        </section>

        {biens.length > 0 && (
          <div className="devis" data-aide="Estimation avant calcul, mise à jour à chaque changement.">
            <Chiffres liste={[
              { valeur: devis.lignes.reduce((n, l) => n + l.nombre, 0).toLocaleString("fr"), label: "bâtiments" },
              { valeur: devis.surface.total.toLocaleString("fr"), label: "cases environ" },
            ]} />
            <details style={{ marginTop: 12 }}>
              <summary>{maximum ? "Détail pour les débits saisis" : "Détail du devis"}</summary>
              <dl className="fiche">
                {devis.objectif.map((o) => (
                  <Fragment key={o.good}><dt>{o.nom}</dt><dd>{o.parMinute}/min{o.produit < o.parMinute ? `, dont ${o.produit} produits sur l'île` : ""}</dd></Fragment>
                ))}
                {Object.entries(ROLES).map(([role, label]) => {
                  const ls = devis.lignes.filter((l) => l.role === role);
                  if (!ls.length) return null;
                  return <Fragment key={role}><dt>{label}</dt><dd>{ls.map((l) => `${l.nombre} ${l.nom}`).join(", ")}</dd></Fragment>;
                })}
                {devis.imports.length > 0 && (
                  <><dt>À importer</dt><dd>{devis.imports.map((m) => `${m.nom} ${m.parMinute}/min (${m.raison})`).join(", ")}</dd></>
                )}
                {devis.dieu && (
                  <>
                    <dt>{devis.dieu.nom}</dt>
                    <dd>dévotion {devis.dieu.devotion.toLocaleString("fr")}, {resumeEffets(devis.dieu.productivitePct, devis.dieu.ateliers, devis.dieu.residence)}</dd>
                  </>
                )}
              </dl>
            </details>
            {devis.avertissements.map((a) => <div key={a} className="warn">{a}</div>)}
          </div>
        )}

        <RunPanel running={running} error={error} fait={!!result} onRun={lancer} disabled={!islandId || !ateliers.length}
          label={result ? "Recalculer le plan" : "Calculer le plan"} />
      </div>

      <div className="pane-result">
        {!result && !running && (
          <EtatVide Icone={Wheat} titre="Ton île de production sera dessinée ici">
            Ajoute des biens à gauche, puis lance le calcul.
          </EtatVide>
        )}
        {running && (
          <EtatVide Icone={LoaderCircle} tourne titre="Le moteur dispose la production">
            {maximum ? "Jusqu'à une minute sur une grande île : il essaie plusieurs débits." : "Quelques secondes."}
          </EtatVide>
        )}
        {result && !running && (
          <div className="result-split">
            <div className="result-map">
              <PlanPreview grid={grid} buildings={result.buildings} roads={result.roads} aqueducts={result.aqueducts} fields={result.fields} lookup={lookup} roadType={result.roadType} />
            </div>
            <div className="result-stats">
              <div className="resultat-tete">
                <Chiffres liste={[
                  ...result.objectif.slice(0, 2).map((o) => ({
                    valeur: o.pose.toLocaleString("fr"), label: `${o.nom} par minute`, ton: o.pose < o.parMinute ? "bad" as const : undefined,
                  })),
                  { valeur: result.habitants.toLocaleString("fr"), label: "ouvriers logés" },
                  {
                    valeur: result.argent.net.toLocaleString("fr"), label: "argent par minute",
                    titre: `Impôts ${result.argent.impots.toLocaleString("fr")}, entretien ${result.argent.entretien.toLocaleString("fr")}`,
                  },
                ]} />
                {result.servi
                  ? <div className="verdict good"><CircleCheck size={18} aria-hidden />Production entièrement posée et reliée</div>
                  : <div className="verdict moyen"><TriangleAlert size={18} aria-hidden />Production posée en partie</div>}
                <button type="button" className="primary" onClick={poser}>Placer sur l'île</button>
              </div>
              {result.manques.length > 0 && <div className="warn">{result.manques.map((m) => <div key={m}>{m}</div>)}</div>}

              <section className="section">
                <h4><Wheat size={17} aria-hidden />Biens, par minute</h4>
                <table className="table">
                  <thead><tr><th>Bien</th><th className="n" data-aide={resultatMaximum ? "Le débit le plus haut que l'île tient en entier, dans les proportions saisies." : undefined}><span className={resultatMaximum ? "aide" : undefined}>{resultatMaximum ? "Retenu" : "Demandé"}</span></th><th className="n" data-aide="La part faite sur l'île ; le reste est importé."><span className="aide">Prévu ici</span></th><th className="n">Posé</th></tr></thead>
                  <tbody>
                    {result.objectif.map((o) => (
                      <tr key={o.good} className={o.pose < o.parMinute ? "bad" : undefined}>
                        <td>{o.nom}</td>
                        <td className="n">{o.parMinute.toLocaleString("fr")}</td>
                        <td className="n">{o.produit.toLocaleString("fr")}</td>
                        <td className="n">{o.pose.toLocaleString("fr")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {result.imports.length > 0 && (
                <section className="section">
                  <h4><PackageOpen size={17} aria-hidden />À importer, par minute</h4>
                  <Biens liste={result.imports.map((m) => ({ ...m, detail: `${m.nom} : ${m.raison}` }))} />
                </section>
              )}

              <section className="section">
                <h4><Table2 size={17} aria-hidden />Bâtiments</h4>
                <table className="table">
                  <thead><tr><th>Bâtiment</th><th className="n">Demandés</th><th className="n">Posés</th></tr></thead>
                  <tbody>
                    {result.lignes.filter((l) => l.role !== "comptoir").map((l) => (
                      <tr key={`${l.role}-${l.defId}`} className={l.pose < l.demande && (l.role === "ouvriers" || l.role === "production") ? "bad" : undefined}>
                        <td>{l.nom}</td><td className="n">{l.demande}</td><td className="n">{l.pose}</td>
                      </tr>
                    ))}
                    <tr><td>Entrepôts</td><td className="n" /><td className="n">{result.production.entrepots}</td></tr>
                  </tbody>
                </table>
              </section>
              {result.avertissements.map((a) => <div key={a} className="info">{a}</div>)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
