import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { footprintCells, footprintSize } from "../../engine/geometry";
import type { DefLookup } from "../../engine/rules";
import { economy, worldOf } from "../../economy/economy";
import { AIRE_LIBRE, type FieldTile, type GridShape, type PlacedBuilding, type RoadTile } from "../../model/types";
import { planningRange, type RoadType } from "../../engine/roads";

/**
 * Carte de prévisualisation d'un plan — colorée par PALIER ATTEINT, navigable, et capable
 * de montrer la portée réelle d'un service au survol.
 *
 * Trois raisons d'exister :
 *  1. le panneau de résultat annonçait « 77 % au palier cible » sans dire OÙ sont les 23 %
 *     restants — or une bordure non desservie ne se corrige pas comme un trou central ;
 *  2. sur une île de 640² il faut pouvoir zoomer pour juger d'un quartier ;
 *  3. la portée d'un service se mesure LE LONG DES RUES, pas à vol d'oiseau : c'est
 *     contre-intuitif, et seul un survol qui allume le réseau atteint le rend lisible.
 *
 * Rendu en trois couches hors-écran, à la résolution EXACTE de la grille (une case = un
 * pixel), étirées sans lissage. Une île 640² fait 410 000 cases : les dessiner en
 * `fillRect` bloquerait le thread UI. Le fond n'est recalculé que si le plan change ; le
 * surlignage, que si le bâtiment survolé change.
 */

export interface PlanPreviewProps {
  grid: GridShape;
  buildings: PlacedBuilding[];
  roads: RoadTile[];
  aqueducts?: { x: number; y: number }[];
  /** Champs des fermes, et aire libre des bûcherons et ruchers (plus sombre). */
  fields?: FieldTile[];
  lookup: DefLookup;
  /** Type des routes du plan : la portée affichée au survol en dépend (cf. engine/roads). */
  roadType?: RoadType;
  /** Côté MAXIMAL du rendu, en pixels CSS. La carte s'adapte sinon à la place disponible. */
  size?: number;
  /**
   * La grille est le repère DIAGONAL de l'île (`cadreDiagonal.ts`) : la carte est tournée de
   * 45° pour retrouver l'île à l'endroit. Le survol des portées est alors désactivé.
   */
  pivoter45?: boolean;
}

/** Couleur des maisons par rang dans leur province, du palier le plus haut au plus bas : des
 *  teintes franchement distinctes, deux jaunes voisins se confondaient. */
const COULEURS_PALIER = ["#edc84b", "#b38be0", "#3fb5a3", "#6c97d2", "#93a1b0"];
/** Maison → son palier et sa couleur, province par province. */
const PALIERS = new Map(["Roman", "Celtic"].flatMap((province) =>
  economy.tiers.filter((t) => t.residenceId && worldOf(t.region) === province)
    .sort((a, b) => b.capacityDefault - a.capacityDefault)
    .map((t, i) => [t.residenceId!, { nom: t.name, couleur: COULEURS_PALIER[Math.min(i, COULEURS_PALIER.length - 1)] }] as const)));
const COL_SEA: RGB = [17, 26, 36];
/** Facteur de luminosité du contour d'un bâtiment. */
const EDGE_SHADE = 0.55;
const shade = (c: RGB, k: number): RGB => [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)];
const COL_LAND: RGB = [62, 75, 87];
/** Montagne et falaise : de la terre, mais pas constructible (relief, d'après le jeu). */
const COL_ROCK: RGB = [39, 46, 54];
const COL_RIVER: RGB = [50, 106, 138];
/** Eau côtière constructible (ports, pêcheurs, salines). */
const COL_COAST: RGB = [27, 60, 86];
const COL_ROAD: RGB = [134, 146, 158];
const COL_AQUA: RGB = [64, 176, 208];
const COL_CHAMP: RGB = [104, 142, 62];
const COL_AIRE_LIBRE: RGB = [52, 74, 44];
const COL_SERVICE: RGB = [221, 99, 80];
const COL_ATELIER: RGB = [224, 122, 182];
const COL_ROOT: RGB = [255, 255, 255];
const COL_REACH: RGB = [88, 224, 120]; // rues à portée du service survolé
const COL_FOCUS: RGB = [255, 255, 255]; // le service survolé lui-même

type RGB = readonly [number, number, number];
const hexToRgb = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16),
];


/**
 * Côté du tampon de dessin, en pixels. Volontairement DÉCORRÉLÉ de la taille affichée :
 * le canvas est étiré par le CSS (`width: 100%` + `aspect-ratio`), ce qui le rend
 * naturellement responsive sans mesurer quoi que ce soit en JavaScript. Une première
 * version utilisait un `ResizeObserver` ; outre la complexité, ses rappels ne sont livrés
 * que pendant les étapes de rendu, donc jamais dans un onglet non composité — la carte
 * restait figée à sa taille initiale. Le CSS n'a pas ce défaut.
 */
const BUFFER = 1024;

type Vue = { z: number; ox: number; oy: number };
const VUE_ENTIERE: Vue = { z: 1, ox: 0, oy: 0 };

/** Catégories que la légende sait isoler ; une maison a pour catégorie sa résidence (`defId`). */
const NOMS: Record<string, { nom: string; couleur: RGB }> = {
  services: { nom: "Services", couleur: COL_SERVICE },
  ateliers: { nom: "Bâtiments de travail", couleur: COL_ATELIER },
  comptoir: { nom: "Comptoir et entrepôts", couleur: COL_ROOT },
  aqueduc: { nom: "Aqueduc", couleur: COL_AQUA },
  champs: { nom: "Champs", couleur: COL_CHAMP },
  aireLibre: { nom: "Aire libre", couleur: COL_AIRE_LIBRE },
};
const categorieDe = (defId: string, lookup: DefLookup): string =>
  PALIERS.has(defId) ? defId
    : lookup(defId)?.roadRoot ? "comptoir"
      : economy.buildingProd[defId]?.outputs.length ? "ateliers" : "services";
const categorieDuChamp = (f: FieldTile): string => (f.fieldType === AIRE_LIBRE ? "aireLibre" : "champs");

export function PlanPreview({ grid, buildings, roads, aqueducts, fields, lookup, roadType, size = 720, pivoter45 = false }: PlanPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hlRef = useRef<HTMLCanvasElement | null>(null);
  const [view, setView] = useState<Vue>(VUE_ENTIERE);
  const [hover, setHover] = useState<number>(-1); // index du bâtiment survolé
  /** Catégories isolées par le joueur ; aucune : tout est affiché. */
  const [isolees, setIsolees] = useState<string[]>([]);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const W = grid.w, H = grid.h;
  const cpt = grid.cellsPerTile ?? 1;
  // dimensions du TAMPON (pas de l'affichage) : l'île y est inscrite en entier
  const cw = W >= H ? BUFFER : Math.max(1, Math.round((BUFFER * W) / H));
  const ch = H >= W ? BUFFER : Math.max(1, Math.round((BUFFER * H) / W));
  /** px de tampon par case de grille */
  const unit = cw / W;

  /** Ce que CE plan contient, catégorie par catégorie : les paliers d'abord, du plus haut au plus bas. */
  const comptes = useMemo(() => {
    const n = new Map<string, number>();
    for (const b of buildings) { const c = categorieDe(b.defId, lookup); n.set(c, (n.get(c) ?? 0) + 1); }
    if (aqueducts?.length) n.set("aqueduc", 0);
    for (const f of fields ?? []) n.set(categorieDuChamp(f), 0);
    return new Map([...PALIERS.keys(), ...Object.keys(NOMS)].filter((c) => n.has(c)).map((c) => [c, n.get(c)!]));
  }, [buildings, aqueducts, fields, lookup]);
  // une catégorie absente du plan qu'on regarde ne doit pas laisser la carte vide
  const visible = useMemo(() => {
    const presentes = isolees.filter((c) => comptes.has(c));
    return (c: string) => !presentes.length || presentes.includes(c);
  }, [isolees, comptes]);

  /** Index case → indice de bâtiment, pour le pointage au survol. Une seule passe. */
  const hitMap = useMemo(() => {
    const m = new Int32Array(W * H).fill(-1);
    for (let i = 0; i < buildings.length; i++) {
      const def = lookup(buildings[i].defId);
      if (!def || !visible(categorieDe(def.id, lookup))) continue;
      for (const c of footprintCells(def, buildings[i].x, buildings[i].y, buildings[i].rotation, cpt)) {
        if (c.x >= 0 && c.y >= 0 && c.x < W && c.y < H) m[c.y * W + c.x] = i;
      }
    }
    return m;
  }, [buildings, lookup, W, H, cpt, visible]);

  const roadSet = useMemo(() => {
    const s = new Set<number>();
    for (const r of roads) if (r.x >= 0 && r.y >= 0 && r.x < W && r.y < H) s.add(r.y * W + r.x);
    return s;
  }, [roads, W, H]);

  // ---- couche de FOND : terrain, voirie, conduites, bâtiments ----
  const base = useMemo(() => {
    const img = new ImageData(W, H);
    const px = img.data;
    const put = (x: number, y: number, c: RGB) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = (y * W + x) * 4;
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
    };
    for (let i = 0; i < W * H; i++) {
      const c = grid.usable[i] ? COL_LAND
        : grid.rivers?.[i] ? COL_RIVER
          : grid.relief?.[i] ? COL_ROCK
            : grid.water?.[i] ? COL_COAST : COL_SEA;
      const o = i * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
    }
    // les champs d'abord : sans eux une île de production semblait à moitié vide
    for (const f of fields ?? []) if (visible(categorieDuChamp(f))) put(f.x, f.y, f.fieldType === AIRE_LIBRE ? COL_AIRE_LIBRE : COL_CHAMP);
    for (const r of roads) put(r.x, r.y, COL_ROAD);
    if (visible("aqueduc")) for (const a of aqueducts ?? []) put(a.x, a.y, COL_AQUA);
    for (const b of buildings) {
      const def = lookup(b.defId);
      const cat = categorieDe(b.defId, lookup);
      if (!def || !visible(cat)) continue;
      const col = NOMS[cat]?.couleur ?? hexToRgb(PALIERS.get(cat)!.couleur);
      const { w, h } = footprintSize(def, b.rotation, cpt);
      // CHAQUE BÂTIMENT SE DÉTACHE DE SES VOISINS. Sans contour, huit maisons d'un îlot se
      // fondaient en un seul bloc de couleur. On assombrit le bord droit et le bord bas : deux
      // voisins collés partagent ainsi un trait d'un pixel, et non deux.
      const bord = shade(col, EDGE_SHADE);
      const contour = w >= 3 && h >= 3;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        put(b.x + i, b.y + j, contour && (i === w - 1 || j === h - 1) ? bord : col);
      }
    }
    const off = document.createElement("canvas");
    off.width = W; off.height = H;
    off.getContext("2d")!.putImageData(img, 0, 0);
    return off;
  }, [grid, buildings, roads, aqueducts, fields, lookup, W, H, cpt, visible]);
  // un autre plan se regarde en entier ; isoler une catégorie garde le zoom
  useEffect(() => setView(VUE_ENTIERE), [grid, buildings]);

  // ---- couche de SURLIGNAGE : portée-rue du service survolé ----
  const hovered = hover >= 0 ? buildings[hover] : null;
  const hoveredDef = hovered ? lookup(hovered.defId) : null;
  const hoveredRange = hoveredDef ? planningRange(hoveredDef, roadType) : 0;
  useEffect(() => {
    if (!hovered || !hoveredDef || hoveredRange <= 0) { hlRef.current = null; return; }
    const img = new ImageData(W, H);
    const px = img.data;
    const put = (c: number, col: RGB) => {
      const i = c * 4;
      px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; px[i + 3] = 255;
    };
    // BFS le long des routes, même sémantique que `streetCoverage` de l'analyseur :
    // graines = routes adjacentes à l'emprise (distance 1), limite = portée × cellules/tuile
    const limit = hoveredRange * cpt;
    const cells = footprintCells(hoveredDef, hovered.x, hovered.y, hovered.rotation, cpt);
    const own = new Set(cells.map((c) => c.y * W + c.x));
    const dist = new Map<number, number>();
    let frontier: number[] = [];
    const seed = (c: number) => {
      if (own.has(c) || !roadSet.has(c) || dist.has(c)) return;
      dist.set(c, 1); frontier.push(c);
    };
    for (const c of cells) {
      if (c.x > 0) seed(c.y * W + c.x - 1);
      if (c.x < W - 1) seed(c.y * W + c.x + 1);
      if (c.y > 0) seed((c.y - 1) * W + c.x);
      if (c.y < H - 1) seed((c.y + 1) * W + c.x);
    }
    let d = 1;
    while (frontier.length && d < limit) {
      const next: number[] = [];
      for (const c of frontier) {
        const x = c % W, y = (c / W) | 0;
        for (const nb of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < H - 1 ? c + W : -1]) {
          if (nb < 0 || !roadSet.has(nb) || dist.has(nb)) continue;
          dist.set(nb, d + 1); next.push(nb);
        }
      }
      frontier = next; d++;
    }
    for (const c of dist.keys()) put(c, COL_REACH);
    for (const c of own) put(c, COL_FOCUS);
    const off = document.createElement("canvas");
    off.width = W; off.height = H;
    off.getContext("2d")!.putImageData(img, 0, 0);
    hlRef.current = off;
  }, [hovered, hoveredDef, hoveredRange, roadSet, W, H, cpt]);

  // ---- composition (tout en pixels de TAMPON) ----
  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.translate(view.ox, view.oy);
    ctx.scale(view.z, view.z);
    ctx.drawImage(base, 0, 0, cw, ch);
    if (hlRef.current) ctx.drawImage(hlRef.current, 0, 0, cw, ch);
  }, [cw, ch, view, base]);

  useEffect(paint, [paint, hover]);

  /** Coordonnées écran → pixels de tampon (le canvas est étiré par le CSS). */
  const toBuffer = (e: { clientX: number; clientY: number }, rect: DOMRect) => ({
    x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * cw,
    y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * ch,
  });

  // ---- interactions : molette = zoom au curseur, glisser = déplacement ----
  /** Zoom d'un facteur `f` : le point (mx, my) du tampon reste immobile, sans vide autour. */
  const zoomer = useCallback((f: number, mx: number, my: number) => setView((v) => {
    const z = Math.min(24, Math.max(1, v.z * f));
    if (z === v.z) return v;
    const k = z / v.z;
    return {
      z,
      ox: Math.min(0, Math.max(cw - cw * z, mx - (mx - v.ox) * k)),
      oy: Math.min(0, Math.max(ch - ch * z, my - (my - v.oy) * k)),
    };
  }), [cw, ch]);
  // La molette est câblée à la main en NON PASSIF : React attache `onWheel` en passif, donc
  // `preventDefault` y est ignoré et la page défilait au lieu de zoomer.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomer(e.deltaY < 0 ? 1.25 : 1 / 1.25,
        ((e.clientX - rect.left) / Math.max(1, rect.width)) * cw, ((e.clientY - rect.top) / Math.max(1, rect.height)) * ch);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [cw, ch, zoomer]);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, ox: view.ox, oy: view.oy };
  };
  const onUp = () => { dragRef.current = null; };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const d = dragRef.current;
    if (d) {
      // le déplacement écran est converti à l'échelle du tampon
      const k = cw / Math.max(1, rect.width);
      setView((v) => ({
        z: v.z,
        ox: Math.min(0, Math.max(cw - cw * v.z, d.ox + (e.clientX - d.x) * k)),
        oy: Math.min(0, Math.max(ch - ch * v.z, d.oy + (e.clientY - d.y) * k)),
      }));
      return;
    }
    // écran → tampon → case de grille
    const p = toBuffer(e, rect);
    const gx = Math.floor(((p.x - view.ox) / view.z) / unit);
    const gy = Math.floor(((p.y - view.oy) / view.z) / unit);
    const idx = !pivoter45 && gx >= 0 && gy >= 0 && gx < W && gy < H ? hitMap[gy * W + gx] : -1;
    setHover((h) => (h === idx ? h : idx));
  };

  return (
    <div className="plan-preview-box">
      <div className="plan-cadre">
        <canvas
          ref={canvasRef}
          className="plan-preview"
          role="img"
          aria-label="Carte du plan"
          // Le CSS étire le tampon. Les DEUX bornes (largeur max, hauteur d'écran) sont
          // repliées en une SEULE contrainte de largeur : appliquer un `max-height` en plus
          // d'un `aspect-ratio` laisse le navigateur écraser l'île.
          // Repère diagonal : +c va vers (1, 1) et +r vers (−1, 1) dans l'île, soit une rotation
          // de 45° et un facteur √2 ; les coins de la grille tournée sortent du cadre.
          style={{
            aspectRatio: `${cw} / ${ch}`, maxWidth: `min(${size}px, calc(66vh * ${(cw / ch).toFixed(4)}))`,
            ...(pivoter45 ? { transform: "rotate(45deg) scale(1.4142)" } : {}),
          }}
          onPointerDown={onDown}
          onPointerUp={onUp}
          onPointerMove={onMove}
          onPointerLeave={() => { dragRef.current = null; setHover(-1); }}
          onDoubleClick={() => setView(VUE_ENTIERE)}
        />
      </div>
      <div className="flottant plan-zoom">
        <button type="button" data-aide="Zoom arrière" aria-label="Zoom arrière" disabled={view.z <= 1} onClick={() => zoomer(1 / 1.6, cw / 2, ch / 2)}><Minus size={17} /></button>
        <button type="button" data-aide="Zoom avant" aria-label="Zoom avant" onClick={() => zoomer(1.6, cw / 2, ch / 2)}><Plus size={17} /></button>
        <button type="button" data-aide="Vue entière" aria-label="Vue entière" disabled={view.z <= 1} onClick={() => setView(VUE_ENTIERE)}><Maximize size={16} /></button>
      </div>
      <Legende comptes={comptes} isolees={isolees.filter((c) => comptes.has(c))} onChange={setIsolees} />
      <div className="plan-preview-hint">
        {hoveredDef
          ? <><b>{hoveredDef.name}</b>{hoveredRange > 0 && `, portée de ${hoveredRange} cases de route : les rues atteintes sont en vert`}</>
          : pivoter45 ? "Molette : zoom. Glisser : déplacer." : "Molette : zoom. Glisser : déplacer. Survole un service pour voir sa portée."}
      </div>
    </div>
  );
}

/** Légende de ce que CE plan contient, et filtre : un clic n'affiche que la catégorie, un autre en ajoute une. */
function Legende({ comptes, isolees, onChange }: { comptes: Map<string, number>; isolees: string[]; onChange: (c: string[]) => void }) {
  const maisons = [...comptes.keys()].filter((c) => PALIERS.has(c));
  const toutesLesMaisons = maisons.length > 0 && maisons.length === isolees.length && maisons.every((c) => isolees.includes(c));
  return (
    <div className="plan-legend" role="group" aria-label="Afficher seulement">
      <button type="button" aria-pressed={!isolees.length} onClick={() => onChange([])}>Tout</button>
      {maisons.length > 1 && (
        <button type="button" aria-pressed={toutesLesMaisons} onClick={() => onChange(toutesLesMaisons ? [] : maisons)}>Toutes les maisons</button>
      )}
      {[...comptes].map(([c, n]) => {
        const active = isolees.includes(c);
        return (
          <button key={c} type="button" aria-pressed={active} onClick={() => onChange(active ? isolees.filter((x) => x !== c) : [...isolees, c])}>
            <i style={{ background: PALIERS.get(c)?.couleur ?? `rgb(${NOMS[c].couleur.join(",")})` }} />
            {PALIERS.get(c)?.nom ?? NOMS[c].nom}{n > 0 && <b>{n.toLocaleString("fr")}</b>}
          </button>
        );
      })}
    </div>
  );
}
