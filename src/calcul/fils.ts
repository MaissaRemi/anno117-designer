/** Au-delà, les étapes qui ne se partagent pas dominent, et chaque fil charge les données du jeu. */
const FILS_MAX = 10;

/** Fils qu'un calcul lancé seul peut occuper : l'interface et le calcul principal gardent le leur. */
export const filsDisponibles = (): number => Math.max(1, Math.min(FILS_MAX, (navigator.hardwareConcurrency || 4) - 2));
