"""
ENCLOS ET CHAMPS PAR DEFAUT — produit src/data/enclos.generated.json.

Le catalogue ne garde que `ModuleOwner/ModuleLimits/Main/Limit`. Pour une ferme c'est un nombre de
cases, mais pour un elevage (`FarmType` = AnimalFarm) c'est un nombre d'ENCLOS, chacun avec son
emprise (`.ifo` du module). Et une ferme qui ne declare rien herite de la limite de son template
(Ferme de chanvre du Latium).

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
    enclos, champs = {}, {}
    for d in catalogue:
        a = assets.get(str(d.get("guid")))
        mo = a.find("Values/ModuleOwner") if a is not None else None
        module = assets.get(mo.findtext("ConstructionOptions/Item/ModuleGUID") or "") if mo is not None else None
        if module is None:
            continue
        n = int(mo.findtext("ModuleLimits/Main/Limit") or limite_tpl.get(a.findtext("Template")) or 0)
        if mo.findtext("FarmType") == "AnimalFarm":
            cfg = next(module.iter("Filename")).text
            fh, f = archives.find(re.sub(r"\.cfg$", ".ifo", cfg))
            taille = bc.parse_ifo_size(rda.extract_data(fh, f))
            enclos[d["id"]] = {"n": n, "w": taille["w"], "h": taille["h"]}
            rayon = mo.findtext("ModuleBuildRadius")
            if rayon:
                enclos[d["id"]]["rayon"] = int(rayon)
        elif mo.findtext("FarmType") == "PlantFarm" and n and not d.get("field"):
            champs[d["id"]] = n
    with open(os.path.join(DATA, "enclos.generated.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"enclos": enclos, "champs": champs}, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")
    print(enclos, champs)


if __name__ == "__main__":
    main(sys.argv[1])
