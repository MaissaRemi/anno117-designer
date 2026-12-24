const fr = (v: number) => v.toLocaleString("fr", { maximumFractionDigits: 2 });

export interface BienAffiche { nom: string; parMinute: number; detail?: string }

/** Biens et débits par minute, en colonnes. `jauge` : une barre par bien, pleine à ce débit. */
export function Biens({ liste, jauge }: { liste: BienAffiche[]; jauge?: number }) {
  return (
    <ul className="biens">
      {liste.map((b, i) => (
        <li key={i} data-aide={b.detail ?? b.nom}>
          <span>{b.nom}</span>
          <b>{fr(b.parMinute)}</b>
          {!!jauge && <i style={{ width: `${(b.parMinute / jauge) * 100}%` }} />}
        </li>
      ))}
    </ul>
  );
}

/** Les mêmes, au fil du texte : dans une carte où ils ne sont qu'une ligne parmi d'autres. */
export function BiensEnLigne({ liste, manque }: { liste: BienAffiche[]; manque?: boolean }) {
  return (
    <div className={`biens-ligne${manque ? " manque" : ""}`}>
      {liste.map((b, i) => <span key={i}>{b.nom} <b>{fr(b.parMinute)}</b> </span>)}
    </div>
  );
}
