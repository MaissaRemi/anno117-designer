import { useEffect, useRef, useState } from "react";
import { Download, Earth, LoaderCircle, Lightbulb, Pencil, Plus, Trash2, Upload, UserRound, Map as Carte } from "lucide-react";
import { useStore } from "../state/store";
import { islandById, WORLDS, type WorldRegion } from "../data/islands";
import { dieux, nomDuDieu } from "../economy/dieux";
import { BatimentsVoulus } from "./components/BatimentsVoulus";
import {
  CRANS, LIBELLES_CRAN, LIBELLES_OBJECTIF, LIBELLES_PROPRIETE, type Cran, normaliserReglagesPartie, nouvelleConfiguration, palierParDefaut, paliersDeLaProvince, provinceDe,
  type ConfigurationMonde, type IleDuMonde, type ObjectifPrincipale, type ServicesVille,
} from "../monde/configuration";
import { fertilitesLisibles } from "../monde/fertilites";
import { depotMondes, lireExport, type DepotMondes } from "../monde/stockage";
import { calculerMonde, conseillerPrincipales, type ConseilPrincipale, type Executeurs } from "../monde/calcul";
import { configurationDepuisPartie, joueursDeLaPartie, lirePartie, type PartieLue } from "../monde/sauvegarde/partie";
import { Modal } from "./Modal";
import { runIslandPlan } from "../optimizer/runIslandPlan";
import { runPlanifier } from "../commande/runPlanifier";
import { AssistantMonde, type EtapeAssistant } from "./monde/AssistantMonde";
import { BilanMonde, ResultatMondeVue, type VueResultat } from "./monde/ResultatMondeVue";
import { IslandThumb } from "./components/IslandThumb";
import { EtatVide } from "./components/EtatVide";
import { ReglagesPartieResume } from "./components/ReglagesPartieSelects";
import { RoadTypeSelect } from "./components/RoadTypeSelect";
import { nomIle } from "./nom-ile";

/**
 * ONGLET MONDE — la planification globale d'une partie.
 *
 * Conception : `docs/superpowers/specs/2026-10-30-planification-globale-design.md`. Les
 * configurations et leur assistant (étape 1) ; les rôles des îles, les réglages et le calcul du
 * monde (étapes 2 et 3, `monde/calcul.ts`) : îles principales, production répartie sur les
 * autres îles à moi, flux entre îles, bilan. Les moteurs tournent dans des Web Workers, en
 * parallèle.
 */

type Assistant = { c: ConfigurationMonde; nouvelle: boolean; etape: EtapeAssistant };
type ChoixJoueur = { nom: string; partie: PartieLue; joueurs: ReturnType<typeof joueursDeLaPartie> };

const dateCourte = (iso: string) => new Date(iso).toLocaleString("fr", { dateStyle: "short", timeStyle: "short" });

function telecharger(nom: string, contenu: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(contenu, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nom.replace(/[^\p{L}\p{N}_-]+/gu, "_") || "monde"}.monde.json`;
  a.click();
  URL.revokeObjectURL(url);
}

type Onglet = "preparation" | VueResultat;

export function MondeView() {
  const [depot, setDepot] = useState<DepotMondes | null>(null);
  const [liste, setListe] = useState<ConfigurationMonde[]>([]);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [assistant, setAssistant] = useState<Assistant | null>(null);
  const [onglet, setOnglet] = useState<Onglet>("preparation");
  const [message, setMessage] = useState<string | null>(null);
  const [calcul, setCalcul] = useState<{ texte: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [choixJoueur, setChoixJoueur] = useState<ChoixJoueur | null>(null);
  /** Classement des îles essayées en île principale, pour la configuration `id`. */
  const [conseil, setConseil] = useState<{ id: string; objectif: ObjectifPrincipale; liste: ConseilPrincipale[] } | null>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const annulations = useRef(new Set<() => void>());
  useEffect(() => () => { for (const a of annulations.current) a(); }, []);
  const catalog = useStore((s) => s.catalog);
  const setReglagesPartie = useStore((s) => s.setReglagesPartie);
  const reglagesPlanifier = useStore((s) => s.reglagesPartie);

  const recharger = async (d: DepotMondes) => setListe(await d.lister());
  useEffect(() => {
    depotMondes().then(async (d) => { setDepot(d); await recharger(d); });
  }, []);

  const enregistrer = async (c: ConfigurationMonde) => {
    if (!depot) return;
    await depot.enregistrer(c);
    await recharger(depot);
    setOuverte(c.id);
  };
  const ouvrir = (x: ConfigurationMonde) => { setOuverte(x.id); setOnglet(x.resultat ? "iles" : "preparation"); };
  const supprimer = async (c: ConfigurationMonde) => {
    if (!depot || !confirm(`Supprimer la configuration « ${c.nom} » ?`)) return;
    await depot.supprimer(c.id);
    if (ouverte === c.id) setOuverte(null);
    await recharger(depot);
  };
  /** Une partie lue devient une configuration : îles, fertilités, propriétaires, rotation. */
  const creerDepuisPartie = async (nom: string, p: PartieLue, moi?: number) => {
    const c = configurationDepuisPartie(nom, p, moi);
    await enregistrer(c);
    setOnglet("preparation");
    const aMoi = c.iles.filter((i) => i.propriete === "moi").length;
    setMessage(`Sauvegarde importée : ${c.iles.length} îles, dont ${aMoi} à toi. Choisis tes îles principales dans la fiche.`
      + (p.inconnues.length ? ` ${p.inconnues.length} île(s) absente(s) du catalogue, ignorée(s) : ${p.inconnues.join(", ")}.` : ""));
  };
  const importer = async (f: File) => {
    if (!depot) return;
    if (/\.a8s$/i.test(f.name)) {
      setMessage("Lecture de la sauvegarde…");
      try {
        const partie = await lirePartie(new Uint8Array(await f.arrayBuffer()));
        const nom = f.name.replace(/\.a8s$/i, "").trim() || "Partie importée";
        const joueurs = joueursDeLaPartie(partie);
        if (joueurs.length > 1) { setMessage(null); setChoixJoueur({ nom, partie, joueurs }); }
        else await creerDepuisPartie(nom, partie, joueurs[0]?.guid);
      } catch (e) {
        setMessage(`Sauvegarde illisible : ${e instanceof Error ? e.message : String(e)}`);
      }
      return;
    }
    const lues = lireExport(await f.text());
    for (const c of lues) await depot.enregistrer(c);
    await recharger(depot);
    setMessage(lues.length ? `${lues.length} configuration(s) importée(s)` : "Ce fichier ne contient aucune configuration lisible");
  };

  const c = liste.find((x) => x.id === ouverte);
  const modifier = (f: (c: ConfigurationMonde) => ConfigurationMonde) => {
    if (c) void enregistrer({ ...f(c), modifieLe: new Date().toISOString() });
  };
  const modifierIle = (cle: string, f: (i: IleDuMonde) => IleDuMonde) =>
    modifier((x) => ({ ...x, iles: x.iles.map((i) => (i.cle === cle ? f(i) : i)) }));

  /** Un moteur dans un Web Worker, annulable si l'on quitte l'onglet. */
  const enWorker = <T,>(lancer: () => { promise: Promise<T>; cancel: () => void }) => {
    const { promise, cancel } = lancer();
    annulations.current.add(cancel);
    return promise.finally(() => annulations.current.delete(cancel));
  };
  const coeurs = navigator.hardwareConcurrency || 4;
  const parallelisme = Math.max(1, Math.min(6, coeurs - 1));
  // les îles menées de front se partagent les fils de la machine
  const fils = Math.max(1, Math.floor(coeurs / parallelisme));
  const moteurs = () => ({
    catalog,
    executeurs: {
      principale: (req) => enWorker(() => runIslandPlan(req, undefined, fils)),
      production: (req) => enWorker(() => runPlanifier(req, fils)),
    } satisfies Executeurs,
    parallelisme,
    onProgres: (texte: string) => setCalcul({ texte }),
  });
  const calculer = async (cfg: ConfigurationMonde | undefined = c) => {
    if (!cfg || !depot) return;
    setErreur(null);
    setCalcul({ texte: "Îles principales…" });
    const lanceLe = new Date().toISOString();
    try {
      const resultat = await calculerMonde(cfg, { ...moteurs(), precedent: cfg.resultat });
      // Le résultat rejoint la configuration TELLE QU'ELLE EST MAINTENANT : l'écrire dans celle
      // du lancement effaçait sans rien dire un rôle ou un palier changé pendant le calcul. Il
      // est daté du lancement, pour qu'une telle modification le marque périmé.
      const actuelle = (await depot.lister()).find((x) => x.id === cfg.id) ?? cfg;
      await enregistrer({ ...actuelle, resultat: { ...resultat, calculeLe: lanceLe } });
      setOnglet("iles");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setCalcul(null);
    }
  };
  /** Essaie chacune de mes îles en île principale et les classe selon l'objectif de la partie. */
  const conseiller = async () => {
    if (!c) return;
    setErreur(null);
    setOnglet("preparation"); // le classement s'y affiche
    setCalcul({ texte: "Essai de chaque île en île principale…" });
    try {
      setConseil({ id: c.id, objectif: c.reglages.objectif, liste: await conseillerPrincipales(c, moteurs()) });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setCalcul(null);
    }
  };
  /** Suggestion acceptée : l'île passe à moi, en île de production, et l'on recalcule — les îles
   *  inchangées sont reprises du calcul précédent. */
  const acheter = (cle: string) => {
    if (!c) return;
    const cfg: ConfigurationMonde = {
      ...c, modifieLe: new Date().toISOString(),
      iles: c.iles.map((i) => (i.cle === cle ? { ...i, propriete: "moi" as const, role: "auto" as const } : i)),
    };
    void enregistrer(cfg).then(() => calculer(cfg));
  };
  /** Suggestion refusée : l'île n'est pas à vendre, on ne la proposera plus. */
  const refuser = (cle: string) => modifierIle(cle, (i) => ({ ...i, propriete: "indisponible" }));
  const nbPrincipales = c?.iles.filter((i) => i.propriete === "moi" && i.role === "principale").length ?? 0;
  const nbMiennes = c?.iles.filter((i) => i.propriete === "moi").length ?? 0;
  const perime = !!c?.resultat && c.modifieLe > c.resultat.calculeLe;

  // sans résultat, il n'y a que la préparation
  const vue: Onglet = c?.resultat ? onglet : "preparation";
  const onglets: { id: Onglet; label: string; aide: string; compte?: number }[] = [
    { id: "preparation", label: "Préparation", aide: "Tes îles, leur rôle et les réglages de la partie." },
    { id: "iles", label: "Îles", aide: "Ce que chaque île loge, produit et reçoit, avec son plan." },
    { id: "manques", label: "Manques", aide: "Les biens qui manquent, pourquoi, et les îles à acheter pour les produire.", compte: c?.resultat?.deficits.length },
    { id: "construction", label: "Construction", aide: "Dans quel ordre bâtir, palier par palier, et ce que cela coûte." },
    { id: "routes", label: "Routes", aide: "Les échanges entre îles et le nombre de navires." },
  ];

  return (
    <div className="monde-vue">
      <aside className="monde-liste">
        <div className="btn-row">
          <button type="button" data-aide="Décris ta partie à la main, île par île." onClick={() => setAssistant({ c: nouvelleConfiguration(""), nouvelle: true, etape: 0 })}><Plus size={16} aria-hidden />Nouveau</button>
          <button type="button" onClick={() => fichier.current?.click()}
            data-aide="Une sauvegarde du jeu (.a8s) : îles, fertilités et propriétaires sont lus. Ou une partie exportée d'ici (.json).">
            <Upload size={16} aria-hidden />Importer
          </button>
        </div>
        <input ref={fichier} type="file" accept=".json,application/json,.a8s" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importer(f); e.target.value = ""; }} />
        {liste.map((x) => (
          <button key={x.id} type="button" className={`monde-carte${x.id === ouverte ? " active" : ""}`} aria-pressed={x.id === ouverte} onClick={() => ouvrir(x)}>
            <b>{x.nom}</b>
            <span className="muted">{x.iles.length} îles, {x.iles.filter((i) => i.propriete === "moi").length} à moi</span>
            <span className="muted">{dateCourte(x.modifieLe)}</span>
          </button>
        ))}
      </aside>

      <section className="monde-detail">
        {depot && !depot.persistant && (
          <div className="warn">Ce navigateur ne permet pas d'enregistrer (IndexedDB indisponible) : les configurations seront perdues au rechargement. Pense à les exporter.</div>
        )}
        {message && <div className="info" role="status">{message}</div>}
        {!c && (
          <EtatVide Icone={Earth} titre={liste.length ? "Choisis une partie dans la liste" : "Planifie une partie entière"}>
            Importe une sauvegarde du jeu, ou crée ta partie à la main.
          </EtatVide>
        )}
        {c && (
          <>
            <div className="monde-tete">
              <h3>{c.nom}</h3>
              <div className="outils">
                <button type="button" className="icon-btn" data-aide="Renommer" aria-label="Renommer" onClick={() => setAssistant({ c, nouvelle: false, etape: 0 })}><Pencil size={17} /></button>
                <button type="button" className="icon-btn" data-aide="Exporter (JSON)" aria-label="Exporter" onClick={() => telecharger(c.nom, c)}><Download size={17} /></button>
                <button type="button" className="icon-btn danger" data-aide="Supprimer" aria-label="Supprimer" onClick={() => void supprimer(c)}><Trash2 size={17} /></button>
              </div>
              <button type="button" disabled={!!calcul || !nbMiennes} onClick={() => void conseiller()}
                data-aide="Essaie chacune de tes îles comme ville principale et les classe selon ton objectif.">
                <Lightbulb size={16} aria-hidden />Conseiller l'île principale
              </button>
              <button type="button" data-aide="Dessine la ville principale, puis répartit entre tes autres îles la production de ce qu'elle consomme." className={c.resultat && !perime ? "" : "primary"} disabled={!!calcul || !nbPrincipales} onClick={() => void calculer(c)}>
                {c.resultat ? "Recalculer le monde" : "Calculer le monde"}
              </button>
            </div>

            {calcul && <div className="monde-calcul" role="status"><LoaderCircle size={18} className="tourne" aria-hidden />{calcul.texte}</div>}
            {erreur && <div className="warn" role="alert">Le calcul a échoué : {erreur}</div>}
            {perime && !calcul && <div className="warn">La partie a changé depuis ce calcul. Relance-le pour le mettre à jour.</div>}
            {!calcul && !nbPrincipales && <div className="info">Choisis au moins une île principale parmi tes îles, ou fais-toi conseiller.</div>}

            {c.resultat && (
              <>
                <BilanMonde r={c.resultat} />
                <div className="onglets" role="tablist" aria-label="Résultat du monde">
                  {onglets.map((o) => (
                    <button key={o.id} type="button" role="tab" data-aide={o.aide} aria-selected={vue === o.id} className={vue === o.id ? "active" : ""} onClick={() => setOnglet(o.id)}>
                      {o.label}{!!o.compte && <span className="compte manque">{o.compte}</span>}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="monde-page">
              {vue !== "preparation" && c.resultat
                ? <ResultatMondeVue c={c} r={c.resultat} vue={vue} occupe={!!calcul} onAcheter={acheter} onRefuser={refuser} />
                : (
                  <>
                    {conseil?.id === c.id && (
                      <section style={{ marginBottom: 24 }}>
                        <h4 tabIndex={0} data-aide={`Chaque île essayée seule, classée selon « ${LIBELLES_OBJECTIF[conseil.objectif]} ».`}>Île principale conseillée</h4>
                        <div style={{ overflowX: "auto" }}>
                          <table className="table">
                            <thead><tr>
                              <th>Île</th><th>Palier</th><th className="n">Habitants</th><th className="n">Maisons</th>
                              <th className="n">Argent/min</th><th className="n">Connaissance</th><th className="n">Prestige</th><th />
                            </tr></thead>
                            <tbody>
                              {conseil.liste.slice(0, 6).map((x) => {
                                const i = c.iles.find((y) => y.cle === x.cle);
                                if (!i) return null;
                                return (
                                  <tr key={x.cle}>
                                    <td>{i.libelle ?? nomIle(i.ileId)}</td>
                                    <td>{x.palier ?? ""}</td>
                                    {[x.habitants, x.maisons, x.argent, x.connaissance, x.prestige].map((v, k) => <td key={k} className="n">{Math.round(v).toLocaleString("fr")}</td>)}
                                    <td className="n">
                                      {i.role === "principale"
                                        ? <span className="muted">choisie</span>
                                        : <button type="button" disabled={!!calcul} onClick={() => modifierIle(i.cle, (y) => ({ ...y, role: "principale" }))}>Choisir</button>}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    )}

                    <div className="monde-reglages">
                      <label className="field" data-aide="Ce que l'outil cherche à pousser le plus loin quand il compare des plans.">
                        <span>Objectif des îles principales</span>
                        <select value={c.reglages.objectif} onChange={(e) => modifier((x) => ({ ...x, reglages: { ...x.reglages, objectif: e.target.value as ObjectifPrincipale } }))}>
                          {(Object.keys(LIBELLES_OBJECTIF) as ObjectifPrincipale[]).map((o) => <option key={o} value={o}>{LIBELLES_OBJECTIF[o]}</option>)}
                        </select>
                      </label>
                      <RoadTypeSelect value={c.reglages.routes} onChange={(t) => modifier((x) => ({ ...x, reglages: { ...x.reglages, routes: t } }))} />
                      <label className="field" data-aide="Bonus de tes objets et spécialistes sur tous les ateliers. Il s'ajoute à celui du dieu.">
                        <span>Bonus de productivité, en %</span>
                        <input type="number" step={5} value={c.reglages.productiviteGlobale}
                          onChange={(e) => modifier((x) => ({ ...x, reglages: { ...x.reglages, productiviteGlobale: Number(e.target.value) || 0 } }))} />
                      </label>
                      <ReglagesPartieResume value={c.reglages} onChange={(r) => modifier((x) => ({ ...x, reglages: { ...x.reglages, ...r } }))}>
                        <label className="field" data-aide="Ce que coûte chaque île possédée, selon sa taille. Faible ×1, Moyen ×1,5, Élevé ×2.">
                          <span>Taxe foncière</span>
                          <select value={c.reglages.taxe} onChange={(e) => modifier((x) => ({ ...x, reglages: { ...x.reglages, taxe: e.target.value as Cran } }))}>
                            {CRANS.map((k) => <option key={k} value={k}>{LIBELLES_CRAN[k]}</option>)}
                          </select>
                        </label>
                        <button type="button" style={{ marginBottom: 10 }} data-aide="Reprend ces réglages dans l'onglet Planifier, pour les plans d'une seule île."
                          disabled={JSON.stringify(normaliserReglagesPartie(c.reglages)) === JSON.stringify(normaliserReglagesPartie(reglagesPlanifier))}
                          onClick={() => setReglagesPartie(normaliserReglagesPartie(c.reglages))}>
                          Copier dans Planifier
                        </button>
                      </ReglagesPartieResume>
                    </div>

                    <div className="btn-row" style={{ marginTop: 20 }}>
                      <button type="button" onClick={() => setAssistant({ c, nouvelle: false, etape: 1 })}><Carte size={16} aria-hidden />Îles et fertilités</button>
                      <button type="button" onClick={() => setAssistant({ c, nouvelle: false, etape: 2 })}><UserRound size={16} aria-hidden />À qui sont les îles</button>
                    </div>
                    {!c.iles.length && <p className="muted" style={{ marginTop: 12 }}>Aucune île pour l'instant : ajoute celles de ta carte.</p>}

                    {WORLDS.map((w) => {
                      const iles = c.iles.filter((i) => provinceDe(i) === w.region);
                      const miennes = iles.filter((i) => i.propriete === "moi");
                      const autres = iles.filter((i) => i.propriete !== "moi");
                      const fiche = (i: IleDuMonde) => (
                        <FicheIle key={i.cle} i={i} province={w.region} onChange={(f) => modifierIle(i.cle, f)} />
                      );
                      return iles.length > 0 && (
                        <section key={w.region}>
                          <h4>{w.label}</h4>
                          <div className="monde-fiches">{miennes.map(fiche)}</div>
                          {autres.length > 0 && (
                            <details open={!miennes.length} style={{ marginTop: 12 }}>
                              <summary>{autres.length} autre{autres.length > 1 ? "s" : ""} île{autres.length > 1 ? "s" : ""}, qui {autres.length > 1 ? "ne sont" : "n'est"} pas à moi</summary>
                              <div className="monde-fiches" style={{ marginTop: 10 }}>{autres.map(fiche)}</div>
                            </details>
                          )}
                        </section>
                      );
                    })}
                  </>
                )}
            </div>
          </>
        )}
      </section>

      {choixJoueur && (
        <Modal onClose={() => setChoixJoueur(null)}>
          <h3>Partie à plusieurs : quel joueur es-tu ?</h3>
          <p className="muted">Les îles de ce joueur seront à toi ; celles des autres, comptées comme adversaires.</p>
          <div className="btn-row" style={{ marginTop: 16 }}>
            {choixJoueur.joueurs.map((j) => (
              <button key={j.guid} type="button" onClick={() => {
                const x = choixJoueur;
                setChoixJoueur(null);
                void creerDepuisPartie(x.nom, x.partie, j.guid);
              }}>
                {j.libelle}, {j.iles} îles
              </button>
            ))}
          </div>
        </Modal>
      )}

      {assistant && (
        <AssistantMonde initiale={assistant.c} nouvelle={assistant.nouvelle} etape={assistant.etape}
          onEnregistrer={(x) => void enregistrer(x)} onFermer={() => setAssistant(null)} />
      )}
    </div>
  );
}

/** Une île de la partie : à qui elle est, ses fertilités, et son rôle si elle est à moi. */
function FicheIle({ i, province, onChange }: { i: IleDuMonde; province: WorldRegion; onChange: (f: (i: IleDuMonde) => IleDuMonde) => void }) {
  const catalog = useStore((s) => s.catalog);
  const principale = i.propriete === "moi" && i.role === "principale";
  const nom = nomIle(i.ileId);
  const details = [i.libelle && nom, i.propriete !== "moi" && LIBELLES_PROPRIETE[i.propriete], !i.fertilites?.length && fertilitesLisibles(i)].filter(Boolean);
  return (
    <div className={`monde-ligne${principale ? " principale" : ""}`}>
      <IslandThumb island={islandById(i.ileId)!} size={56} rotation={(i.rotation ?? 0) * 90} />
      <div className="monde-ligne-texte">
        <b>{i.libelle ?? nom}</b>
        {details.length > 0 && <span className="muted">{details.join(", ")}</span>}
        {!!i.fertilites?.length && (
          <details>
            <summary>{i.fertilites.length} fertilités et gisements</summary>
            <span className="muted">{fertilitesLisibles(i)}</span>
          </details>
        )}
        {!!i.emplacementsInactifs?.length && (
          <span className="muted" data-aide="Présents sur la forme de l'île mais inactifs dans ta partie : ni mine ni source d'aqueduc.">
            Emplacements absents de la partie : {i.emplacementsInactifs.length}
          </span>
        )}
        {i.propriete === "moi" && (
          <div className="monde-roles">
            <select value={principale ? "principale" : "production"} aria-label="Rôle" data-aide={"Île principale : une ville, avec des maisons et leurs services.\nÎle de production : fabrique ce que les villes consomment."}
              onChange={(e) => onChange((x) => ({ ...x, role: e.target.value === "principale" ? "principale" : "auto" }))}>
              <option value="principale">Principale</option>
              <option value="production">Production</option>
            </select>
            {principale && (
              <>
                <select value={i.palier ?? palierParDefaut(province)} aria-label="Palier visé" data-aide="Le niveau que les maisons doivent atteindre."
                  onChange={(e) => onChange((x) => ({ ...x, palier: e.target.value }))}>
                  {paliersDeLaProvince(province).map((t) => <option key={t.guid} value={t.guid}>{t.name}</option>)}
                </select>
                <select value={i.services ?? ""} aria-label="Services de la ville" style={{ gridColumn: "1 / -1" }}
                  data-aide={"Tous les services : le plus de bonus par maison.\nLe mieux pour l'objectif : essaie plusieurs jeux de services. Plus de maisons et d'argent, plus de biens à fournir.\nJuste le nécessaire : encore plus de maisons, mais environ deux fois plus de biens à fournir et plus de risque d'incendie."}
                  onChange={(e) => onChange((x) => ({ ...x, services: (e.target.value || undefined) as ServicesVille | undefined }))}>
                  <option value="">Tous les services</option>
                  <option value="recette">Le mieux pour l'objectif</option>
                  <option value="necessaire">Juste le nécessaire</option>
                </select>
              </>
            )}
            <select value={i.dieu ?? ""} aria-label="Dieu tutélaire" style={principale ? { gridColumn: "1 / -1" } : undefined} data-aide="Dieu conseillé : l'outil choisit celui qui sert le mieux ton objectif."
              onChange={(e) => onChange((x) => ({ ...x, dieu: e.target.value || undefined }))}>
              <option value="">Dieu conseillé</option>
              {dieux().map((d) => <option key={d.id} value={d.id}>{nomDuDieu(d)}</option>)}
            </select>
            {principale && (
              <BatimentsVoulus catalog={catalog} province={province} dieu={i.dieu} voulus={i.voulus ?? []}
                onChange={(v) => onChange((x) => ({ ...x, voulus: v.length ? v : undefined }))} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
