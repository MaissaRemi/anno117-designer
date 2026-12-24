import { DraftingCompass, Earth, Map as Carte, Puzzle } from "lucide-react";
import { useStore } from "../../state/store";

const ITEMS = [
  { id: "editor", label: "Éditeur", Icone: Carte, aide: "Dessine une île à la main, ou retouche un plan calculé : bâtiments, routes, champs, portées." },
  { id: "plan", label: "Planifier", Icone: DraftingCompass, aide: "Calcule le plan d'une seule île, puis place-le dans l'éditeur." },
  { id: "monde", label: "Monde", Icone: Earth, aide: "Planifie toute une partie : quelle île habiter, quoi produire où, ce qui manque et les routes maritimes." },
  { id: "formes", label: "Formes", Icone: Puzzle, aide: "Cherche la façon la plus compacte de ranger un groupe de maisons ou une chaîne de production. Sans île." },
] as const;

/** Barre de navigation : les modes de l'application. */
export function NavRail() {
  const uiMode = useStore((s) => s.uiMode);
  const setUiMode = useStore((s) => s.setUiMode);
  return (
    <nav className="nav-rail" aria-label="Modes">
      <span className="nav-marque">CXVII</span>
      {ITEMS.map(({ id, label, Icone, aide }) => (
        <button key={id} data-aide={aide} className={"nav-item" + (uiMode === id ? " active" : "")}
          aria-current={uiMode === id ? "page" : undefined} onClick={() => setUiMode(id)}>
          <Icone size={22} strokeWidth={1.7} aria-hidden />
          {label}
        </button>
      ))}
    </nav>
  );
}
