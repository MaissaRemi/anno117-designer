import { useMemo, useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useStore } from "../state/store";
import { CatalogEditor } from "./CatalogEditor";
import { BuildingIcon } from "./BuildingIcon";
import type { BuildingDef } from "../model/types";

const CATS: Record<string, string> = {
  production: "Production", public: "Services publics", residentiel: "Maisons", ornement: "Ornements", militaire: "Militaire",
};

export function Catalog() {
  const catalog = useStore((s) => s.catalog);
  const selectedDefId = useStore((s) => s.selectedDefId);
  const setSelectedDef = useStore((s) => s.setSelectedDef);
  const removeDef = useStore((s) => s.removeDef);
  const [editing, setEditing] = useState<BuildingDef | "new" | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("");

  // Le catalogue ne montre QUE le monde actif : un bâtiment celtique n'est pas
  // constructible en Latium, l'afficher n'apporte que de la confusion. Les bâtiments sans
  // région déclarée sont communs aux deux mondes et restent toujours visibles.
  const world = useStore((s) => s.world);

  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    return catalog.filter(
      (d) =>
        (!ql || d.name.toLowerCase().includes(ql) || (d.nameInternal ?? "").toLowerCase().includes(ql)) &&
        (!cat || d.category === cat) &&
        (!d.region || d.region === world),
    );
  }, [catalog, q, cat, world]);

  return (
    <aside className="panel">
      <div className="panel-tete">
        <div className="panel-titre">
          <h3 tabIndex={0} data-aide="Clique un bâtiment, puis la carte pour le poser. Seuls ceux de la province choisie en haut sont montrés.">Bâtiments</h3>
          <button type="button" className="btn-ghost" onClick={() => setEditing("new")} data-aide="Crée un bâtiment qui n'est pas dans la liste."><Plus size={16} aria-hidden />Nouveau</button>
        </div>
        <span className="avec-icone">
          <Search size={16} aria-hidden />
          <input type="search" placeholder="Rechercher" aria-label="Rechercher un bâtiment" value={q} onChange={(e) => setQ(e.target.value)} />
        </span>
        <select value={cat} aria-label="Catégorie" onChange={(e) => setCat(e.target.value)}>
          <option value="">Toutes les catégories</option>
          {Object.entries(CATS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>

      <div className="catalog-list">
        {filtered.length === 0 && <p className="muted">Aucun bâtiment ne correspond.</p>}
        {filtered.map((d) => (
          <div
            key={d.id}
            className={"catalog-item" + (d.id === selectedDefId ? " active" : "")}
            onClick={() => setSelectedDef(d.id)}
          >
            <BuildingIcon
              icon={d.icon}
              color={d.color}
              className="ci-icon"
              fallbackClassName="ci-swatch"
            />
            <span className="ci-name">
              {d.name}
              <small>
                {d.size.w} × {d.size.h}
                {d.field ? `, champ ${d.field.tiles}` : ""}
                {d.radius ? `, portée ${d.radius.range}` : ""}
              </small>
            </span>
            <span className="ci-actions">
              <button
                className="icon-btn"
                data-aide="Modifier"
                aria-label={`Modifier ${d.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditing(d);
                }}
              >
                <Pencil size={15} />
              </button>
              <button
                className="icon-btn danger"
                data-aide="Supprimer"
                aria-label={`Supprimer ${d.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`Supprimer « ${d.name} » du catalogue ?`)) removeDef(d.id);
                }}
              >
                <Trash2 size={15} />
              </button>
            </span>
          </div>
        ))}
      </div>

      {editing && (
        <CatalogEditor
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </aside>
  );
}
