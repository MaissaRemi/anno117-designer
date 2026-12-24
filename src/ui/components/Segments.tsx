interface Props<T extends string> {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  aide?: string;
}

/** Un choix parmi quelques-uns, tous visibles : province, propriétaire d'une île. */
export function Segments<T extends string>({ options, value, onChange, label, aide }: Props<T>) {
  return (
    <div className="segments" role="group" aria-label={label} data-aide={aide}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} className={o.id === value ? "active" : ""} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
