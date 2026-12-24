import { useMemo } from "react";
import { X } from "lucide-react";
import { useStore } from "../state/store";
import { Modal } from "./Modal";
import { IslandThumb } from "./components/IslandThumb";
import { Provinces } from "./components/Provinces";
import { ilesParTaille, nomIle } from "./nom-ile";

interface Props {
  onClose: () => void;
}

export function IslandPicker({ onClose }: Props) {
  const loadIsland = useStore((s) => s.loadIsland);
  const hasWork = useStore((s) => s.layout.buildings.length > 0 || s.layout.roads.length > 0);
  const courante = useStore((s) => s.layout.grid.islandId);
  const world = useStore((s) => s.world);
  const setWorld = useStore((s) => s.setWorld);
  // Les îles DLC sont romaines : elles suivent le Latium.
  const groupes = useMemo(() => ilesParTaille(world), [world]);

  // On ne demande confirmation que s'il y a QUELQUE CHOSE À PERDRE. Sur une grille vide,
  // une boîte de dialogue à chaque clic n'est qu'un obstacle — et une fenêtre native
  // refusée (navigateur qui les bloque) donnait l'impression que le bouton ne marchait pas.
  const choose = (id: string) => {
    if (hasWork && !confirm("Charger cette île ? La disposition actuelle sera remplacée.")) return;
    loadIsland(id);
    onClose();
  };

  return (
    <Modal className="islands" onClose={onClose}>
      <div className="modal-tete">
        <h3>Choisir une île</h3>
        <div>
          {/* La bascule vit aussi dans la barre du haut, mais cette fenêtre la recouvre : sans
              copie ici, on ne pouvait pas atteindre les îles d'Albion depuis le sélecteur. */}
          <Provinces value={world} onChange={setWorld} />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer" data-aide="Fermer"><X size={20} /></button>
        </div>
      </div>
      <div className="iles-defile">
        {groupes.map((g) => (
          <section key={g.id}>
            <h4>{g.label}</h4>
            <div className="island-grid">
              {g.iles.map((isl) => (
                <button key={isl.id} type="button" className={`island-card${isl.id === courante ? " choisie" : ""}`} onClick={() => choose(isl.id)}>
                  <IslandThumb island={isl} size={96} />
                  <span className="island-name">{nomIle(isl.id)}</span>
                  <span className="muted">{isl.size.w} × {isl.size.h}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Modal>
  );
}
