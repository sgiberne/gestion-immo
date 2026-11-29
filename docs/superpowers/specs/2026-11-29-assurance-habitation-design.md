# Dépense automatique de l'assurance habitation, avec une part par logement

## Intention

Un avis d'échéance d'assurance habitation ajouté à la main crée sa dépense, comme un avis de taxes foncières. Un même avis peut couvrir deux logements : chaque logement règle la part du montant qu'il paie, en pourcentage.

## Objectifs et limites

- Le type « Assurance habitation » fonctionne comme « Avis de taxes foncières ».
- Par logement et par type, on peut fixer la part du montant lu, en pourcentage. Par défaut, 100 %.
- Un changement de part ne touche pas les dépenses déjà créées.
- Aucune opération ni règle récurrente n'est supprimée.
- Hors sujet : appels de fonds, documents du syndic, paiement fractionné, contrôle que les parts des logements font 100 %.

## Approches

- **Réglage par logement, saisi à part.** Automatique, mais loin du type qu'il concerne.
- **Question à chaque ajout.** Visible à chaque fois, mais un champ de plus à vérifier.
- **Dans le type de document, commun à tous les logements.** Simple, mais faux avec deux logements assurés différemment.
- **Dans le type de document, une valeur par logement. Choix retenu.**
- Un type par logement : il faudrait reconnaître plusieurs noms, et chaque logement verrait ceux des autres.

Valeur : « diviser par » un entier ne permet pas un partage 70 / 30 ; **un pourcentage est retenu**.

Pour la réalisation : un seul mécanisme pour les deux types, chacun avec ses repères de lecture, plutôt qu'une copie du module des taxes.

## Comportement

**Comme les avis de taxes foncières** :
- documents ajoutés à la main de ce type (casse ignorée), traités à l'ajout puis à chaque synchronisation, une seule fois ;
- dépense au libellé du document ; une dépense de même logement, catégorie, date et montant compte comme déjà saisie ;
- type créé au démarrage s'il manque, ni renommé ni supprimé ; le type d'un document manuel n'y entre ni n'en sort ; il n'est jamais présélectionné à l'ajout ;
- en cas d'échec de lecture, le document affiche la raison, sans dépense.

**Catégorie** : « Assurance habitation », créée au besoin.

**Lecture** (relevée sur un seul avis réel) :
- montant : le bloc « montant » à droite de « MONTANT À PAYER », à sa hauteur. Le fichier réel restitue « € » par « ¤ » : les deux sont acceptés ;
- date : le bloc « avant le JJ/MM/AAAA » sous le même libellé ;
- toute autre disposition, plusieurs montants possibles ou un montant nul : échec avec message, jamais de montant deviné.

**Explication sous la liste des types et au survol** :

> « Assurance habitation » ne peut être ni renommé ni supprimé : l'application reconnaît les avis à ce nom pour créer la dépense à partir du « Montant à payer ».

Le message de doublon qui invite à supprimer puis rajouter nomme le type concerné.

## Part par logement

Dans « Types de documents », sur la page Documents d'un logement :

```
Types de documents
Nom                       Utilisation    Part pour Boulevard de tassigny
Assurance habitation      1 document     [ 50 ] %
Avis de taxes foncières   3 documents    [    ] %
Assemblées Générales      0 document     —
```

- Le champ n'existe que pour les deux types qui créent une dépense. Il reste modifiable bien que leur nom soit verrouillé.
- Vide = 100 %. Sinon un nombre supérieur à 0 et au plus 100, avec au plus deux décimales (virgule ou point).
- La valeur vaut pour le logement affiché seulement.
- Montant de la dépense = montant lu × part, arrondi au centime. La colonne « Dépense » montre ce montant.
- La part utilisée est celle en vigueur quand le document est traité. La changer ensuite ne modifie rien d'existant ; supprimer puis rajouter un avis n'efface pas son ancienne opération.
- Un même avis couvrant deux logements s'ajoute dans chacun.

## Contraintes

- Base existante compatible ; les taxes foncières se comportent comme aujourd'hui tant qu'aucune part n'est saisie.
- Supprimer un logement efface aussi ses réglages.
- Tests avec des PDF fictifs : aucun avis réel dans le dépôt. La lecture est contrôlée une fois sur l'avis réel, en lecture seule.

## Conséquences acceptées

- **Un avis « Assurance habitation » déjà présent au moment de la mise à jour est traité aussitôt, à 100 %.** Pour l'éviter : le supprimer avant la mise à jour, saisir la part, puis le rajouter. Cela vaut sur le Mac comme sur le Raspberry.
- Le total des parts n'est pas vérifié et, avec les arrondis, la somme des dépenses peut différer d'un centime.
- Les parts ne sont pas dans l'export JSON, comme les documents.

## Laissé à la réalisation

Découpage des modules, table des parts, messages d'erreur, mise à jour de README et CLAUDE.md.
