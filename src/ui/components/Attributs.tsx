import { BookOpen, Coins, Flame, HeartPulse, Landmark, Smile, Sparkles, type LucideIcon } from "lucide-react";

const ATTRIBUTS: { id: string; label: string; Icone: LucideIcon }[] = [
  { id: "Happiness", label: "Bonheur", Icone: Smile },
  { id: "Money", label: "Argent", Icone: Coins },
  { id: "Health", label: "Santé", Icone: HeartPulse },
  { id: "FireSafety", label: "Sécurité incendie", Icone: Flame },
  { id: "Knowledge", label: "Connaissance", Icone: BookOpen },
  { id: "Prestige", label: "Prestige", Icone: Landmark },
  { id: "Belief", label: "Croyance", Icone: Sparkles },
];

interface Props {
  /** Totaux de l'île, par attribut ; un attribut absent n'est pas affiché. */
  valeurs: Record<string, number | undefined>;
  /** Donné : les valeurs s'affichent par maison, le total en infobulle. */
  maisons?: number;
  /** Attributs à montrer ; tous par défaut. */
  seulement?: readonly string[];
}

/** Attributs de la ville, un par case ; en rouge, ceux qui sont en déficit. */
export function Attributs({ valeurs, maisons, seulement }: Props) {
  return (
    <div className="attributs">
      {ATTRIBUTS.filter((a) => valeurs[a.id] !== undefined && (!seulement || seulement.includes(a.id))).map(({ id, label, Icone }) => {
        const total = valeurs[id]!;
        const v = maisons ? total / maisons : total;
        return (
          <div key={id} className={v < 0 ? "bad" : undefined} title={`${label} : ${Math.round(total).toLocaleString("fr")} au total`}>
            <Icone size={18} aria-hidden />
            <b>{v > 0 ? "+" : ""}{v.toLocaleString("fr", { maximumFractionDigits: maisons ? 1 : 0 })}</b>
            <span>{label}</span>
          </div>
        );
      })}
    </div>
  );
}
