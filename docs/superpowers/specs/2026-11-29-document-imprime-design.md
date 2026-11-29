# Documents : case « Imprimé » (petit changement)

## Intention

Savoir d'un coup d'œil, sur la liste des documents, si un document a déjà été imprimé.

## Comportement

- Une colonne « Imprimé » avec une case à cocher sur chaque ligne de la page Documents.
- La case est décochée quand un document est ajouté (à la main ou par la synchronisation du syndic). Les documents déjà présents démarrent décochés.
- L'utilisateur la coche lui-même après impression, et peut la décocher. L'état est enregistré aussitôt.
- En cas d'échec de l'enregistrement : message d'erreur, et la case revient à l'état enregistré.

## Hors périmètre

Pas de bouton d'impression, pas de coche automatique, pas de date d'impression, pas de filtre ni de « tout cocher ».

## Approches

1. **Case à cocher simple** : la plus légère ; ne dit pas quand. **Choisie** : elle répond au besoin.
2. Case plus date de coche : indique quand, mais la date est celle de la coche et la colonne s'élargit.
3. Bouton « Imprimer » qui coche : le navigateur ne dit pas si l'impression a eu lieu, la coche pourrait mentir.

## Réalisation (choix de Claude)

- Colonne `printed` (0/1, défaut 0) dans la table `documents`, ajoutée par une migration conditionnelle compatible avec une base existante.
- L'état est dans la base, donc dans sa copie sur la clé ; l'export JSON ne contient pas les documents.
- La base est recopiée sur la clé après un changement, comme pour les autres modifications de documents.
- La case se coche même sans la clé : aucun fichier n'est touché.
- Route et découpage du code : laissés au plan. Tests d'intégration : état initial, cocher, décocher, valeur invalide, document inconnu, conservation après un changement de type.
