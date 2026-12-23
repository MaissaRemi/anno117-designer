"""
ARBRE DE RECHERCHE — produit src/data/recherche.generated.json.

Chaque technologie (`Tech`, `TechFeatureUnlock`) mene par `Rewards/Effects` a des assets
`Effect`, donc a des `Buff` chiffres et a leurs cibles (batiments ou `AssetPool`), et par
`Rewards/Unlocks` a des deblocages. On ne garde que ce qui change un PLAN d'ile, sur les
batiments du catalogue : portee, productivite, combustible, fertilite ajoutee, entretien et
ouvriers, eau, effets de voisinage. Les unites, navires et murs sont laisses de cote.

`eau` : l'aqueduc cote batiment. Conso par batiment, obligatoire ou facultative ; la
facultative demande une technologie (`UnlockToActivateConsumption`) et donne `gain` points de
productivite.

`combustible` : le bien brule (`Fuel/Products`), les secondes que dure une charge a 100 % de
productivite, et les ateliers qui en ont besoin (`FactoryBase/NeedsFuelInput`).

Usage : python tools/extraire_recherche.py <dossier de config.rda extrait>
        (assets.xml, templates.xml, fr.xml)
"""
import json
import os
import sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(HERE, "src", "data")
ATTRS = ("Population", "Money", "Happiness", "Health", "FireSafety", "Knowledge", "Belief", "Prestige")


def main(dossier):
    assets = {}
    for a in ET.parse(os.path.join(dossier, "assets.xml")).iter("Asset"):
        g = a.findtext("Values/Standard/GUID")
        if g:
            assets[g] = a
    textes = {e.findtext("LineId"): e.findtext("Text") for e in ET.parse(os.path.join(dossier, "fr.xml")).iter("Text")}
    portee_tpl = {}
    for m in ET.parse(os.path.join(dossier, "templates.xml")).iter("Template"):
        es = m.find(".//EffectSource")
        if m.findtext("Name") and es is not None:
            portee_tpl[m.findtext("Name")] = es
    with open(os.path.join(DATA, "catalog.generated.json"), encoding="utf-8") as f:
        catalogue = {str(d["guid"]): d["id"] for d in json.load(f) if d.get("guid")}

    def valeur(guid, chemin):
        """Valeur d'un asset, heritee de `BaseAssetGUID` si besoin."""
        while guid in assets:
            v = assets[guid].findtext("Values/" + chemin)
            if v not in (None, ""):
                return v
            guid = assets[guid].findtext("BaseAssetGUID")
        return None

    def template(guid):
        while guid in assets:
            if assets[guid].findtext("Template"):
                return assets[guid].findtext("Template")
            guid = assets[guid].findtext("BaseAssetGUID")
        return None

    def cibles(guids):
        """Batiments du catalogue designes par des GUID, pools deplies."""
        out, vus, pile = set(), set(), list(guids)
        while pile:
            g = pile.pop()
            if g in vus:
                continue
            vus.add(g)
            if g in catalogue:
                out.add(catalogue[g])
            pool = assets[g].find("Values/AssetPool") if g in assets else None
            if pool is not None:
                pile += [e.text for e in pool.iter() if e.text and e.text.strip() in assets]
        return sorted(out)

    def portee(guid, champ):
        v = valeur(guid, "EffectSource/" + champ)
        if v is None and template(guid) in portee_tpl:
            v = portee_tpl[template(guid)].findtext(champ)
        return float(v) if v else None

    def nombre(buff, chemin):
        n = buff.find("Values/" + chemin)
        return (float(n.findtext("Value") or 0), n.findtext("Percental") == "1") if n is not None and n.findtext("Value") else None

    def voisinage(effet, ids):
        """Effet de zone ajoute a un batiment : meme forme que `buildingEffects`."""
        e = assets[effet]
        champ, scope = (("StreetDistance", "street") if e.findtext("Values/Effect/EffectScope") == "StreetDistance" else ("RadiusDistance", "radius"))
        attrs, cumul = {}, False
        for b in e.findall("Values/Effect/Buffs/Item/GUID"):
            v = assets[b.text]
            cumul = cumul or v.findtext("Values/Buff/IsStackable") == "1"
            aa = v.find("Values/BuildingUpgrade/AdditionalAttributes")
            for c in (aa if aa is not None else []):
                x = c.findtext("AmountOrPercent/Value")
                if c.tag in ATTRS and x:
                    attrs[c.tag] = attrs.get(c.tag, 0) + float(x)
        par_guid = {v: k for k, v in catalogue.items()}
        out = []
        for i in ids:
            r = portee(par_guid[i], champ)
            if attrs and r:
                out.append({"type": "voisinage", "cibles": [i], "effet": {"scope": scope, "range": r, "attrs": attrs, "stackable": cumul}})
        return out

    def effets_de(tech):
        out = []
        for ref in tech.findall("Values/Tech/Rewards/Effects/Item/EffectAsset"):
            effet = assets.get(ref.text)
            if effet is None:
                continue
            ids = cibles([x.text for x in effet.findall("Values/Effect/Targets/Item/GUID")])
            for b in effet.findall("Values/Effect/Buffs/Item/GUID"):
                buff = assets[b.text]

                def ajoute(kind, v, cib, **plus):
                    if v and cib:
                        out.append({"type": kind, "valeur": v, "cibles": cib, **plus})

                r = nombre(buff, "AreaBuff/RadiusEffectRangeUpgrade")
                if r and r[1]:
                    ajoute("portee", r[0], cibles([x.text for x in buff.findall("Values/AreaBuff/RadiusEffectRangeTarget/Item/Target")]))
                p = nombre(buff, "FactoryUpgrade/ProductivityUpgrade")
                if p:
                    ajoute("productivite", p[0], ids)
                ajoute("combustible", float(buff.findtext("Values/FactoryUpgrade/FuelDurationPercent") or 0), ids)
                for fert, pct in (("AreaBuff/AddedAreaFertility", "AreaBuff/AreaFertilityPercent"), ("FactoryUpgrade/AddedFertility", "FactoryUpgrade/FertilityPercent")):
                    f = buff.findtext("Values/" + fert)
                    if f:
                        out.append({"type": "fertilite", "valeur": float(buff.findtext("Values/" + pct) or 100), "fertilite": f, "cibles": []})
                for kind, ch in (("entretien", "MaintenanceFactorUpgrade"), ("ouvriers", "WorkforceMaintenanceFactorUpgrade")):
                    m = nombre(buff, "MaintenanceUpgrade/" + ch)
                    if m and m[1]:
                        ajoute(kind, m[0], ids)
                for kind, ch in (("eauSource", "AqueductWaterSupplyUpgrade"), ("eauConso", "AqueductConsumedWaterUpgrade")):
                    m = nombre(buff, "AqueductUpgrade/" + ch)
                    if m and m[1]:
                        ajoute(kind, m[0], ids)
                add = buff.findtext("Values/BuildingUpgrade/AdditionalFunctionalEffect")
                if add and add in assets:
                    out.extend(voisinage(add, ids))
        return out

    # l'eau, cote batiments
    eau, debloque = {}, {}
    for g, i in catalogue.items():
        kind, n = valeur(g, "AqueductConsumer/AqueductConsumptionType"), valeur(g, "AqueductConsumer/AqueductConsumedWaterSupply")
        if not kind or not n:
            continue
        eau[i] = {"conso": float(n), "obligatoire": kind == "Mandatory"}
        if kind == "Optional":
            u = valeur(g, "AqueductConsumer/UnlockToActivateConsumption")
            b = valeur(g, "AqueductConsumer/AqueductConsumptionBuffEffect/Item/ProductivityBuff")
            gain = nombre(assets[b], "FactoryUpgrade/ProductivityUpgrade") if b in assets else None
            if u and gain:
                eau[i]["gain"] = gain[0]
                debloque.setdefault(u, []).append(i)

    charge = next(a for a in assets.values() if a.find("Values//Fuel/Products/Item/FuelProduct") is not None).find("Values//Fuel/Products/Item")
    combustible = {"bien": charge.findtext("FuelProduct"), "duree": int(charge.findtext("ProductionTime")) / 1000,
                   "ateliers": sorted(i for g, i in catalogue.items() if valeur(g, "FactoryBase/NeedsFuelInput") == "1")}

    techs = []
    for g, a in assets.items():
        if a.findtext("Template") not in ("Tech", "TechFeatureUnlock") or a.findtext("Values/Tech/IsGate") == "1":
            continue
        effets = effets_de(a)
        for u in a.findall("Values/Tech/Rewards/Unlocks/Item/UnlockReward"):
            if u.text in debloque:
                effets.append({"type": "irrigation", "cibles": sorted(debloque[u.text])})
        if effets:
            techs.append({
                "guid": g, "nom": (textes.get(a.findtext("Values/Tech/TechName")) or a.findtext("Values/Standard/Name")).strip(),
                "cout": int(a.findtext("Values/Tech/KnowledgeNeeded") or 0),
                **({"repetable": True} if a.findtext("Values/Tech/IsRepeatable") == "1" else {}),
                "effets": effets,
            })
    techs.sort(key=lambda x: (x["cout"], int(x["guid"])))
    with open(os.path.join(DATA, "recherche.generated.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"eau": eau, "combustible": combustible, "techs": techs}, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"{len(techs)} technologies, {len(eau)} consommateurs d'eau, {len(combustible['ateliers'])} ateliers a combustible")


if __name__ == "__main__":
    main(sys.argv[1])
