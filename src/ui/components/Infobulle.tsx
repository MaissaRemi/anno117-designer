import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { placerInfobulle } from "./placer-infobulle";

const DELAI = 350;
/** Colonnes étroites : l'infobulle s'ouvre à côté d'elles. */
const COLONNES = ".nav-rail, .pane-config, .tool-palette, .panel:not(.right), .monde-liste";

/**
 * L'infobulle de l'application, montée une seule fois. Elle montre le texte `data-aide` de l'élément
 * survolé ou atteint au clavier : une explication s'ajoute par cet attribut, jamais par `title`.
 */
export function Infobulle() {
  const [ancre, setAncre] = useState<HTMLElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vise: HTMLElement | null = null, minuteur = 0, cacheeA = 0, visible = false;
    const viser = (cible: EventTarget | null, delai?: number) => {
      const el = cible instanceof Element ? cible.closest<HTMLElement>("[data-aide]") : null;
      if (el === vise) return;
      cacher();
      vise = el;
      // d'une option à la suivante, sans attendre de nouveau
      if (el) minuteur = window.setTimeout(() => { visible = true; setAncre(el); }, delai ?? (Date.now() - cacheeA < 300 ? 60 : DELAI));
    };
    /** Cache sans oublier l'élément visé : elle ne revient qu'après l'avoir quitté. */
    const cacher = () => {
      window.clearTimeout(minuteur);
      if (visible) cacheeA = Date.now();
      visible = false;
      setAncre(null);
    };
    const survol = (e: PointerEvent) => viser(e.target);
    const sortie = () => viser(null);
    const focus = (e: FocusEvent) => { if (e.target instanceof Element && e.target.matches(":focus-visible")) viser(e.target); };
    document.addEventListener("pointerover", survol);
    document.documentElement.addEventListener("pointerleave", sortie);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", sortie);
    document.addEventListener("pointerdown", cacher, true);
    document.addEventListener("keydown", cacher, true);
    document.addEventListener("scroll", cacher, true);
    return () => {
      window.clearTimeout(minuteur);
      document.removeEventListener("pointerover", survol);
      document.documentElement.removeEventListener("pointerleave", sortie);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", sortie);
      document.removeEventListener("pointerdown", cacher, true);
      document.removeEventListener("keydown", cacher, true);
      document.removeEventListener("scroll", cacher, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!ancre || !ref.current) { setPos(null); return; }
    const a = ancre.getBoundingClientRect(), b = ref.current.getBoundingClientRect();
    setPos(placerInfobulle({ gauche: a.left, haut: a.top, droite: a.right, bas: a.bottom }, { l: b.width, h: b.height },
      { l: window.innerWidth, h: window.innerHeight }, ancre.closest(COLONNES)?.getBoundingClientRect().right));
    // un lecteur d'écran lit l'explication avec le champ atteint
    const lu = ancre.contains(document.activeElement) ? document.activeElement! : ancre;
    lu.setAttribute("aria-describedby", "infobulle");
    return () => lu.removeAttribute("aria-describedby");
  }, [ancre]);

  const texte = ancre?.dataset.aide;
  if (!texte) return null;
  return (
    <div ref={ref} id="infobulle" role="tooltip" className="infobulle" style={{ left: pos?.x ?? 0, top: pos?.y ?? 0, visibility: pos ? "visible" : "hidden" }}>
      {texte}
    </div>
  );
}
