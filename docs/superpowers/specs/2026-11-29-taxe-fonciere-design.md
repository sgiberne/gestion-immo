# Dépense automatique des avis de taxes foncières

## Intention

Quand un avis de taxes foncières est ajouté à la main, l'application lit la somme à payer et crée la dépense, comme pour les appels de fonds. L'avis remplace la règle récurrente « Taxe foncière » comme source de ces dépenses.

## Objectifs et limites

- Un document **ajouté à la main**, de type « Avis de taxes foncières », crée sa dépense sans autre action.
- La règle récurrente « Taxe foncière » du logement est supprimée.
- **Aucune opération n'est supprimée par l'application** : l'utilisateur s'en charge.
- Le type « Avis de taxes foncières » ne peut pas être modifié, et l'interface dit pourquoi.
- Hors sujet : documents du syndic, autres impôts, mensualisation, échéanciers.

## Approches

- **A. Traiter au moment de l'ajout seulement.** Direct, mais l'avis 2026 déjà ajouté serait ignoré et une panne passagère ne serait pas retentée.
- **B. Étape de traitement, comme les appels de fonds.** Lancée dès l'ajout puis à chaque synchronisation ; chaque avis traité une seule fois, résultat visible dans la liste des documents.

**Choix : B.**

## Comportement

**Documents concernés** : source manuelle, type exactement « Avis de taxes foncières », pas encore traités (`expense_status` vide). Un document dont on change le type pour celui-ci est traité à la synchronisation suivante ; en sortir un document ne retire pas sa dépense.

**Lecture du PDF** :
- montant : premier montant suivi de « € » après « Somme à payer ». Dans l'avis réel, il est trois lignes plus bas, des textes d'une autre colonne entre les deux ;
- date : « Date limite de paiement : JJ/MM/AAAA ». La date saisie pour le document ne sert pas.

**Dépense** : logement du document, catégorie « Taxe foncière » (créée au besoin), date limite de paiement, montant lu, libellé = nom du document.

**Déjà saisie** : même règle que les appels de fonds. Une dépense de même logement, catégorie, date et montant, qu'aucun document ne référence, est rattachée au document au lieu d'en créer une seconde. Une dépense supprimée ensuite n'est pas recréée.

**Règle récurrente** : après une dépense créée ou rattachée, dans la même transaction, toutes les règles de **dépense** de la catégorie « Taxe foncière » de ce logement sont supprimées. Leurs opérations restent.

**Échec** (PDF illisible, montant ou date introuvables, montant nul) : le document affiche la raison ; ni dépense ni suppression de règle.

**Type protégé** : « Avis de taxes foncières » ne peut être ni renommé ni supprimé (refus du serveur et boutons désactivés). Il est créé au démarrage s'il manque. Sous la liste des types :

> « Avis de taxes foncières » ne peut être ni renommé ni supprimé : l'application reconnaît les avis à ce nom pour créer la dépense à partir de la « Somme à payer » et supprimer la règle récurrente « Taxe foncière ».

Changer le type d'un document donné reste possible.

## Contraintes

- Base existante compatible (le type y existe déjà sous ce nom).
- Le traitement lancé à l'ajout et une synchronisation en cours ne doivent pas créer deux dépenses : revérifier l'état du document dans la transaction.
- Un échec du traitement ne fait pas échouer l'ajout du document.
- La copie de la base sur la clé suit le traitement.
- Tests avec des PDF fictifs : aucun avis réel dans le dépôt.

## Conséquences acceptées

- Sans règle, l'aperçu de l'année suivante n'affiche plus la taxe foncière avant l'ajout de son avis.
- Une règle « Taxe foncière » recréée à la main sera supprimée à l'avis suivant.

## Laissé à la réalisation

Découpage des modules (la création de dépense est à partager avec `fundCallExpenses.ts`), messages d'erreur, mise à jour de README et CLAUDE.md.
