import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { footprintCells, gridScale } from "../engine/geometry";
import { canPlace, computeRadiusCoverage, makeLookup, validateLayout } from "../engine/rules";
import type { PlacedBuilding } from "../model/types";
import { cadrer, CELL_MIN, drawScene, screenToGrid, type HoverPreview, type View } from "../render/draw";
import { useStore } from "../state/store";

export function GridCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const layout = useStore((s) => s.layout);
  const catalog = useStore((s) => s.catalog);
  const mode = useStore((s) => s.mode);
  const selectedDefId = useStore((s) => s.selectedDefId);
  const rotation = useStore((s) => s.rotation);
  const selectedUid = useStore((s) => s.selectedUid);
  const showRadius = useStore((s) => s.showRadius);
  const coverageHighlight = useStore((s) => s.coverageHighlight);

  const [view, setView] = useState<View>({ originX: 20, originY: 20, cell: 11 });
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  const dragging = useRef<null | "pan" | "paint" | "move">(null);
  const panStart = useRef<{ mx: number; my: number; ox: number; oy: number } | null>(null);
  const moveUid = useRef<string | null>(null);

  const lookup = useMemo(() => makeLookup(catalog), [catalog]);
  const issues = useMemo(() => validateLayout(layout, lookup), [layout, lookup]);
  const coverage = useMemo(() => computeRadiusCoverage(layout, lookup), [layout, lookup]);

  const buildingAt = useCallback(
    (gx: number, gy: number): PlacedBuilding | null => {
      const scale = gridScale(layout.grid);
      for (let i = layout.buildings.length - 1; i >= 0; i--) {
        const b = layout.buildings[i];
        const def = lookup(b.defId);
        if (!def) continue;
        if (footprintCells(def, b.x, b.y, b.rotation, scale).some((c) => c.x === gx && c.y === gy)) {
          return b;
        }
      }
      return null;
    },
    [layout.buildings, layout.grid, lookup],
  );

  // Aperçu de pose.
  const hover: HoverPreview | null = useMemo(() => {
    if (mode !== "place" || !selectedDefId || !hoverCell) return null;
    const def = lookup(selectedDefId);
    if (!def) return null;
    const valid = canPlace(layout, lookup, def, hoverCell.x, hoverCell.y, rotation);
    return { def, x: hoverCell.x, y: hoverCell.y, rot: rotation, valid };
  }, [mode, selectedDefId, hoverCell, rotation, layout, lookup]);

  const redraw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    drawScene(ctx, { layout, lookup, view, issues, coverage, showRadius, selectedUid, hover, coverageHighlight });
  }, [layout, lookup, view, issues, coverage, showRadius, selectedUid, hover, coverageHighlight]);
  const redessiner = useRef(redraw);
  redessiner.current = redraw;

  const vueEntiere = useCallback(() => {
    const wrap = wrapRef.current;
    if (wrap?.clientWidth) setView(cadrer(useStore.getState().layout.grid, wrap.clientWidth, wrap.clientHeight));
  }, []);

  // Redimensionnement du canvas selon le conteneur.
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ajuster = () => {
      canvas.width = wrap.clientWidth;
      canvas.height = wrap.clientHeight;
      redessiner.current();
    };
    ajuster();
    const ro = new ResizeObserver(ajuster);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Ouvrir l'éditeur ou charger une île montre l'île entière : sinon la vue restait sur un coin
  // de mer, et un plan qu'on venait de placer semblait absent.
  const { w, h, islandId } = layout.grid;
  useEffect(vueEntiere, [vueEntiere, w, h, islandId]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  const eventCell = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return screenToGrid(view, e.clientX - rect.left, e.clientY - rect.top);
  };

  const applyPaint = (gx: number, gy: number) => {
    const s = useStore.getState();
    switch (mode) {
      case "draw-grid":
        s.setUsable(gx, gy, true);
        break;
      case "erase-grid":
        s.setUsable(gx, gy, false);
        break;
      case "road":
        s.paintRoad(gx, gy);
        break;
      case "field":
        s.paintField(gx, gy);
        break;
      case "erase":
        s.eraseRoad(gx, gy);
        s.eraseFieldAt(gx, gy);
        break;
    }
  };

  const saisirVue = (e: React.PointerEvent) => {
    dragging.current = "pan";
    panStart.current = { mx: e.clientX, my: e.clientY, ox: view.originX, oy: view.originY };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    canvasRef.current?.setPointerCapture(e.pointerId);
    const { x: gx, y: gy } = eventCell(e);
    const s = useStore.getState();

    // Pan : bouton du milieu ou clic droit.
    if (e.button === 1 || e.button === 2) {
      saisirVue(e);
      return;
    }
    if (e.button !== 0) return;

    if (mode === "place") {
      s.addBuildingAt(gx, gy);
      return;
    }
    if (mode === "select" || mode === "move") {
      const b = buildingAt(gx, gy);
      s.setSelectedUid(b?.uid ?? null);
      if (mode === "move" && b && !b.locked) {
        dragging.current = "move";
        moveUid.current = b.uid;
      }
      if (!b) saisirVue(e); // glisser le fond déplace la carte
      return;
    }
    // outils de peinture
    dragging.current = "paint";
    applyPaint(gx, gy);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const cell = eventCell(e);
    setHoverCell(cell);

    if (dragging.current === "pan" && panStart.current) {
      const p = panStart.current;
      setView((v) => ({ ...v, originX: p.ox + (e.clientX - p.mx), originY: p.oy + (e.clientY - p.my) }));
      return;
    }
    if (dragging.current === "paint") {
      applyPaint(cell.x, cell.y);
      return;
    }
    if (dragging.current === "move" && moveUid.current) {
      useStore.getState().moveBuilding(moveUid.current, cell.x, cell.y);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    canvasRef.current?.releasePointerCapture(e.pointerId);
    dragging.current = null;
    panStart.current = null;
    moveUid.current = null;
  };

  /** Zoom d'un facteur `k` : le point (mx, my) du canvas reste immobile. */
  const zoomer = (k: number, mx: number, my: number) =>
    setView((v) => {
      const cell = Math.max(CELL_MIN, Math.min(80, v.cell * k));
      const r = cell / v.cell;
      return { cell, originX: mx - (mx - v.originX) * r, originY: my - (my - v.originY) * r };
    });
  const zoomerAuCentre = (k: number) => zoomer(k, canvasRef.current!.width / 2, canvasRef.current!.height / 2);
  const onWheel = (e: React.WheelEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    zoomer(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - rect.left, e.clientY - rect.top);
  };

  return (
    <div ref={wrapRef} className="canvas-wrap">
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setHoverCell(null)}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div className="canvas-hint">
        {hoverCell ? `${hoverCell.x}, ${hoverCell.y}` : "Molette : zoom. Glisser le fond : déplacer."}
      </div>
      <div className="flottant vue-bar">
        <button type="button" data-aide="Zoom arrière" aria-label="Zoom arrière" onClick={() => zoomerAuCentre(1 / 1.4)}><Minus size={17} /></button>
        <button type="button" data-aide="Zoom avant" aria-label="Zoom avant" onClick={() => zoomerAuCentre(1.4)}><Plus size={17} /></button>
        <button type="button" data-aide="Vue entière" aria-label="Vue entière" onClick={vueEntiere}><Maximize size={16} /></button>
      </div>
    </div>
  );
}
