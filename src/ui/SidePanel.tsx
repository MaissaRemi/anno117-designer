import { CircleCheck, Lock, LockOpen, RotateCw, Trash2, TriangleAlert, Wheat, X } from "lucide-react";
import { goodName } from "../economy/economy";
import { worldLabel } from "../data/islands";
import { makeLookup, validateFields, validateLayout } from "../engine/rules";
import { useStore } from "../state/store";
import { BuildingIcon } from "./BuildingIcon";

export function SidePanel() {
  const layout = useStore((s) => s.layout);
  const catalog = useStore((s) => s.catalog);
  const selectedUid = useStore((s) => s.selectedUid);
  const removeBuilding = useStore((s) => s.removeBuilding);
  const rotateBuilding = useStore((s) => s.rotateBuilding);
  const toggleLock = useStore((s) => s.toggleLock);
  const setMode = useStore((s) => s.setMode);
  const setFieldOwner = useStore((s) => s.setFieldOwner);
  const setSelectedUid = useStore((s) => s.setSelectedUid);

  const b = layout.buildings.find((x) => x.uid === selectedUid);
  if (!b) return null;
  const lookup = makeLookup(catalog);
  const def = lookup(b.defId);
  if (!def) return <p className="warn">Ce bâtiment n'est plus dans le catalogue.</p>;

  const issues = validateLayout(layout, lookup).get(b.uid);
  const field = def.field ? validateFields(layout, lookup, b) : null;

  const paintField = () => {
    setFieldOwner(b.uid);
    setMode("field");
  };

  const { inputs = [], outputs = [], cycleTime } = def.production ?? {};

  return (
    <>
      <div className="sp-head">
        <BuildingIcon icon={def.icon} color={def.color} className="sp-icon" fallbackClassName="sp-swatch" />
        <h3>{def.name}</h3>
        <span className="spacer" />
        <button type="button" className="icon-btn" data-aide="Désélectionner" aria-label="Désélectionner" onClick={() => setSelectedUid(null)}><X size={18} /></button>
      </div>
      <dl className="fiche">
        <dt>Emprise</dt><dd>{def.size.w} × {def.size.h}</dd>
        <dt>Position</dt><dd>{b.x}, {b.y}{b.rotation ? `, tourné de ${b.rotation}°` : ""}</dd>
        {def.region && <><dt>Province</dt><dd>{worldLabel(def.region)}</dd></>}
        {inputs.length > 0 && <><dt>Consomme</dt><dd>{inputs.map((i) => goodName(i.good)).join(", ")}</dd></>}
        {outputs.length > 0 && <><dt>Produit</dt><dd>{outputs.map((o) => goodName(o.good)).join(", ")}{cycleTime ? `, en ${cycleTime} s` : ""}</dd></>}
      </dl>

      {issues && !issues.ok ? (
        <ul className="issues">
          {issues.overlap && <li className="verdict bad"><TriangleAlert size={17} aria-hidden />Hors de la terre constructible, ou chevauche un autre bâtiment</li>}
          {issues.road && <li className="verdict bad"><TriangleAlert size={17} aria-hidden />Aucune route ne le touche</li>}
          {field && !field.ok && (
            <li className="verdict bad">
              <TriangleAlert size={17} aria-hidden />
              Champ {field.count} sur {field.required}
              {!field.connected && ", en plusieurs morceaux"}
              {!field.touchesBuilding && ", détaché du bâtiment"}
            </li>
          )}
        </ul>
      ) : (
        <p className="verdict good"><CircleCheck size={17} aria-hidden />Emplacement valide</p>
      )}

      <div className="pile">
        <div className="btn-row">
          <button type="button" onClick={() => rotateBuilding(b.uid)} disabled={!def.rotatable}><RotateCw size={16} aria-hidden />Pivoter</button>
          <button type="button" className={b.locked ? "active" : ""} aria-pressed={b.locked} onClick={() => toggleLock(b.uid)}
            data-aide="Un bâtiment verrouillé reste en place : les plans le contournent">
            {b.locked ? <Lock size={16} aria-hidden /> : <LockOpen size={16} aria-hidden />}{b.locked ? "Verrouillé" : "Verrouiller"}
          </button>
        </div>
        {def.field && (
          <button type="button" className="wide" onClick={paintField}><Wheat size={16} aria-hidden />Peindre le champ ({field?.count ?? 0} sur {def.field.tiles})</button>
        )}
        <button type="button" className="wide danger" onClick={() => removeBuilding(b.uid)}><Trash2 size={16} aria-hidden />Supprimer</button>
      </div>
    </>
  );
}
