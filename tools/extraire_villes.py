"""
NOMS DES VILLES — produit src/data/villes.generated.json : {id de ligne de texte: nom}.

Une sauvegarde nomme une ile par `CityNameGuid`, l'identifiant 64 bits d'une ligne de texte. Les
noms possibles sont dans assets.xml : `CityNames` (les deux provinces), `PredefinedCityNames`
(comptoirs, rivaux) et `FirstHumanCityName`.

Usage : python tools/extraire_villes.py <dossier contenant assets.xml et fr.xml>
"""
import json
import os
import re
import sys

SORTIE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "data", "villes.generated.json")


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    lire = lambda f: open(os.path.join(sys.argv[1], f), encoding="utf-8").read()
    assets = lire("assets.xml")
    ids = set(re.findall(r"<(?:PredefinedCityName|FirstHumanCityName)>(-?\d+)<", assets))
    for bloc in re.findall(r"<CityNames>(.*?)</CityNames>", assets, re.S):
        ids.update(re.findall(r"<Name>(-?\d+)<", bloc))
    textes = dict(re.findall(r"<LineId>(-?\d+)</LineId>\s*<Text>(.*?)</Text>", lire("fr.xml"), re.S))
    noms = {i: textes[i].strip() for i in sorted(ids) if textes.get(i, "").strip()}
    with open(SORTIE, "w", encoding="utf-8", newline="\n") as f:
        json.dump(noms, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"{len(noms)} noms sur {len(ids)}")


if __name__ == "__main__":
    main()
