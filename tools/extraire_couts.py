"""
COUTS DE CONSTRUCTION — ecrit src/data/couts.generated.json, depuis assets.xml :
- batiments : {id du catalogue: {bien: quantite}}, champs et enclos compris (`ModuleOwner`) ;
- maisons : {id de la residence: cout de son amelioration depuis le palier d'avant} ;
- depart : argent de depart, du cran le plus genereux au plus dur (`DifficultySettings/StartCredits`) ;
- routes et aqueducs : cout d'une case, par province ; citernes : a partir d'elles la ville a besoin de conduites.
A relancer apres `build_catalog.py` et `extraire_enclos.py`.

Usage : python tools/extraire_couts.py <dossier contenant assets.xml>
"""
import json
import os
import sys
import xml.etree.ElementTree as ET

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "data")
ARGENT = "1010017"
ROUTES = {
    "Roman": {"terre": "Street Roman Earthen Road", "pavee": "Street Roman Paved Road", "marbre": "Street Roman Marble Road"},
    "Celtic": {"terre": "Street Roman Celtic Earthen Road", "pavee": "Street Roman Celtic Paved Road", "marbre": "Street Roman Celtic Marble Road"},
}
AQUEDUCS = {"Roman": "Aqueduct Roman Aqueduct MinGround Main", "Celtic": "Aqueduct Roman Celtic Aqueduct MinGround Main"}


# properties.xml, `Cost/Costs` par defaut : six lignes, la premiere est l'argent
DEFAUT = [(ARGENT, 0)] + [(None, 0)] * 5


def lignes(noeud, base):
    """Les lignes (bien, quantite) d'un cout ; `InheritedIndex` reprend celle du batiment de base."""
    out = []
    for i in noeud.findall("Item"):
        herite = i.findtext("VectorElement/InheritedIndex")
        bien, n = base[int(herite)] if herite is not None else (None, 0)
        out.append((i.findtext("Ingredient") or bien, int(i.findtext("Amount") or n)))
    return out


def total(rangs):
    out = {}
    for bien, n in rangs:
        if n and not bien:
            sys.exit(f"cout sans bien : {rangs}")
        if n:
            out[bien] = out.get(bien, 0) + n
    return out


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    par_guid, par_nom = {}, {}
    racine = ET.parse(os.path.join(sys.argv[1], "assets.xml")).getroot()
    for a in racine.iter("Asset"):
        guid = a.findtext("Values/Standard/GUID")
        if guid:
            par_guid[guid] = par_nom[a.findtext("Values/Standard/Name")] = a

    def rangs(a):
        base = par_guid.get(a.findtext("BaseAssetGUID") or "")
        herites = rangs(base) if base is not None else DEFAUT
        noeud = a.find("Values/Cost/Costs")
        return herites if noeud is None else lignes(noeud, herites)

    de = lambda a: total(rangs(a))
    batiments, maisons, citernes = {}, {}, []
    for d in json.load(open(os.path.join(DATA, "catalog.generated.json"), encoding="utf-8")):
        a = par_guid.get(str(d["guid"]))
        if a is None:
            continue
        c = de(a)
        if d["template"] == "AqueductDistributor":
            citernes.append(d["id"])
        if d.get("field"):
            module = par_guid[a.findtext("Values/ModuleOwner/ConstructionOptions/Item/ModuleGUID")]
            n = d["field"].get("enclos", {}).get("n") or d["field"]["tiles"]
            for bien, q in de(module).items():
                c[bien] = c.get(bien, 0) + n * q
        if c:
            batiments[d["id"]] = c
        if a.find("Values/Residence7") is not None:
            for u in a.findall("Values/Upgradable/PossibleUpgrades/Item"):
                maisons["g" + u.findtext("UpgradeGUID")] = total(lignes(u.find("Cost"), DEFAUT))
    depart = next([int(c.findtext("Amount")) for c in s] for s in racine.iter("StartCredits") if s.find("*/Amount") is not None)
    sortie = {
        "depart": sorted(depart, reverse=True),
        "batiments": batiments, "maisons": maisons, "citernes": citernes,
        "routes": {p: {t: de(par_nom[n]) for t, n in r.items()} for p, r in ROUTES.items()},
        "aqueducs": {p: de(par_nom[n]) for p, n in AQUEDUCS.items()},
    }
    with open(os.path.join(DATA, "couts.generated.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(sortie, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(len(batiments), "batiments", maisons, sortie["routes"], sortie["aqueducs"])


if __name__ == "__main__":
    main()
