interface Props {
  running: boolean;
  progress?: { step: number; total: number } | null;
  error?: string | null;
  label: string;
  /** Un résultat est affiché : relancer n'est plus l'action principale, le bouton s'efface. */
  fait?: boolean;
  disabled?: boolean;
  onRun: () => void;
}

/** Bandeau d'action en bas des réglages, toujours visible : lancer, suivre, lire l'erreur. */
export function RunPanel({ running, progress, error, label, fait, disabled, onRun }: Props) {
  const pct = progress ? Math.round((progress.step / Math.max(1, progress.total)) * 100) : 40;
  return (
    <div className="run-panel">
      {running && <div className="run-progress"><div style={{ width: `${pct}%` }} /></div>}
      {error && !running && <div className="warn" role="alert">{error}</div>}
      <button type="button" className={fait && !running ? "" : "primary"} onClick={onRun} disabled={running || disabled}>
        {running ? `Calcul en cours${progress ? `, étape ${progress.step} sur ${progress.total}` : "…"}` : label}
      </button>
    </div>
  );
}
