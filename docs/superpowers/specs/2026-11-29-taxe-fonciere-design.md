# Avis de taxes foncières et évolution des montants par année

## Intention

Quand un avis de taxes foncières est ajouté à la main, l'application lit la somme à payer et crée la dépense, comme pour les appels de fonds. L'avis remplace la règle récurrente « Taxe foncière » comme source de ces dépenses ; l'utilisateur supprime lui-même cette règle, une fois.

La page d'accueil montre en plus l'évolution des montants d'une année à l'autre.

## Objectifs et limites

- Un document **ajouté à la main**, de type « Avis de taxes foncières », crée sa dépense sans autre action.
- Ajouter deux fois le même document donne un seul document et une seule opération.
- **L'application ne touche pas aux règles récurrentes** : l'utilisateur supprime la règle « Taxe foncière » depuis la page des opérations récurrentes.
- **Aucune opération n'est supprimée par l'application** : l'utilisateur s'en charge.
- Le type « Avis de taxes foncières » ne peut pas être modifié, ni celui d'un document de ce type, et l'interface dit pourquoi.
- La page d'accueil montre les montants d'une catégorie année par année.
- Hors sujet : documents du syndic, autres impôts, mensualisation, échéanciers.

## Approches

- **A. Traiter au moment de l'ajout seulement.** Direct, mais l'avis 2026 déjà ajouté serait ignoré et une panne passagère ne serait pas retentée.
- **B. Étape de traitement, comme les appels de fonds.** Lancée dès l'ajout puis à chaque synchronisation ; chaque avis traité une seule fois, résultat visible dans la liste des documents.

**Choix : B.**

## Comportement

**Documents concernés** : source manuelle, type « Avis de taxes foncières » (casse ignorée, un type écrit autrement n'est pas renommé), pas encore traités (`expense_status` vide).

**Lecture du PDF** :
- montant : le bloc de texte « montant € » placé sous « Somme à payer », dans la même colonne (d'après sa position : un nombre voisin ou d'une autre colonne n'est jamais pris) ;
- date : « Date limite de paiement : JJ/MM/AAAA ». La date saisie pour le document ne sert pas.

**Dépense** : logement du document, catégorie « Taxe foncière » (créée au besoin), date limite de paiement, montant lu, libellé = nom du document.

**Déjà saisie** : une dépense de même logement, catégorie, date et montant est rattachée au document au lieu d'en créer une seconde. Une dépense supprimée ensuite n'est pas recréée.

**Échec** (PDF illisible, montant ou date introuvables, montant nul) : le document affiche la raison ; aucune dépense.

**Type protégé** : « Avis de taxes foncières » ne peut être ni renommé ni supprimé (refus du serveur et boutons désactivés). Il est créé au démarrage s'il manque. Sous la liste des types :

> « Avis de taxes foncières » ne peut être ni renommé ni supprimé : l'application reconnaît les avis à ce nom pour créer la dépense à partir de la « Somme à payer ».

**Type des documents verrouillé** :
- le type d'un document « Avis de taxes foncières » ne peut pas être changé : sur la page Documents, un texte remplace la liste déroulante, avec la même explication au survol et sous la liste des types ;
- aucun autre document ne peut passer à ce type : il n'est proposé qu'à l'ajout. Sinon un clic par erreur serait sans retour ;
- le serveur refuse les deux cas ;
- ce verrou ne concerne que les documents ajoutés à la main : ceux du syndic ne sont jamais traités et ne peuvent pas être supprimés, un verrou serait sans issue ;
- les autres types restent modifiables comme aujourd'hui.

Un avis ajouté par erreur se corrige en le supprimant puis en rajoutant le fichier. Sa dépense reste dans les opérations.

## Même document ajouté deux fois

- À l'ajout manuel, quel que soit le type : si un document du même logement a exactement le même contenu, l'ajout est refusé avec « Ce document est déjà présent : « nom ». ». Rien n'est écrit.
- Pour les avis : une dépense de même logement, catégorie « Taxe foncière », date et montant est rattachée même si un autre avis la référence déjà. Un avis retéléchargé, au contenu légèrement différent, donne donc un second document mais pas de seconde opération.
- Les appels de fonds ne changent pas.

## Évolution par année (page d'accueil)

Une nouvelle carte « Évolution par année », sous l'histogramme mensuel :

```
Évolution par année   [ Taxe foncière ▾ ]

 2024  ██████████         … €
 2025  ██████████████     … €
 2026  ████████           … €
```

- Une liste choisit la catégorie parmi celles qui ont des opérations dans le logement courant ; « Taxe foncière » par défaut, sinon la première. Le choix est gardé tant que l'application reste ouverte.
- Une barre par année, avec son total : de la première à la dernière année ayant une opération de la catégorie (une année vide entre les deux s'affiche à 0, sauf dans un trou de plus de 10 ans, signe d'une année mal saisie).
- Dépenses et rentrées sont des barres séparées, aux couleurs habituelles, si la catégorie a les deux.
- Seules les opérations saisies comptent : pas d'aperçu, et l'année en cours reste partielle. Le « Mois affiché » n'a pas d'effet sur cette carte.
- Sans aucune opération : « Aucune opération. »

**Approches** : une catégorie au choix (**retenue**, sert aux taxes comme aux appels de fonds) ; la taxe foncière seule (une seule année de données aujourd'hui) ; le total de toutes les dépenses et rentrées (la taxe foncière y serait noyée).

## Contraintes

- Base existante compatible (le type y existe déjà sous ce nom).
- Le traitement lancé à l'ajout et une synchronisation en cours ne doivent pas créer deux dépenses : revérifier l'état du document dans la transaction.
- Un échec du traitement ne fait pas échouer l'ajout du document.
- La copie de la base sur la clé suit le traitement.
- Tests avec des PDF fictifs : aucun avis réel dans le dépôt.

## Conséquences acceptées

- Une fois la règle supprimée, l'aperçu de l'année suivante n'affiche plus la taxe foncière avant l'ajout de son avis.
- Tant qu'elle existe, la règle ajoute sa propre opération à côté de celle d'un avis dont le montant ou la date diffère.
- Le graphique de la taxe foncière n'aura qu'une barre tant que les anciens avis ou opérations ne sont pas ajoutés.

## Laissé à la réalisation

Découpage des modules (la création de dépense est à partager avec `fundCallExpenses.ts` ; le graphique annuel a son propre module), messages d'erreur, mise à jour de README et CLAUDE.md.
