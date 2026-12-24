import { BookOpen, Coins, Flame, HeartPulse, Landmark, Smile, Sparkles, type LucideIcon } from "lucide-react";

const ATTRIBUTS: { id: string; label: string; aide: string; Icone: LucideIcon }[] = [
  { id: "Happiness", label: "Bonheur", aide: "Négatif : risque d'émeutes.", Icone: Smile },
  { id: "Money", label: "Argent", aide: "Ce que les maisons rapportent par leurs services et leurs biens.", Icone: Coins },
  { id: "Health", label: "Santé", aide: "Négative : risque de maladies.", Icone: HeartPulse },
  { id: "FireSafety", label: "Sécurité incendie", aide: "Négative : risque d'incendies.", Icone: Flame },
  { id: "Knowledge", label: "Connaissance", aide: "Accélère la recherche. Celle de toutes tes îles s'additionne.", Icone: BookOpen },
  { id: "Prestige", label: "Prestige", aide: "Ouvre des emplacements de spécialistes et des officia sur l'île.", Icone: Landmark },
  { id: "Belief", label: "Croyance", aide: "La Foi de l'île, qui fait monter la dévotion à son dieu.", Icone: Sparkles },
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
      {ATTRIBUTS.filter((a) => valeurs[a.id] !== undefined && (!seulement || seulement.includes(a.id))).map(({ id, label, aide, Icone }) => {
        const total = valeurs[id]!;
        const v = maisons ? total / maisons : total;
        return (
          <div key={id} className={v < 0 ? "bad" : undefined} data-aide={`${aide}\n${Math.round(total).toLocaleString("fr")} au total sur l'île.`}>
            <Icone size={18} aria-hidden />
            <b>{v > 0 ? "+" : ""}{v.toLocaleString("fr", { maximumFractionDigits: maisons ? 1 : 0 })}</b>
            <span>{label}</span>
          </div>
        );
      })}
    </div>
  );
}
