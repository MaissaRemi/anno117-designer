import { footprintCells, footprintSize, gridScale, isDiagonal, parseCellKey } from "../engine/geometry";
import type { BuildingIssues, DefLookup } from "../engine/rules";
import { AIRE_LIBRE, type BuildingDef, type Layout, type Rotation } from "../model/types";

export interface View {
  originX: number; // décalage écran en px
  originY: number;
  cell: number; // taille d'une case en px
}

export interface HoverPreview {
  def: BuildingDef;
  x: number;
  y: number;
  rot: Rotation;
  valid: boolean;
}

export interface DrawOpts {
  layout: Layout;
  lookup: DefLookup;
  view: View;
  issues: Map<string, BuildingIssues>;
  coverage: Map<string, Set<string>>;
  showRadius: boolean;
  selectedUid: string | null;
  hover: HoverPreview | null;
  coverageHighlight?: string[] | null; // cellKeys "x,y" à surligner (maisons non couvertes)
}

export const gridToScreen = (v: View, x: number, y: number): [number, number] => [
  v.originX + x * v.cell,
  v.originY + y * v.cell,
];

/**
 * Fenêtre de cellules visibles (culling) : la grille ½-tuile a 4× plus de cellules, et
 * une couverture/réseau dense peut représenter des millions de fillRect → on borne tout
 * dessin par-cellule à la fenêtre canvas. `inView(x,y)` teste l'appartenance.
 */
function visibleRange(ctx: CanvasRenderingContext2D, v: View, gw: number, gh: number) {
  const { width, height } = ctx.canvas;
  return {
    cx0: Math.max(0, Math.floor((0 - v.originX) / v.cell)),
    cx1: Math.min(gw, Math.ceil((width - v.originX) / v.cell) + 1),
    cy0: Math.max(0, Math.floor((0 - v.originY) / v.cell)),
    cy1: Math.min(gh, Math.ceil((height - v.originY) / v.cell) + 1),
  };
}

export function screenToGrid(v: View, px: number, py: number): { x: number; y: number } {
  return {
    x: Math.floor((px - v.originX) / v.cell),
    y: Math.floor((py - v.originY) / v.cell),
  };
}

/** Vue qui montre toute l'île : on cadre la terre, pas la mer qui l'entoure. */
export function cadrer(grid: Layout["grid"], width: number, height: number, marge = 36): View {
  let x0 = grid.w, y0 = grid.h, x1 = -1, y1 = -1;
  for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) {
    const i = y * grid.w + x;
    if (!grid.usable[i] && !grid.relief?.[i]) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = grid.w - 1; y1 = grid.h - 1; }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const cell = Math.max(CELL_MIN, Math.min(24, (width - 2 * marge) / w, (height - 2 * marge) / h));
  return { cell, originX: (width - w * cell) / 2 - x0 * cell, originY: (height - h * cell) / 2 - y0 * cell };
}

/** Zoom le plus lointain : la carte continentale (1536 cases) y tient dans une fenêtre étroite. */
export const CELL_MIN = 0.4;

/** Marge intérieure d'une case dessinée : aucune quand la case ne fait que quelques pixels. */
const creux = (v: View): number => (v.cell >= 5 ? 1 : 0);

/**
 * CALQUE : une image d'un pixel par case, peinte une fois puis étirée. Vue entière, une île fait
 * 400 000 cases ou plus : les remplir une à une à chaque image figeait l'éditeur.
 */
const calques = new WeakMap<object, HTMLCanvasElement>();
function calque(cle: object, w: number, h: number, peindre: (px: Uint32Array) => void): HTMLCanvasElement {
  let c = calques.get(cle);
  if (!c) {
    c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const img = new ImageData(w, h);
    peindre(new Uint32Array(img.data.buffer));
    c.getContext("2d")!.putImageData(img, 0, 0);
    calques.set(cle, c);
  }
  return c;
}
function etirer(ctx: CanvasRenderingContext2D, v: View, c: HTMLCanvasElement): void {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(c, v.originX, v.originY, c.width * v.cell, c.height * v.cell);
}
/** Couleur d'un pixel de calque, dans l'ordre mémoire de `ImageData` (petit-boutiste). */
const pixel = (r: number, g: number, b: number, a = 255): number => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
const MER = pixel(0x11, 0x1a, 0x24), COTE = pixel(0x1b, 0x3c, 0x56), RIVIERE = pixel(0x32, 0x6a, 0x8a);
const TERRE = pixel(0x47, 0x55, 0x62), RELIEF = pixel(0x2a, 0x31, 0x39);
const COUVERT = pixel(143, 202, 92, 46);

export function drawScene(ctx: CanvasRenderingContext2D, o: DrawOpts): void {
  const { layout, view, lookup } = o;
  const scale = gridScale(layout.grid);
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#111a24"; // la mer se prolonge hors de la grille
  ctx.fillRect(0, 0, width, height);

  drawGrid(ctx, o);
  if (o.showRadius) drawCoverage(ctx, o);
  drawRoads(ctx, o);
  drawFields(ctx, o);

  for (const b of layout.buildings) {
    const def = lookup(b.defId);
    if (!def) continue;
    drawBuilding(ctx, view, def, b.x, b.y, b.rotation, scale, {
      selected: b.uid === o.selectedUid,
      locked: b.locked,
      issue: o.issues.get(b.uid),
      name: def.name,
    });
  }

  if (o.coverageHighlight?.length) drawCoverageHighlight(ctx, o);
  if (o.hover) drawHover(ctx, o);
}

/** Surligne en rouge les cases de résidence non couvertes par un service. */
function drawCoverageHighlight(ctx: CanvasRenderingContext2D, o: DrawOpts): void {
  const v = o.view;
  const { cx0, cx1, cy0, cy1 } = visibleRange(ctx, v, o.layout.grid.w, o.layout.grid.h);
  ctx.fillStyle = "rgba(255, 80, 80, 0.45)";
  ctx.strokeStyle = "rgba(255, 80, 80, 0.9)";
  ctx.lineWidth = 1;
  for (const key of o.coverageHighlight!) {
    const { x, y } = parseCellKey(key);
    if (x < cx0 || x >= cx1 || y < cy0 || y >= cy1) continue;
    const [sx, sy] = gridToScreen(v, x, y);
    ctx.fillRect(sx, sy, v.cell, v.cell);
    ctx.strokeRect(sx + 0.5, sy + 0.5, v.cell - 1, v.cell - 1);
  }
}

function drawGrid(ctx: CanvasRenderingContext2D, o: DrawOpts): void {
  const { grid } = o.layout;
  const v = o.view;
  const { cx0, cx1, cy0, cy1 } = visibleRange(ctx, v, grid.w, grid.h);
  // rivière (argile, ponts), terre constructible, relief (montagne, falaise), eau côtière
  // constructible, mer ouverte
  etirer(ctx, v, calque(grid, grid.w, grid.h, (px) => {
    for (let i = 0; i < px.length; i++) {
      px[i] = grid.rivers?.[i] ? RIVIERE : grid.usable[i] ? TERRE : grid.relief?.[i] ? RELIEF : grid.water?.[i] ? COTE : MER;
    }
  }));
  // slots de ressource (mines / argile / marais / source d'aqueduc) : marqueurs
  if (grid.slots) {
    for (const s of grid.slots) {
      if (s.x < cx0 || s.x >= cx1 || s.y < cy0 || s.y >= cy1) continue; // hors viewport
      const [sx, sy] = gridToScreen(v, s.x, s.y);
      const cx = sx + v.cell / 2, cy = sy + v.cell / 2;
      const r = Math.max(4, v.cell * 1.2);
      ctx.beginPath();
      if (s.type === "mountain") {
        ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy + r); ctx.lineTo(cx - r, cy + r); ctx.closePath();
        ctx.fillStyle = "rgba(170,150,120,0.85)";
      } else if (s.type === "river") {
        ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(90,170,220,0.85)";
      } else { // marsh / autre
        ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(110,160,110,0.85)";
      }
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  // lignes de grille (visibles seulement ; sautées si cellules trop petites = bruit/overdraw)
  if (v.cell >= 6) {
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const [, gy0] = gridToScreen(v, 0, cy0);
    const [, gy1] = gridToScreen(v, 0, cy1);
    const [gx0] = gridToScreen(v, cx0, 0);
    const [gx1] = gridToScreen(v, cx1, 0);
    for (let x = cx0; x <= cx1; x++) {
      const [sx] = gridToScreen(v, x, 0);
      ctx.moveTo(sx + 0.5, gy0);
      ctx.lineTo(sx + 0.5, gy1);
    }
    for (let y = cy0; y <= cy1; y++) {
      const [, sy] = gridToScreen(v, 0, y);
      ctx.moveTo(gx0, sy + 0.5);
      ctx.lineTo(gx1, sy + 0.5);
    }
    ctx.stroke();
  }
}

/** Cases à portée d'au moins un service, d'une teinte égale : les portées qui se recouvrent ne s'ajoutent pas. */
function drawCoverage(ctx: CanvasRenderingContext2D, o: DrawOpts): void {
  const { w, h } = o.layout.grid;
  etirer(ctx, o.view, calque(o.coverage, w, h, (px) => {
    for (const set of o.coverage.values()) {
      for (const key of set) {
        const { x, y } = parseCellKey(key);
        if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = COUVERT;
      }
    }
  }));
}

function drawRoads(ctx: CanvasRenderingContext2D, o: DrawOpts): void {
  const v = o.view;
  const { cx0, cx1, cy0, cy1 } = visibleRange(ctx, v, o.layout.grid.w, o.layout.grid.h);
  const m = creux(v);
  ctx.fillStyle = "#76838f";
  for (const r of o.layout.roads) {
    if (r.x < cx0 || r.x >= cx1 || r.y < cy0 || r.y >= cy1) continue;
    const [sx, sy] = gridToScreen(v, r.x, r.y);
    ctx.fillRect(sx + m, sy + m, v.cell - 2 * m, v.cell - 2 * m);
  }
  // conduites d'aqueduc : par-dessus les routes (aqueduc surélevé), teinte eau
  for (const a of o.layout.aqueducts ?? []) {
    if (a.x < cx0 || a.x >= cx1 || a.y < cy0 || a.y >= cy1) continue;
    const [sx, sy] = gridToScreen(v, a.x, a.y);
    ctx.fillStyle = "rgba(77,208,225,0.8)";
    ctx.fillRect(sx + m, sy + m, v.cell - 2 * m, v.cell - 2 * m);
    if (!m) continue;
    ctx.strokeStyle = "rgba(38,166,184,0.9)";
    ctx.strokeRect(sx + 1.5, sy + 1.5, v.cell - 3, v.cell - 3);
  }
}

function drawFields(ctx: CanvasRenderingContext2D, o: DrawOpts): void {
  const v = o.view;
  const { cx0, cx1, cy0, cy1 } = visibleRange(ctx, v, o.layout.grid.w, o.layout.grid.h);
  const m = creux(v);
  for (const f of o.layout.fields) {
    if (f.x < cx0 || f.x >= cx1 || f.y < cy0 || f.y >= cy1) continue;
    const [sx, sy] = gridToScreen(v, f.x, f.y);
    // l'aire libre d'un bûcheron ou d'un rucher : plus pâle qu'un champ, c'est de la terre nue
    const nue = f.fieldType === AIRE_LIBRE;
    ctx.fillStyle = nue ? "rgba(150,200,90,0.22)" : "rgba(150,200,90,0.55)";
    ctx.fillRect(sx + m, sy + m, v.cell - 2 * m, v.cell - 2 * m);
    if (!m) continue;
    ctx.strokeStyle = nue ? "rgba(120,170,70,0.4)" : "rgba(120,170,70,0.9)";
    ctx.strokeRect(sx + 1.5, sy + 1.5, v.cell - 3, v.cell - 3);
  }
}

interface BuildingStyle {
  selected: boolean;
  locked: boolean;
  issue?: BuildingIssues;
  name: string;
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  v: View,
  def: BuildingDef,
  x: number,
  y: number,
  rot: Rotation,
  scale: number,
  style: BuildingStyle,
): void {
  const { w, h } = footprintSize(def, rot, scale);
  const [sx, sy] = gridToScreen(v, x, y);
  const pw = w * v.cell;
  const ph = h * v.cell;

  // remplissage : diamant réel (cellules) en 45°, sinon rectangle bbox
  const m = creux(v);
  ctx.fillStyle = def.color;
  if (isDiagonal(rot)) {
    for (const c of footprintCells(def, x, y, rot, scale)) {
      const [cx, cy] = gridToScreen(v, c.x, c.y);
      ctx.fillRect(cx, cy, v.cell + 0.5, v.cell + 0.5);
    }
  } else {
    ctx.fillRect(sx + m, sy + m, pw - 2 * m, ph - 2 * m);
  }

  // bordure commune : bbox carrée (rouge si problème, blanc si sélection, sinon sombre)
  const hasIssue = style.issue && !style.issue.ok;
  // vue de loin, un trait de deux pixels mangeait la maison : il suit l'échelle
  ctx.lineWidth = style.selected ? 3 : hasIssue ? 2 : Math.min(2, v.cell * 0.35);
  ctx.strokeStyle = hasIssue ? "#ff6f63" : style.selected ? "#ffffff" : "rgba(0,0,0,0.5)";
  ctx.strokeRect(sx + 1.5 * m, sy + 1.5 * m, pw - 3 * m, ph - 3 * m);

  // cadenas si verrouillé
  if (style.locked) {
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.font = `${Math.min(v.cell, 16)}px sans-serif`;
    ctx.fillText("🔒", sx + 3, sy + Math.min(v.cell, 16));
  }

  // nom si la place le permet (axis seulement — le diamant n'a pas de bande nette)
  if (!isDiagonal(rot) && pw > 34 && v.cell >= 8) {
    ctx.fillStyle = "#10151b";
    ctx.font = '600 12px "Barlow Semi Condensed", sans-serif';
    ctx.textBaseline = "middle";
    const lettres = Math.floor((pw - 10) / 5.8);
    const label = style.name.length > lettres ? style.name.slice(0, lettres - 1) + "…" : style.name;
    ctx.fillText(label, sx + 5, sy + ph / 2);
  }
}

function drawHover(ctx: CanvasRenderingContext2D, o: DrawOpts): void {
  const h = o.hover!;
  const v = o.view;
  const cells = footprintCells(h.def, h.x, h.y, h.rot, gridScale(o.layout.grid));
  ctx.fillStyle = h.valid ? "rgba(124,179,66,0.4)" : "rgba(229,57,53,0.4)";
  for (const c of cells) {
    const [sx, sy] = gridToScreen(v, c.x, c.y);
    ctx.fillRect(sx, sy, v.cell, v.cell);
  }
}
