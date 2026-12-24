import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CircleCheck, Hammer, LoaderCircle, PackageOpen, Plus, Search, Table2, TriangleAlert, X } from "lucide-react";
import { useStore } from "../state/store";
import { pickProducerInWorld, tiers, worldOf } from "../economy/economy";
import { makeLookup } from "../engine/rules";
import { regionOfIsland } from "../data/islands";
import { facteursDePartie, grilleDePartie } from "../monde/configuration";
import { gridWithObstacles } from "../optimizer/halfTileAdapter";
import { isProducer } from "../prodlayout/chain";
import { nomenclature, type ChoixServices, type Commande } from "../commande/nomenclature";
import { resumeEffets } from "../economy/dieux";
import { runPlanifier } from "../commande/runPlanifier";
import type { ResultatCommande } from "../commande/planifier";
import { RunPanel } from "./components/RunPanel";
import { PlanPreview } from "./components/PlanPreview";
import { RoadTypeSelect } from "./components/RoadTypeSelect";
import { DieuSelect, type ChoixDevotion } from "./components/DieuSelect";
import { BatimentsVoulus } from "./components/BatimentsVoulus";
import { Attributs } from "./components/Attributs";
import { Biens } from "./components/Biens";
import { ChipMultiSelect } from "./components/ChipMultiSelect";
import { Chiffres } from "./components/Chiffres";
import { EtatVide } from "./components/EtatVide";
import type { Voulu } from "../economy/voulus";
import type { RoadType } from "../engine/roads";

/**
 * ONGLET COMMANDE — le joueur commande, le moteur dispose.
 *
 * À gauche la commande : maisons par palier, services, bâtiments de production. Le DEVIS
 * (`nomenclature`) se recalcule à chaque frappe — quelques millisecondes : on voit ce que la
 * commande coûtera en bâtiments, en surface et en main-d'œuvre avant de lancer la pose. À droite
 * le plan posé, ligne par ligne : demandé, posé, et ce qui manque, chiffré.
 */

interface LigneMaisons { tierGuid: string; maisons: number }
interface LigneProd { defId: string; count: number }

const ROLES: Record<string, string> = {
  residence: "Maisons", ouvriers: "Maisons ouvrières", service: "Services", institution: "Institutions",
  production: "Production", comptoir: "Comptoir",
};

export function CommandePlanner() {
  const catalog = useStore((s) => s.catalog);
  const grid = useStore((s) => s.layout.grid);
  const islandId = grid.islandId;
  const world = useStore((s) => s.world);
  const applyOptimization = useStore((s) => s.applyOptimization);
  const setUiMode = useStore((s) => s.setUiMode);
  const reglages = useStore((s) => s.reglagesPartie);
  const lookup = useMemo(() => makeLookup(catalog), [catalog]);
  const region = islandId ? worldOf(regionOfIsland(islandId)) : world;

  const paliers = useMemo(
    () => tiers.filter((t) => t.residenceId && worldOf(t.region) === region).sort((a, b) => b.capacityDefault - a.capacityDefault),
    [region],
  );
  const producteurs = useMemo(
    () => catalog.filter((d) => isProducer(d.id) && (!d.region || worldOf(d.region) === region))
      .sort((a, b) => a.name.localeCompare(b.name, "fr")),
    [catalog, region],
  );

  const [maisons, setMaisons] = useState<LigneMaisons[]>(() => (paliers[0] ? [{ tierGuid: paliers[0].guid, maisons: 100 }] : []));
  // changer de monde invalide les paliers d'un autre monde : on repart du plus dense
  useEffect(() => {
    setMaisons((m) => (m.every((l) => paliers.some((p) => p.guid === l.tierGuid)) ? m
      : paliers[0] ? [{ tierGuid: paliers[0].guid, maisons: 100 }] : []));
  }, [paliers]);
  const [services, setServices] = useState<"minimal" | "complet">("minimal");
  const [institutions, setInstitutions] = useState(true);
  const [production, setProduction] = useState<LigneProd[]>([]);
  const [voulus, setVoulus] = useState<Voulu[]>([]);
  useEffect(() => setVoulus([]), [region]); // un bâtiment ne se construit que dans sa province
  const [completer, setCompleter] = useState(true);
  const [biens, setBiens] = useState<"importer" | "choisis" | "produire">("importer");
  const [biensChoisis, setBiensChoisis] = useState<string[]>([]);
  const [mainOeuvre, setMainOeuvre] = useState<"loger" | "signaler">("loger");
  const [routes, setRoutes] = useState<RoadType>("pavee");
  const [trame, setTrame] = useState<"ilots" | "carres">("carres");
  const [dieu, setDieu] = useState("");
  const [devotion, setDevotion] = useState<ChoixDevotion>("foi");
  const [recherche, setRecherche] = useState("");

  const terre = useMemo(() => {
    const n = grid.usable.filter(Boolean).length;
    return (grid.cellsPerTile ?? 1) === 2 ? Math.round(n / 4) : n;
  }, [grid]);
  const commande: Commande = useMemo(() => ({
    region,
    maisons: maisons.filter((l) => l.maisons > 0),
    services: services as ChoixServices,
    institutions,
    ...(voulus.length ? { voulus } : {}),
    production: production.filter((l) => l.count > 0),
    completerProduction: completer,
    biensDesMaisons: biens === "importer" ? "importer" : "produire",
    ...(biens === "choisis" ? { biensProduits: biensChoisis } : {}),
    mainOeuvre,
    routes,
    trame,
    terre: islandId ? terre : undefined,
    ...facteursDePartie(reglages),
    ...(dieu ? { dieu } : {}),
    ...(devotion === "foi" ? {} : { devotion }),
  }), [region, maisons, services, institutions, voulus, production, completer, biens, biensChoisis, mainOeuvre, routes, trame, islandId, terre, dieu, devotion, reglages]);
  const devis = useMemo(() => nomenclature(commande, catalog, lookup), [commande, catalog, lookup]);

  /** Ce que les maisons commandées consomment et que ce monde sait produire. */
  const optionsBiens = useMemo(() => devis.biens.filter((b) => !b.intrant && pickProducerInWorld(b.good, region))
    .map((b) => ({ value: b.good, label: b.nom })).sort((a, b) => a.label.localeCompare(b.label, "fr")), [devis, region]);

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
    const { promise, cancel } = runPlanifier({ grid: g, commande, catalog: s.catalog });
    cancelRef.current = cancel;
    promise
      .then(setResult)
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

  const candidats = recherche.trim().length >= 2
    ? producteurs.filter((d) => d.name.toLowerCase().includes(recherche.trim().toLowerCase())).slice(0, 8)
    : [];
  const nom = (id: string) => lookup(id)?.name ?? id;
  const nbBatiments = devis.lignes.reduce((s, l) => s + l.nombre, 0);

  const maisonsLignes = result?.lignes.filter((l) => l.role === "residence" || l.role === "ouvriers") ?? [];
  const maisonsPosees = maisonsLignes.reduce((n, l) => n + l.pose, 0);
  const maisonsDemandees = maisonsLignes.reduce((n, l) => n + l.demande, 0);
  const importes = result?.nomenclature.biens.filter((b) => b.source === "import") ?? [];
  const pct = result?.qualite.pct;
  const sol: [string, number, string][] = pct
    ? ([["Maisons", pct.residence, "#edc84b"], ["Services", pct.service, "#dd6350"], ["Production", pct.production, "#688e3e"],
      ["Routes", pct.roads, "#93a1b0"], ["Libre", pct.free, "var(--s3)"]] as [string, number, string][]).filter((x) => x[1] > 0)
    : [];

  return (
    <div className="mode-pane">
      <div className="pane-config">
        {!islandId && <div className="warn">Choisis d'abord une île, en haut à gauche.</div>}

        <section className="bloc">
        <h4 tabIndex={0} data-aide="Le palier et le nombre de maisons que tu veux. Services, biens et ouvriers nécessaires en sont déduits.">Maisons</h4>
        {maisons.map((l, i) => (
          <div className="ligne-commande" key={i}>
            <select value={l.tierGuid} onChange={(e) => setMaisons((m) => m.map((x, k) => (k === i ? { ...x, tierGuid: e.target.value } : x)))}>
              {paliers.map((t) => <option key={t.guid} value={t.guid}>{t.name}</option>)}
            </select>
            <input type="number" aria-label="Nombre de maisons" min={0} step={10} value={l.maisons}
              onChange={(e) => setMaisons((m) => m.map((x, k) => (k === i ? { ...x, maisons: Math.max(0, Number(e.target.value) || 0) } : x)))} />
            <button type="button" className="icon-btn" data-aide="Retirer" aria-label="Retirer" onClick={() => setMaisons((m) => m.filter((_, k) => k !== i))}><X size={16} /></button>
          </div>
        ))}
        <button type="button" onClick={() => setMaisons((m) => [...m, { tierGuid: paliers[0]?.guid ?? "", maisons: 50 }])}><Plus size={16} aria-hidden />Ajouter un palier</button>
        </section>

        <section className="bloc">
        <h4>Ville</h4>

        <label className="field" data-aide={"Le nécessaire : seulement les services qui font tenir le palier.\nTous : plus d'habitants par maison, mais plus de sol."}>
          <span>Services</span>
          <select value={services} onChange={(e) => setServices(e.target.value as "minimal" | "complet")}>
            <option value="minimal">Le nécessaire</option>
            <option value="complet">Tous</option>
          </select>
        </label>
        <label className="field" data-aide={"La façon de ranger les maisons.\nCarrés : en général moins de services.\nÎlots : longues rangées le long des rues."}>
          <span>Forme</span>
          <select value={trame} onChange={(e) => setTrame(e.target.value as "ilots" | "carres")}>
            <option value="carres">Carrés</option>
            <option value="ilots">Îlots en rangées</option>
          </select>
        </label>
        <RoadTypeSelect value={routes} onChange={setRoutes} />
        <DieuSelect dieu={dieu} onDieu={setDieu} devotion={devotion} onDevotion={setDevotion} vide="aucun" />

        </section>

        <section className="bloc">
        <h4 tabIndex={0} data-aide="Un bâtiment que le plan ne poserait pas de lui-même, comme un théâtre ou une caserne. Sa place est réservée là où il sert le plus de maisons.">Bâtiments en plus</h4>
        <BatimentsVoulus catalog={catalog} province={region} dieu={dieu} voulus={voulus} onChange={setVoulus} />

        </section>

        <section className="bloc">
        <h4 tabIndex={0} data-aide="Ce que l'île fabrique elle-même. Le reste arrive par bateau.">Production</h4>
        <div className="field haut" data-aide="Un bien produit sur l'île l'est avec toute sa chaîne, jusqu'aux matières premières. Le reste est importé.">
          <span>Biens consommés par les maisons</span>
          <select aria-label="Biens consommés par les maisons" value={biens} onChange={(e) => setBiens(e.target.value as typeof biens)}>
            <option value="importer">Tous importés</option>
            <option value="choisis">Une partie produite sur l'île</option>
            <option value="produire">Tous produits sur l'île</option>
          </select>
          {biens === "choisis" && <ChipMultiSelect options={optionsBiens} selected={biensChoisis} onChange={setBiensChoisis} placeholder="Ajouter un bien à produire" />}
        </div>
        <span className="avec-icone ajout">
          <Search size={16} aria-hidden />
          <input type="search" placeholder="Ajouter un atelier ou une ferme" aria-label="Ajouter un bâtiment de production" value={recherche}
            onChange={(e) => setRecherche(e.target.value)} />
        </span>
        {candidats.length > 0 && (
          <div className="puces">
            {candidats.map((d) => (
              <button key={d.id} type="button" className="chip-bouton"
                onClick={() => {
                  setProduction((p) => (p.some((x) => x.defId === d.id) ? p : [...p, { defId: d.id, count: 1 }]));
                  setRecherche("");
                }}>{d.name}</button>
            ))}
          </div>
        )}
        {production.map((l, i) => (
          <div className="ligne-commande" key={l.defId}>
            <span className="nom" data-aide={nom(l.defId)}>{nom(l.defId)}</span>
            <input type="number" min={0} value={l.count}
              onChange={(e) => setProduction((p) => p.map((x, k) => (k === i ? { ...x, count: Math.max(0, Number(e.target.value) || 0) } : x)))} />
            <button type="button" className="icon-btn" data-aide="Retirer" aria-label="Retirer" onClick={() => setProduction((p) => p.filter((_, k) => k !== i))}><X size={16} /></button>
          </div>
        ))}
        <details>
          <summary>Options avancées</summary>
          <label className="checkbox" data-aide="Vigiles, médecins, puits : ils réduisent incendies, maladies et émeutes, mais prennent de la place.">
            <input type="checkbox" checked={institutions} onChange={(e) => setInstitutions(e.target.checked)} />
            <span>Institutions</span>
          </label>
          <label className="checkbox" data-aide="Pour chaque atelier que tu ajoutes, pose aussi ceux qui le fournissent, jusqu'aux matières premières.">
            <input type="checkbox" checked={completer} onChange={(e) => setCompleter(e.target.checked)} />
            <span>Compléter les chaînes</span>
          </label>
          <label className="field haut" data-aide="Chaque atelier veut les ouvriers d'un palier précis. L'outil peut ajouter leurs maisons, ou seulement dire combien il en manque.">
            <span>Main-d'œuvre manquante</span>
            <select value={mainOeuvre} onChange={(e) => setMainOeuvre(e.target.value as "loger" | "signaler")}>
              <option value="loger">Ajouter leurs maisons</option>
              <option value="signaler">Seulement la signaler</option>
            </select>
          </label>
        </details>

        </section>

        <div className="devis" data-aide="Estimation avant calcul, mise à jour à chaque changement.">
          <Chiffres liste={[
            { valeur: devis.habitants.toLocaleString("fr"), label: "habitants" },
            { valeur: nbBatiments.toLocaleString("fr"), label: "bâtiments" },
            {
              valeur: islandId && terre ? `${Math.round((devis.surface.total / terre) * 100)} %` : devis.surface.total.toLocaleString("fr"),
              label: islandId ? "de la terre" : "cases", ton: islandId && devis.surface.total > terre ? "bad" : undefined,
              titre: `Environ ${devis.surface.total.toLocaleString("fr")} cases${islandId ? ` sur ${terre.toLocaleString("fr")}` : ""}`,
            },
          ]} />
          <details style={{ marginTop: 12 }}>
            <summary>Détail du devis</summary>
            <dl className="fiche">
              {Object.entries(ROLES).map(([role, label]) => {
                const ls = devis.lignes.filter((l) => l.role === role);
                if (!ls.length) return null;
                return <Fragment key={role}><dt>{label}</dt><dd>{ls.map((l) => `${l.nombre} ${l.nom}`).join(", ")}</dd></Fragment>;
              })}
              <dt>Foi</dt><dd>{devis.foi.toLocaleString("fr")}</dd>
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

        <RunPanel running={running} error={error} fait={!!result} onRun={lancer} disabled={!islandId || !nbBatiments}
          label={result ? "Recalculer le plan" : "Calculer le plan"} />
      </div>

      <div className="pane-result">
        {!result && !running && (
          <EtatVide Icone={Hammer} titre="Ta ville sera dessinée ici">
            Compose ta commande à gauche, puis lance le calcul.
          </EtatVide>
        )}
        {running && <EtatVide Icone={LoaderCircle} tourne titre="Le moteur dispose la ville">Dix à trente secondes, selon la taille de la commande.</EtatVide>}
        {result && !running && (
          <div className="result-split">
            <div className="result-map">
              <PlanPreview grid={grid} buildings={result.buildings} roads={result.roads} aqueducts={result.aqueducts} fields={result.fields} lookup={lookup} roadType={result.roadType} />
            </div>
            <div className="result-stats">
              <div className="resultat-tete">
                <Chiffres liste={[
                  { valeur: result.habitants.toLocaleString("fr"), label: "habitants" },
                  { valeur: `${maisonsPosees}/${maisonsDemandees}`, label: "maisons posées", ton: maisonsPosees < maisonsDemandees ? "bad" : undefined },
                  { valeur: `${result.qualite.pct.free.toLocaleString("fr")} %`, label: "de terre libre" },
                ]} />
                {result.servi
                  ? <div className="verdict good"><CircleCheck size={18} aria-hidden />Toute la commande tient sur l'île</div>
                  : <div className="verdict moyen"><TriangleAlert size={18} aria-hidden />La commande ne tient qu'en partie</div>}
                <button type="button" className="primary" onClick={poser}>Placer sur l'île</button>
              </div>
              {result.manques.length > 0 && <div className="warn">{result.manques.map((m) => <div key={m}>{m}</div>)}</div>}

              <section className="section">
                <h4 tabIndex={0} data-aide="Moyenne par maison de l'île. En rouge, un attribut en déficit : le plan reste constructible, à toi de juger le risque.">Bilan par maison</h4>
                <Attributs valeurs={result.bilan} maisons={maisonsPosees || 1} />
              </section>

              <section className="section">
                <h4><Table2 size={17} aria-hidden />Bâtiments</h4>
                <table className="table">
                  <thead><tr><th>Bâtiment</th><th className="n">Demandés</th><th className="n">Posés</th></tr></thead>
                  <tbody>
                    {result.lignes.filter((l) => l.role !== "comptoir").map((l) => (
                      <tr key={`${l.role}-${l.defId}`} className={l.pose < l.demande && (l.role === "residence" || l.role === "ouvriers" || l.role === "production") ? "bad" : undefined}>
                        <td>{l.nom}</td><td className="n">{l.demande}</td><td className="n">{l.pose}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {importes.length > 0 && (
                <section className="section">
                  <h4><PackageOpen size={17} aria-hidden />À importer, par minute</h4>
                  <Biens liste={importes} />
                </section>
              )}

              <section className="section">
                <h4>Occupation de la terre</h4>
                <div className="sol">
                  {sol.map(([nom, pct, couleur]) => <span key={nom} style={{ width: `${pct}%`, background: couleur }} />)}
                </div>
                <div className="plan-legend">
                  {sol.map(([nom, pct, couleur]) => <span key={nom}><i style={{ background: couleur }} />{nom} <b>{pct.toLocaleString("fr")} %</b></span>)}
                </div>
              </section>
              {result.avertissements.map((a) => <div key={a} className="info">{a}</div>)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
