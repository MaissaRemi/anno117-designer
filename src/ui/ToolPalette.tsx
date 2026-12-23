import { Diamond, Eraser, Grid2x2Plus, Grid2x2X, Move, MousePointer2, Radius, RotateCw, Route, Wheat, type LucideIcon } from "lucide-react";
import { useStore, type Tool } from "../state/store";

const GROUPS: { id: Tool; label: string; Icone: LucideIcon }[][] = [
  [
    { id: "select", label: "Sélection", Icone: MousePointer2 },
    { id: "move", label: "Déplacer", Icone: Move },
  ],
  [
    { id: "road", label: "Route", Icone: Route },
    { id: "field", label: "Champ (bâtiment sélectionné)", Icone: Wheat },
    { id: "erase", label: "Gomme (routes / champs)", Icone: Eraser },
  ],
  [
    { id: "draw-grid", label: "Dessiner la grille", Icone: Grid2x2Plus },
    { id: "erase-grid", label: "Masquer des cases", Icone: Grid2x2X },
  ],
];

/** Palette d'outils flottante (verticale) sur le canvas — remplace la barre horizontale. */
export function ToolPalette() {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const selectedUid = useStore((s) => s.selectedUid);
  const setFieldOwner = useStore((s) => s.setFieldOwner);
  const rotation = useStore((s) => s.rotation);
  const rotateCurrent = useStore((s) => s.rotateCurrent);
  const showRadius = useStore((s) => s.showRadius);
  const toggleRadius = useStore((s) => s.toggleRadius);
  const diagonalBuild = useStore((s) => s.diagonalBuild);
  const toggleDiagonalBuild = useStore((s) => s.toggleDiagonalBuild);

  const pick = (t: Tool) => {
    if (t === "field") setFieldOwner(selectedUid);
    setMode(t);
  };

  return (
    <div className="flottant tool-palette">
      {GROUPS.map((group, gi) => (
        <div key={gi} style={{ display: "contents" }}>
          {gi > 0 && <span className="tool-sep" />}
          {group.map((t) => (
            <button
              key={t.id}
              className={"tool" + (mode === t.id ? " active" : "")}
              title={t.label}
              aria-pressed={mode === t.id}
              aria-label={t.label}
              onClick={() => pick(t.id)}
              disabled={t.id === "field" && !selectedUid}
            >
              <t.Icone size={18} aria-hidden />
            </button>
          ))}
        </div>
      ))}
      <span className="tool-sep" />
      <button className={"tool" + (diagonalBuild ? " active" : "")} title="Construction à 45°" aria-label="45 degrés" onClick={toggleDiagonalBuild}><Diamond size={18} aria-hidden /></button>
      <button className="tool tool-rot" title={`Pivoter (R) — ${diagonalBuild ? 45 : 90}°`} aria-label="Pivoter" onClick={rotateCurrent}>
        <RotateCw size={17} aria-hidden /><span>{rotation}°</span>
      </button>
      <button className={"tool" + (showRadius ? " active" : "")} title="Cases à portée d'un service" aria-label="Portées" aria-pressed={showRadius} onClick={toggleRadius}><Radius size={18} aria-hidden /></button>
    </div>
  );
}
