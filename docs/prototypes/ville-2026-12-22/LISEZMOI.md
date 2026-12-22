# Prototype du moteur de ville « services d'abord » (22/12/2026)

`ville.ts.txt` : le moteur (TypeScript, sans dépendance nouvelle). Les autres fichiers extraient une
île, lancent plusieurs graines, contrôlent le résultat et dessinent la comparaison. Extension
`.txt` pour rester hors de la compilation et des tests tant que rien n'est intégré.

Route pavée, mêmes services exigés et même comptoir que « Ma commande », hauteurs comprises :

| Île | Commandé | Services, moteur actuel | Services, prototype | En pâté, avant → après |
|---|---|---|---|---|
| roman_island_extralarge_02 | 665 | 100 | 43 | 58 → 0 % |
| roman_island_medium_01 | 450 | 46 | 34 | 7 → 0 % |
| roman_island_small_06 | 200 | 35 (165 maisons posées) | 16 (200 posées) | 60 → 0 % |
| celtic_island_large_07 | 700 | 71 | 49 | 25 → 18 % |

Meilleur de 26 à 164 plans par île (trois processus de 28 s). Contrôle séparé : toutes les
maisons du plan retenu sont complètes, eau et comptoir raccordés, aucun chevauchement.

Limites : un seul palier par plan ; pas d'ouvriers, d'emplacements ni de production ; pas de
diagonales ; un des trois plans contrôlés sur extralarge_02 avait une citerne sèche.
