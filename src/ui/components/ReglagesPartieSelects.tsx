import { useEffect, useRef, type ReactNode } from "react";
import type { Difficulty } from "../../economy/workforce";
import { TECHNOLOGIES, type Technologie } from "../../economy/recherche";
import type { ZoneMer } from "../../engine/mer";
import {
  CRANS, CRANS_CONSOMMATION, LIBELLES_CRAN, LIBELLES_OUVRIERS_COMPTOIR, LIBELLES_SUR_EAU, LIBELLES_ZONE_MER, OUVRIERS_COMPTOIR,
  type Cran, type CranConsommation, type ReglagesPartie, type SurEau,
} from "../../monde/configuration";

interface Props {
  value: ReglagesPartie;
  onChange: (r: Partial<ReglagesPartie>) => void;
}

/** Ce qu'une technologie change, en mots courts : l'infobulle de sa case. */
const EFFETS: Record<Technologie["effets"][number]["type"], string> = {
  portee: "portée", productivite: "productivité", combustible: "durée du combustible", fertilite: "fertilité à 50 % sur toute île",
  entretien: "entretien", ouvriers: "main-d'œuvre", eauSource: "eau des sources", eauConso: "eau consommée",
  irrigation: "eau aux fermes ou aux mines : +50 % de productivité", voisinage: "bonus aux maisons voisines",
};
const resume = (t: Technologie) => [...new Set(t.effets.map((e) => (e.valeur && e.type !== "fertilite" ? `${EFFETS[e.type]} ${e.valeur > 0 ? "+" : ""}${e.valeur} %` : EFFETS[e.type])))].join(", ");

/** Les technologies acquises : cochées une à une, toutes, ou lues dans la sauvegarde à l'import. */
function ChoixRecherche({ value, onChange }: { value: string[]; onChange: (r: string[]) => void }) {
  return (
    <details>
      <summary data-aide="Celles que tu as déjà recherchées en jeu : elles changent portées, productivité, entretien et eau. Lues dans la sauvegarde à l'import."><span>Technologies acquises : {value.length} sur {TECHNOLOGIES.length}</span></summary>
      <div className="btn-row" style={{ marginTop: 10 }}>
        <button type="button" onClick={() => onChange(TECHNOLOGIES.map((t) => t.guid))}>Tout cocher</button>
        <button type="button" onClick={() => onChange([])}>Tout décocher</button>
      </div>
      <div className="technologies">
        {TECHNOLOGIES.map((t) => (
          <label key={t.guid} className="checkbox" data-aide={`Effet : ${resume(t)}.`}>
            <input type="checkbox" checked={value.includes(t.guid)}
              onChange={(e) => onChange(e.target.checked ? [...value, t.guid] : value.filter((g) => g !== t.guid))} />
            <span>{t.nom}</span>
          </label>
        ))}
      </div>
    </details>
  );
}

/**
 * Réglages de la partie qui changent un plan, repliés en une ligne qui dit leur valeur : on les
 * règle une fois, puis on les relit. `children` : les réglages propres à l'onglet qui l'affiche.
 * `flottant` : le panneau ouvert recouvre l'écran, et se ferme d'un clic au dehors.
 */
export function ReglagesPartieResume({ value, onChange, flottant, children }: Props & { flottant?: boolean; children?: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!flottant) return;
    const fermer = (e: Event) => {
      const d = ref.current;
      if (!d?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !d.contains(e.target as Node)) d.open = false;
    };
    document.addEventListener("pointerdown", fermer);
    document.addEventListener("keydown", fermer);
    return () => { document.removeEventListener("pointerdown", fermer); document.removeEventListener("keydown", fermer); };
  }, [flottant]);
  return (
    <details className="reglages" ref={ref}>
      <summary data-aide="Les réglages de difficulté et la recherche de ta partie. Ils changent ce que les villes consomment et ce que l'île coûte : règle-les une fois.">
        <span>
          Partie : consommation <b>{LIBELLES_CRAN[value.consommation].toLowerCase()}</b>, entretien{" "}
          <b>{LIBELLES_CRAN[value.entretien].toLowerCase()}</b>, <b>{value.recherche.length}</b> technologie{value.recherche.length > 1 ? "s" : ""} sur {TECHNOLOGIES.length}
        </span>
      </summary>
      <div className="reglages-corps">
        {children}
        <ReglagesPartieSelects value={value} onChange={onChange} />
      </div>
    </details>
  );
}

function ReglagesPartieSelects({ value, onChange }: Props) {
  return (
    <>
      <label className="field" data-aide={"Quantité de biens que consomment les maisons.\nFaible ×1, Moyen ×1,25, Élevé ×1,5, Très élevé ×1,75."}>
        <span>Consommation</span>
        <select value={value.consommation} onChange={(e) => onChange({ consommation: e.target.value as CranConsommation })}>
          {CRANS_CONSOMMATION.map((k) => <option key={k} value={k}>{LIBELLES_CRAN[k]}</option>)}
        </select>
      </label>
      <label className="field" data-aide={"Argent et ouvriers que réclament les bâtiments.\nFaible ×1, Moyen ×1,22, Élevé ×1,4."}>
        <span>Entretien</span>
        <select value={value.entretien} onChange={(e) => onChange({ entretien: e.target.value as Cran })}>
          {CRANS.map((k) => <option key={k} value={k}>{LIBELLES_CRAN[k]}</option>)}
        </select>
      </label>
      <label className="field" data-aide="Les ouvriers que le comptoir de chaque île donne sans maison.">
        <span>Ouvriers du comptoir</span>
        <select value={value.ouvriersComptoir} onChange={(e) => onChange({ ouvriersComptoir: e.target.value as Difficulty })}>
          {OUVRIERS_COMPTOIR.map((k) => <option key={k} value={k}>{LIBELLES_OUVRIERS_COMPTOIR[k]}</option>)}
        </select>
      </label>
      <label className="field" data-aide="Jusqu'où l'on bâtit en mer. Deux technologies l'agrandissent.">
        <span>Zone maritime</span>
        <select value={value.zoneMer} onChange={(e) => onChange({ zoneMer: e.target.value as ZoneMer })}>
          {Object.entries(LIBELLES_ZONE_MER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className="field" data-aide="Avec la bonne technologie, les bâtiments de production côtiers se posent entièrement sur l'eau et libèrent la côte.">
        <span>Production sur l'eau</span>
        <select value={value.surEau} onChange={(e) => onChange({ surEau: e.target.value as SurEau })}>
          {Object.entries(LIBELLES_SUR_EAU).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <ChoixRecherche value={value.recherche} onChange={(recherche) => onChange({ recherche })} />
    </>
  );
}
