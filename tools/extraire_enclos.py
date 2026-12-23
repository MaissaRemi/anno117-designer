"""
ENCLOS ET CHAMPS PAR DEFAUT — corrige `field` dans src/data/catalog.generated.json.

`build_catalog.py` ne lit que `ModuleOwner/ModuleLimits/Main/Limit`. Pour une ferme c'est un nombre de
cases, mais pour un elevage (`FarmType` = AnimalFarm) c'est un nombre d'ENCLOS, chacun avec son
emprise (`.ifo` du module). Et une ferme qui ne declare rien herite de la limite de son template
(Ferme de chanvre du Latium).

A relancer apres `build_catalog.py`.

Usage : ANNO_GAME_DIR=<maindata> python tools/extraire_enclos.py <dossier de config.rda extrait>
        (assets.xml, templates.xml)
"""
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

import build_catalog as bc
import rda_extract as rda

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "data")


def main(dossier):
    assets = {}
    for a in ET.parse(os.path.join(dossier, "assets.xml")).iter("Asset"):
        g = a.findtext("Values/Standard/GUID")
        if g:
            assets[g] = a
    limite_tpl = {
        t.findtext("Name"): t.findtext("Properties/ModuleOwner/ModuleLimits/Main/Limit")
        for t in ET.parse(os.path.join(dossier, "templates.xml")).iter("Template")
    }
    with open(os.path.join(DATA, "catalog.generated.json"), encoding="utf-8") as f:
        catalogue = json.load(f)
    archives = bc.ArchiveIndex(bc.GRAPHICS)
    for d in catalogue:
        a = assets.get(str(d.get("guid")))
        mo = a.find("Values/ModuleOwner") if a is not None else None
        module = assets.get(mo.findtext("ConstructionOptions/Item/ModuleGUID") or "") if mo is not None else None
        n = int(mo.findtext("ModuleLimits/Main/Limit") or limite_tpl.get(a.findtext("Template")) or 0) if module is not None else 0
        if not n:
            continue
        # meme place dans l'entree que les autres champs : le diff du catalogue reste lisible
        type_champ = (d.get("field") or {}).get("fieldType") or bc.slug(d["production"]["outputs"][0]["good"])
        if mo.findtext("FarmType") == "AnimalFarm":
            cfg = next(module.iter("Filename")).text
            fh, f = archives.find(re.sub(r"\.cfg$", ".ifo", cfg))
            t = bc.parse_ifo_size(rda.extract_data(fh, f))
            enclos = {"n": n, "w": t["w"], "h": t["h"]}
            if mo.findtext("ModuleBuildRadius"):
                enclos["rayon"] = int(mo.findtext("ModuleBuildRadius"))
            d["field"] = {"tiles": n * t["w"] * t["h"], "fieldType": type_champ, "enclos": enclos}
        elif mo.findtext("FarmType") == "PlantFarm" and not d.get("field"):
            d["field"] = {"tiles": n, "fieldType": type_champ}
        else:
            continue
        print(d["id"], d["name"], d["field"])
    with open(os.path.join(DATA, "catalog.generated.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(catalogue, f, ensure_ascii=False, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1])
