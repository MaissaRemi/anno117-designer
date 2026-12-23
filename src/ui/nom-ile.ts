import { islandById, islands, regionOfIsland, type Island } from "../data/islands";

/** Tailles d'île du jeu, de la plus petite à la plus grande ; l'identifiant de l'île les porte. */
export const TAILLES = [
  { id: "small", label: "Petites" }, { id: "medium", label: "Moyennes" },
  { id: "large", label: "Grandes" }, { id: "extralarge", label: "Très grandes" },
  { id: "continental", label: "Continentales" },
] as const;
export const tailleDe = (id: string) => TAILLES.find((t) => id.includes(`_${t.id}`))?.id ?? "autre";

/** « Moyenne 01 », « Continentale 01 (DLC) » : sans la province, que l'écran affiche déjà. */
export function nomIle(id: string): string {
  const nom = (islandById(id)?.name ?? id).replace(/ \((Roman|Celtic)\)$/, "");
  // les données gardent l'identifiant brut pour la seule île continentale
  return nom.replace(/^\S*_island_continental_(\d+)/, "Continentale $1");
}

/** Îles d'une province, rangées par taille puis par nom ; celles du DLC après les autres. */
export function ilesParTaille(province: string): { id: string; label: string; iles: Island[] }[] {
  const rang = (i: Island) => (nomIle(i.id).endsWith("(DLC)") ? 1 : 0);
  return TAILLES.map((t) => ({
    id: t.id, label: t.label,
    iles: islands.filter((i) => regionOfIsland(i.id) === province && tailleDe(i.id) === t.id)
      .sort((a, b) => rang(a) - rang(b) || nomIle(a.id).localeCompare(nomIle(b.id), "fr")),
  })).filter((g) => g.iles.length);
}
