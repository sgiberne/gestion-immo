# Documents : liste, téléchargement quotidien et double sauvegarde

« (mon choix) » signale une décision prise pendant la rédaction, à corriger au besoin.

## Intention

Ne pas perdre les documents du logement. L'application tourne sur un Raspberry Pi : un premier
exemplaire est sur la carte SD, un second sur une clé USB branchée au Raspberry, pour le cas où la
carte SD ne fonctionne plus. La base de données est elle aussi copiée sur la clé.

## Objectifs

- La page Documents liste les documents du logement sélectionné : type, nom, source, date d'ajout,
  présence en local, présence de la 2ᵉ sauvegarde, avec une pagination par année.
- Une fois par jour, les documents du syndic absents en local sont téléchargés, puis copiés sur le
  second stockage. Un bouton force cette synchronisation.
- Ajout manuel de documents, sauvegardés aux deux endroits.
- Les deux chemins de stockage sont paramétrables.
- Les appels de fonds du syndic créent automatiquement leur dépense.
- L'interface indique si la base est sauvegardée sur la clé.

## Hors périmètre et à éviter

- Hors périmètre : stockage distant (cloud, NAS), documents dans l'export/import JSON, formats autres
  que PDF (mon choix), modification d'un document après son ajout (mon choix : supprimer et rajouter).
- À éviter : afficher « sauvegardé » alors que rien n'est sur la clé ; écrire sur la carte SD à la
  place d'une clé absente ; écraser la sauvegarde de la clé avec une base neuve.

## Contraintes

- Node ≥ 22.13, aucune dépendance native ; interface et messages en français.
- Migration compatible avec la base existante (la table `external_documents` contient déjà des
  documents relevés).
- La clé peut être en FAT32 ou exFAT (noms de fichiers restreints, casse ignorée).
- Les versions déployées sont dans des dossiers distincts : les documents doivent vivre hors du code.
- Fichiers de 300 lignes au plus ; tests sans toucher aux vraies données ni au vrai site.

## Approches

| Approche | Pour | Contre |
|---|---|---|
| **A. Liste dans la base, fichiers dans des dossiers (retenue)** | un seul mécanisme, tout est suivi, testable sans clé | la clé seule ne dit pas tout sans la base (d'où sa copie) |
| B. Dossiers seuls, sans liste en base | la clé se suffit à elle-même | source, date d'ajout et dépenses n'y tiennent pas |
| C. Copie sur la clé par un script système | moins de code dans l'application | bouton, restauration et alertes dépendent d'un second mécanisme |

## Réglages

Dans le `.env` (modèle dans `.env.example`) :

- `DOCUMENTS_DIR` : premier stockage. Défaut : `<DATA_DIR>/documents`.
- `SECOND_STORAGE_DIR` : dossier de la clé, par exemple `/media/cle/gestion-immo`. Vide : la page
  indique « 2ᵉ sauvegarde non configurée », le reste fonctionne.

Chemins absolus sur le Raspberry, comme `DATA_DIR`.

## Disposition des fichiers

```
<DOCUMENTS_DIR>/{logement}/{année}/{type}/{nom}.pdf

<SECOND_STORAGE_DIR>/.gestion-immo-cle                          témoin
<SECOND_STORAGE_DIR>/documents/{logement}/{année}/{type}/{nom}.pdf
<SECOND_STORAGE_DIR>/base/immo-AAAA-MM-JJ.db
```

- `{année}` est celle de la date du document ; `sans-date` s'il n'en a pas (mon choix).
- Chaque partie du chemin est nettoyée pour FAT32/exFAT (reprendre `safeName` de `server/zip.ts`, qui disparaît avec le ZIP) et
  limitée en longueur. Deux documents de même nom au même endroit : ` (2)`, ` (3)`, sans tenir compte
  de la casse.
- Le chemin relatif est fixé à l'ajout et enregistré. Renommer un logement ne déplace pas les
  fichiers existants ; les nouveaux vont dans le nouveau dossier (mon choix).
- Une écriture passe par un fichier temporaire puis un renommage : jamais de fichier à moitié écrit
  sous le nom final.

### Témoin de la clé (mon choix)

La clé n'est utilisée que si `.gestion-immo-cle` existe : on le crée une fois (`touch`). Clé non
montée, le fichier est absent et **rien n'est écrit**.

À la première utilisation, l'application y inscrit l'identifiant de sa base (identifiant aléatoire
créé par la migration). Si le témoin porte un autre identifiant, la clé n'est ni lue ni écrite et la page affiche
« Cette clé contient la sauvegarde d'une autre base ». Cela protège la sauvegarde quand on
réinstalle sur une carte neuve avant d'avoir repris la base.

## Documents

Chaque document appartient à un logement et porte : nom, type, source (`syndic` ou `manuel`), date du
document, date d'ajout (jour où l'application l'a enregistré), chemin, taille, identifiant sur le
site du syndic le cas échéant, état de la dépense.

**Types** : « Assemblées Générales », « Règlement de copropriété », « Relevés des charges et
produits ». Ce sont les noms des classeurs du syndic : un document du syndic prend le nom de son
classeur. Un classeur d'un autre nom donne son nom comme type (mon choix). L'ajout manuel propose
les trois types.

**Logement du syndic** : un seul logement correspond au compte du syndic. On le choisit sur la page
Documents ; s'il n'y a qu'un logement, il est pris d'office (mon choix). Tant qu'il n'est pas choisi,
rien n'est téléchargé et la page le dit. En changer n'affecte que les documents à venir.

Un logement qui contient des documents ne peut pas être supprimé (409) (mon choix).

## Synchronisation

Une seule opération, dans cet ordre :

1. **Télécharger** (site configuré et logement du syndic choisi) les PDF du site absents des deux
   stockages. Le site reste la liste de référence de ce qui existe ; un document retiré du site est
   conservé.
2. **Restaurer** : un fichier absent du premier stockage mais présent sur la clé est recopié.
3. **Créer les dépenses** des appels de fonds pas encore traités.
4. **Copier sur la clé** tout fichier qui n'y est pas (retards compris).
5. **Copier la base** sur la clé.

- Déclenchement : au démarrage puis toutes les heures. Le site n'est relevé qu'une fois par jour
  (après un échec, nouvel essai à l'heure suivante) ; les étapes 2 à 5 ont lieu à chaque passage
  (mon choix : une clé rebranchée est rattrapée dans l'heure).
- Bouton **« Synchroniser maintenant »** : tout, y compris un nouveau relevé du site. Il affiche que
  la synchronisation est en cours, puis son résultat et ses erreurs.
- Une seule synchronisation à la fois.
- L'échec d'un document n'empêche pas les autres ; il est signalé.
- Un fichier est « présent » s'il existe avec la taille enregistrée. Sinon il est repris de l'autre
  stockage.
- Un document manuel absent des deux stockages reste dans la liste, marqué absent.

## Dépenses automatiques

- Concernent les documents du **syndic** dont le nom contient « appel(s) de fonds ». Un ajout manuel
  ne crée jamais de dépense.
- Montant lu dans le PDF (`pdfAnalysis.ts`), date = date du document, libellé = son nom (limité à
  80 caractères), catégorie « Appel de fonds » créée au besoin.
- Pas de doublon : une dépense de cette catégorie, de même date et même montant, compte comme déjà
  saisie. Chaque dépense ne couvre qu'un document, y compris d'une synchronisation à l'autre.
- Chaque document est traité **une seule fois** : une dépense supprimée ou modifiée n'est pas recréée.
- Montant introuvable ou document sans date : l'échec est enregistré et affiché, à saisir à la main.
- La première synchronisation traite aussi les appels de fonds déjà publiés.

## Sauvegarde de la base

- À la fin de chaque synchronisation et après un ajout ou une suppression de document, une copie
  cohérente de la base (`VACUUM INTO`) est écrite dans `base/immo-AAAA-MM-JJ.db` : celle du jour est
  remplacée, les 30 plus récentes sont conservées (mon choix : plutôt que recopier la sauvegarde
  prise au démarrage, qui ignorerait les documents du jour).
- Les saisies faites après la dernière synchronisation de la journée ne sont sur la clé qu'au passage
  suivant (une heure au plus).
- La sauvegarde quotidienne dans `data/backups/` reste inchangée.

## Interface

### Page Documents

```
Documents — Appartement Lyon     [Synchroniser maintenant]  [Ajouter un document]
Compte du syndic : [Appartement Lyon ▾]
◀ 2025   2026
Date doc.   Type             Nom                      Source  Ajouté le   Local  2ᵉ   Dépense
21/09/2026  Relevés des ch.  Appels de fonds 4e tr.   syndic  29/11/2026   ✓     ✓    412,30 €
08/07/2026  Relevés des ch.  Appels de fonds 3e tr.   syndic  29/11/2026   ✓     ✓    ⚠ montant introuvable
12/05/2026  Assemblées Gén.  PV d'AG                  manuel  12/05/2026   ✓     ✗    —            [Supprimer]
```

- Une année à la fois, la plus récente par défaut, comme l'historique des opérations. Tri par date de
  document décroissante. Les documents sans date sont sous « Sans date ».
- Cliquer sur le nom ouvre le PDF (depuis la clé si le fichier local manque) (mon choix).
- Colonne Dépense : montant créé, « déjà saisie », « supprimée », erreur, ou « — ».
- Avertissement en tête de page si la 2ᵉ sauvegarde n'est pas configurée, la clé absente ou refusée,
  ou si la dernière vérification du syndic a échoué.
- **Ajout manuel** : fichier PDF (30 Mo au plus, mon choix), nom (prérempli avec celui du fichier,
  80 caractères au plus), type, date du document (obligatoire). Le logement est celui sélectionné.
  Clé absente : l'ajout réussit, avec « 2ᵉ sauvegarde en attente ».
- **Suppression** : documents manuels seulement, avec confirmation, des deux stockages. Refusée si la
  clé configurée est absente, pour ne pas y laisser de copie (mon choix).
- Les blocs « Analyser un PDF » et « Récupérer depuis le site du syndic » disparaissent, avec le type
  « Appel de fonds », le ZIP et « Charger la liste ». Le code et les routes devenus inutiles sont
  retirés ; l'analyse des appels de fonds reste.

### Pastille du menu

Elle compte les documents du syndic apparus depuis la dernière ouverture de la page Documents, et
s'efface à l'ouverture. Le premier relevé ne compte pas comme nouveau, et les documents déjà
marqués comme vus avant la mise à jour ne le redeviennent pas.

### État de la base

En pied de toutes les pages (mon choix ; le menu est en haut) :

```
✓ Base sauvegardée sur la clé : 29/11/2026
⚠ Base non sauvegardée sur la clé (dernière copie : 26/11/2026)
```

Alerte si la 2ᵉ sauvegarde n'est pas configurée, si la clé est absente ou refusée, si la dernière
copie a échoué ou si elle est plus ancienne que la veille.

## Raspberry Pi

À documenter dans le README :

- monter la clé automatiquement au démarrage et après un rebranchement, sans bloquer le démarrage si
  elle manque, avec droit d'écriture pour l'utilisateur du service ;
- créer le témoin, renseigner `SECOND_STORAGE_DIR` ;
- **restaurer après une panne de la carte** : réinstaller, arrêter le service, reprendre la base la
  plus récente de `base/`, recréer le `.env` (il n'est pas sauvegardé : identifiants du syndic à
  ressaisir), démarrer ; les documents reviennent de la clé à la première synchronisation.

## Vérification

- Tests avec le faux site (`server/fixtures/externalSite.ts`) et des dossiers temporaires pour les
  deux stockages : premier téléchargement, relance sans doublon, clé absente puis rebranchée, témoin
  d'une autre base, fichier local effacé puis restauré, dépenses créées une seule fois, ajout et
  suppression manuels, noms à nettoyer et en collision.
- Essai réel sur le Raspberry : montage, débranchement de la clé, restauration.

## Laissé à la réalisation

Schéma des tables, découpage des modules et des routes, présentation exacte, mode d'envoi du fichier
(la limite JSON actuelle de 10 Mo ne suffit pas pour 30 Mo), mise à jour de CLAUDE.md et du README.
