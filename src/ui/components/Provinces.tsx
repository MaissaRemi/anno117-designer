import { WORLDS, type WorldRegion } from "../../data/islands";
import { Segments } from "./Segments";

const OPTIONS = WORLDS.map((w) => ({ id: w.region, label: w.label }));

/** Latium ou Albion : ni les mêmes bâtiments, ni les mêmes paliers, ni les mêmes îles. */
export function Provinces({ value, onChange }: { value: WorldRegion; onChange: (w: WorldRegion) => void }) {
  return <Segments label="Province" options={OPTIONS} aide="La province choisit les bâtiments, les paliers et les îles proposés." value={value} onChange={onChange} />;
}
