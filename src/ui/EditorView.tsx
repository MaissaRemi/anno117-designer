import { RadioTower, Route } from "lucide-react";
import { useStore } from "../state/store";
import { Catalog } from "./Catalog";
import { GridCanvas } from "./GridCanvas";
import { SidePanel } from "./SidePanel";
import { ToolPalette } from "./ToolPalette";
import { CoveragePanel } from "./CoveragePanel";
import { RoadAudit } from "./RoadAudit";

/** Vue ÉDITEUR : catalogue, carte (outils et diagnostics flottants), et un panneau droit qui
 *  n'apparaît que s'il a quelque chose à dire : bâtiment sélectionné ou diagnostic. */
export function EditorView() {
  const diagnostic = useStore((s) => s.diagnostic);
  const setDiagnostic = useStore((s) => s.setDiagnostic);
  const selection = useStore((s) => s.layout.buildings.some((b) => b.uid === s.selectedUid));
  const toggle = (d: "coverage" | "audit") => setDiagnostic(diagnostic === d ? "none" : d);

  return (
    <div className="editor-root">
      <div className="main">
        <Catalog />

        <div className="canvas-host">
          <GridCanvas />
          <ToolPalette />
          <div className="flottant diag-bar">
            <button aria-pressed={diagnostic === "coverage"} className={diagnostic === "coverage" ? "active" : ""} onClick={() => toggle("coverage")}
              data-aide="Pour chaque service, la part des maisons atteintes, et celles qui sont hors de portée."><RadioTower size={17} aria-hidden />Couverture</button>
            <button aria-pressed={diagnostic === "audit"} className={diagnostic === "audit" ? "active" : ""} onClick={() => toggle("audit")}
              data-aide="La liste des bâtiments qui se passent de route, à corriger si le jeu en demande une."><Route size={17} aria-hidden />Routes</button>
          </div>
        </div>

        {(diagnostic !== "none" || selection) && (
          <aside className="panel right">
            {diagnostic === "none" && <div className="panel-body"><SidePanel /></div>}
            {diagnostic === "coverage" && <CoveragePanel onClose={() => setDiagnostic("none")} />}
            {diagnostic === "audit" && <RoadAudit onClose={() => setDiagnostic("none")} />}
          </aside>
        )}
      </div>
    </div>
  );
}
