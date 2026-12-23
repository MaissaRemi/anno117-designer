import { useMemo, useState } from "react";
import { footprintSize } from "../../engine/geometry";
import type { DefLookup } from "../../engine/rules";
import { AIRE_LIBRE } from "../../model/types";
import type { Forme } from "../../formes/formes";

const CHAMPS = ["#7a9a45", "#a3b04e", "#567d3a", "#c0a94a", "#6f8f6a", "#8d8a3c", "#4f8a5b", "#b08d3e"];
const LIBRE = "#3a4a33";

interface Props { forme: Forme; lookup: DefLookup; couleurs: Map<string, string> }

/** Icône du jeu, ou le début du nom quand les icônes ne sont pas extraites. */
function Marque({ icon, nom, x, y, w, h }: { icon?: string; nom: string; x: number; y: number; w: number; h: number }) {
  const [absente, setAbsente] = useState(!icon);
  const c = Math.min(w, h) * 0.8;
  return absente
    ? <text x={x + w / 2} y={y + h / 2} fontSize={c * 0.5} textAnchor="middle" dominantBaseline="central" fill="#fff">{nom.slice(0, 3)}</text>
    : <image href={`/${icon}`} x={x + (w - c) / 2} y={y + (h - c) / 2} width={c} height={c} onError={() => setAbsente(true)} />;
}

/** Une forme dessinée case par case, pour la recopier en jeu : la grille se compte, la sortie est fléchée. */
export function FormeSvg({ forme: f, lookup, couleurs }: Props) {
  // une couleur par champ : deux fermes voisines doivent se distinguer
  const teintes = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of [...f.champs, ...f.enclos].map((c) => c.ownerUid)) if (!m.has(u)) m.set(u, CHAMPS[m.size % CHAMPS.length]);
    return m;
  }, [f]);
  const s = f.sortie;
  return (
    <svg viewBox={`-0.5 -0.5 ${f.w + 1} ${f.h + 2.5}`} className="forme-svg" role="img" aria-label={`Forme de ${f.w} sur ${f.h} cases`}>
      <rect width={f.w} height={f.h} fill="#1e2228" />
      {f.champs.map((c) => (
        <rect key={`${c.x},${c.y}`} x={c.x} y={c.y} width={1} height={1} fill={c.fieldType === AIRE_LIBRE ? LIBRE : teintes.get(c.ownerUid)} />
      ))}
      {f.routes.map((c) => <rect key={`${c.x},${c.y}`} x={c.x} y={c.y} width={1} height={1} fill="#c9bfa8" />)}
      <path
        d={Array.from({ length: f.w + 1 }, (_, i) => `M${i} 0V${f.h}`).join("") + Array.from({ length: f.h + 1 }, (_, i) => `M0 ${i}H${f.w}`).join("")}
        stroke="#000" strokeOpacity={0.28} strokeWidth={0.04} />
      {f.enclos.map((e) => (
        <rect key={`${e.x},${e.y}`} x={e.x + 0.08} y={e.y + 0.08} width={e.w - 0.16} height={e.h - 0.16} fill={teintes.get(e.ownerUid)} stroke="#e8dcc0" strokeWidth={0.12}>
          <title>{`Enclos ${e.w} × ${e.h}`}</title>
        </rect>
      ))}
      {f.batiments.map((b) => {
        const d = lookup(b.defId)!;
        const { w, h } = footprintSize(d, b.rotation, 1);
        return (
          <g key={b.uid}>
            <title>{`${d.name} (${w} × ${h})`}</title>
            <rect x={b.x + 0.06} y={b.y + 0.06} width={w - 0.12} height={h - 0.12} rx={0.25} fill={couleurs.get(b.defId)} stroke={teintes.get(b.uid) ?? "#0d1014"} strokeWidth={0.12} />
            <Marque icon={d.icon} nom={d.name} x={b.x} y={b.y} w={w} h={h} />
          </g>
        );
      })}
      <path d={`M${s.x + 0.5} ${f.h + 0.15}v1.1m-0.5 -0.5l0.5 0.6l0.5 -0.6`} stroke="#ffd65c" strokeWidth={0.22} fill="none" strokeLinecap="round" />
      <rect x={0} y={f.h + 1.45} width={f.w} height={0.45} fill="#c9bfa8" opacity={0.45} />
    </svg>
  );
}
