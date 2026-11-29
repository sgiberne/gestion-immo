# Un syndic par logement — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** chaque logement choisit son syndic parmi ceux décrits dans le `.env`, avec un second type de site (`orchestra`).

**Architecture:** `syndics.ts` lit les blocs `SYNDIC_<n>_*` ; deux connecteurs (`server/connectors/`) offrent la même interface ; la synchronisation boucle sur les logements qui ont un syndic ; chaque document retient son origine (type + adresse).

**Tech Stack:** TypeScript strict, Express 4, `node:sqlite`, Vitest, SPA Vite sans framework.

**Spec:** `docs/superpowers/specs/2026-11-29-un-syndic-par-logement-design.md` (à lire avec ce plan).

## Global Constraints

- **Aucun nom de syndic ou de cabinet** dans le code, les tests, les fixtures, `.env.example`. Exemples : « Syndic A », « Syndic B », `https://syndic-a.example`.
- Aucune donnée personnelle réelle (nom, adresse, référence, montant réel) dans le dépôt : fixtures inventées.
- **Jamais de connexion aux vrais sites** depuis les tests ou les essais ; ne jamais lire ni modifier le vrai `.env` sans accord.
- Types de site : exactement `crypto` et `orchestra`.
- Interface et messages en français. `node:sqlite`, aucune dépendance ajoutée.
- `max-lines` 300 (lint). `src/pages/documents.ts` est à la limite : il ne doit pas grossir.
- Migrations compatibles avec une base existante.
- Avant chaque commit : `/code-review` jusqu'à zéro retour (`CLAUDE.md`), puis `npx tsc`, `npm run lint`, `npm test` verts. Pas de `--no-verify`.
- Ne rien pousser avant la dernière tâche : les commits intermédiaires ne sont pas déployables.
- Terminer les messages de commit par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Adresse collée avec `/index.php` ou `/` final : doit marcher comme la racine (tâche 1).
2. `NAME` réécrit avec une autre casse ou des espaces : le logement garde son syndic (tâche 1).
3. Page de connexion renvoyée à la place de la liste (session perdue) : erreur, jamais « 0 document » (tâche 2).
4. Deux blocs de même adresse (deux comptes) sur deux logements : chacun reçoit ses documents (tâche 4).
5. Supprimer un logement qui a un syndic mais aucun document : le syndic redevient attribuable (tâche 4).

---

### Task 1: Tests isolés du `.env` et lecture des blocs `SYNDIC_<n>_*`

**Files:**
- Create: `server/syndics.ts`, `server/syndics.test.ts`
- Modify: `server/config.ts`, `vitest.config.ts`, `server/testServer.ts`

**Interfaces — Produces:**
```ts
export type SiteType = "crypto" | "orchestra";
export interface Syndic { name: string; type: SiteType; url: string; user: string; password: string }
export interface SyndicConfig { syndics: Syndic[]; problems: string[] } // syndics : triés par numéro, valides seulement
export function readSyndics(env?: Record<string, string | undefined>): SyndicConfig; // défaut process.env
export const originOf: (s: Pick<Syndic, "type" | "url">) => string;      // `${type} ${url}`
export const typeOfOrigin: (origin: string) => SiteType;                  // "" → "crypto"
export function findSyndic(name: string, config?: SyndicConfig): Syndic | undefined; // casse et espaces ignorés
export function nameOfOrigin(origin: string, config?: SyndicConfig): string | null;
```

- [ ] **Step 1: Isoler les tests, avant tout le reste.** `config.ts` ne charge pas `.env` si `process.env.NO_ENV_FILE` est non vide. `vitest.config.ts` pose `test.env.NO_ENV_FILE = "1"`. `testServer.ts` : passe `NO_ENV_FILE: "1"` et retire de l'environnement hérité toute clé `/^SYNDIC_/` (à la place des trois valeurs vides actuelles ; garder `DOCUMENTS_DIR` et `SECOND_STORAGE_DIR` vides). `npm test` reste vert.
- [ ] **Step 2: Écrire les tests** (`syndics.test.ts`, objets `env` passés à la main ; `block(n, over)` fabrique les cinq variables) :
  - `lit les blocs par numéro croissant, trous permis` : blocs 7 et 2 → noms dans l'ordre 2, 7 ; `problems` vide.
  - `normalise l'adresse` : `https://x.example/index.php`, `https://x.example///` → `https://x.example`.
  - `écarte un bloc incomplet en le nommant` : sans `_PASSWORD` → `problems[0]` contient `SYNDIC_1_PASSWORD` et ne contient aucune valeur de mot de passe.
  - `écarte un type inconnu` (`_TYPE=autre`) ; `écarte les deux blocs de même nom, casse ignorée` ; les autres blocs restent.
  - `signale les anciennes variables sans bloc numéroté` : `{ SYNDIC_SITE_URL: "x" }` → un problème contenant `SYNDIC_SITE_` et `SYNDIC_1_NAME` ; avec un bloc numéroté : aucun.
  - `findSyndic ignore casse et espaces` : `findSyndic("  syndic a ", config)?.name === "Syndic A"`.
  - `nameOfOrigin` retrouve le nom, `null` si absent ; `typeOfOrigin("") === "crypto"`.
- [ ] **Step 3:** `npx vitest run server/syndics.test.ts` → échec (module absent).
- [ ] **Step 4:** Implémenter `syndics.ts` (pur, sans base ni `config`). Les valeurs sont `trim()`ées sauf le mot de passe ; un bloc dont les cinq variables sont vides est ignoré sans problème.
- [ ] **Step 5:** tests verts ; commit « Syndics : lit les blocs du .env, tests isolés du vrai fichier ».

### Task 2: Connecteurs `crypto` et `orchestra`

**Files:**
- Create: `server/connectors/{types,http,index,crypto,orchestra,orchestraPage}.ts`, `server/connectors/{orchestra,orchestraPage}.test.ts`, `server/fixtures/orchestraSite.ts`
- Move: `server/externalSite.ts` → `server/connectors/crypto.ts` ; `server/externalSite.test.ts` → `server/connectors/crypto.test.ts`
- Modify: `server/syndicDownload.ts`, `server/routes/storedDocuments.ts`

**Interfaces — Consumes:** `Syndic`, `SiteType` (tâche 1). **Produces:**
```ts
// types.ts
export interface SiteDocument { id: string; title: string; date: string; folder: string; fundCall: boolean } // date : "AAAA-MM-JJ", "AAAA" ou ""
export interface SiteSession { list(): Promise<SiteDocument[]>; download(id: string): Promise<Buffer> }
export type SiteAccess = Pick<Syndic, "url" | "user" | "password">;
// index.ts
export function openSite(syndic: Syndic): Promise<SiteSession>;          // se connecte
export const PARALLEL_DOWNLOADS: Record<SiteType, number>;               // { crypto: 4, orchestra: 2 }
// crypto.ts / orchestra.ts
export function connectCrypto(access: SiteAccess): Promise<SiteSession>;
export function connectOrchestra(access: SiteAccess): Promise<SiteSession>;
// orchestraPage.ts (pur)
export function dateFromTitle(title: string, year: string): string;
export function parseDocumentTree(html: string): SiteDocument[];
// fixtures/orchestraSite.ts
export function startFakeOrchestra(): Promise<{ url: string; stop(): Promise<void>;
  addDocument(folder: string, year: string, name: string, title: string, lines?: string[]): void }>;
export const orchestraId: (fileName: string) => string; // hexadécimal latin-1
```

- [ ] **Step 1: Déplacer `crypto`.** `list` / `download` d'une session ; `fundCall = /appels?\s+de\s+fonds/i.test(title)` ; `send` et le contrôle `%PDF-` passent dans `http.ts`. Les tests existants appellent `connectCrypto({ url, user, password })` ; le test « .env incomplet (503) » est supprimé (couvert tâche 1). `syndicDownload.ts` utilise provisoirement `connectCrypto` avec les `SYNDIC_SITE_*` (pont retiré tâche 4), et `testServer`/fixtures les renseignent comme avant. Tests verts.
- [ ] **Step 2: Tests du lecteur** (`orchestraPage.test.ts`), sur un HTML inventé reprenant la forme donnée dans la spec (commentaires, `class=DetailListeInvisible` sans guillemets, tables imbriquées) :
  - classeur « APPEL DE FONDS » / « Regroupés » / « 2026 », titre « Appel de fonds : Regroupés du 01/01/2026 » → `{ id, title, date: "2026-01-01", folder: "APPEL DE FONDS", fundCall: true }` ;
  - dans « FACTURES FOURNISSEURS », « APPELS DE FONDS - FRAIS DE TIMBRES » sous 2026 → `fundCall: false`, `date: "2026"` ;
  - classeur sans sous-dossier (année directement) : bonne année ; document après la fermeture d'une année : n'en hérite pas ;
  - `dateFromTitle("Charges du 01/01/2025 au 31/12/2025", "2026") === "2025-12-31"`, `("CONVOC AGO 29-06-2026", "") === "2026-06-29"`, `("Facture 31/02/2026", "2026") === "2026"`, `("Carnet", "") === ""` ;
  - un nom décodé ne finissant pas par `.pdf` (casse ignorée) est omis ;
  - entités : `D&eacute;p&ocirc;t &amp; cl&#39;s` → `Dépôt & cl's` ;
  - **Review Focus 3** : une page sans `TitreDocument` lève une `HttpError` 502.
- [ ] **Step 3: Implémenter `orchestraPage.ts`.** Parcourir les jetons (commentaires à sauter, `<table`, `</table>`, `span.TitreDocument`, `span.Style1`, liens `send('hex')`). Un libellé rencontré s'attache à la prochaine `<table>` ouverte ; une pile suit les tables. Classeur = libellé `TitreDocument` de la pile ; année = libellé `Style1` de quatre chiffres de la pile. `fundCall` = classeur égal à « APPEL DE FONDS », casse et accents ignorés.
- [ ] **Step 4: Tests du connecteur** (`orchestra.test.ts`) contre `startFakeOrchestra`. Le faux site : `GET /index.php` pose `PHPSESSID` ; `POST /admin/pwd.php` répond 200 avec plusieurs `Set-Cookie` (dont `PHPSESSID=deleted`) et `window.location='../admin/login-2.php'` en cas de succès, un formulaire sinon ; `/Works/Docnew.php` et `/Works/document.php` exigent le dernier cookie ; pages encodées en latin-1 ; il compte toute autre URL demandée. Contenu initial, 4 documents : un appel de fonds du 01/01/2026 (lignes `Montant total de l'appel de fonds : 123,45` et `Montant à payer: 99,00 €`), la facture « APPELS DE FONDS - FRAIS DE TIMBRES », « PORTE 18/07/2026 », « PV 22-05-2025 » (classeur « ASSEMBLEES GENERALES »).
  - liste les 4 documents avec les accents d'un titre intacts ; télécharge un PDF ;
  - mauvais mot de passe → 502 contenant « identifiants », sans le mot de passe ;
  - identifiant non hexadécimal → 400 ; réponse non PDF → 502 ; site injoignable → 502 ;
  - aucune URL hors des quatre ci-dessus n'est demandée.
- [ ] **Step 5: Implémenter `orchestra.ts`** selon « Type de site `orchestra` » de la spec : cookies lus dans l'ordre (le dernier gagne, `deleted` retire), `redirect: "manual"`, décodage `new TextDecoder("windows-1252")`, succès = 200 et `/window\.location\s*=\s*['"][^'"]*login-2\.php/`. Puis `index.ts`.
- [ ] **Step 6:** tests verts ; commit « Syndics : connecteurs crypto et orchestra ».

### Task 3: Schéma — origine des documents et syndic du logement

**Files:**
- Create: `server/documentsMigration.ts`, `server/documentsMigration.test.ts`
- Modify: `server/schema.ts`, `server/documentRepository.ts`, `server/documentRepository.test.ts`

**Interfaces — Produces:**
- `documents` : `origin TEXT NOT NULL DEFAULT ''`, `fund_call INTEGER NOT NULL DEFAULT 0`, `adopted INTEGER NOT NULL DEFAULT 0`, `UNIQUE (property_id, origin, external_id)` à la place de `external_id UNIQUE`.
- `StoredDocument` : `origin: string; fundCall: number; adopted: number` ; `insertDocument` accepte `origin?` et `fundCall?`.
- `properties.syndic TEXT` (nom ou NULL) ; table `syndic_first_listing (property_id, origin, external_id, PRIMARY KEY des trois)`.

- [ ] **Step 1: Tests.** Sur une base créée par `seedDocuments` (ancien schéma) puis `openDb` + `migrate()` deux fois : toutes les lignes et colonnes conservées (dont `printed`, `expense_status`) ; `fund_call = 1` pour le seul document de syndic nommé « APPEL DE FONDS … » (pas pour un manuel de même nom) ; même `external_id` accepté sur deux origines ou deux logements, refusé sur le même triplet.
- [ ] **Step 2:** échec attendu.
- [ ] **Step 3:** Implémenter. SQLite impose de reconstruire la table (nouvelle table, `INSERT … SELECT` des colonnes nommées, `DROP`, `RENAME`, dans une `tx`), seulement si `origin` manque, après l'ajout de `printed`. Une seule définition SQL de `documents`, partagée avec la création initiale.
- [ ] **Step 4:** tests verts ; commit « Syndics : la base retient l'origine des documents ».

### Task 4: Choix du syndic et synchronisation par logement

**Files:**
- Create: `server/syndicAssignment.ts`, `server/routes/syndics.ts`, `server/api.syndics.test.ts`
- Modify: `server/syndicDownload.ts`, `server/documentSync.ts` (import), `server/routes/storedDocuments.ts`, `server/routes/properties.ts`, `server/app.ts`, `server/fixtures/documents.ts`, `server/api.documentSync.test.ts`, `server/documentSync.test.ts`, autres tests qui passent par `withSite`

**Interfaces — Consumes:** tâches 1 à 3. **Produces:**
- `assignSyndic(propertyId: string, name: string | null): void` — `HttpError` 400 « Syndic inconnu. », 409 « Ce syndic est déjà attribué au logement « X ». » ; enregistre le `NAME` tel qu'écrit dans le `.env`.
- `syndicTargets(): { propertyId: string; syndic: Syndic }[]` — logements dont le syndic est dans le `.env`.
- `downloadFromSyndics(report, force, keyOk): Promise<void>` ; `lastCheckError(propertyId: string): string | null`.
- État : clés `external_state` `syndic_checked|<pid>|<origine>`, `syndic_listed|…`, `syndic_error|…`.
- API : `GET /api/syndics` → `{ syndics: { name: string }[], problems: string[] }` (jamais d'identifiant ni d'adresse) ; `PUT /api/properties/:id/syndic` `{ syndic: string | null }` → 204 ; `GET /api/properties` ajoute `syndic: string | null` ; la liste des documents remplace `syndicPropertyId`/`syndicConfigured` par `syndic: string | null`, `syndicMissing: boolean`, garde `lastCheckError` (du logement), et chaque document ajoute `syndicName: string | null`. `PUT /api/documents/syndic-property` est supprimée.

- [ ] **Step 1: Fixtures.** `syndicEnv(n, { name, type, url })` (identifiants des faux sites). `withSite` déclare « Syndic A » (crypto) et l'attribue au premier logement après le démarrage ; option `assign: false`. `withTwoSites` déclare en plus « Syndic B » (orchestra). Adapter les tests existants (clés d'état, `syndic: "Syndic A"`, message d'erreur, plus de route `syndic-property`).
- [ ] **Step 2: Tests** (`api.syndics.test.ts`) :
  - `GET /api/syndics` : les deux noms, et la réponse ne contient ni le mot de passe ni l'adresse ;
  - attribution : 204 ; nom inconnu 400 ; déjà pris 409 ; `null` libère ;
  - aucun logement choisi (même unique) : `downloaded: 0` ;
  - deux logements, deux syndics : chacun ses documents ; `syndicName` correct ;
  - changement A → B : les documents de A restent et sont toujours en place ; ceux de B s'ajoutent ; `newCount` 0 ; retour à A : `downloaded: 0` ;
  - bloc renommé (redémarrer sur le même dossier de données avec `NAME` différent) : `syndicMissing: true`, rien téléchargé ; après réattribution, `downloaded: 0` ;
  - syndic A en échec (adresse `http://localhost:1`) : B est téléchargé ; l'erreur n'apparaît que sur le logement de A et dans `Syndic « Syndic A » : Le site externe ne répond pas.` ;
  - **Review Focus 4** : deux blocs crypto de même faux site sur deux logements → 3 documents chacun ;
  - **Review Focus 5** : supprimer un logement sans document qui a un syndic, puis attribuer ce syndic ailleurs → 204.
- [ ] **Step 3:** échec attendu.
- [ ] **Step 4: Implémenter.** Un logement après l'autre ; `PARALLEL_DOWNLOADS[type]`. Document connu = même `origin` et (même logement, ou `adopted = 1`). Premier relevé = pas d'état `listed` : ses identifiants vont dans `syndic_first_listing` et leurs documents sont enregistrés `seen: 1`. Les nouveaux documents reçoivent `origin` et `fundCall`. Retirer le pont `SYNDIC_SITE_*` et `syndicPropertyId`.
- [ ] **Step 5:** `npm test` vert ; commit « Syndics : un par logement, synchronisation et API ».

### Task 5: Reprise de l'existant

**Files:**
- Create: `server/syndicAdoption.ts`, `server/api.syndicAdoption.test.ts`
- Modify: `server/index.ts`, `server/fixtures/data.ts` (`SeedDocument.externalId?`)

**Interfaces — Produces:** `adoptLegacySyndic(): void`, appelée entre `migrate()` et `startDocumentSync()`.

Règle : s'il existe des documents de syndic avec `origin = ''` ou l'état `syndic_property`, et un bloc valide `crypto` (le plus petit numéro) : ces documents reçoivent son origine et `adopted = 1` ; le logement `syndic_property` reçoit son nom (s'il n'a pas de syndic et que le nom est libre) ; `syndic_checked`, `syndic_listed` (ou `last_check`) et `last_check_error` passent aux clés par logement ; les lignes `external_documents` `seen = 1` vont dans `syndic_first_listing` ; les anciennes clés, dont `syndic_property`, sont effacées. Tout dans une `tx`. Sans bloc `crypto` : rien.

- [ ] **Step 1: Tests.** `seed` : base à l'ancien schéma, logement « a », documents 101–103 du faux site avec leurs fichiers, `expense_status = 'created'` sur les appels, états `syndic_property = a` et `syndic_listed`.
  - avec « Syndic A » crypto : le logement a `syndic: "Syndic A"` ; synchronisation → `downloaded: 0, expenses: 0` ; `newCount` 0 ;
  - retirer ensuite le syndic puis redémarrer : il n'est pas réattribué ;
  - sans bloc crypto (orchestra seul) : documents et état inchangés ; au redémarrage avec le bloc crypto, la reprise a lieu ;
  - deux blocs crypto (n° 3 et n° 5) : le n° 3 ;
  - documents repris dans un autre logement « b » : non retéléchargés dans « a ».
- [ ] **Step 2:** échec ; **Step 3:** implémenter ; **Step 4:** vert ; commit « Syndics : reprend le compte et les documents existants ».

### Task 6: Appels de fonds `orchestra`, année seule, classeurs sans accents

**Files:**
- Modify: `server/pdfAnalysis.ts`, `server/fundCallExpenses.ts`, `server/documentTypes.ts`, `src/util.ts`, `src/pages/documents.ts` (seulement `frOrDash`)
- Test: `server/pdfAnalysis.test.ts`, `server/api.fundCalls.test.ts`, `server/documentTypes.test.ts`, `server/api.syndics.test.ts`, `src/util.test.ts`

**Interfaces — Produces:** `analyzeOrchestraFundCall(lines: string[]): Analysis` ; `docDateText(date: string): string` dans `src/util.ts` (`""` → « — », `"2026"` → « 2026 », sinon `frDate`).

- [ ] **Step 1: Tests.**
  - lecteur : `["Montant total de l’appel de fonds : 1 123,45", "Montant à payer: 99,00 €"]` → `cents: 112345` ; apostrophe droite aussi ; même ligne répétée à l'identique → acceptée ; deux montants différents ou aucune ligne → 422 ;
  - API : le logement `orchestra` a **une** dépense `["2026-01-01", "Appel de fonds", <titre>, 12345]` et aucune pour la facture « APPELS DE FONDS - FRAIS DE TIMBRES » ; changer le type de l'appel avant traitement ne change rien ; deux appels de même date et montants différents → deux dépenses ;
  - année seule : un document daté `"2026"` est rangé sous `<logement>/2026/…`, se déplace en changeant de type ; un appel daté d'une année seule échoue avec « Document sans date : ajoutez la dépense à la main. » ; l'ajout manuel `date=2026` reste 400 ;
  - classeurs : `typeForFolder("ASSEMBLEES GENERALES") === "Assemblées Générales"` ; un type de même nom exact l'emporte sur un homonyme sans accents ;
  - `docDateText` : trois cas.
- [ ] **Step 2:** échec ; **Step 3:** implémenter : documents `source === "syndic" && fundCall` ; lecteur choisi par `typeOfOrigin(doc.origin)` ; date exigée de longueur 10 ; libellé cherché sur `norm(line)` ; `documentTypes` compare d'abord `folderKey`, puis `folderKey` sans accents.
- [ ] **Step 4:** vert ; commit « Syndics : appels de fonds et documents du type orchestra ».

### Task 7: Interface

**Files:**
- Create: `src/pages/propertySyndics.ts`, `src/pages/propertySyndics.test.ts`, `src/pages/documentSource.ts`, `src/pages/documentSource.test.ts`
- Modify: `src/types.ts`, `src/pages/properties.ts`, `src/pages/documents.ts`, `src/style.css` (retirer `#syndic`)

**Interfaces — Consumes:** l'API de la tâche 4. **Produces:**
```ts
export function syndicRows(properties: Property[], names: string[]): string; // lignes <tr> avec <select data-syndic="<id>">
export function renderSyndics(box: HTMLElement): Promise<void>;              // carte « Syndics » ; écouteurs sur un élément neuf
export function sourceText(d: Pick<DocumentRow, "source" | "syndicName">): string;
export function syndicWarnings(list: Pick<DocumentList, "syndic" | "syndicMissing" | "lastCheckError">): string[];
```

- [ ] **Step 1: Tests.** `sourceText` : « Syndic · Syndic A », « Syndic », « manuel ». `syndicRows` : option « aucun » ; syndic courant sélectionné ; nom absent du `.env` → option désactivée sélectionnée « X — introuvable dans le .env » ; syndic pris par un autre logement → option désactivée ; noms échappés. `syndicWarnings` : introuvable → « Syndic « X » introuvable dans le fichier .env : rien n'est téléchargé. Choisissez-en un sur la page Logements. » ; échec → « Dernière vérification du syndic en échec : … » ; sinon vide.
- [ ] **Step 2:** échec.
- [ ] **Step 3:** Implémenter. La carte suit la liste des logements, est redessinée après un ajout, renommage ou suppression, et affiche les `problems` en `.warning`. Si le logement avait un syndic : `confirm("Changer de syndic ? Les documents déjà reçus restent. Synchronisez d'abord pour ne rien manquer de l'ancien.")` ; refus ou erreur → la liste revient à la valeur enregistrée. Dans `documents.ts` : supprimer la liste « Compte du syndic » et son écouteur, utiliser `sourceText` (échappé) et `syndicWarnings` ; échapper ce qui vient de `syndicName`.
- [ ] **Step 4:** `npm test`, `npm run lint`, `npm run build` verts. Essai manuel avec le skill `run` sur `PORT=3999 DATA_DIR=<dossier temporaire> NO_ENV_FILE=1` et des blocs pointant sur les faux sites : choisir, changer, synchroniser.
- [ ] **Step 5:** commit « Syndics : choix sur la page Logements ».

### Task 8: Documentation et mise en service

**Files:** Modify: `.env.example`, `README.md`, `CLAUDE.md`

- [ ] **Step 1:** `.env.example` : deux blocs aux valeurs vides, avec un commentaire (types permis, `NAME` retenu par le logement, garder un ancien bloc pour que ses documents gardent son nom). `README.md` : fonctionnement, changement de syndic et ses limites, commande Raspberry `grep -E '^SYNDIC_[0-9]+_'` précédée de la suppression des `SYNDIC_SITE_*`. `CLAUDE.md` : variables, `NO_ENV_FILE`, modules `syndics.ts` et `connectors/`, synchronisation, API, tests ; retirer ce qui est périmé.
- [ ] **Step 2:** `grep -rn "SYNDIC_SITE_\|syndic-property\|syndicPropertyId" server src README.md CLAUDE.md .env.example` : ne restent que la détection des anciennes variables, la reprise et leurs tests.
- [ ] **Step 3:** Vérifier qu'aucun nom réel de syndic n'est dans les fichiers suivis (comparer avec les noms et adresses que l'utilisateur donne ; ne pas les écrire dans une commande versionnée). Commit « Syndics : documentation ».
- [ ] **Step 4: Avec l'accord de l'utilisateur seulement** : renommer les variables des `.env` (Mac et Raspberry ; le bloc du syndic actuel doit être le premier de type `crypto`), copier la base, démarrer sur la copie et constater la reprise (`downloaded: 0` pour le syndic actuel), puis attribuer le second syndic et vérifier sur le premier relevé réel les classeurs, les dates et les 12 dépenses attendues. Pousser et déployer seulement sur demande.
