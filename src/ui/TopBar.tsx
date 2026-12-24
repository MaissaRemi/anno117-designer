import { useState } from "react";
import { ChevronsUpDown, Download, EllipsisVertical, FilePlus2, Image, MapPlus, Redo2, Undo2, Upload } from "lucide-react";
import { useStore } from "../state/store";
import { islandById, regionOfIsland, worldLabel } from "../data/islands";
import { exportJson, importJson } from "../persist/json";
import { exportPng } from "../persist/png";
import { findOrphanRefs } from "../model/serialize";
import { migrateV7toV8 } from "../persist/local";
import { renderFullCanvas } from "../render/exportImage";
import { IslandPicker } from "./IslandPicker";
import { IslandThumb } from "./components/IslandThumb";
import { Provinces } from "./components/Provinces";
import { nomIle } from "./nom-ile";
import { BUILD_ID } from "../buildStamp";

export function TopBar() {
  const catalog = useStore((s) => s.catalog);
  const layout = useStore((s) => s.layout);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const newLayout = useStore((s) => s.newLayout);
  const loadAll = useStore((s) => s.loadAll);
  const resizeGrid = useStore((s) => s.resizeGrid);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const editeur = useStore((s) => s.uiMode === "editor");
  const world = useStore((s) => s.world);
  const setWorld = useStore((s) => s.setWorld);
  const [menu, setMenu] = useState(false);
  const [islOpen, setIslOpen] = useState(false);

  const ile = layout.grid.islandId ? islandById(layout.grid.islandId) : undefined;
  const close = () => setMenu(false);

  const onImport = async () => {
    try {
      const raw = await importJson();
      const file = (raw.layout.grid.cellsPerTile ?? 1) === 2 ? raw : migrateV7toV8(raw);
      const issues = findOrphanRefs(file.catalog, file.layout);
      if (issues.orphanDefs.length || issues.orphanFieldOwners) {
        const preview = issues.orphanDefs.slice(0, 5).join(", ") + (issues.orphanDefs.length > 5 ? "…" : "");
        const ok = confirm(
          `Références manquantes dans la disposition importée :\n` +
            `• ${issues.orphanDefs.length} type(s) de bâtiment absent(s) du catalogue${preview ? ` (${preview})` : ""}\n` +
            (issues.orphanFieldOwners ? `• ${issues.orphanFieldOwners} champ(s) sans bâtiment propriétaire\n` : "") +
            `Ces éléments seront invisibles. Charger quand même ?`,
        );
        if (!ok) return;
      }
      loadAll(file.catalog, file.layout);
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const onPng = () => exportPng(renderFullCanvas(layout, catalog));

  return (
    <header className="topbar">
      {/* L'île courante est le sujet de l'écran : on la voit, et c'est là qu'on en change. */}
      <button type="button" className="ile-courante" onClick={() => setIslOpen(true)} data-aide="L'île sur laquelle tu travailles. Clique pour en changer.">
        {ile ? <IslandThumb island={ile} size={38} /> : <span className="vide"><MapPlus size={19} aria-hidden /></span>}
        <span>
          <b>{ile ? nomIle(ile.id) : "Choisir une île"}</b>
          <small>{ile ? `${worldLabel(regionOfIsland(ile.id))}, ${ile.size.w} × ${ile.size.h}` : "Grille libre"}</small>
        </span>
        <ChevronsUpDown size={16} aria-hidden />
      </button>

      <span className="spacer" />

      {editeur && (
        <>
          <button className="icon-btn" onClick={undo} disabled={!canUndo} data-aide="Annuler (Ctrl+Z)" aria-label="Annuler"><Undo2 size={19} /></button>
          <button className="icon-btn" onClick={redo} disabled={!canRedo} data-aide="Rétablir (Ctrl+Y)" aria-label="Rétablir"><Redo2 size={19} /></button>
          <span className="sep" />
        </>
      )}
      <Provinces value={world} onChange={setWorld} />

      <div className="menu">
        <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label="Menu fichier" aria-expanded={menu} data-aide="Fichier : nouvelle grille, importer, exporter"><EllipsisVertical size={19} /></button>
        {menu && (
          <>
            <div className="voile" onClick={close} />
            <div className="menu-pop">
              <button onClick={() => { close(); if (confirm("Nouvelle disposition vide ?")) newLayout(); }}><FilePlus2 size={17} />Nouvelle disposition</button>
              <button onClick={() => { close(); onImport(); }}><Upload size={17} />Importer (JSON)</button>
              <button onClick={() => { close(); exportJson(catalog, layout); }}><Download size={17} />Exporter (JSON)</button>
              <button onClick={() => { close(); onPng(); }}><Image size={17} />Exporter l'image (PNG)</button>
              <div className="sep-h" />
              <label>
                Grille
                <input type="number" aria-label="Largeur de la grille" min={10} max={400} value={layout.grid.w}
                  onChange={(e) => resizeGrid(clamp(e.target.value, layout.grid.w), layout.grid.h)} />
                ×
                <input type="number" aria-label="Hauteur de la grille" min={10} max={400} value={layout.grid.h}
                  onChange={(e) => resizeGrid(layout.grid.w, clamp(e.target.value, layout.grid.h))} />
              </label>
              <div className="sep-h" />
              {/* Empreinte du bundle CHARGÉ : dit si un onglet tourne encore sur un ancien code
                  après un rebuild. Cf. src/buildStamp.ts. */}
              <span className="tb-build"
                data-aide={`Bundle chargé : ${BUILD_ID}\nComparer à « ls dist/assets » après un build local.\nSi le nom diffère, recharge avec Ctrl+Shift+R.`}>
                Version {BUILD_ID}
              </span>
            </div>
          </>
        )}
      </div>

      {islOpen && <IslandPicker onClose={() => setIslOpen(false)} />}
    </header>
  );
}

function clamp(v: string, fallback: number): number {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(10, Math.min(400, n));
}
