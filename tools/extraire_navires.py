"""
NAVIRES DE COMMERCE — ecrit `src/data/navires.generated.json`.

Vitesse, emplacements de cale, entretien des trois coques du joueur, taille d'une pile, et duree
du passage entre provinces, lus dans assets.xml, templates.xml et properties.xml (config.rda).

Usage : python tools/extraire_navires.py <dossier contenant les trois fichiers extraits>
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COQUES = {"37222": "Pentécontère", "37223": "Trirème", "37224": "Quinquérème"}
ARGENT = "1010017"


def lire(nom):
    with open(os.path.join(sys.argv[1], nom), encoding="utf-8", errors="replace") as f:
        return re.sub(r">\s+<", "><", f.read())


def champ(texte, nom):
    m = re.search(rf"<{nom}>([^<]*)</{nom}>", texte)
    return m.group(1) if m else None


assets, modeles, proprietes = lire("assets.xml"), lire("templates.xml"), lire("properties.xml")
modele = modeles[modeles.index("<Name>NavalUnit</Name>"):]
modele = modele[:modele.index("</ItemContainer>")]
navires = []
for guid, nom in COQUES.items():
    # l'asset qui DECLARE ce GUID, pas ceux qui le citent
    debut = assets.index(f"<Standard><GUID>{guid}</GUID>")
    a = assets[debut:assets.index("</Asset>", debut)]
    entretien = re.search(rf"<Maintenances>.*?<Product>{ARGENT}</Product><Amount>(\d+)</Amount>", a)
    navires.append({
        "guid": guid, "nom": nom, "vitesse": float(champ(a, "BaseSpeed")),
        "cales": int(champ(a, "SlotCount") or champ(modele, "SlotCount")), "entretien": int(entretien.group(1)),
        "modules": int(champ(a, "MaximumModificationCount")),
    })
pile = re.search(r"<ItemContainer>.*?<StackLimit>(\d+)</StackLimit>", proprietes)
passage = re.search(r"<SessionTransferFeature>.*?</SessionTransferFeature>", assets).group(0)
sortie = {
    "navires": navires, "pile": int(pile.group(1)),
    "passage": {"secondes": int(champ(passage, "DefaultTransferTime")) / 1000, "vitesse": float(champ(passage, "ReferenceUnitSpeed"))},
}
with open(os.path.join(HERE, "src", "data", "navires.generated.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(sortie, f, ensure_ascii=False, indent=1)
print(json.dumps(sortie, ensure_ascii=True))
