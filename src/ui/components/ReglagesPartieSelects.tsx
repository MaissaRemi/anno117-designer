import type { Difficulty } from "../../economy/workforce";
import type { ZoneMer } from "../../engine/mer";
import {
  CRANS, CRANS_CONSOMMATION, LIBELLES_CRAN, LIBELLES_OUVRIERS_COMPTOIR, LIBELLES_SUR_EAU, LIBELLES_ZONE_MER, OUVRIERS_COMPTOIR,
  type Cran, type CranConsommation, type ReglagesPartie, type SurEau,
} from "../../monde/configuration";

interface Props {
  value: ReglagesPartie;
  onChange: (r: Partial<ReglagesPartie>) => void;
}

/** Les réglages de la partie qui changent un plan d'île : onglets Monde et Planifier. */
export function ReglagesPartieSelects({ value, onChange }: Props) {
  return (
    <>
      <label className="field" title="Réglage de la partie : Faible ×1, Moyen ×1,25, Élevé ×1,5, Très élevé ×1,75 sur les biens consommés par les maisons.">
        <span>Consommation (partie)</span>
        <select value={value.consommation} onChange={(e) => onChange({ consommation: e.target.value as CranConsommation })}>
          {CRANS_CONSOMMATION.map((k) => <option key={k} value={k}>{LIBELLES_CRAN[k]}</option>)}
        </select>
      </label>
      <label className="field" title="Réglage de la partie : Faible ×1, Moyen ×1,22, Élevé ×1,4 sur l'argent d'entretien et la main-d'œuvre des bâtiments.">
        <span>Entretien (partie)</span>
        <select value={value.entretien} onChange={(e) => onChange({ entretien: e.target.value as Cran })}>
          {CRANS.map((k) => <option key={k} value={k}>{LIBELLES_CRAN[k]}</option>)}
        </select>
      </label>
      <label className="field" title="Réglage de la partie : les ouvriers que donne le comptoir de chaque île.">
        <span>Ouvriers du comptoir (partie)</span>
        <select value={value.ouvriersComptoir} onChange={(e) => onChange({ ouvriersComptoir: e.target.value as Difficulty })}>
          {OUVRIERS_COMPTOIR.map((k) => <option key={k} value={k}>{LIBELLES_OUVRIERS_COMPTOIR[k]}</option>)}
        </select>
      </label>
      <label className="field" title="Jusqu'où l'on bâtit en mer : 14 cases du rivage au départ, 21 avec la technologie « Excellence portuaire », davantage avec « Invocation des abysses ».">
        <span>Zone maritime (recherche)</span>
        <select value={value.zoneMer} onChange={(e) => onChange({ zoneMer: e.target.value as ZoneMer })}>
          {Object.entries(LIBELLES_ZONE_MER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className="field" title="Technologies « Sanctuaires » (Latium) et « Art de la capitainerie » (Albion) : les bâtiments de production côtiers se posent entièrement sur l'eau, raccordés par une route sur l'eau.">
        <span>Production sur l'eau (recherche)</span>
        <select value={value.surEau} onChange={(e) => onChange({ surEau: e.target.value as SurEau })}>
          {Object.entries(LIBELLES_SUR_EAU).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
    </>
  );
}
