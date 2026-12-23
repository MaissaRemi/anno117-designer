import { useMemo, useState } from "react";
import { useStore } from "../../state/store";
import { buildIslandGrid } from "../../data/islandGrid";
import { islandById, regionOfIsland, worldLabel } from "../../data/islands";
import { goodName } from "../../economy/economy";
import { makeLookup } from "../../engine/rules";
import { dieuParId, effetsDuDieu, nomDuDieu, resumeEffets } from "../../economy/dieux";
import type { ConfigurationMonde } from "../../monde/configuration";
import type { IleCalculee, ResultatMonde } from "../../monde/calcul";
import { ARGENT, ARGENT_DE_DEPART, etapesDuMonde } from "../../monde/etapes";
import { liaisons, NAVIRE_PAR_DEFAUT, NAVIRES } from "../../monde/navires";
import { PlanPreview } from "../components/PlanPreview";

/**
 * LE RÉSULTAT D'UN CALCUL DE MONDE : le bilan, chaque île (son plan, ce qu'elle produit et
 * consomme, ses manques), les flux entre îles, et ce qui manque au monde, avec la raison.
 */

const fr = (v: number) => v.toLocaleString("fr", { maximumFractionDigits: 2 });
const nomCourt = (ileId: string) => (islandById(ileId)?.name ?? ileId).replace(/ \((Roman|Celtic)\)$/, "");
const ROLES: Record<IleCalculee["role"], string> = { principale: "Île principale", production: "Île de production", inutilisee: "Sans production" };

const ATTRIBUTS_MINIMUM = "Connaissance et prestige sont un minimum : besoins remplis, rang de cité et dieu. Embellissements et spécialistes s'y ajoutent.";

interface Props {
  c: ConfigurationMonde;
  r: ResultatMonde;
  /** Un calcul tourne : les boutons d'achat attendent. */
  occupe: boolean;
  onAcheter: (cle: string) => void;
  onRefuser: (cle: string) => void;
}

export function ResultatMondeVue({ c, r, occupe, onAcheter, onRefuser }: Props) {
  const nomDe = (cle: string) => {
    const i = c.iles.find((x) => x.cle === cle);
    if (!i) return cle;
    const nom = i.libelle ?? nomCourt(i.ileId);
    // « Grande 02 » existe dans les deux provinces
    const homonyme = c.iles.some((x) => x.cle !== cle && (x.libelle ?? nomCourt(x.ileId)) === nom);
    return homonyme ? `${nom} (${worldLabel(regionOfIsland(i.ileId))})` : nom;
  };
  const [guidNavire, setGuidNavire] = useState(NAVIRE_PAR_DEFAUT);
  const navire = NAVIRES.find((n) => n.guid === guidNavire)!;
  const [modules, setModules] = useState(0);
  const poses = Math.min(modules, navire.modules);
  const routes = useMemo(() => liaisons(r.flux, c, navire, poses), [r.flux, c, navire, poses]);
  const flotte = routes.reduce((s, l) => s + (l.navires ?? 0), 0);
  const sansDuree = routes.filter((l) => l.navires === undefined).length;
  const etapes = useMemo(() => etapesDuMonde(c, r), [c, r]);
  const biens = (l: { good: string; parMinute: number }[]) => l.map((b) => `${goodName(b.good)} ${fr(b.parMinute)}`).join(" · ");
  // une île refusée (« Pas possible ») ou achetée depuis le calcul ne se propose plus
  const suggestions = (r.suggestions ?? []).filter((s) => {
    const p = c.iles.find((x) => x.cle === s.cle)?.propriete;
    return p === "achetable" || p === "inconnue";
  });

  return (
    <div className="monde-resultat">
      <div className="monde-bilan">
        <div><b>{fr(r.bilan.habitants)}</b><span className="muted">habitants</span></div>
        <div><b>{fr(r.bilan.argent)}</b><span className="muted">argent / min{r.bilan.taxe ? `, ${fr(r.bilan.taxe)} de taxe foncière déduits` : ""}</span></div>
        <div><b>{fr(r.bilan.maisons)}</b><span className="muted">maisons</span></div>
        {r.bilan.connaissance !== undefined && (
          <div title={ATTRIBUTS_MINIMUM}><b>{fr(r.bilan.connaissance)}</b><span className="muted">connaissance</span></div>
        )}
        {r.bilan.prestige !== undefined && (
          <div title={ATTRIBUTS_MINIMUM}><b>{fr(r.bilan.prestige)}</b><span className="muted">prestige</span></div>
        )}
        <div><b>{routes.length}</b><span className="muted">liaisons entre îles{flotte ? `, ~${flotte} navires` : ""}</span></div>
        <div className={r.deficits.length ? "manque" : ""}><b>{r.deficits.length}</b><span className="muted">bien(s) en manque</span></div>
      </div>
      <p className="muted">
        Calculé le {new Date(r.calculeLe).toLocaleString("fr")}
        {r.reutilisees ? ` · ${r.reutilisees} île(s) reprise(s) du calcul précédent, ${r.recalculees ?? 0} recalculée(s)` : ""}.
        Les flux sont des débits en régime établi. {r.bilan.connaissance !== undefined && ATTRIBUTS_MINIMUM}
      </p>
      {r.avertissements.map((a) => <div key={a} className="warn">{a}</div>)}

      <h4>Îles</h4>
      <div className="monde-iles-resultat">
        {r.iles.map((i) => <CarteIle key={i.cle} c={c} i={i} nom={nomDe(i.cle)} />)}
      </div>

      {suggestions.length > 0 && (
        <>
          <h4>Îles à acheter</h4>
          <p className="muted">Pour ce qui manque, ces îles couvriraient le plus — chacune jugée sur ce que les précédentes laissent.</p>
          {suggestions.map((s) => {
            const ile = c.iles.find((x) => x.cle === s.cle)!;
            return (
              <div key={s.cle} className="monde-suggestion">
                <div className="monde-barre">
                  <b>{nomDe(s.cle)}</b>
                  <span className="muted">
                    {ile.propriete === "achetable" ? "achetable" : "propriétaire inconnu"} · couvrirait {fr(s.total)} u/min,
                    {" "}{Math.round(s.part * 100)} % du manque
                  </span>
                </div>
                <div className="muted">{s.couvre.map((b) => `${goodName(b.good)} ${fr(b.parMinute)}`).join(" · ")}</div>
                {s.enRetour > 0.05 && <div className="muted">En retour, elle réclamerait ~{fr(s.enRetour)} u/min (matières qu'elle ne produit pas, biens de ses ouvriers).</div>}
                {s.fertilitesInconnues && <div className="muted">Fertilités inconnues : estimée sans fertilité, peut-être davantage.</div>}
                <div className="monde-barre" style={{ marginTop: 4 }}>
                  <button type="button" className="primary" disabled={occupe} onClick={() => onAcheter(s.cle)}>Je l'achète</button>
                  <button type="button" disabled={occupe} onClick={() => onRefuser(s.cle)}>Pas possible</button>
                </div>
              </div>
            );
          })}
        </>
      )}

      {r.deficits.length > 0 && !suggestions.length && c.iles.some((i) => i.propriete === "achetable" || i.propriete === "inconnue") && (
        <p className="muted">
          Aucune île achetable ne réduirait le manque : chacune réclamerait plus (matières qu'elle ne produit pas, biens de
          ses ouvriers) qu'elle ne produirait. Si tu connais leurs fertilités, renseigne-les : l'estimation en dépend.
        </p>
      )}

      {r.deficits.length > 0 && (
        <>
          <h4>Ce qui manque au monde</h4>
          <table className="monde-table">
            <thead><tr><th>Bien</th><th>u/min</th><th>Pourquoi</th></tr></thead>
            <tbody>
              {r.deficits.map((d) => <tr key={d.good}><td>{goodName(d.good)}</td><td>{fr(d.parMinute)}</td><td className="muted">{d.raison}</td></tr>)}
            </tbody>
          </table>
        </>
      )}

      {etapes.length > 0 && (
        <>
          <h4>Ordre de construction</h4>
          <p className="muted">
            Une étape par palier de la ville : lance ces productions, puis fais monter les maisons. Dans une étape, les îles qui
            fournissent les autres viennent d'abord. Tous les biens d'une étape ne sont pas
            indispensables pour monter au palier suivant. Les débits sont ceux du plan final. Le coût comprend maisons, améliorations, services, ateliers, champs, rues (en terre d'abord, pavées dès que la ville emploie le matériau) et conduites, sans les navires ni l'achat des îles.
          </p>
          <ol className="monde-ordre">
            {etapes.map((e, k) => (
              <li key={k} className="monde-route">
                <b>{e.paliers.join(", ")}</b>
                {!e.iles.length && <div className="muted">Aucune production nouvelle.</div>}
                {e.iles.map((i) => <div key={i.cle}>{nomDe(i.cle)} <span className="muted">: {biens(i.biens)}</span></div>)}
                <div className="muted">
                  <b>À construire</b> : {fr(e.cout[ARGENT] ?? 0)} d'argent
                  {Object.entries(e.cout).filter(([g]) => g !== ARGENT).sort((a, b) => b[1] - a[1]).map(([g, n]) => ` · ${goodName(g)} ${fr(n)}`)}
                </div>
                {k === 0 && (
                  <div className="muted">
                    <b>Argent de départ du jeu</b> : {ARGENT_DE_DEPART.map(fr).join(", ")} selon la partie. Au-delà, bâtis petit à petit avec ce que la ville rapporte.
                  </div>
                )}
                <div className="muted"><b>Les villes consomment alors</b> : {biens(e.demande)}</div>
                {e.manquants.length > 0 && <div className="warn-texte">Il en manque : {biens(e.manquants)}</div>}
              </li>
            ))}
          </ol>
        </>
      )}

      <h4>Routes commerciales</h4>
      {!routes.length && <p className="muted">Aucun échange entre îles.</p>}
      {routes.length > 0 && (
        <>
          <label className="field">
            <span>Navire</span>
            <select value={guidNavire} onChange={(e) => setGuidNavire(e.target.value)}>
              {NAVIRES.map((n) => <option key={n.guid} value={n.guid}>{n.nom}, {n.cales} cales</option>)}
            </select>
          </label>
          <label className="field" title="Mât, rames, coque : chaque module occupe une cale. Leur effet sur la vitesse dépend du vent et n'est pas compté.">
            <span>Modules par navire</span>
            <select value={poses} onChange={(e) => setModules(Number(e.target.value))}>
              {Array.from({ length: navire.modules + 1 }, (_, k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <p className="muted">
            {flotte > 0 && `~${flotte} navires en tout, ${fr(flotte * navire.entretien)} d'argent par minute d'entretien, non compris dans le bilan. Durées estimées d'après des trajets mesurés dans des sauvegardes. `}
            {sansDuree > 0 && `${sansDuree} liaison(s) sans durée : la position des îles manque, elle vient de l'import d'une sauvegarde.`}
          </p>
        </>
      )}
      {routes.map((l) => (
        <div key={`${l.a}>${l.b}`} className="monde-route">
          <b>{nomDe(l.a)} ↔ {nomDe(l.b)}</b>
          {l.navires !== undefined && <span className="muted"> · {l.navires} navire{l.navires > 1 ? "s" : ""}, aller-retour ~{Math.round(l.minutes!)} min</span>}
          {l.aller.length > 0 && <div className="muted">→ {nomDe(l.b)} : {biens(l.aller)}</div>}
          {l.retour.length > 0 && <div className="muted">→ {nomDe(l.a)} : {biens(l.retour)}</div>}
        </div>
      ))}

      {r.bilan.surplus.length > 0 && (
        <p className="muted">Surplus (produit mais consommé nulle part) : {r.bilan.surplus.map((b) => `${goodName(b.good)} ${fr(b.parMinute)}`).join(" · ")}</p>
      )}
    </div>
  );
}

function CarteIle({ c, i, nom }: { c: ConfigurationMonde; i: IleCalculee; nom: string }) {
  const [voir, setVoir] = useState(false);
  const catalog = useStore((s) => s.catalog);
  const loadIsland = useStore((s) => s.loadIsland);
  const applyOptimization = useStore((s) => s.applyOptimization);
  const setUiMode = useStore((s) => s.setUiMode);
  const lookup = useMemo(() => makeLookup(catalog), [catalog]);
  const ile = c.iles.find((x) => x.cle === i.cle);
  const dieu = dieuParId(i.dieu?.id);
  const effets = dieu && effetsDuDieu(dieu, i.dieu!.devotion);
  const autel = dieu && i.plan?.buildings.some((b) => b.defId === dieu.shrineDefId || dieu.shrines?.includes(b.defId));
  const grille = useMemo(() => (voir && ile ? buildIslandGrid(ile.ileId) : undefined), [voir, ile]);

  const ouvrir = () => {
    if (!i.plan || !ile) return;
    loadIsland(ile.ileId);
    applyOptimization({
      buildings: i.plan.buildings, roads: i.plan.roads, fields: i.plan.fields, aqueducts: i.plan.aqueducts, roadType: i.plan.roadType,
      placed: i.plan.buildings.length, requested: i.plan.buildings.length, placedByDef: {}, score: 0,
      breakdown: { count: i.plan.buildings.length, roadLen: i.plan.roads.length, bboxArea: 0, coverage: 1 },
    });
    setUiMode("editor");
  };

  return (
    <div className={`monde-carte-ile ${i.role}`}>
      <div className="monde-barre">
        <b>{nom}</b>
        <span className="muted">{ROLES[i.role]}{i.palier ? ` · ${i.palier}` : ""}</span>
      </div>
      {i.role !== "inutilisee" && (
        <div className="muted">
          {fr(i.habitants)} habitants · {fr(i.maisons)} maisons{i.argent !== undefined ? ` · ${fr(i.argent)} argent/min` : ""}
        </div>
      )}
      {i.bilan && i.role !== "inutilisee" && (
        <div className="muted">{fr(Math.round(i.bilan.Knowledge ?? 0))} connaissance · {fr(Math.round(i.bilan.Prestige ?? 0))} prestige</div>
      )}
      {dieu && effets && (
        <div className="muted">
          <b>{nomDuDieu(dieu)}</b>{ile?.dieu ? "" : " (conseillé)"}, dévotion {fr(effets.devotion)} :{" "}
          {resumeEffets(effets.productivitePct, effets.ateliers.length, effets.residence, effets.mainDoeuvrePct)}
          {autel ? " ; son sanctuaire agit aussi sur les maisons proches" : ""}
        </div>
      )}
      {i.produit.length > 0 && (
        <div className="muted"><b>Produit</b> : {i.produit.map((b) => `${goodName(b.good)} ${fr(b.parMinute)}`).join(" · ")}</div>
      )}
      {i.role === "principale" && <div className="muted"><b>Consomme</b> : {i.consomme.length} biens, {fr(i.consomme.reduce((s, b) => s + b.parMinute, 0))} u/min</div>}
      {i.role === "production" && i.consomme.length > 0 && (
        <div className="muted"><b>Reçoit</b> : {i.consomme.map((b) => `${goodName(b.good)} ${fr(b.parMinute)}`).join(" · ")}</div>
      )}
      {i.role === "inutilisee" && <div className="muted">Aucun bien ne lui a été confié.</div>}
      {i.manques.length > 0 && (
        <details>
          <summary className="warn-texte">
            {i.manques.length} {i.role === "principale" ? "remarque(s) sur le plan" : "manque(s) à la pose"}
          </summary>
          <ul className="muted">{i.manques.map((m, k) => <li key={k}>{m}</li>)}</ul>
        </details>
      )}
      {i.plan && (
        <div className="monde-barre" style={{ marginTop: 6 }}>
          <button type="button" onClick={() => setVoir((v) => !v)}>{voir ? "Masquer le plan" : "Voir le plan"}</button>
          <button type="button" className="primary" onClick={ouvrir}>Ouvrir dans l'éditeur</button>
        </div>
      )}
      {voir && grille && i.plan && (
        <PlanPreview grid={grille} buildings={i.plan.buildings} roads={i.plan.roads} aqueducts={i.plan.aqueducts} lookup={lookup} roadType={i.plan.roadType} size={420} />
      )}
    </div>
  );
}
