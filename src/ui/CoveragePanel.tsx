import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, X } from "lucide-react";
import { useStore } from "../state/store";
import { makeLookup } from "../engine/rules";
import { analyzeCoverage, type CoverageReport } from "../economy/coverage";
import { Chiffres } from "./components/Chiffres";
import { RoadTypeSelect } from "./components/RoadTypeSelect";
import { DEFAULT_ROAD_TYPE } from "../engine/roads";

interface Props {
  onClose: () => void;
}

/**
 * Diagnostic de couverture des services publics : rapport par service
 * (% de résidences servies) et surlignage des maisons hors rayon.
 * Lecture seule : les plans se calculent dans l'onglet Planifier.
 */
export function CoveragePanel({ onClose }: Props) {
  const layout = useStore((s) => s.layout);
  const catalog = useStore((s) => s.catalog);
  const setHighlight = useStore((s) => s.setCoverageHighlight);
  const setRoadType = useStore((s) => s.setRoadType);
  const lookup = useMemo(() => makeLookup(catalog), [catalog]);

  const [report, setReport] = useState<CoverageReport>(() => analyzeCoverage(layout, lookup));
  const [shown, setShown] = useState<string | null>(null); // service surligné

  // recalcule à chaque changement de layout (ex: après placement)
  useEffect(() => setReport(analyzeCoverage(layout, lookup)), [layout, lookup]);
  // nettoie le surlignage à la fermeture
  useEffect(() => () => setHighlight(null), [setHighlight]);

  const highlight = (serviceId: string, cells: string[]) => {
    if (shown === serviceId) { setHighlight(null); setShown(null); }
    else { setHighlight(cells); setShown(serviceId); }
  };

  const ton = (pct: number) => (pct >= 100 ? "good" : pct >= 75 ? "moyen" : "bad");

  return (
    <div className="panel-body">
      <div className="panel-titre">
        <h3>Couverture des services</h3>
        <button type="button" className="icon-btn" onClick={onClose} data-aide="Fermer" aria-label="Fermer"><X size={18} /></button>
      </div>
      {report.services.length === 0
        ? <p className="muted">Aucune maison à desservir. Place un plan, ou pose des maisons.</p>
        : (
          <>
            <Chiffres liste={[{
              valeur: `${report.fullyCoveredPct} %`, ton: ton(report.fullyCoveredPct),
              label: `${report.housesFullyCovered.toLocaleString("fr")} maisons sur ${report.housesTotal.toLocaleString("fr")} ont tous leurs services`,
            }]} />
            <div style={{ marginTop: 16 }}><RoadTypeSelect value={layout.roadType ?? DEFAULT_ROAD_TYPE} onChange={setRoadType} /></div>
          </>
        )}

      <div className="audit-list">
        {report.services.map((s) => (
          <div key={s.serviceId} className="audit-row">
            <div>
              {s.name}
              <span className="muted">
                {s.present} posé{s.present > 1 ? "s" : ""}{s.hasRadius ? `, portée ${s.range}, ${s.housesCovered} maisons sur ${s.housesRequiring}` : ", portée inconnue"}
              </span>
            </div>
            <b className={s.hasRadius ? ton(s.pct) : "muted"}>{s.hasRadius ? `${s.pct} %` : "–"}</b>
            {s.hasRadius && s.uncovered.length > 0 && (
              <button type="button" className={`icon-btn${shown === s.serviceId ? " active" : ""}`} onClick={() => highlight(s.serviceId, s.uncovered)}
                data-aide="Montrer sur la carte les maisons hors de portée" aria-label={`Maisons hors de portée : ${s.name}`} aria-pressed={shown === s.serviceId}>
                {shown === s.serviceId ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
