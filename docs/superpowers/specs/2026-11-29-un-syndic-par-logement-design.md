# Un syndic par logement — conception

## Intention

Aujourd'hui l'application ne connaît qu'un compte de syndic. Chaque logement doit pouvoir avoir le sien, et en
changer. Un second syndic, sur un autre logiciel d'extranet, est à brancher dès maintenant.

## Buts, hors périmètre, à éviter

Buts :
- chaque logement a au plus un syndic, choisi sur la page Logements, et peut en changer ;
- les identifiants restent dans le `.env`, un bloc numéroté par syndic ;
- un second type de site (`orchestra`) : téléchargement des documents et dépenses des appels de fonds ;
- l'installation existante continue sans retéléchargement ni dépense en double.

Hors périmètre : saisie des identifiants dans l'application ; historique des syndics d'un logement ; régularisations
annuelles de charges et autres lignes du relevé de compte ; paiement ou toute écriture sur les sites ; export/import
du choix du syndic.

À éviter (échec même si « ça marche ») :
- **un nom de syndic ou de cabinet dans le code**, les tests, les fixtures ou `.env.example` : les noms n'existent que
  dans le `.env`. Le code ne connaît que des *types de site* ;
- des données personnelles réelles (nom, adresse, référence de copropriétaire, montants) dans le dépôt : les fixtures
  du nouveau type sont inventées ;
- un document ou une dépense créé en double lors de la mise à jour ;
- un logement branché en silence sur le mauvais compte.

## Contraintes

Celles de `CLAUDE.md` : interface en français, `node:sqlite` sans dépendance native, migrations compatibles avec la base
existante, identifiants jamais envoyés au navigateur, fichiers d'environ 300 lignes au plus (`src/pages/documents.ts`
en a 296), tests sans accès aux vrais sites ni au vrai `.env`.

## Approches envisagées

1. Identifiants dans le `.env`, adresse et type de chaque syndic connus du code. Peu de configuration, mais chaque
   nouveau syndic demande de modifier le code, et met son nom dans le code.
2. **Tout décrire dans le `.env`** (nom, type, adresse, identifiants). Un syndic sur un type connu s'ajoute sans code.
   Plus de lignes à remplir, sur le Mac et sur le Raspberry. **Choisie**, avec des blocs numérotés.
3. Tout saisir dans l'application. Le plus confortable, mais les mots de passe seraient en clair dans la base, copiée
   sur la clé. Écartée.

## Configuration

```
SYNDIC_1_NAME=Syndic A
SYNDIC_1_TYPE=crypto
SYNDIC_1_URL=https://syndic-a.example
SYNDIC_1_USER=
SYNDIC_1_PASSWORD=

SYNDIC_2_NAME=Syndic B
SYNDIC_2_TYPE=orchestra
SYNDIC_2_URL=https://syndic-b.example
SYNDIC_2_USER=
SYNDIC_2_PASSWORD=
```

- Types : `crypto` (le connecteur actuel, extranet de type crypto-extranet) et `orchestra`.
- Numéros : entiers positifs, trous permis. Le numéro ne sert qu'à grouper les lignes (et à la reprise, voir plus bas).
- **Un logement retient le `NAME`** de son syndic, pas le numéro.
- Bloc incomplet, type inconnu, ou deux noms égaux (casse ignorée) : message sur la page Logements, bloc(s)
  inutilisable(s), les autres fonctionnent.
- Le `.env` est lu au démarrage.
- Les anciennes variables `SYNDIC_SITE_*` ne sont plus lues. Si elles sont présentes sans aucun bloc numéroté, un
  message demande de les renommer. `.env.example`, `README.md` (dont la commande qui copie les lignes vers le
  Raspberry) et `CLAUDE.md` sont mis à jour.

## Choix du syndic (page Logements)

- Chaque logement a une liste « Syndic : aucun / <noms du .env> ». La liste « Compte du syndic » de la page Documents
  disparaît.
- Aucun syndic n'est attribué d'office *(mon choix ; aujourd'hui un logement unique est pris d'office)*.
- Un syndic ne peut être attribué qu'à un seul logement *(mon choix : un compte correspond à un logement)*.
- Si le nom retenu n'existe plus dans le `.env` : « syndic introuvable dans le .env », rien n'est téléchargé, il faut
  rechoisir.
- Changer ou retirer un syndic demande confirmation et rappelle de synchroniser d'abord *(mon choix)*.

## Changement de syndic

- Les anciens documents et leurs dépenses restent ; les documents d'un syndic restent non supprimables. Leurs copies
  locale et clé continuent d'être entretenues.
- L'ancien syndic n'est plus contacté pour ce logement : un fichier perdu des deux côtés ne peut plus être repris.
- Les documents du premier relevé d'un syndic pour un logement ne sont pas « nouveaux ».
- En revenant à un ancien syndic, ses documents déjà présents ne sont pas retéléchargés.
- Limite acceptée : des archives republiées par le nouveau syndic apparaissent en double, et un ancien appel de fonds
  republié crée une seconde dépense.

## Origine des documents

- Chaque document venu d'un syndic retient son **origine : type + adresse du site**, pas le `NAME`. Un document est
  reconnu par (logement, origine, identifiant sur le site) : renommer ou renuméroter un bloc ne retélécharge rien, et
  deux sites peuvent employer les mêmes identifiants. Limite acceptée : si l'adresse d'un site change, ses documents
  sont retéléchargés en double.
- La liste des documents affiche « Syndic · <NAME> » ; si l'origine ne figure plus dans le `.env`, « Syndic ».

## Synchronisation

Comme aujourd'hui, mais pour chaque logement qui a un syndic utilisable : relevé une fois par jour (ou sur le bouton,
qui relève tous les logements), état et dernière erreur tenus par logement et par origine, l'échec d'un syndic
n'arrêtant pas les autres. La page Documents d'un logement montre l'erreur de son syndic. Le reste (restauration,
clé, base) ne change pas.

## Reprise de l'existant

Les documents déjà en base viennent du syndic actuel, de type `crypto`.
- À chaque synchronisation (dont celle du démarrage), tant qu'il reste des documents de syndic sans origine, les blocs
  valides de type `crypto` sont essayés par numéro : le premier **qui se connecte et propose la plupart des documents
  déjà reçus** leur donne son origine, et le logement associé aujourd'hui (`syndic_property`) reçoit ce syndic. Sinon
  rien n'est modifié, la reprise attend, et ces documents ne sont pas retéléchargés. *(Changé à la réalisation : reprendre
  sans vérifier aurait dupliqué documents et dépenses en cas d'adresse mal écrite.)* Si aucun document n'a encore été reçu,
  aucun syndic n'est attribué : rien ne permettrait de reconnaître le compte.
- Elle reprend aussi l'état « déjà relevé » : ni retéléchargement, ni documents signalés « nouveaux » à tort, ni
  dépense recréée.
- Elle n'a lieu qu'une fois : un syndic retiré ensuite d'un logement ne lui est pas réattribué.
- Si des documents repris se trouvent dans un autre logement que le logement associé (compte déplacé autrefois), ils y
  restent et ne sont pas retéléchargés dans le logement associé *(mon choix ; cette exception ne vaut que pour les
  documents repris)*. Sur la base du Mac, tous sont dans le logement associé.

## Types de documents

La liste reste commune aux logements. Un classeur de syndic rejoint un type existant de même nom **en ignorant aussi
les accents** *(mon choix : le nouveau site écrit ses classeurs en capitales et pas toujours avec les mêmes accents)*.
Les types déjà distincts dans la base ne sont pas fusionnés.

## Type de site `orchestra`

Relevé le 29/11/2026 sur le vrai site ; rien de ceci n'est documenté par l'éditeur. Pages en ISO-8859-1.

Connexion :
- `GET <url>/index.php` (cookie `PHPSESSID`), puis `POST <url>/admin/pwd.php`, formulaire `login`, `password`,
  `url_param` vide, `comment` vide (champ piège), `Submit=Connexion` ;
- la réponse porte plusieurs `Set-Cookie` (dont une suppression) : le dernier `PHPSESSID` vaut ;
- succès : 200 avec `<script …>window.location='../admin/login-2.php'</script>` ;
- la réponse à un mauvais mot de passe **n'a pas été relevée** : tout ce qui n'est pas ce succès est un refus. Ne pas la
  provoquer sur le vrai site (risque de blocage du compte).

Liste : `GET <url>/Works/Docnew.php`, un seul arbre HTML sans pagination (385 documents au relevé).
- Classeur : `<span class="TitreDocument">…</span>` ; dessous, des sous-dossiers (fournisseur, lot) et des années.
- Document : `<a onClick="javascript:send('<hexadécimal>')">titre</a>`. La chaîne hexadécimale (le nom du fichier) est
  l'identifiant du document.

Forme de l'arbre (noms inventés, attributs de présentation et cellules des flèches retirés) :

```html
<tr> <!-- Typologie @F -->
  <td class="typo_document"><span class="TitreDocument"><a href="Javascript:ShowHideLine('@F')">APPEL DE FONDS</a></span>
    <table class=DetailListeInvisible id="@F">
      <tr> <!-- Sous type ou nom du fournisseur @F 5 -->
        <td class="typo_document2"><span class="Style1"><a href="Javascript:ShowHideLine('@F5')">Regroupés</a></span>
          <table class=DetailListeInvisible id="@F5">
            <tr> <!-- Année @F52026 / @F52026 -->
              <td class="typo_document2"><span class="Style1"><a href="Javascript:ShowHideLine('@F52026')">2026</a></span>
                <table class=DetailListeInvisible id="@F52026">
                  <tr> <!-- Documents --> <!-- <td id=""><span class=""><a href="" target="_blank"></a></span></td>-->
                    <td class="typo_document2" id="@100001"><span class="DetailListeSansFond"><a href="#" onClick="javascript:send('4142432e504446')">Appel de fonds : Regroupés du 01/01/2026</a></span></td>
                  </tr>
                </table> <!-- Fin Année 2026 -->
              </td>
            </tr>
          </table> <!-- Fin SousType / Fourn 5 @F -->
        </td>
      </tr>
    </table> <!-- Fin Typo @F -->
  </td>
</tr>
```

- Un dossier d'année est un `span.Style1` dont le libellé est exactement quatre chiffres ; les sous-dossiers emploient
  la même balise. Un classeur peut n'avoir pas de sous-dossier (années directement dessous, ex. assemblées générales).
- Les identifiants HTML (`@F`, `AG`, `$E`…) n'ont pas de forme régulière : ne pas s'y fier. L'imbrication des
  `<table>` ferme les dossiers.
- Une page sans aucun classeur reconnu est une erreur (page de connexion, mise en page changée), pas une liste vide.
- Les 385 noms de fichiers décodés finissaient en `.PDF`. Un autre type de fichier est ignoré sans erreur *(mon choix)*.

Téléchargement : `POST <url>/Works/document.php`, formulaire `DocName=<hexadécimal>`, `rgpd_confirm` vide ; réponse
`application/pdf`.

Seules ces pages sont appelées. La page d'accueil porte un formulaire de consentement : ne jamais l'envoyer.

**Tous** les documents de tous les classeurs sont pris, factures des fournisseurs comprises.

Date d'un document :
1. « du JJ/MM/AAAA au JJ/MM/AAAA » dans le titre : la date de fin *(mon choix)* ;
2. sinon une date `JJ/MM/AAAA` ou `JJ-MM-AAAA` dans le titre ;
3. sinon **l'année seule** du dossier d'année qui le contient : la liste affiche « 2026 », le document est rangé dans
   l'année 2026 ;
4. sinon sans date.

Une date lue mais impossible (ex. 31/02) est ignorée. L'année seule est nouvelle : tri, pagination, chemins de fichiers
et changement de type doivent l'accepter ; l'ajout manuel exige toujours une date complète.

## Appels de fonds

La règle dépend du type de site :

| | `crypto` (inchangé) | `orchestra` |
|---|---|---|
| Quels documents | nom contenant « appel de fonds » | ceux du **classeur** « APPEL DE FONDS » seulement |
| Montant | « MONTANT A REGLER » | « Montant total de l'appel de fonds : 123,45 » |
| Date | date du document | date du document (celle du titre) |

- Pour `orchestra`, ne pas se fier au nom (des factures de fournisseurs s'appellent « appels de fonds ») ni à « Montant
  à payer » (solde restant dû, différent du coût de l'appel). Le classeur est celui lu sur le site au téléchargement :
  changer ensuite le type du document ou renommer le type n'y change rien.
- La ligne du montant total apparaît **exactement une fois** dans chacun des 12 appels relevés. Le PDF montre d'autres
  montants (détail par lot, solde) : seul ce libellé compte. S'il apparaît avec deux montants différents, c'est un
  échec de lecture *(mon choix)*.
- Catégorie « Appel de fonds », détection « déjà saisie » et traitement unique : inchangés. Deux appels de même date et
  de montants différents donnent deux dépenses.
- Au premier relevé, tous les appels présents créent leur dépense (aucune n'a encore été saisie pour ce logement).

## Vérification

- Faux site `orchestra` dans les fixtures, au même titre que le faux site actuel ; PDF d'appel de fonds inventé.
- Cas à couvrir au moins : deux logements avec deux syndics ; changement et retour ; renommage d'un bloc ; reprise d'une
  base existante ; blocs mal formés ; échec d'un seul syndic ; facture « appels de fonds » sans dépense ; année seule.
- Après déploiement : renommer les variables du `.env` du Mac et du Raspberry, attribuer le syndic au second logement.

## Laissé à celui qui construit

Découpage en modules, schéma exact et migration (`external_id` est aujourd'hui unique pour toute la table), forme de
l'API, textes exacts des messages, nombre de téléchargements simultanés (le site est ancien : rester modéré).
