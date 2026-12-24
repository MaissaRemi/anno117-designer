import { useMemo } from "react";
import { X } from "lucide-react";
import type { BuildingDef } from "../../model/types";
import { batimentsVoulables, COPIES_MAX, type Voulu } from "../../economy/voulus";

interface Props {
  catalog: BuildingDef[];
  province: string;
  dieu?: string;
  voulus: Voulu[];
  onChange: (v: Voulu[]) => void;
}

/** Bâtiments que le joueur ajoute à la ville, en plus de ceux que le plan pose de lui-même. */
export function BatimentsVoulus({ catalog, province, dieu, voulus, onChange }: Props) {
  const choix = useMemo(() => batimentsVoulables(catalog, province, dieu), [catalog, province, dieu]);
  const modifier = (id: string, v: Voulu) => onChange(voulus.map((x) => (x.id === id ? v : x)));
  return (
    <div>
      <select aria-label="Ajouter un bâtiment voulu" value="" style={{ width: "100%" }}
        data-aide="Un bâtiment que le plan ne poserait pas de lui-même, comme un théâtre ou une caserne. Sa place est réservée là où il sert le plus de maisons."
        onChange={(e) => onChange([...voulus, { id: e.target.value, copies: 1 }])}>
        <option value="">Ajouter un bâtiment…</option>
        {choix.filter((d) => !voulus.some((v) => v.id === d.id)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      {voulus.map((v) => {
        const d = catalog.find((x) => x.id === v.id);
        return (
          <div className="ligne-commande" key={v.id} style={{ marginTop: 8 }}>
            <span className="nom" data-aide={d?.name}>{d?.name ?? v.id}</span>
            {!d?.unique && (
              <select aria-label={`Combien : ${d?.name ?? v.id}`} style={{ flex: "0 0 auto" }} value={v.copies ?? ""}
                onChange={(e) => modifier(v.id, e.target.value ? { id: v.id, copies: Number(e.target.value) } : { id: v.id })}>
                <option value="">pour toute la ville</option>
                {Array.from({ length: COPIES_MAX }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            )}
            <button type="button" className="icon-btn" data-aide="Retirer" aria-label={`Retirer ${d?.name ?? v.id}`} onClick={() => onChange(voulus.filter((x) => x.id !== v.id))}><X size={16} /></button>
          </div>
        );
      })}
    </div>
  );
}
