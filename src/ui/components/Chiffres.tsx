import type { ReactNode } from "react";

export interface Chiffre { valeur: ReactNode; label: ReactNode; ton?: "good" | "bad" | "moyen"; titre?: string }

/** Les chiffres qui jugent un plan, le plus important d'abord : il s'affiche en plus grand. */
export function Chiffres({ liste }: { liste: Chiffre[] }) {
  return (
    <div className="chiffres">
      {liste.map((c, i) => (
        <div key={i} data-aide={c.titre}>
          <b className={c.ton}>{c.valeur}</b>
          <span>{c.label}</span>
        </div>
      ))}
    </div>
  );
}
