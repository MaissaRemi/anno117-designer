import { useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle, Plus, Puzzle, X } from "lucide-react";
import { useStore } from "../state/store";
import { economy, pickProducerInWorld, worldOf } from "../economy/economy";
import { makeLookup } from "../engine/rules";
import type { RoadType } from "../engine/roads";
import { pickWarehouseDef } from "../model/entrepot";
import { chaineDe, charbonDe } from "../formes/chaine";
import { posable, type LigneForme, type ResultatFormes } from "../formes/formes";
import { runFormes } from "../formes/runFormes";
import { EtatVide } from "./components/EtatVide";
import { FormeSvg } from "./components/FormeSvg";
import { RoadTypeSelect } from "./components/RoadTypeSelect";
import { RunPanel } from "./components/RunPanel";

/** Au-delà, la recherche dure des minutes : l'onglet Planifier est fait pour ça. */
const BATIMENTS_MAX = 60;
const PALETTE = ["#c8623f", "#3f7fb8", "#8a5bb0", "#c9952f", "#3f9c8c", "#b84f78", "#6877c9", "#8c6d4b"];
const GROUPES = [["production", "Production"], ["residentiel", "Maisons"], ["public", "Services"], ["militaire", "Militaire"]] as const;

/**
 * FORMES — un outil à part : les agencements les plus compacts d'une chaîne ou d'un groupe de
 * maisons, sans île ni plan. Pour ajouter en jeu ce qui manque à une île déjà bâtie.
 */
export function FormesView() {
  const catalog = useStore((s) => s.catalog);
  const world = useStore((s) => s.world);
  const lookup = useMemo(() => makeLookup(catalog), [catalog]);
  const parNom = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "fr");

  const choix = useMemo(() => catalog.filter((d) => posable(d) && (!d.region || worldOf(d.region) === world)
    && GROUPES.some(([c]) => c === d.category)).sort(parNom), [catalog, world]);
  const biens = useMemo(() => Object.keys(economy.producers).filter((g) => pickProducerInWorld(g, world))
    .map((good) => ({ good, name: economy.goodNames[good] || good })).sort(parNom), [world]);
  const maisons = choix.filter((d) => d.category === "residentiel");

  const [bien, setBien] = useState("2137"); // le pain
  const [ateliers, setAteliers] = useState(2);
  const [maison, setMaison] = useState("");
  const [nbMaisons, setNbMaisons] = useState(12);
  const [lignes, setLignes] = useState<LigneForme[]>([]);
  const [ailleurs, setAilleurs] = useState<LigneForme[]>([]);
  const [routes, setRoutes] = useState<RoadType>("pavee");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultatFormes | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []);

  const bienChoisi = biens.some((b) => b.good === bien) ? bien : biens[0]?.good ?? "";
  const maisonChoisie = maisons.some((d) => d.id === maison) ? maison : maisons[0]?.id ?? "";
  /** Une autre liste rend le résultat affiché caduc : il ne correspondrait plus aux quantités. */
  const changer = (l: LigneForme[], horsForme: LigneForme[] = ailleurs) => {
    cancelRef.current?.();
    setRunning(false); setResult(null); setError(null); setLignes(l); setAilleurs(horsForme);
  };
  useEffect(() => { changer([], []); }, [world]); // eslint-disable-line react-hooks/exhaustive-deps

  const nom = (id: string) => lookup(id)?.name ?? id;
  const ajouter = (defId: string) => changer(lignes.some((l) => l.defId === defId)
    ? lignes.map((l) => (l.defId === defId ? { ...l, count: l.count + 1 } : l)) : [...lignes, { defId, count: 1 }]);
  const total = lignes.reduce((s, l) => s + l.count, 0);
  const charbon = charbonDe(lignes);
  const entrepot = pickWarehouseDef(catalog, world);
  const aMaisons = lignes.some((l) => lookup(l.defId)?.category === "residentiel");
  const couleurs = useMemo(() => new Map(lignes.map((l, i) => [l.defId, PALETTE[i % PALETTE.length]])), [lignes]);

  const lancer = () => {
    setRunning(true); setError(null); setResult(null);
    const { promise, cancel } = runFormes({ lignes, catalog, routes });
    cancelRef.current = cancel;
    promise.then((r) => { if (cancelRef.current === cancel) { setResult(r); setRunning(false); } })
      .catch((e: unknown) => { if (cancelRef.current === cancel) { setError(e instanceof Error ? e.message : String(e)); setRunning(false); } });
  };

  return (
    <div className="mode-pane">
      <div className="pane-config">
        <section className="bloc">
        <h4 tabIndex={0} data-aide="Un bien et le nombre d'ateliers qui le finissent : la liste reçoit les fermes et ateliers qui les alimentent.">Partir d'une chaîne</h4>
        <div className="ligne-commande">
          <select aria-label="Bien à produire" value={bienChoisi} onChange={(e) => setBien(e.target.value)}>
            {biens.map((b) => <option key={b.good} value={b.good}>{b.name}</option>)}
          </select>
          <input aria-label="Nombre d'ateliers" data-aide="Nombre d'ateliers du bien final" type="number" min={1} max={20} value={ateliers}
            onChange={(e) => setAteliers(Math.max(1, Math.min(20, Math.trunc(Number(e.target.value)) || 1)))} />
          <button type="button" onClick={() => { const c = chaineDe(bienChoisi, ateliers, world, lookup); changer(c.lignes, c.ailleurs); }}>Choisir</button>
        </div>

        <h4 style={{ margin: "14px 0 10px" }}>Ou de maisons</h4>
        <div className="ligne-commande">
          <select aria-label="Type de maison" value={maisonChoisie} onChange={(e) => setMaison(e.target.value)}>
            {maisons.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <input aria-label="Nombre de maisons" type="number" min={1} max={BATIMENTS_MAX} value={nbMaisons}
            onChange={(e) => setNbMaisons(Math.max(1, Math.min(BATIMENTS_MAX, Math.trunc(Number(e.target.value)) || 1)))} />
          <button type="button" disabled={!maisonChoisie} onClick={() => changer([{ defId: maisonChoisie, count: nbMaisons }], [])}>Choisir</button>
        </div>

        </section>

        <section className="bloc">
        <h4 tabIndex={0} data-aide="Ce que la forme doit contenir. Change les quantités ou ajoute des bâtiments un à un.">Bâtiments de la forme</h4>
        {lignes.map((l) => (
          <div className="ligne-commande" key={l.defId}>
            <span className="swatch" style={{ background: couleurs.get(l.defId) }} />
            <span className="nom" data-aide={nom(l.defId)}>{nom(l.defId)}</span>
            <input aria-label={`Combien : ${nom(l.defId)}`} type="number" min={1} max={BATIMENTS_MAX} value={l.count}
              onChange={(e) => changer(lignes.map((x) => (x === l ? { ...l, count: Math.max(1, Math.trunc(Number(e.target.value)) || 1) } : x)))} />
            <button type="button" className="icon-btn" data-aide="Retirer" aria-label={`Retirer ${nom(l.defId)}`} onClick={() => changer(lignes.filter((x) => x !== l))}><X size={16} /></button>
          </div>
        ))}
        <select aria-label="Ajouter un bâtiment" value="" style={{ width: "100%", marginBottom: 10 }} onChange={(e) => ajouter(e.target.value)}>
          <option value="">Ajouter un bâtiment…</option>
          {GROUPES.map(([c, titre]) => (
            <optgroup key={c} label={titre}>
              {choix.filter((d) => d.category === c).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </optgroup>
          ))}
        </select>
        {entrepot && !lignes.some((l) => l.defId === entrepot.id) && (
          <button type="button" onClick={() => ajouter(entrepot.id)}><Plus size={16} aria-hidden />{entrepot.name}</button>
        )}
        {ailleurs.length > 0 && (
          <p className="muted">
            À poser sur leur emplacement, hors de la forme : {ailleurs.map((l) => `${l.count} ${nom(l.defId)}`).join(", ")}.
          </p>
        )}
        {charbon.brule > charbon.produit && (
          <p className="muted">
            Ces ateliers brûlent {charbon.brule.toLocaleString("fr", { maximumFractionDigits: 2 })} charbon/min
            {charbon.produit > 0
              ? `, la forme en produit ${charbon.produit.toLocaleString("fr", { maximumFractionDigits: 2 })} : le reste doit venir de l'île.`
              : " : il doit venir de l'île, ou ajoute une charbonnière."}
          </p>
        )}
        {aMaisons && <RoadTypeSelect value={routes} onChange={(t) => { setRoutes(t); changer(lignes); }} />}
        {total > BATIMENTS_MAX && <div className="warn">{BATIMENTS_MAX} bâtiments au plus : au-delà, passe par l'onglet Planifier.</div>}
        </section>
        <RunPanel running={running} error={error} fait={!!result} label="Chercher les meilleures formes" onRun={lancer}
          disabled={!total || total > BATIMENTS_MAX} />
      </div>

      <div className="pane-result">
        {!result && !running && (
          <EtatVide Icone={Puzzle} titre="Les formes les plus compactes s'affichent ici">
            Choisis une chaîne ou des maisons à gauche.
          </EtatVide>
        )}
        {running && <EtatVide Icone={LoaderCircle} tourne titre="Recherche des formes les plus compactes" />}
        {result && !result.formes.length && <div className="warn">Aucune forme trouvée pour ces bâtiments.</div>}
        {result?.horsPortee && <div className="warn">Trop grand pour les portées : dans ces formes, un service n'atteint pas toutes les maisons, ou un atelier est trop loin d'un entrepôt.</div>}
        {result && result.formes.length > 0 && (
          <>
            <p className="muted" tabIndex={0} data-aide={`Les bâtiments et leurs champs occupent ${result.utile.toLocaleString("fr")} cases à eux seuls ; le reste est la rue et la place perdue. Une forme se tourne et se retourne librement.`}>
              Flèche jaune : sortie vers ta route
            </p>
            <div className="formes-grille">
              {result.formes.map((f, i) => (
                <div className={`card${i === 0 ? " meilleure" : ""}`} key={`${f.w}x${f.h}-${f.rue}-${i}`}>
                  <div className="card-tete">
                    <b>{f.w} × {f.h}</b>
                    <span className="muted">{(f.w * f.h).toLocaleString("fr")} cases{i === 0 && ", la plus compacte"}</span>
                  </div>
                  <FormeSvg forme={f} lookup={lookup} couleurs={couleurs} />
                  <div className="muted">
                    Rue {f.rue}, {f.routes.length} case{f.routes.length > 1 && "s"}, {f.vides ? `${f.vides} case${f.vides > 1 ? "s" : ""} perdue${f.vides > 1 ? "s" : ""}` : "aucune case perdue"}
                    {f.entrepotA !== undefined && f.entrepotA > 0 && <>, entrepôt à {f.entrepotA} cases de rue au plus de la sortie</>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
