import { DraftingCompass, Earth, Map as Carte, Puzzle } from "lucide-react";
import { useStore } from "../../state/store";

const ITEMS = [
  { id: "editor", label: "Éditeur", Icone: Carte },
  { id: "plan", label: "Planifier", Icone: DraftingCompass },
  { id: "monde", label: "Monde", Icone: Earth },
  { id: "formes", label: "Formes", Icone: Puzzle },
] as const;

/** Barre de navigation : les modes de l'application. */
export function NavRail() {
  const uiMode = useStore((s) => s.uiMode);
  const setUiMode = useStore((s) => s.setUiMode);
  return (
    <nav className="nav-rail" aria-label="Modes">
      <span className="nav-marque" title="Anno 117 Designer">CXVII</span>
      {ITEMS.map(({ id, label, Icone }) => (
        <button key={id} className={"nav-item" + (uiMode === id ? " active" : "")}
          aria-current={uiMode === id ? "page" : undefined} onClick={() => setUiMode(id)}>
          <Icone size={22} strokeWidth={1.7} aria-hidden />
          {label}
        </button>
      ))}
    </nav>
  );
}
