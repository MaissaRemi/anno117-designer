import { lazy, Suspense } from "react";
import { useStore } from "../state/store";
import { IslandPlanner } from "./IslandPlanner";
import { ReglagesPartieResume } from "./components/ReglagesPartieSelects";

// L'onglet Commande embarque la nomenclature, les îlots et les blueprints : chargé à la demande,
// il garde le paquet principal sous la limite du build (700 kB) au lieu de la porter à 784.
const CommandePlanner = lazy(() => import("./CommandePlanner").then((m) => ({ default: m.CommandePlanner })));
const ProductionPlanner = lazy(() => import("./ProductionPlanner").then((m) => ({ default: m.ProductionPlanner })));

const MODES = [
  { id: "commande", titre: "Ma commande", sous: "Tu donnes le nombre de maisons par palier et les bâtiments voulus. L'outil ajoute ce qu'il leur faut et dessine la ville." },
  { id: "remplir", titre: "Remplir l'île", sous: "Tu donnes un palier. L'outil loge le plus de monde possible sur toute l'île et propose plusieurs plans." },
  { id: "production", titre: "Île de production", sous: "Tu donnes des biens et leur débit. L'outil place ateliers, fermes, champs et logements des ouvriers." },
] as const;

/**
 * Écran Planifier : un seul point d'entrée pour planifier une île, avec trois façons de le faire
 * (commande à la main, remplissage automatique, île de production). Plusieurs îles : l'onglet
 * Monde.
 * Les planificateurs restent inchangés ; seul le commutateur du haut choisit lequel s'affiche.
 */
export function PlanifierView() {
  const planMode = useStore((s) => s.planMode);
  const setPlanMode = useStore((s) => s.setPlanMode);
  const setUiMode = useStore((s) => s.setUiMode);
  const reglages = useStore((s) => s.reglagesPartie);
  const setReglages = useStore((s) => s.setReglagesPartie);
  return (
    <div className="plan-view">
      <div className="plan-barre">
        <div className="onglets" role="tablist" aria-label="Façon de planifier">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={planMode === m.id} data-aide={m.sous}
              className={planMode === m.id ? "active" : ""} onClick={() => setPlanMode(m.id)}>{m.titre}</button>
          ))}
        </div>
        <ReglagesPartieResume flottant value={reglages} onChange={setReglages} />
      </div>
      {planMode === "commande" && (
        <Suspense fallback={<p className="muted" style={{ padding: 16 }}>Chargement…</p>}>
          <CommandePlanner />
        </Suspense>
      )}
      {planMode === "remplir" && <IslandPlanner onClose={() => setUiMode("editor")} />}
      {planMode === "production" && (
        <Suspense fallback={<p className="muted" style={{ padding: 16 }}>Chargement…</p>}>
          <ProductionPlanner />
        </Suspense>
      )}
    </div>
  );
}
