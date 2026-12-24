export interface Cadre { gauche: number; haut: number; droite: number; bas: number }

const ECART = 8;

/**
 * Coin haut gauche de l'infobulle. Dans une colonne (`colonne` : son bord droit), elle s'ouvre à côté pour ne pas
 * cacher les réglages suivants ; sinon dessous, ou dessus s'il n'y a pas la place. Toujours dans l'écran.
 */
export function placerInfobulle(ancre: Cadre, bulle: { l: number; h: number }, ecran: { l: number; h: number }, colonne?: number): { x: number; y: number } {
  const borner = (v: number, max: number) => Math.max(ECART, Math.min(v, max - ECART));
  if (colonne !== undefined && colonne + ECART + bulle.l <= ecran.l - ECART) {
    return { x: colonne + ECART, y: borner(ancre.haut, ecran.h - bulle.h) };
  }
  const dessous = ancre.bas + ECART;
  return {
    x: borner(ancre.gauche, ecran.l - bulle.l),
    y: dessous + bulle.h <= ecran.h - ECART ? dessous : borner(ancre.haut - ECART - bulle.h, ecran.h - bulle.h),
  };
}
