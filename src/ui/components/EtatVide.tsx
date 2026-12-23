import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface Props { Icone: LucideIcon; titre: string; tourne?: boolean; children?: ReactNode }

/** Ce qu'un volet montre quand il n'a rien à montrer : où l'on en est et quoi faire. */
export function EtatVide({ Icone, titre, tourne, children }: Props) {
  return (
    <div className="etat-vide" role={tourne ? "status" : undefined}>
      <Icone size={34} strokeWidth={1.4} className={tourne ? "tourne" : undefined} aria-hidden />
      <b>{titre}</b>
      {children}
    </div>
  );
}
