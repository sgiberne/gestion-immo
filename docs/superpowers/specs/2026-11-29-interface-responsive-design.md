# Interface responsive, style « A · Clair »

## Intention

L'application doit être lisible et utilisable sur ordinateur, tablette et téléphone. Le style retenu est « A · Clair » de la [maquette](https://claude.ai/artifact/WqccxGsX4BtdNGVZWqmzvy), avec la réorganisation de l'accueil qu'elle montre.

## Objectifs

- Aucun défilement horizontal de 360 px de large jusqu'à l'ordinateur.
- Toutes les fonctions et informations actuelles restent accessibles sur chaque appareil.
- Sur téléphone, ajouter une opération se fait en un geste depuis l'accueil.

## Hors périmètre

- Aucun changement du serveur, de l'API ou des données.
- Pas de nouvelle fonction métier, de thème sombre, de mode hors ligne ni d'installation comme application.
- Pas de framework d'interface.

## Approches

1. **Habillage et responsive seulement** : nouveau style et nouveau menu, accueil inchangé. Rapide et peu risqué, mais l'accueil reste moins lisible que la maquette.
2. **Tout ce que montre la maquette** : le point 1, plus l'accueil réorganisé, les barres par catégorie et le bouton « + Opération ». Plus long.

**Choix : l'approche 2.**

## Contraintes

- Interface en français, thème clair, TypeScript sans framework.
- Police de l'appareil, aucune ressource chargée depuis internet. Icônes en SVG dans la page.
- Texte au contraste d'au moins 4,5:1 ; zones tactiles d'au moins 44 px sur téléphone et tablette.
- `npm run lint`, `npx tsc` et `npm test` restent verts.

## Largeurs et menu

| Largeur | Menu |
|---|---|
| 1000 px et plus | à gauche, icône et libellé |
| 600 à 999 px | colonne étroite à gauche, icône et petit libellé |
| moins de 600 px | barre en bas : Accueil, Opérations, Documents, Plus |

- « Plus » ouvre la liste Récurrentes, Catégories, Logements ; il est marqué actif sur ces pages.
- La pastille des nouveaux documents reste sur « Documents ».
- Le choix du logement est en haut de page, à toutes les largeurs.
- L'état de la sauvegarde de la base reste en bas du contenu, au-dessus de la barre sur téléphone.

## Accueil, dans l'ordre

1. Titre : le mois affiché, le sélecteur de mois et, hors téléphone, « Ajouter une opération ».
2. Trois chiffres clés :
   - solde de l'année, avec le solde du mois en dessous ;
   - dépenses du mois, avec le total de l'année en dessous ;
   - rentrées du mois, avec le total de l'année en dessous.

   Sur téléphone, le solde prend toute la largeur. Un solde garde son signe et sa couleur.
3. Graphique mensuel des dépenses et rentrées, avec « Voir le tableau ».
4. Dépenses par catégorie, puis rentrées par catégorie, pour l'année : barres horizontales d'une seule couleur, triées par montant, avec montant et pourcentage. Toutes les catégories sont listées ; plus de regroupement « Autres ». Les camemberts disparaissent.
5. Les 5 opérations les plus récentes du logement, avec un lien vers toutes les opérations.
6. Évolution par année.
7. Aperçu de l'année suivante.

Sur ordinateur, les blocs 3 et 4 sont côte à côte.

## Listes

Opérations, règles récurrentes, documents, catégories, logements, types de documents et syndics : sur téléphone (et sur tablette quand les colonnes ne tiennent pas), chaque ligne devient un petit bloc. Toutes les colonnes et actions sont conservées, y compris celles que la maquette ne montre pas (source, date d'ajout, présence locale et sur la clé, type, part, suppression). Les valeurs sans en-tête visible restent compréhensibles (libellé ou texte explicite).

## Saisie d'une opération

- Sur la page Opérations, le formulaire est replié derrière « Ajouter une opération ».
- « Modifier » l'ouvre ; il se referme après l'enregistrement ou « Annuler ».
- En ajout, il reste ouvert après chaque opération pour en saisir plusieurs, avec un bouton « Fermer ».
- Sur téléphone, un bouton flottant « + Opération » figure sur l'accueil et les opérations ; il ouvre le formulaire. Il ne masque pas la dernière ligne.

## Laissé à la réalisation

- Les pages non dessinées (Récurrentes, Catégories, Logements) reprennent les mêmes cartes, boutons et listes.
- Le graphique mensuel doit rester lisible à 360 px (l'actuel réduit son texte avec la largeur) et donner les montants au toucher.
- Découpage : le style est réparti par responsabilité (base, mise en page et menu, formulaires, listes, graphiques). Aucun fichier ne dépasse environ 300 lignes ; `src/pages/documents.ts` (272 lignes) est découpé avant d'être modifié.

## Vérification

- Tests Vitest des calculs nouveaux (chiffres clés, barres par catégorie, dernières opérations).
- Contrôle de chaque page dans un navigateur à 390, 820 et 1280 px, sur une base d'essai.
- `CLAUDE.md` est mis à jour (graphiques, couleurs, fichiers).
