import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Droplets, Factory, LayoutGrid, LoaderCircle, PackageOpen, Pickaxe, Search, Sparkles, UsersRound, X } from "lucide-react";
import { useStore } from "../state/store";
import { economy, goodName, pickProducerInWorld, residentialChainExtended, tiers, worldOf } from "../economy/economy";
import { runIslandPlan, type AnyIslandPlanResult } from "../optimizer/runIslandPlan";
import { posableEnVille } from "../optimizer/localProd";
import { PRIX_DU_BILAN } from "../optimizer/prixDuBilan";
import { makeLookup } from "../engine/rules";
import { producibleGoods as producibleGoodsSet } from "../economy/resources";
import { RunPanel } from "./components/RunPanel";
import { Attributs } from "./components/Attributs";
import { Biens } from "./components/Biens";
import { ChipMultiSelect } from "./components/ChipMultiSelect";
import { Chiffres } from "./components/Chiffres";
import { EtatVide } from "./components/EtatVide";
import { PlanPreview } from "./components/PlanPreview";
import { RoadTypeSelect } from "./components/RoadTypeSelect";
import type { RoadType } from "../engine/roads";
import { regionOfIsland } from "../data/islands";
import { requeteRemplir, type ChoixRemplir, type NeedMode } from "./requete-remplir";
import { BatimentsVoulus } from "./components/BatimentsVoulus";
import type { Voulu } from "../economy/voulus";
import { DieuSelect, type ChoixDevotion } from "./components/DieuSelect";
import { resumeEffets } from "../economy/dieux";
import { PlansAuChoix } from "./components/PlansAuChoix";
import { catalogueDiagonal } from "../optimizer/cadreDiagonal";

interface Props {
  onClose: () => void;
}

const VITAUX = ["Happiness", "Money", "Health", "FireSafety"];

// paliers visés du monde courant, du plus dense au moins dense — le défaut de l'UI est le
// premier (l'ordre brut de `tiers` suit les GUID et tombait sur « Nobles »)
const tiersOfWorld = (world: string) =>
  tiers.filter((t) => t.residenceId && worldOf(t.region) === world)
    .sort((a, b) => b.capacityDefault - a.capacityDefault);


export function IslandPlanner({ onClose }: Props) {
  const applyOptimization = useStore((s) => s.applyOptimization);

  const world = useStore((s) => s.world);
  const targetTiers = useMemo(() => tiersOfWorld(world), [world]);
  const [tierGuid, setTierGuid] = useState(() => tiersOfWorld(world)[0]?.guid ?? "");
  // changer de monde change les paliers disponibles : on retombe sur le plus dense
  useEffect(() => {
    if (!targetTiers.some((t) => t.guid === tierGuid)) setTierGuid(targetTiers[0]?.guid ?? "");
  }, [targetTiers, tierGuid]);
  const [needMode, setNeedMode] = useState<NeedMode>("auto");
  const [exploitSlots, setExploitSlots] = useState(false);
  const [roadType, setRoadType] = useState<RoadType>("pavee");
  const [localProduction, setLocalProduction] = useState(false);
  const [partProduite, setPartProduite] = useState<ChoixRemplir["partProduite"]>("moteur");
  const [biensChoisis, setBiensChoisis] = useState<string[]>([]);
  const [autoTier, setAutoTier] = useState(false);
  const [essayerDiagonale, setEssayerDiagonale] = useState(false);
  /** Liste de vœux : ateliers demandés, DANS L'ORDRE — c'est la priorité. */
  const [wishes, setWishes] = useState<{ defId: string; count: number }[]>([]);
  /** Préférence par TYPE d'emplacement (montagne, rivière, marais). */
  const [slotWish, setSlotWish] = useState<Record<string, string>>({});
  const [wishSearch, setWishSearch] = useState("");
  const [floor, setFloor] = useState(80);
  // Bilan d'attributs : indicateur (défaut, rien n'est démoli) ou contrainte stricte (le
  // comportement historique). Voir `IslandPlanRequest.viability`.
  const [strictBilan, setStrictBilan] = useState(false);
  // Déficit vital toléré PAR MAISON, en mode strict seulement. 0 = veto strict. Voir
  // `optimizer/viability.ts` : au-delà de 30 000 habitants le malus de rang de cité dépasse
  // ce qu'une maison peut encaisser, et sans cette soupape aucune grande île ne se peuple.
  const [tolerance, setTolerance] = useState(0);
  // Prix du bilan, en indicatif : part de la population escomptée par point de déficit vital
  // par maison, pour COMPARER les plans (rien n'est démoli). En pourcents.
  const [prixBilan, setPrixBilan] = useState(Math.round(PRIX_DU_BILAN * 100));
  // Dieu tutélaire et dévotion : ses effets valent pour l'île entière, sans sol ni permis. La
  // dévotion suit par défaut la Foi du plan, comme en jeu (`economy/dieux.ts`).
  const [dieu, setDieu] = useState("");
  const [devotion, setDevotion] = useState<ChoixDevotion>("foi");
  const [voulus, setVoulus] = useState<Voulu[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ step: number; total: number } | null>(null);
  const [brut, setBrut] = useState<AnyIslandPlanResult | null>(null);
  // PLANS AU CHOIX : le recommandé et ses alternatives ; `result` est celui qu'on regarde
  const [choix, setChoix] = useState(0);
  const plans: AnyIslandPlanResult[] = brut
    ? (brut.mode === "import" ? [brut, ...(brut.alternatives ?? [])] : [brut])
    : [];
  const result = plans[choix] ?? brut;
  /** Plan dans le repère diagonal : sa grille, et un catalogue à l'échelle de ce repère. */
  const diagonal = result?.mode === "import" ? result.repere : undefined;
  const [error, setError] = useState<string | null>(null);

  const grid = useStore((s) => s.layout.grid);
  const catalog = useStore((s) => s.catalog);
  const lookup = useMemo(() => makeLookup(catalog), [catalog]);
  const lookupDiagonal = useMemo(() => makeLookup(catalogueDiagonal(catalog)), [catalog]);
  const islandId = useStore((s) => s.layout.grid.islandId);
  const storedProfile = useStore((s) => (islandId ? s.islandProfiles[islandId] : undefined));
  const effProfile = storedProfile ?? { fertilities: [], mountainSlots: 0 };
  const islandRegion = regionOfIsland(islandId);
  useEffect(() => setVoulus([]), [islandRegion]); // un bâtiment ne se construit que dans sa province

  /**
   * Ateliers proposables : du monde de l'île, hors emplacement de terrain, et dont le bien
   * produit est réellement productible ici d'après les fertilités déclarées. On ne propose pas
   * ce que le moteur écartera de toute façon.
   */
  const wishCandidates = useMemo(() => {
    const producible = producibleGoodsSet(effProfile, islandRegion);
    const q = wishSearch.trim().toLowerCase();
    return catalog
      .filter((d) => posableEnVille(d) && (!d.region || worldOf(d.region) === worldOf(islandRegion)))
      .filter((d) => {
        const out = economy.buildingProd[d.id]?.outputs?.[0]?.good;
        return !!out && producible.has(out);
      })
      .filter((d) => !q || d.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, effProfile.fertilities.join(","), islandRegion, wishSearch]);

  /** Types d'emplacement RÉELLEMENT présents sur l'île — souvent un ou deux. */
  const slotTypes = useMemo(
    () => [...new Set((grid.slots ?? []).map((sl) => sl.type))].sort(),
    [grid.slots],
  );
  const slotChoices = (type: string) => catalog
    .filter((d) => d.slotType === type && (!d.region || worldOf(d.region) === worldOf(islandRegion)))
    .sort((a, b) => a.name.localeCompare(b.name));

  /** Biens de la ville dont l'atelier tient entre les maisons ; les autres s'importent. */
  const optionsBiens = useMemo(() => {
    const ids = residentialChainExtended(tierGuid).flatMap((t) => t.goods.map((g) => g.good)).filter((g): g is string => {
      const def = g ? lookup(pickProducerInWorld(g, islandRegion) ?? "") : undefined;
      return !!def && posableEnVille(def);
    });
    return [...new Set(ids)].map((g) => ({ value: g, label: goodName(g) })).sort((a, b) => a.label.localeCompare(b.label, "fr"));
  }, [tierGuid, islandRegion, lookup]);
  const biens = biensChoisis.filter((g) => optionsBiens.some((o) => o.value === g));

  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []);

  const run = () => {
    const s = useStore.getState();
    setRunning(true); setBrut(null); setChoix(0); setProgress(null); setError(null);
    cancelRef.current?.();
    const { promise, cancel } = runIslandPlan(
      requeteRemplir(s.layout, s.catalog, s.reglagesPartie, {
        tierGuid, needMode, floor, exploitSlots, roadType, localProduction, partProduite, biens, autoTier, essayerDiagonale, strictBilan, tolerance,
        prixBilan, dieu, devotion, voulus, wishes, slotWish,
      }),
      (step, total) => setProgress({ step, total }),
    );
    cancelRef.current = cancel;
    promise
      .then((r) => { setBrut(r); setChoix(0); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => { setRunning(false); cancelRef.current = null; });
  };

  const place = () => {
    if (!result) return;
    const coverage = result.coverageMin / 100;
    applyOptimization({
      buildings: result.buildings, roads: result.roads, fields: result.fields,
      aqueducts: result.mode === "import" ? result.aqueducts : undefined,
      roadType: result.mode === "import" ? result.roadType : undefined,
      placed: result.buildings.length, requested: result.buildings.length,
      placedByDef: {}, score: 0,
      breakdown: { count: result.buildings.length, roadLen: result.roads.length, bboxArea: 0, coverage },
    });
    onClose(); // → bascule vers l'éditeur pour voir le layout
  };

  const noIsland = !islandId;
  const nomPalier = (guid: string) => tiers.find((t) => t.guid === guid)?.name ?? guid;
  const manqueDeBras = result?.mode === "import"
    && (Object.keys(result.workforce.deficit).length > 0 || Object.keys(result.workforce.alien).length > 0);


  const toleranceHelp = "Déficit accepté par maison avant de démolir. Plus haut : ville bien plus grande, mais plus d'incendies et d'émeutes.";

  return (
    <div className="mode-pane">
      <div className="pane-config">
        {noIsland && <div className="warn">Choisis d'abord une île, en haut à gauche.</div>}

          <section className="bloc">
            <h4>Ville</h4>
            <label className="field" data-aide="Le niveau que les maisons doivent atteindre. Plus il est haut, plus il faut de services et de biens.">
              <span>Palier visé</span>
              <select value={tierGuid} onChange={(e) => setTierGuid(e.target.value)}>
                {targetTiers.map((t) => <option key={t.guid} value={t.guid}>{t.name}, {t.capacityDefault} par maison</option>)}
              </select>
            </label>
            <label className="field" data-aide={"Le plus d'habitants : essaie plusieurs jeux de services et garde le meilleur.\nLe plus de maisons au palier : les autres restent un palier plus bas.\nTous les services : bonus maximal par maison, mais moins de maisons."}>
              <span>Services</span>
              <select value={needMode} onChange={(e) => setNeedMode(e.target.value as NeedMode)}>
                <option value="auto">Le plus d'habitants</option>
                <option value="maisons">Le plus de maisons au palier</option>
                <option value="all">Tous les services</option>
              </select>
            </label>
            <RoadTypeSelect value={roadType} onChange={setRoadType} />
            <DieuSelect dieu={dieu} onDieu={setDieu} devotion={devotion} onDevotion={setDevotion} vide="choisi par le moteur" />
          </section>
          <section className="bloc">
            <h4 tabIndex={0} data-aide="Un bâtiment que le plan ne poserait pas de lui-même, comme un théâtre ou une caserne. Sa place est réservée là où il sert le plus de maisons.">Bâtiments en plus</h4>
            <div>
              <BatimentsVoulus catalog={catalog} province={islandRegion} dieu={dieu} voulus={voulus} onChange={setVoulus} />
            </div>
          </section>
          <section className="bloc">
            <details>
              <summary>Options avancées</summary>
              <label className="checkbox" data-aide="Pose mines, carrières et argilières sur les emplacements de montagne, de rivière et de marais que l'eau n'utilise pas.">
                <input type="checkbox" checked={exploitSlots} onChange={(e) => setExploitSlots(e.target.checked)} />
                <span>Exploiter les emplacements libres</span>
              </label>
              <label className="checkbox" data-aide="Des ateliers fabriquent une partie des biens au lieu de tout importer. Ils prennent la place de maisons.">
                <input type="checkbox" checked={localProduction} onChange={(e) => setLocalProduction(e.target.checked)} />
                <span>Produire sur l'île</span>
              </label>
              {localProduction && (
                <div className="field haut" data-aide="Seulement des ateliers : leurs matières premières sont importées, car cet outil ne pose ni ferme ni bâtiment côtier. Pour une chaîne complète, utilise « Ma commande ».">
                  <span>Ce que l'île produit</span>
                  <select aria-label="Ce que l'île produit" value={partProduite} onChange={(e) => setPartProduite(e.target.value as ChoixRemplir["partProduite"])}>
                    <option value="moteur">Une partie, au choix du moteur</option>
                    <option value="choisis">Une partie, que je choisis</option>
                    <option value="tous">Tous les besoins de l'île</option>
                  </select>
                  {partProduite === "choisis" && <ChipMultiSelect options={optionsBiens} selected={biens} onChange={setBiensChoisis} placeholder="Ajouter un bien à produire" />}
                </div>
              )}
              {localProduction && (
                <div className="field haut" data-aide="Posés avant ceux que l'outil choisirait, dans l'ordre de la liste. Le plan peut loger moins de monde ; ce qui ne tient pas est signalé.">
                  <span>Ateliers voulus</span>
                  <span className="avec-icone">
                    <Search size={16} aria-hidden />
                    <input type="search" placeholder="Rechercher un atelier" aria-label="Rechercher un atelier" value={wishSearch}
                      onChange={(e) => setWishSearch(e.target.value)} />
                  </span>
                  {wishSearch.trim().length >= 2 && (
                    <div className="puces">
                      {wishCandidates.slice(0, 8).map((d) => (
                        <button
                          key={d.id} type="button" className="chip-bouton"
                          onClick={() => {
                            setWishes((w) => (w.some((x) => x.defId === d.id) ? w : [...w, { defId: d.id, count: 1 }]));
                            setWishSearch("");
                          }}
                        >{d.name}</button>
                      ))}
                      {!wishCandidates.length && <span className="muted">Aucun atelier productible ici.</span>}
                    </div>
                  )}
                  {wishes.map((w, i) => (
                    <div key={w.defId} className="ligne-commande">
                      <span className="nom">{lookup(w.defId)?.name ?? w.defId}</span>
                      <input
                        type="number" min={1} max={20} value={w.count} aria-label="Nombre"
                        onChange={(e) => {
                          const n = Math.max(1, Math.min(20, parseInt(e.target.value) || 1));
                          setWishes((prev) => prev.map((x, j) => (j === i ? { ...x, count: n } : x)));
                        }}
                      />
                      <button
                        type="button" className="icon-btn" data-aide="Servir plus tôt" aria-label="Servir plus tôt" disabled={i === 0}
                        onClick={() => setWishes((prev) => {
                          const n = [...prev];
                          [n[i - 1], n[i]] = [n[i], n[i - 1]];
                          return n;
                        })}
                      ><ArrowUp size={16} /></button>
                      <button type="button" className="icon-btn" data-aide="Retirer" aria-label="Retirer" onClick={() => setWishes((prev) => prev.filter((_, j) => j !== i))}><X size={16} /></button>
                    </div>
                  ))}
                  {exploitSlots && slotTypes.map((t) => (
                    <div key={t} className="ligne-commande">
                      <span className="nom">Emplacements {t}</span>
                      <select
                        value={slotWish[t] ?? ""}
                        onChange={(e) => setSlotWish((prev) => {
                          const n = { ...prev };
                          if (e.target.value) n[t] = e.target.value; else delete n[t];
                          return n;
                        })}
                      >
                        <option value="">au choix du moteur</option>
                        {slotChoices(t).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              )}
              <label className="checkbox" data-aide="Un palier plus haut ne loge pas toujours plus de monde. Essaie aussi les paliers en dessous du tien et garde le meilleur. Calcul plus long.">
                <input type="checkbox" checked={autoTier} onChange={(e) => setAutoTier(e.target.checked)} />
                <span>Chercher le meilleur palier</span>
              </label>
              <label className="checkbox" data-aide="Expérimental. Ajoute aux plans proposés une ville à 45°, en aperçu seulement. Double le temps de calcul.">
                <input type="checkbox" checked={essayerDiagonale} onChange={(e) => setEssayerDiagonale(e.target.checked)} />
                <span>Essayer aussi une trame diagonale</span>
              </label>
              <label className="slider" data-aide="Part des maisons que chaque service doit atteindre. Plus haut : plus de services, donc moins de place pour les maisons.">
                <span>Maisons au palier</span>
                <input type="range" min={50} max={100} step={5} value={floor} onChange={(e) => setFloor(parseInt(e.target.value))} />
                <span>{floor} %</span>
              </label>
              <label className="checkbox" data-aide={"Coché : démolit des maisons jusqu'à ce que bonheur, argent, santé et sécurité incendie ne soient plus en déficit. La ville peut devenir bien plus petite.\nDécoché : le bilan est seulement affiché."}>
                <input type="checkbox" checked={strictBilan} onChange={(e) => setStrictBilan(e.target.checked)} />
                <span>Interdire tout déficit</span>
              </label>
              {!strictBilan && (
                <label className="slider" data-aide="Combien un déficit pénalise un plan quand l'outil les compare. Aucun : seule la population compte. Rien n'est démoli.">
                  <span>Prix du déficit</span>
                  <input type="range" min={0} max={20} step={1} value={prixBilan}
                    onChange={(e) => setPrixBilan(parseInt(e.target.value))} />
                  <span>{prixBilan === 0 ? "aucun" : `${prixBilan} %`}</span>
                </label>
              )}
              {strictBilan && (
                <label className="slider" data-aide={toleranceHelp}>
                  <span>Risque toléré</span>
                  <input type="range" min={0} max={50} step={5} value={Math.round(tolerance * 10)}
                    onChange={(e) => setTolerance(parseInt(e.target.value) / 10)} />
                  <span>{tolerance === 0 ? "aucun" : `−${tolerance.toFixed(1)}`}</span>
                </label>
              )}
            </details>
          </section>

        <RunPanel running={running} progress={progress} error={error} fait={!!result} onRun={run} disabled={!tierGuid || noIsland}
          label={result ? "Recalculer le plan" : "Calculer le plan"} />
      </div>

      <div className="pane-result">
        {!result && !running && (
          <EtatVide Icone={LayoutGrid} titre="Le plan de l'île sera dessiné ici">
            Choisis un palier à gauche, puis lance le calcul.
          </EtatVide>
        )}
        {running && <EtatVide Icone={LoaderCircle} tourne titre="Le moteur remplit l'île">Jusqu'à une minute ou deux sur une grande île.</EtatVide>}
        {result && !running && result.buildings.length === 0 && (
          <div className="warn">Aucun plan trouvé : {result.gaps?.length ? result.gaps[0] : "île trop petite ou fragmentée"}.</div>
        )}

        {!running && plans.length > 1 && (
          <PlansAuChoix plans={plans} choix={choix} onChoix={setChoix} />
        )}

        {/* Sur écran large : la carte à gauche (elle reste visible pendant qu'on fait défiler
            le bilan), les chiffres à droite. En dessous de 1100 px, on empile. */}
        <div className="result-split">
        {result && !running && result.buildings.length > 0 && (
          <div className="result-map">
            <PlanPreview
              grid={diagonal ? diagonal.grid : grid}
              buildings={result.buildings}
              roads={result.roads}
              aqueducts={result.mode === "import" ? result.aqueducts : undefined}
              lookup={diagonal ? lookupDiagonal : lookup}
              roadType={result.mode === "import" ? result.roadType : undefined}
              pivoter45={!!diagonal}
            />
          </div>
        )}
        <div className="result-stats">

        {result && !running && result.mode === "import" && (
          <>
            <div className="resultat-tete">
              <Chiffres liste={[
                { valeur: result.residents.toLocaleString("fr"), label: "habitants" },
                {
                  valeur: `${result.money.net >= 0 ? "+" : ""}${result.money.net.toLocaleString("fr")}`, label: "argent par minute", ton: result.money.net < 0 ? "bad" : undefined,
                  titre: `Taxe ${result.money.gross.toLocaleString("fr")}, entretien ${result.money.upkeep.toLocaleString("fr")}`,
                },
                {
                  valeur: `${result.fullyCovered}/${result.houses}`, label: `maisons ${result.tierName}, ${result.fullyCoveredPct} %`,
                  ton: result.feasible ? undefined : "moyen",
                  titre: `${result.feasible ? "" : "Le pourcentage demandé n'est pas atteint : c'est le meilleur plan trouvé. "}Le service le moins bien réparti atteint ${result.coverageMin} % des maisons ; un plan maigre en services loge souvent plus de monde.`,
                },
              ]} />
              {result.buildings.length > 0 && !diagonal && <button type="button" className="primary" onClick={place}>Placer sur l'île</button>}
              {diagonal && <p className="muted">Trame diagonale : aperçu seulement, l'éditeur ne sait pas encore la poser.</p>}
            </div>

            <section className="section">
              <h4 tabIndex={0} data-aide="Moyenne par maison de l'île. En rouge, un attribut en déficit : le plan reste constructible, à toi de juger le risque.">Bilan par maison</h4>
              <Attributs valeurs={result.attrsTotal} maisons={result.houses || 1} seulement={VITAUX} />
              {Object.keys(result.attributes).length > 0 && (
                <details style={{ marginTop: 10 }}>
                  <summary data-aide="Avant le malus de rang de cité">Bonus cumulés sur l'île</summary>
                  <Attributs valeurs={Object.fromEntries(Object.entries(result.attributes).filter(([, v]) => v))} />
                </details>
              )}
            </section>

            {/* MAIN-D'ŒUVRE. Un atelier réclame la main-d'œuvre d'un palier précis, sans
                substitution possible : le plan rétrograde donc une part des maisons. Rien
                n'est démoli — les neuf résidences du jeu font toutes 3×3. */}
            {Object.keys(result.workforce.demand).length > 0 && (
              <section className="section">
                <h4 tabIndex={0} data-aide="Chaque atelier veut les ouvriers d'un palier précis. Des maisons restent donc à un palier plus bas pour les loger."><UsersRound size={17} aria-hidden />Main-d'œuvre{manqueDeBras && <span className="bad">insuffisante</span>}</h4>
                <p>
                  {Object.entries(result.workforce.demand)
                    .map(([g, d]) => `${nomPalier(g)} : ${Math.round(d)} demandés, ${Math.round(result.workforce.offer[g] ?? 0)} logés`).join(". ")}.
                  {result.workforce.conversions.length > 0 && ` Maisons gardées à un palier plus bas pour ces ouvriers : ${
                    result.workforce.conversions.map((c) => `${c.houses} ${nomPalier(c.from)} en ${nomPalier(c.to)}`).join(", ")}.`}
                </p>
              </section>
            )}

            <section className="section">
              <h4 tabIndex={0} data-aide={`La Foi de l'île fait monter la dévotion à son dieu, donc ses bonus.${result.dieu?.prochainPalier ? ` Prochain bonus à ${result.dieu.prochainPalier.toLocaleString("fr")} de dévotion.` : ""}`}><Sparkles size={17} aria-hidden />{result.dieu ? result.dieu.nom : "Foi"}</h4>
              <p>
                {result.dieu
                  ? `Dévotion ${result.dieu.devotion.toLocaleString("fr")}${result.dieu.autel ? ", autel posé" : ""} : ${resumeEffets(result.dieu.productivitePct, result.dieu.ateliers.length, result.dieu.residence)}. Foi de l'île : ${result.foi.toLocaleString("fr")}.`
                  : `Foi de l'île : ${result.foi.toLocaleString("fr")}.`}
              </p>
            </section>

            {result.water && (
              <section className="section">
                <h4><Droplets size={17} aria-hidden />Eau</h4>
                <p>
                  {result.water.sources} source{result.water.sources > 1 ? "s" : ""}, {result.water.used} unités utilisées sur {result.water.capacity},{" "}
                  {result.water.consumers.filter((c) => c.connected).length} bâtiments raccordés sur {result.water.consumers.length}.
                </p>
              </section>
            )}

            {result.workshops.length > 0 && (
              <section className="section">
                <h4><Factory size={17} aria-hidden />Produit sur l'île, par minute</h4>
                <table className="table">
                  <thead><tr><th>Atelier</th><th>Bien</th><th className="n">Débit</th><th className="n" data-aide="Maisons que ces ateliers remplacent">Maisons</th></tr></thead>
                  <tbody>
                    {result.workshops.map((w, i) => (
                      <tr key={i}><td>{w.copies} {w.name}</td><td>{w.goodName}</td><td className="n">{w.perMin.toLocaleString("fr", { maximumFractionDigits: 2 })}</td><td className="n">−{w.razed.length}</td></tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {result.exploited.length > 0 && (
              <section className="section">
                <h4><Pickaxe size={17} aria-hidden />Emplacements exploités, par minute</h4>
                <Biens liste={result.exploited.map((e) => ({
                  nom: e.served ? e.name : `${e.name} (sans entrepôt)`, parMinute: e.perMin, detail: `${e.goodName}, emplacement ${e.slotType}${e.served ? "" : ", aucun entrepôt à portée"}`,
                }))} />
              </section>
            )}

            <section className="section">
              <h4><PackageOpen size={17} aria-hidden />À acheminer, par minute</h4>
              <Biens liste={result.importGoods.map((g) => ({ nom: g.name, parMinute: g.perMin }))} />
            </section>
            {result.gaps.length > 0 && <div className="warn">{result.gaps.map((g, i) => <div key={i}>{g}</div>)}</div>}
          </>
        )}
        </div>
        </div>
      </div>
    </div>
  );
}
