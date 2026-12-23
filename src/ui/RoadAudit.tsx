import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { useStore } from "../state/store";
import type { BuildingDef } from "../model/types";
import { BuildingIcon } from "./BuildingIcon";

interface Props {
  onClose: () => void;
}

/**
 * Audit des données : liste tous les bâtiments marqués SANS route
 * (`needsRoad === false`). Pour chacun, un bouton permet de corriger la donnée
 * (« non, celui-ci a besoin d'une route ») → `needsRoad = true`. Le bâtiment
 * disparaît alors de la liste. Sert à vérifier l'extraction `<StreetActivation/>`.
 */
export function RoadAudit({ onClose }: Props) {
  const catalog = useStore((s) => s.catalog);
  const updateDef = useStore((s) => s.updateDef);
  const [query, setQuery] = useState("");
  const [fixedCount, setFixedCount] = useState(0);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog
      .filter((d) => !d.needsRoad)
      .filter((d) => !q || d.name.toLowerCase().includes(q) || (d.category ?? "").toLowerCase().includes(q))
      .sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "") || a.name.localeCompare(b.name));
  }, [catalog, query]);

  const roadRootCount = list.filter((d) => d.roadRoot).length;

  const requireRoad = (def: BuildingDef) => {
    updateDef({ ...def, needsRoad: true });
    setFixedCount((c) => c + 1);
  };

  return (
    <div className="panel-body">
      <div className="panel-titre">
        <h3>Bâtiments sans route</h3>
        <button type="button" className="icon-btn" onClick={onClose} title="Fermer" aria-label="Fermer"><X size={18} /></button>
      </div>
      <p className="muted" style={{ marginBottom: 12 }}>
        D'après les fichiers du jeu, ces {list.length} bâtiments n'exigent pas de route
        {roadRootCount > 0 && `, dont ${roadRootCount} comptoirs et entrepôts, d'où partent les routes`}.
        Si l'un d'eux en demande une en jeu, corrige-le ici.
      </p>
      <span className="avec-icone">
        <Search size={16} aria-hidden />
        <input type="search" placeholder="Nom ou catégorie" aria-label="Filtrer" value={query} onChange={(e) => setQuery(e.target.value)} />
      </span>
      {fixedCount > 0 && <div className="info">{fixedCount} corrigé{fixedCount > 1 ? "s" : ""}. Exporte la disposition (JSON) pour garder la correction ailleurs.</div>}
      <div className="audit-list">
        {list.length === 0 && <p className="muted">Aucun bâtiment ne correspond.</p>}
        {list.map((d) => (
          <div key={d.id} className="audit-row">
            <BuildingIcon icon={d.icon} color={d.color} className="audit-icon" fallbackClassName="audit-swatch" />
            <div>
              {d.name}
              <span className="muted">{d.size.w} × {d.size.h}{d.roadRoot ? ", départ des routes" : ""}{d.placement === "water" ? ", côtier" : ""}</span>
            </div>
            <button type="button" className="btn-ghost" onClick={() => requireRoad(d)} title="Ce bâtiment a besoin d'une route">Corriger</button>
          </div>
        ))}
      </div>
    </div>
  );
}
