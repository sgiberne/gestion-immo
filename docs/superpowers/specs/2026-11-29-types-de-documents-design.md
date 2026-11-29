# Types de documents gérés par l'utilisateur

« (mon choix) » signale une décision prise pendant la rédaction, à corriger au besoin.

## Intention

Ajouter ses propres types de documents (aujourd'hui, trois types fixes), les renommer et les
supprimer, comme les catégories, et changer le type d'un document déjà présent.

## Approches

| Approche | Pour | Contre |
|---|---|---|
| A. Saisir un nouveau type en ajoutant un document | rien à gérer | pas de renommage, pas de type créé à l'avance |
| **B. Liste de types à gérer (retenue)** | créer, renommer, supprimer | plus de travail ; renommer déplace des fichiers |

## Règles

- Les types sont communs à tous les logements (mon choix). Les trois actuels sont créés d'office.
- Un type qui a des documents (de n'importe quel logement) ne peut pas être supprimé.
- Renommer un type déplace ses documents dans le dossier du nouveau nom, **sur les deux stockages**,
  pour tous les logements.
- Nom de 1 à 80 caractères. Refusé s'il existe déjà, sans tenir compte de la casse, ou s'il donnerait
  le même nom de dossier qu'un autre (mon choix). Pas de fusion de deux types.

### Documents du syndic (mon choix)

Chaque type issu du syndic retient le nom du classeur d'origine, même après renommage : si
« Assemblées Générales » devient « AG », les prochains documents de ce classeur vont dans « AG ».

- Un classeur inconnu crée son type dans la liste.
- Un type du syndic sans document peut être supprimé ; il réapparaît si le syndic publie dans ce
  classeur.

### Quand le renommage est refusé

- La clé est configurée mais absente, ou appartient à une autre base (mon choix, comme pour la
  suppression d'un document) : sinon les fichiers de la clé resteraient dans l'ancien dossier.
- Un stockage refuse un déplacement : tout est remis en place, le nom ne change pas.

Après un renommage, la base est copiée sur la clé. Une copie de base **antérieure** au renommage
désigne les anciens dossiers : la restaurer ferait apparaître ces documents comme manquants.

Un fichier présent dans l'ancien dossier sans être un document (« (ancien …) », fichier posé à la
main) y reste (mon choix).

## Changer le type d'un document

- Possible pour tous les documents, manuels et du syndic (mon choix). Un document du syndic garde son
  nouveau type : les synchronisations suivantes ne le remettent pas dans celui du classeur.
- Le fichier est déplacé dans le dossier du nouveau type sur les deux stockages, avec les mêmes refus
  et le même retour arrière que pour un renommage. Un homonyme à l'arrivée donne « (2) ».
- La dépense déjà créée n'est pas touchée.
- Sur la page Documents, la colonne Type est une liste déroulante (mon choix) ; le changement est
  appliqué dès la sélection.

## Interface

Un bouton « Types de documents » sur la page Documents ouvre la liste, présentée comme la page
Catégories (mon choix, plutôt qu'une entrée de plus dans le menu) :

```
Types de documents                                   [Nouveau type…]  [Ajouter]
Assemblées Générales               5 document(s)     [Modifier]
Assurance                          0 document(s)     [Modifier] [✕]
Relevés des charges et produits   19 document(s)     [Modifier]
```

Le formulaire d'ajout d'un document propose cette liste.

## Hors périmètre

Changer le nom, la date ou le logement d'un document ; types propres à un logement ; types dans l'export JSON.

## Vérification

Tests : ajout, doublons, suppression refusée ou acceptée, renommage avec déplacement sur les deux
stockages, refus sans clé, retour arrière si un déplacement échoue, document du syndic publié après
renommage de son type, changement de type d'un document (et son maintien après synchronisation),
migration d'une base qui a déjà des documents.
