import { useMemo, useState } from "react";
import { ArrowRight, CircleCheck, Map as Carte, SquarePen } from "lucide-react";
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
import { BiensEnLigne, Biens } from "../components/Biens";
import { Chiffres } from "../components/Chiffres";
import { IslandThumb } from "../components/IslandThumb";
import { nomIle } from "../nom-ile";
import { PlanPreview } from "../components/PlanPreview";

/**
 * LE RÉSULTAT D'UN CALCUL DE MONDE : le bilan toujours visible, puis une vue à la fois. Les îles
 * et leurs plans, ce qui manque et les îles à acheter, l'ordre de construction, les routes.
 */

export type VueResultat = "iles" | "manques" | "construction" | "routes";

const fr = (v: number) => v.toLocaleString("fr", { maximumFractionDigits: 2 });
const nommes = (l: { good: string; parMinute: number }[]) => l.map((b) => ({ nom: goodName(b.good), parMinute: b.parMinute }));
const ROLES: Record<IleCalculee["role"], string> = { principale: "Île principale", production: "Île de production", inutilisee: "Sans production" };

const ATTRIBUTS_MINIMUM = "Connaissance et prestige sont un minimum : besoins remplis, rang de cité et dieu. Embellissements et spécialistes s'y ajoutent.";

interface Props {
  c: ConfigurationMonde;
  r: ResultatMonde;
  vue: VueResultat;
  /** Un calcul tourne : les boutons d'achat attendent. */
  occupe: boolean;
  onAcheter: (cle: string) => void;
  onRefuser: (cle: string) => void;
}

export function BilanMonde({ r }: { r: ResultatMonde }) {
  const { habitants, argent, taxe, maisons, connaissance, prestige } = r.bilan;
  return (
    <div className="monde-bilan">
      <Chiffres liste={[
        { valeur: fr(habitants), label: "habitants" },
        {
          valeur: `${argent >= 0 ? "+" : ""}${fr(argent)}`, label: "argent par minute", ton: argent < 0 ? "bad" : undefined,
          titre: taxe ? `${fr(taxe)} de taxe foncière déduits` : undefined,
        },
        { valeur: fr(maisons), label: "maisons" },
        ...(connaissance !== undefined ? [{ valeur: fr(connaissance), label: "connaissance", titre: ATTRIBUTS_MINIMUM }] : []),
        ...(prestige !== undefined ? [{ valeur: fr(prestige), label: "prestige", titre: ATTRIBUTS_MINIMUM }] : []),
      ]} />
    </div>
  );
}

export function ResultatMondeVue({ c, r, vue, occupe, onAcheter, onRefuser }: Props) {
  const nomDe = (cle: string) => {
    const i = c.iles.find((x) => x.cle === cle);
    if (!i) return cle;
    const nom = i.libelle ?? nomIle(i.ileId);
    // « Grande 02 » existe dans les deux provinces
    const homonyme = c.iles.some((x) => x.cle !== cle && (x.libelle ?? nomIle(x.ileId)) === nom);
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
  // une île refusée (« Pas possible ») ou achetée depuis le calcul ne se propose plus
  const suggestions = (r.suggestions ?? []).filter((s) => {
    const p = c.iles.find((x) => x.cle === s.cle)?.propriete;
    return p === "achetable" || p === "inconnue";
  });

  if (vue === "iles") {
    return (
      <>
        <div className="monde-iles-resultat">
          {r.iles.map((i) => <CarteIle key={i.cle} c={c} i={i} nom={nomDe(i.cle)} />)}
        </div>
        {r.avertissements.length > 0 && (
          <details style={{ marginTop: 20 }}>
            <summary>À savoir sur ce calcul ({r.avertissements.length})</summary>
            {r.avertissements.map((a) => <div key={a} className="info">{a}</div>)}
          </details>
        )}
        <p className="muted" style={{ marginTop: 16 }}>
          Calculé le {new Date(r.calculeLe).toLocaleString("fr", { dateStyle: "short", timeStyle: "short" })}
          {r.reutilisees ? `, ${r.reutilisees} îles reprises du calcul précédent et ${r.recalculees ?? 0} recalculées` : ""}.
        </p>
      </>
    );
  }

  if (vue === "manques") {
    const raisons = [...new Set(r.deficits.map((d) => d.raison))].map((raison) => {
      const biensDeLaRaison = r.deficits.filter((d) => d.raison === raison).sort((x, y) => y.parMinute - x.parMinute);
      return { raison, biens: biensDeLaRaison, total: biensDeLaRaison.reduce((s, d) => s + d.parMinute, 0) };
    }).sort((x, y) => y.total - x.total);
    return (
      <>
        <h4>Ce qui manque au monde, par minute</h4>
        {!raisons.length && <p className="verdict good"><CircleCheck size={18} aria-hidden />Rien ne manque : tout ce que les villes consomment est produit.</p>}
        {raisons.map((x) => (
          <section key={x.raison} className="raison">
            <p>{x.raison}</p>
            <Biens jauge={Math.max(...r.deficits.map((d) => d.parMinute))} liste={nommes(x.biens)} />
          </section>
        ))}

        {suggestions.length > 0 && (
          <>
            <h4>Îles à acheter</h4>
            <p className="muted" style={{ marginBottom: 10 }}>Celles qui couvriraient le plus de ces manques, chacune jugée sur ce que les précédentes laissent.</p>
            {suggestions.map((s) => {
              const ile = c.iles.find((x) => x.cle === s.cle)!;
              return (
                <div key={s.cle} className="monde-suggestion">
                  <div>
                    <b>{nomDe(s.cle)}</b>{" "}
                    <span className="muted">
                      couvrirait {Math.round(s.part * 100)} % du manque{ile.propriete === "achetable" ? "" : ", propriétaire inconnu"}
                    </span>
                  </div>
                  <BiensEnLigne liste={nommes(s.couvre)} />
                  {s.enRetour > 0.05 && <div className="muted">Elle réclamerait en retour environ {fr(s.enRetour)} unités par minute : matières qu'elle ne produit pas, biens de ses ouvriers.</div>}
                  {s.fertilitesInconnues && <div className="muted">Fertilités inconnues : estimée sans aucune, elle couvrirait peut-être davantage.</div>}
                  <div className="btn-row">
                    <button type="button" disabled={occupe} onClick={() => onAcheter(s.cle)}>Je l'achète</button>
                    <button type="button" className="btn-ghost" disabled={occupe} onClick={() => onRefuser(s.cle)}>Pas possible</button>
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
        {r.bilan.surplus.length > 0 && (
          <>
            <h4>Produit en trop, par minute</h4>
            <Biens liste={nommes(r.bilan.surplus)} />
          </>
        )}
      </>
    );
  }

  if (vue === "construction") {
    return (
      <>
        <p>Une étape par palier de la ville : lance ces productions, puis fais monter les maisons. Les îles qui fournissent les autres viennent d'abord.</p>
        <details style={{ marginTop: 8 }}>
          <summary>Ce que comptent ces chiffres</summary>
          <p className="muted" style={{ marginTop: 6, maxWidth: "75ch" }}>
            Les débits sont ceux du plan final. Tous les biens d'une étape ne sont pas indispensables pour monter au palier
            suivant. Le coût comprend maisons, améliorations, services, ateliers, champs, rues (en terre d'abord, pavées dès
            que la ville emploie le matériau) et conduites, sans les navires ni l'achat des îles.
          </p>
        </details>
        <ol className="monde-ordre">
          {etapes.map((e, k) => (
            <li key={k}>
              <b>{e.paliers.join(", ")}</b>
              {!e.iles.length && <div className="muted">Aucune production nouvelle.</div>}
              {e.iles.map((i) => <div key={i.cle}><div>{nomDe(i.cle)}</div><BiensEnLigne liste={nommes(i.biens)} /></div>)}
              <div>
                <div className="libelle">Coût</div>
                <BiensEnLigne liste={[{ nom: "Argent", parMinute: e.cout[ARGENT] ?? 0 },
                  ...Object.entries(e.cout).filter(([g]) => g !== ARGENT).sort((a, b) => b[1] - a[1]).map(([g, n]) => ({ nom: goodName(g), parMinute: n }))]} />
                {k === 0 && (
                  <div className="muted">
                    Le jeu donne {ARGENT_DE_DEPART.map(fr).join(", ")} d'argent au départ selon la partie. Au-delà, bâtis petit à petit avec ce que la ville rapporte.
                  </div>
                )}
              </div>
              <details>
                <summary>Les villes consomment alors {e.demande.length} biens</summary>
                <div style={{ marginTop: 6 }}><Biens liste={nommes(e.demande)} /></div>
              </details>
              {e.manquants.length > 0 && <div><div className="libelle">Il en manque</div><BiensEnLigne manque liste={nommes(e.manquants)} /></div>}
            </li>
          ))}
        </ol>
      </>
    );
  }

  return (
    <>
      {!routes.length && <p className="muted">Aucun échange entre îles.</p>}
      {routes.length > 0 && (
        <>
          <div className="monde-reglages">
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
          </div>
          {flotte > 0 && (
            <div style={{ margin: "8px 0 14px" }}>
              <Chiffres liste={[
                { valeur: flotte, label: "navires environ" },
                { valeur: routes.length, label: "routes" },
                { valeur: fr(flotte * navire.entretien), label: "argent par minute d'entretien, hors bilan" },
              ]} />
              <p className="muted" style={{ marginTop: 10 }}>Durées estimées d'après des trajets mesurés dans des sauvegardes.</p>
            </div>
          )}
          {sansDuree > 0 && <p className="info">{sansDuree} route{sansDuree > 1 ? "s" : ""} sans durée, non comptée{sansDuree > 1 ? "s" : ""} : la position des îles manque, elle vient de l'import d'une sauvegarde.</p>}
        </>
      )}
      {routes.map((l) => (
        <div key={`${l.a}>${l.b}`} className="monde-route">
          <header>
            <b>{nomDe(l.a)} et {nomDe(l.b)}</b>
            {l.navires !== undefined && <span className="muted">{l.navires} navire{l.navires > 1 ? "s" : ""}, aller-retour d'environ {Math.round(l.minutes!)} min</span>}
          </header>
          {l.aller.length > 0 && <Sens vers={nomDe(l.b)} liste={nommes(l.aller)} />}
          {l.retour.length > 0 && <Sens vers={nomDe(l.a)} liste={nommes(l.retour)} />}
        </div>
      ))}
    </>
  );
}

function Sens({ vers, liste }: { vers: string; liste: { nom: string; parMinute: number }[] }) {
  return (
    <div>
      <div className="libelle"><ArrowRight size={13} aria-hidden style={{ verticalAlign: -2 }} /> vers {vers}, par minute</div>
      <BiensEnLigne liste={liste} />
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
    <article className={`monde-carte-ile ${i.role}`}>
      <header>
        {ile && <IslandThumb island={islandById(ile.ileId)!} size={44} rotation={(ile.rotation ?? 0) * 90} />}
        <div>
          <b>{nom}</b>
          <span className="muted">{ROLES[i.role]}{i.palier ? `, ${i.palier}` : ""}</span>
        </div>
      </header>
      {i.role === "inutilisee"
        ? <p className="muted">Aucun bien ne lui a été confié.</p>
        : (
          <Chiffres liste={[
            { valeur: fr(i.habitants), label: "habitants" },
            { valeur: fr(i.maisons), label: "maisons" },
            ...(i.argent !== undefined ? [{ valeur: fr(i.argent), label: "argent/min" }] : []),
            ...(i.role === "principale" && i.bilan
              ? [{ valeur: fr(Math.round(i.bilan.Knowledge ?? 0)), label: "connaissance" }, { valeur: fr(Math.round(i.bilan.Prestige ?? 0)), label: "prestige" }] : []),
          ]} />
        )}
      {dieu && effets && (
        <p className="muted">
          {nomDuDieu(dieu)}{ile?.dieu ? "" : " (conseillé)"}, dévotion {fr(effets.devotion)} :{" "}
          {resumeEffets(effets.productivitePct, effets.ateliers.length, effets.residence, effets.mainDoeuvrePct)}
          {autel ? ". Son sanctuaire agit aussi sur les maisons proches" : ""}
        </p>
      )}
      {i.produit.length > 0 && <div><div className="libelle">Produit, par minute</div><BiensEnLigne liste={nommes(i.produit)} /></div>}
      {i.role !== "inutilisee" && i.consomme.length > 0 && (
        <details>
          <summary>{i.role === "principale" ? "Consomme" : "Reçoit"} {i.consomme.length} biens, {fr(i.consomme.reduce((s, b) => s + b.parMinute, 0))} unités par minute</summary>
          <div style={{ marginTop: 6 }}><Biens liste={nommes(i.consomme)} /></div>
        </details>
      )}
      {i.manques.length > 0 && (
        <details>
          <summary><span className="moyen">{i.role === "principale" ? "Remarques sur le plan" : "Non posé"} ({i.manques.length})</span></summary>
          <ul>{i.manques.map((m, k) => <li key={k}>{m}</li>)}</ul>
        </details>
      )}
      {i.plan && (
        <div className="btn-row">
          <button type="button" aria-expanded={voir} onClick={() => setVoir((v) => !v)}><Carte size={16} aria-hidden />{voir ? "Masquer le plan" : "Voir le plan"}</button>
          <button type="button" className="btn-ghost" onClick={ouvrir}><SquarePen size={16} aria-hidden />Ouvrir dans l'éditeur</button>
        </div>
      )}
      {voir && grille && i.plan && (
        <PlanPreview grid={grille} buildings={i.plan.buildings} roads={i.plan.roads} aqueducts={i.plan.aqueducts} fields={i.plan.fields} lookup={lookup} roadType={i.plan.roadType} size={600} />
      )}
    </article>
  );
}
