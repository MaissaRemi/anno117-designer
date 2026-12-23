// Modèle de données central de l'éditeur Anno 117.

import type { RoadType } from "../engine/roads";

export type Rotation = 0 | 45 | 90 | 135 | 180 | 225 | 270 | 315;

export type RadiusKind = "service" | "boost";

export interface RadiusSpec {
  kind: RadiusKind;
  range: number; // portée en cases
}

export interface FieldSpec {
  tiles: number; // nombre de cases de champ requises
  fieldType: string; // type de champ (ex: "ble", "houblon")
  /** Élevage : `tiles` vient de `n` enclos indivisibles de w × h, à `rayon` du bâtiment. */
  enclos?: { n: number; w: number; h: number; rayon?: number };
}

export interface ProductionGood {
  good: string;
  amount: number;
}

export interface ProductionSpec {
  cycleTime: number | null; // secondes par cycle
  outputs: ProductionGood[];
  inputs: ProductionGood[];
}

/** Définition catalogue : gabarit réutilisable d'un type de bâtiment. */
export interface BuildingDef {
  id: string;
  name: string;
  category: string; // production | public | residentiel | ornement | militaire | ...
  size: { w: number; h: number };
  rotatable: boolean;
  needsRoad: boolean;
  placement?: "land" | "water"; // "water" = se pose sur l'eau/la côte (défaut land)
  /**
   * Bâtiment côtier : la partie de l'emprise qui doit être DANS L'EAU (WaterBlocker du `.ifo`),
   * en cases depuis le coin de l'emprise non tournée ; le reste est à terre, côté quai. Peut
   * déborder de l'emprise : un chantier naval exige de l'eau au-delà de ses murs.
   */
  partieEau?: { x: number; y: number; w: number; h: number };
  /**
   * Bâtiment côtier : le QUAI (`QuayArea` du `.ifo`), qui doit être à terre, en rectangles
   * (le polygone n'est pas toujours un rectangle : celui du ramasseur de coques est en U) ; même
   * repère que `partieEau`. Le reste de l'emprise, ni quai ni eau, peut être à terre ou dans
   * l'eau : chez les marais salants et le ramasseur de coques, il est au large, derrière la partie
   * dans l'eau. Absent (données plus anciennes, merveilles) : tout ce qui n'est pas dans l'eau
   * est à terre. Extrait par `tools/extraire_quais.py`.
   */
  partieQuai?: { x: number; y: number; w: number; h: number }[];
  /** Se pose aussi entièrement sur l'eau, une fois la technologie acquise (`AllowWaterPlacement`). */
  surEau?: boolean;
  transporterRange?: number; // prod : distance-rue max vers un entrepôt (défaut 30)
  template?: string; // template du jeu (SlotFactoryBuilding7 = mines, Warehouse…)
  freeArea?: { radius: number; area: number }; // prod ∝ cases libres dans le rayon
  unique?: boolean; // BuildingUnique : contrainte d'unicité sur l'île (Colisée…)
  /**
   * TYPE d'unicité (`UniqueType`). Le quota porte sur le type, pas sur le bâtiment : les
   * seize autels de dieux — huit divinités × deux régions — partagent `Shrine` avec
   * `UniqueScope=Area`. Le total autorisé par île est donc commun à toutes les divinités,
   * et vaut le nombre de permis de sanctuaire détenus.
   */
  uniqueType?: string;
  /** Emplacement de terrain REQUIS (`Factory7/RawResourceType`). "mountain" et "river"
   *  correspondent aux slots extraits des îles ; "coastal"/"forest"/"meadow"/"marsh"
   *  décrivent un terrain, pas un slot ponctuel. Absent = pose libre. */
  slotType?: string;
  radius?: RadiusSpec;
  field?: FieldSpec;
  color: string; // couleur de rendu (#rrggbb)

  // --- champs issus de l'extraction des données du jeu (optionnels) ---
  guid?: number; // GUID Anno 117
  nameInternal?: string; // nom dev anglais
  region?: string; // Roman (Latium) | Celtic (Albion) | ...
  icon?: string; // chemin relatif vers l'icône (ex: icons/xxx.png)
  streetRange?: number; // portée le long des rues (rayons publics)
  production?: ProductionSpec;
  roadRoot?: boolean; // comptoir/entrepôt : racine du réseau de routes
  /** Unités d'eau, quand la recherche les change (`catalogueDePartie`). Absentes : celles du jeu. */
  eauConso?: number;
  eauFournie?: number;
}

/** Instance d'un bâtiment posé sur la grille. */
export interface PlacedBuilding {
  uid: string;
  defId: string;
  x: number; // coin haut-gauche
  y: number;
  rotation: Rotation;
  locked: boolean; // true => fixe, ignoré par l'optimiseur
}

export interface FieldTile {
  x: number;
  y: number;
  ownerUid: string; // uid du bâtiment propriétaire du champ
  fieldType: string;
}

/**
 * `fieldType` d'une case d'AIRE LIBRE : la terre qu'un bûcheron ou un rucher (`freeArea`) doit
 * garder nue autour de lui. Portée par le plan comme une case de champ, pour qu'elle se voie et
 * que rien ne s'y pose ; aucune ferme n'a ce type, elle n'entre donc dans aucun compte de champ.
 */
export const AIRE_LIBRE = "aire-libre";

export interface RoadTile {
  x: number;
  y: number;
  gen?: boolean; // true = route générée par l'optimiseur (remplaçable au re-calcul)
  /**
   * Case de route DIAGONALE : le losange centré sur le coin (x, y) de la grille (cf.
   * `engine/reseauRoutier.ts`). Grille des moteurs seulement ; l'éditeur n'en pose pas encore.
   */
  losange?: true;
}

/** Tuile de conduite d'aqueduc (réseau d'eau, distinct des routes). */
export interface AqueductTile {
  x: number;
  y: number;
  gen?: boolean; // true = générée par le planificateur (remplaçable au re-calcul)
}

/** Slot de ressource du terrain (montagne/rivière/marais) — extrait du jeu. */
export interface GridSlot {
  type: string; // "mountain" | "river" | "marsh"
  x: number;
  y: number;
  /** `ObjectId` du jeu (texte, 64 bits) : relie l'emplacement à une sauvegarde. */
  id?: string;
}

/** Grille de forme libre : masque des cases utilisables. */
export interface GridShape {
  w: number;
  h: number;
  usable: boolean[]; // longueur w*h, index = y*w + x — cases TERRE constructibles
  water?: boolean[]; // optionnel : cases EAU/mer (pour bâtiments côtiers). Îles surtout.
  rivers?: boolean[]; // optionnel : cases RIVIÈRE (argile, slots river)
  /** Optionnel : terre de l'île non constructible (montagnes, falaises), d'après le jeu. */
  relief?: boolean[];
  /** Optionnel : cases réservées à la route, sans bâtiment (façade d'un emplacement de montagne). */
  voies?: boolean[];
  slots?: GridSlot[]; // optionnel : slots de ressource (mines, argile, source d'aqueduc)
  /** Technologie de pose sur l'eau acquise : quais et routes des bâtiments `surEau` vont sur `water` (cf. engine/mer). */
  surEau?: boolean;
  islandId?: string; // optionnel : île d'origine (accès aux données terrain — hauteurs)
  cellsPerTile?: number; // ½-tuile (2) pour la grille vivante ; absent/1 = tuile (optimiseur). cf. geometry.ts
}

export interface Layout {
  grid: GridShape;
  buildings: PlacedBuilding[];
  fields: FieldTile[];
  roads: RoadTile[];
  aqueducts?: AqueductTile[]; // optionnel (compat persistance) : conduites d'eau
  /** Type des routes du plan : il allonge la portée des services (cf. engine/roads). Absent = terre. */
  roadType?: RoadType;
}

/** Catalogue persistant des définitions de bâtiments. */
export type Catalog = BuildingDef[];

export interface Cell {
  x: number;
  y: number;
}
