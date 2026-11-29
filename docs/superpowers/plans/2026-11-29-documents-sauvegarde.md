# Documents et double sauvegarde : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lister les documents d'un logement, les télécharger chaque jour depuis le site du syndic, les garder sur deux stockages avec la base, et créer les dépenses des appels de fonds.

**Architecture:** Une table `documents` dans SQLite ; les fichiers sous deux dossiers paramétrables ; une opération `runSync` (télécharger, restaurer, dépenses, copier, copier la base) lancée au démarrage, toutes les heures et par un bouton. La présence des fichiers est lue sur le disque à chaque affichage.

**Tech Stack:** Node ≥ 22.13, Express 4, `node:sqlite`, `pdfjs-dist`, TypeScript, Vite sans framework, Vitest. Aucune dépendance ajoutée.

**Spec:** [docs/superpowers/specs/2026-11-29-documents-sauvegarde-design.md](../specs/2026-11-29-documents-sauvegarde-design.md)

## Global Constraints

- Interface et messages d'erreur en français ; TypeScript strict ; aucune dépendance native ni nouvelle.
- Fichiers de 300 lignes au plus (règle ESLint `max-lines`, tests compris) ; un fichier = une responsabilité.
- Branche `documents-sauvegarde`. Avant **chaque** commit : `/code-review` sur les changements jusqu'à zéro retour, puis `npx tsc`, `npm run lint`, `npm test` verts (CLAUDE.md). Jamais `--no-verify`.
- Tests : jamais les vraies données, ni le vrai site, ni le vrai `.env` ; dossiers temporaires, faux site `server/fixtures/externalSite.ts`.
- Types manuels, exacts : « Assemblées Générales », « Règlement de copropriété », « Relevés des charges et produits ».
- Variables : `DOCUMENTS_DIR` (défaut `<DATA_DIR>/documents`), `SECOND_STORAGE_DIR` (vide = non configurée). Témoin : `.gestion-immo-cle`.
- Rien n'est écrit **ni lu** sur le second stockage si le témoin manque ou porte l'identifiant d'une autre base ; `SECOND_STORAGE_DIR` lui-même n'est jamais créé par l'application.
- PDF seulement ; ajout manuel limité à 30 Mo, nom de 1 à 80 caractères, date obligatoire.
- 30 copies de la base conservées sur la clé.
- Les copies de fichiers et de base utilisent les fonctions **synchrones** de `fs`, comme les accès à la base : aucun ajout ni suppression ne peut s'intercaler au milieu d'une copie.

## Review Focus

1. Titre du site contenant `/`, `..`, des caractères interdits ou 200 caractères : le fichier reste dans le stockage, sous un nom valide (tâche 1).
2. Clé pleine, en lecture seule ou témoin non inscriptible : erreur signalée, pas de ✓, pas de fichier partiel, le serveur reste debout (tâches 2 et 5).
3. Bouton pressé pendant la synchronisation automatique : aucun document ni dépense en double (tâches 5 et 6).
4. Logement renommé puis nouveau document : l'ancien reste trouvé, le nouveau va dans le nouveau dossier (tâche 4).
5. Ajout d'un second logement après la prise d'office du compte du syndic : les téléchargements continuent sur le premier (tâche 5).

## Fichiers

| Fichier | Rôle |
|---|---|
| `server/documentPaths.ts` | pur : noms et chemins relatifs |
| `server/storage.ts` | fichiers : écriture atomique, présence, état du second stockage |
| `server/documentRepository.ts` | table `documents` et clés d'état |
| `server/dbSnapshot.ts` | copie de la base sur la clé et son état |
| `server/documentSync.ts` | `runSync` et planification |
| `server/syndicDownload.ts` | étape « télécharger » |
| `server/fundCallExpenses.ts` | étape « dépenses » |
| `server/routes/storedDocuments.ts` | routes des documents |
| `src/pages/documents.ts`, `src/pages/documentAdd.ts`, `src/dbStatus.ts` | page, formulaire d'ajout, pied de page |

---

### Task 1 : Réglages et chemins

**Files:** Create `server/documentPaths.ts`, `server/documentPaths.test.ts` ; Modify `server/config.ts`, `server/testServer.ts`.

**Interfaces — Produces:**
- `config.ts` : `documentsDir: string`, `secondStorageDir: string` (`""` si non configuré).
- `DOCUMENT_TYPES: readonly string[]`
- `safeSegment(s: string): string`
- `documentRelPath(property: string, docDate: string, type: string, name: string, taken: string[]): string` : `{logement}/{année|sans-date}/{type}/{nom}.pdf`, séparateur `/`.

- [ ] **Step 1 : tests**

```ts
it("range par logement, année et type", () => {
  expect(documentRelPath("Appart", "2026-09-21", "Assemblées Générales", "PV", [])).toBe("Appart/2026/Assemblées Générales/PV.pdf");
  expect(documentRelPath("Appart", "", "Divers", "PV", [])).toBe("Appart/sans-date/Divers/PV.pdf");
});
it("numérote les homonymes sans tenir compte de la casse", () => {
  expect(documentRelPath("A", "2026-01-01", "T", "pv", ["A/2026/T/PV.pdf", "a/2026/t/pv (2).pdf"])).toBe("A/2026/T/pv (3).pdf");
});
it("neutralise un titre hostile ou trop long", () => {
  const p = documentRelPath("..", "2026-01-01", "a/b", `x\\y:z*?"<>|${"é".repeat(200)}. `, []);
  const parts = p.split("/");
  expect(parts).toHaveLength(4);
  expect(parts.every((s) => s !== ".." && s !== "." && !/[\\:*?"<>|]/.test(s))).toBe(true);
  expect(parts[3].length).toBeLessThanOrEqual(84); // 80 + « .pdf »
  expect(safeSegment("...")).toBe("document");
});
```

- [ ] **Step 2 :** `npx vitest run server/documentPaths.test.ts` → échec (module absent).
- [ ] **Step 3 :** écrire le module. `safeSegment` reprend `safeName` de `server/zip.ts`, normalise en NFC et coupe à 80 caractères et 240 octets **avant** de retirer points et espaces finaux. Ajouter les deux réglages à `config.ts`. Dans `testServer.ts`, ajouter `DOCUMENTS_DIR: ""` et `SECOND_STORAGE_DIR: ""` avant `...env`, pour ne jamais lire le vrai `.env`.
- [ ] **Step 4 :** relancer → vert.
- [ ] **Step 5 :** commit « Documents : réglages des stockages et chemins ».

### Task 2 : Table `documents` et stockage

**Files:** Create `server/documentRepository.ts`, `server/storage.ts`, `server/storage.test.ts` ; Modify `server/schema.ts`.

**Interfaces — Produces:**

```ts
// documentRepository.ts
export type Source = "syndic" | "manuel";
export interface StoredDocument {
  id: string; propertyId: string; name: string; type: string; source: Source;
  docDate: string; addedDate: string; relPath: string; size: number; externalId: string | null;
  expenseStatus: "created" | "existing" | "failed" | null;
  expenseEntryId: string | null; expenseCents: number | null; expenseError: string | null; seen: number;
}
listDocuments(propertyId?: string): StoredDocument[]        // date de document décroissante
getDocument(id: string): StoredDocument | undefined
insertDocument(d: Omit<StoredDocument, "id" | "relPath" | "expenseStatus" | "expenseEntryId" | "expenseCents" | "expenseError">): StoredDocument  // calcule relPath
updateDocument(id: string, patch: Partial<StoredDocument>): void
deleteDocumentRow(id: string): void
getState(key: string): string | undefined
setState(key: string, value: string | null): void           // table external_state ; null efface

// storage.ts
export const MARKER = ".gestion-immo-cle";
export type SecondStorage = "ok" | "non-configure" | "absent" | "autre-base";
secondStorageState(dir: string, dbId: string): SecondStorage   // inscrit dbId dans un témoin vide
writeFileAtomic(file: string, data: Buffer, root?: string): void // root = la clé : témoin exigé, root jamais créé
copyFileAtomic(from: string, to: string, root?: string): void    // toute écriture sur la clé passe `root`
removeTemporaries(dir: string): void                           // temporaires abandonnés, à appeler par runSync
isPresent(file: string, size: number): boolean
// storagePaths.ts
localPath(relPath), backupPath(relPath): string               // sous documentsDir, secondStorageDir/documents
takenOnDisk(keyOk: boolean): (relPath: string) => boolean     // à passer à insertDocument
```

Schéma : table `documents` (colonnes de `StoredDocument` en `snake_case`, `property_id` référence `properties`, `external_id` `UNIQUE`, `source` contrôlé par `CHECK`), `CREATE TABLE IF NOT EXISTS`. La migration crée la clé d'état `db_id` (`randomUUID`) si absente. `external_documents` est conservée.

- [ ] **Step 1 : tests** (`storage.test.ts`, dossiers temporaires)

```ts
it("n'utilise la clé qu'avec son témoin, et pour la bonne base", () => {
  expect(secondStorageState("", "a")).toBe("non-configure");
  expect(secondStorageState(path.join(dir, "pas-monte"), "a")).toBe("absent");
  expect(fs.existsSync(path.join(dir, "pas-monte"))).toBe(false);
  fs.writeFileSync(path.join(dir, MARKER), "");
  expect(secondStorageState(dir, "a")).toBe("ok");
  expect(fs.readFileSync(path.join(dir, MARKER), "utf8").trim()).toBe("a");
  expect(secondStorageState(dir, "b")).toBe("autre-base");
});
it("témoin vide non inscriptible : clé absente, sans exception", () => { /* chmod 0o444 → "absent" */ });
it("une écriture ratée ne laisse ni fichier final ni temporaire", () => {
  // la destination est un dossier existant : writeFileAtomic lève, et readdir ne montre que ce dossier
});
it("présent = bonne taille", () => { /* isPresent vrai pour la taille exacte, faux sinon ou si absent */ });
```

- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 :** écrire `storage.ts`, `documentRepository.ts`, le schéma.
- [ ] **Step 4 :** `npm test` → vert (dont `api.dataTransfer.test.ts`, migration d'une ancienne base).
- [ ] **Step 5 :** commit « Documents : table et accès aux deux stockages ».

### Task 3 : Copie de la base sur la clé

**Files:** Create `server/dbSnapshot.ts`, `server/dbSnapshot.test.ts`.

**Interfaces**
- Consumes : `secondStorageState`, `getState/setState`, `run`.
- Produces : `snapshotDatabase(dir: string): void` (ne lève jamais ; clés `last_db_copy` = `AAAA-MM-JJ`, `last_db_copy_error`) ; `databaseBackupStatus(dir: string, today = todayLocal()): { ok: boolean; lastCopy: string | null; reason: string | null }`.

Fichier `<dir>/base/immo-AAAA-MM-JJ.db` : `VACUUM INTO` vers un temporaire, puis renommage (remplace celui du jour) ; rotation à 30 sur ce seul motif de nom. `ok` : stockage « ok », pas d'erreur, `lastCopy` ≥ veille. `reason` : « 2ᵉ sauvegarde non configurée », « Clé absente », « Cette clé contient la sauvegarde d'une autre base », « La dernière copie a échoué » ou « Copie trop ancienne ».

- [ ] **Step 1 : tests** (le test ouvre une base temporaire avec `openDb` puis `migrate`)
  - « écrit une copie lisible du jour et la remplace au second appel » : un seul fichier, qui contient la table `documents`.
  - « garde les 30 plus récentes et ne touche pas aux autres fichiers » : 31 anciennes + `notes.txt` → 30 `.db` et `notes.txt`.
  - « clé absente ou d'une autre base : rien n'est écrit, statut en alerte avec sa raison ».
  - « échec d'écriture : pas d'exception, `ok: false` » : `base` est un fichier ordinaire.
  - « copie d'avant-veille : alerte « Copie trop ancienne » ».
- [ ] **Step 2 :** échec. **Step 3 :** implémenter. **Step 4 :** vert.
- [ ] **Step 5 :** commit « Documents : copie de la base sur la clé ».

### Task 4 : API des documents manuels

**Files:** Create `server/routes/storedDocuments.ts`, `server/api.storedDocuments.test.ts`, `server/fixtures/documents.ts` ; Modify `server/app.ts`, `server/routes/properties.ts`.

**Interfaces — Produces:**
- `GET /api/properties/:pid/documents` → `{ documents: DocumentView[], secondStorage: SecondStorage }`, avec `DocumentView = { id, name, type, source, docDate, addedDate, local: boolean, backup: boolean, expense: null | { status: "created" | "existing" | "deleted" | "failed", cents: number | null, error: string | null } }`. `deleted` : `expenseEntryId` renseigné mais opération disparue.
- `POST /api/properties/:pid/documents?name=&type=&date=`, corps brut `application/pdf` (`express.raw`, `limit: "30mb"`) → 201 `{ id }`.
- `GET /api/documents/:id/file` : PDF `inline`, local sinon clé, 404 si absent des deux.
- `DELETE /api/documents/:id` → 204.
- `fixtures/documents.ts` : `withStorages(fn: (ctx: { api: Api; localDir: string; keyDir: string }) => Promise<void>, env?)` (deux dossiers temporaires, témoin posé) et `addManual(api, pid, over?: { name?, type?, date?, body?: Buffer }): Promise<Res>`.

Après un ajout ou une suppression : copie du fichier sur la clé si « ok », puis `snapshotDatabase()`. Un échec de la clé n'annule pas l'ajout. `DELETE` d'un logement avec documents → 409 « Ce logement contient des documents : suppression impossible. »

- [ ] **Step 1 : tests**

```ts
it("ajoute un document aux deux endroits et le liste", async () => {
  // 201 ; liste : [{ name: "PV", type: "Assemblées Générales", source: "manuel", docDate: "2025-05-12", local: true, backup: true, expense: null }]
  // fichiers : <local>/Mon logement/2025/Assemblées Générales/PV.pdf et <clé>/documents/…idem ; <clé>/base/ contient une copie
});
```
  - « refuse type inconnu, nom vide, date absente, corps non PDF (400), logement inconnu (404), plus de 30 Mo (413) » : aucun fichier créé.
  - « clé absente : ajout réussi, `backup: false`, rien d'écrit dans le dossier de la clé ».
  - « sert le PDF depuis la clé si le fichier local manque ; 404 si les deux manquent ».
  - « supprime des deux stockages » ; « refuse de supprimer un document du syndic (409) » (ligne insérée par la tâche 5 : écrire ce cas-là en tâche 5) ; « refuse si la clé configurée est absente (409), le document reste ».
  - « après renommage du logement, l'ancien document reste présent et le nouveau va dans le nouveau dossier ».
  - « refuse de supprimer un logement qui a un document (409) ».
- [ ] **Step 2 :** échec. **Step 3 :** implémenter et monter le routeur sous `/api` dans `app.ts`. **Step 4 :** vert.
- [ ] **Step 5 :** commit « Documents : ajout, liste, ouverture et suppression ».

### Task 5 : Synchronisation

**Files:** Create `server/documentSync.ts`, `server/syndicDownload.ts`, `server/api.documentSync.test.ts` ; Modify `server/routes/storedDocuments.ts`, `server/index.ts`, `server/fixtures/externalSite.ts`.

**Interfaces**
- Consumes : tâches 2 à 4, `connect`, `listExternalDocuments`, `downloadExternalDocument`, `mapPool` (4 à la fois).
- Produces :

```ts
export interface SyncReport { downloaded: number; restored: number; copied: number; expenses: number; errors: string[] }
runSync(options?: { force?: boolean }): Promise<SyncReport>   // ne rejette pas : les échecs vont dans errors
startDocumentSync(): void                                     // au démarrage puis toutes les heures, unref
syndicPropertyId(): string | null                             // valeur enregistrée ; sinon le seul logement, alors ENREGISTRÉ
downloadFromSyndic(report: SyncReport, force: boolean): Promise<void>
```
- Routes : `POST /api/documents/sync` (force) → `SyncReport` ; `PUT /api/documents/syndic-property` `{ propertyId }` → 204 (404 si inconnu) ; `GET /api/documents/status` → `{ newCount, database }` ; `POST /api/documents/seen` → 204. La liste par logement gagne `syndicPropertyId`, `syndicConfigured`, `lastCheckError`.

Règles :
- Ordre : télécharger, restaurer, (dépenses, tâche 6), copier sur la clé, copier la base.
- Une seule exécution à la fois. Un appel reçoit la promesse en cours ; un appel `force` pendant une exécution non forcée s'enchaîne après elle.
- Le site n'est relevé que si `force` ou si la clé `syndic_checked` n'est pas la date du jour. Elle n'est enregistrée que si aucun téléchargement n'a échoué ; `syndic_listed` est enregistrée dès qu'un relevé de la liste a réussi ; l'échec du relevé va dans `last_check_error` (effacée au succès).
- Document connu (`externalId`) : retéléchargé seulement s'il manque des deux stockages, et sa taille enregistrée est alors mise à jour. Inconnu : téléchargé, écrit, puis enregistré (type = nom du classeur, nom = titre).
- Choix du chemin, écriture et insertion se font sans `await` entre eux.
- Nouveau (`seen = 0`) : faux au tout premier relevé (ni `syndic_listed` ni `last_check`, lus avant le relevé) ; sinon repris de `external_documents` si l'id y figure ; sinon nouveau.
- Restaurer : local absent et clé présente → copie ; puis copier : local présent et clé absente → copie. Un échec par document ajoute « <nom> : <message> » à `errors`.
- Fausse extension : `addDocument(id, title, date, lines?: string[])`.

- [ ] **Step 1 : tests** (faux site + `withStorages`, logement « Mon logement », `POST /api/documents/sync`)
  - « télécharge les PDF du site aux deux endroits, sans doublon à la relance » : 3 documents (l'image est ignorée), types « Appels » et « Divers », `source: "syndic"`, tous `local` et `backup` ; relance : `downloaded: 0`.
  - « deux synchronisations simultanées ne créent pas de doublon » (`Promise.all` de deux POST).
  - « clé débranchée puis rebranchée » : témoin retiré → `backup: false` et dossier de clé inchangé ; témoin remis → `copied: 3`.
  - « restaure un fichier local effacé, sans le retélécharger » : `restored: 1`, `downloaded: 0`.
  - « retélécharge un document absent des deux stockages ».
  - « témoin d'une autre base : rien n'est lu ni écrit sur la clé ».
  - « clé en lecture seule : erreurs dans le rapport, le serveur répond toujours ».
  - « garde le compte du syndic après l'ajout d'un second logement ».
  - « sans compte choisi (deux logements dès le départ, via `seed`), ne télécharge rien » ; puis `PUT syndic-property` → téléchargés.
  - « site injoignable : `errors` et `lastCheckError` renseignés, les copies sur la clé ont quand même lieu ».
  - « nouveaux : rien au premier relevé, 1 après `addDocument`, 0 après `seen` ».
  - « refuse de supprimer un document du syndic (409) ».
  - « un document toujours en échec ne bloque pas la pastille » : le relevé suivant signale 1 nouveau.
  - « absent des deux stockages et de taille différente sur le site : retéléchargé, il redevient présent ».
- [ ] **Step 2 :** échec. **Step 3 :** implémenter ; appeler `startDocumentSync()` dans `index.ts` (l'ancienne veille reste jusqu'à la tâche 7). **Step 4 :** vert.
- [ ] **Step 5 :** commit « Documents : synchronisation avec le syndic et la clé ».

### Task 6 : Dépenses des appels de fonds

**Files:** Create `server/fundCallExpenses.ts`, `server/api.fundCalls.test.ts` ; Modify `server/documentSync.ts`.

**Interfaces**
- Consumes : `analyzeFundCall`, `extractPdfText`, `findOrCreateCategory`, `upsertEntry`, `cleanEntry`.
- Produces : `createFundCallExpenses(report: SyncReport): Promise<void>`, appelée entre « restaurer » et « copier ».

Concernés : `source = "syndic"`, nom conforme à `/appels?\s+de\s+fonds/i`, `expenseStatus` nul, fichier local présent. Libellé = nom coupé à 80. Doublon : une dépense de la catégorie « Appel de fonds », même date et même montant, **qu'aucun document ne référence** → `existing`, avec son id ; sinon création → `created`. Sans date : `failed`, « Document sans date : ajoutez la dépense à la main. » ; analyse impossible : `failed` avec le message de l'analyseur. Un fichier absent reste à traiter.

- [ ] **Step 1 : tests**
  - « crée une dépense par appel de fonds, à la date du document » : 48540 centimes, 2026-07-08 et 2026-09-21 ; la liste montre `expense.status: "created"`.
  - « ne recrée pas une dépense supprimée » : après suppression et nouvelle synchronisation, 1 dépense, `status: "deleted"`.
  - « reconnaît une dépense déjà saisie » (`status: "existing"`), et « n'en couvre qu'un document, d'une synchronisation à l'autre » (deux appels même jour et montant, publiés en deux fois → 2 dépenses).
  - « enregistre l'échec une seule fois » : PDF sans montant et document sans date → `failed` avec le message ; relance : `expenses: 0`.
  - « un ajout manuel nommé « Appel de fonds » ne crée rien ».
  - « deux synchronisations simultanées : 2 dépenses, pas 4 ».
- [ ] **Step 2 :** échec. **Step 3 :** implémenter. **Step 4 :** vert.
- [ ] **Step 5 :** commit « Documents : dépenses automatiques des appels de fonds ».

### Task 7 : Page Documents et retrait de l'ancien

**Files:**
- Rewrite `src/pages/documents.ts` ; Create `src/pages/documentAdd.ts`, `src/documentYears.ts`, `src/documentYears.test.ts` ; Modify `src/main.ts`, `src/style.css`, `src/types.ts`.
- Create `server/externalSite.test.ts` ; Modify `server/app.ts`, `server/index.ts`, `server/repository.ts`.
- Delete `server/routes/documents.ts`, `server/routes/external.ts`, `server/externalWatch.ts`, `server/zip.ts`, `server/zip.test.ts`, `server/fixtures/zip.ts`, `server/documents.test.ts`.

**Interfaces**
- Consumes : routes des tâches 4 à 6.
- Produces : `yearsOf(docs: { docDate: string }[]): string[]` (années décroissantes, `""` en dernier) ; `renderAddForm(box: HTMLElement, propertyId: string, onAdded: () => Promise<void>): void` ; événement `documents-changed` conservé.

Page (voir la maquette de la spec) : titre, « Synchroniser maintenant » (désactivé et « Synchronisation en cours… » pendant l'appel, puis résumé et erreurs), « Ajouter un document » ; sélecteur « Compte du syndic » si `syndicConfigured` ; avertissements (stockage non « ok », compte non choisi, `lastCheckError`) ; pagination par année sur le modèle de `src/pages/operations.ts`, libellé « Sans date » ; colonnes Date doc., Type, Nom (lien vers `/api/documents/:id/file`, nouvel onglet), Source, Ajouté le, Local, 2ᵉ, Dépense, Supprimer (manuels seulement, avec `confirm`). Ouvrir la page appelle `seen` puis émet `documents-changed`. La pastille de `main.ts` lit `newCount` de `/api/documents/status`. Formulaire : nom prérempli avec le nom du fichier sans `.pdf` (80 au plus), envoi du `File` en corps `application/pdf`. Tout texte venant des données passe par `escapeHtml` ; écouteurs attachés une seule fois, via `handler`.

`externalSite.test.ts` reprend, en appelant les fonctions avec `process.env` réglé sur le faux site, les cas de `documents.test.ts` qui portent sur le site : liste et tri, 503 sans configuration, 502 identifiants refusés sans les afficher, site injoignable, redirection, plus de 100 documents, taille de page plafonnée, identifiant invalide. Retirer `countSameAmountOnDate`.

- [ ] **Step 1 : tests** : `yearsOf([{docDate:"2025-01-02"},{docDate:""},{docDate:"2026-09-21"},{docDate:"2026-07-08"}])` vaut `["2026","2025",""]` ; porter `externalSite.test.ts`.
- [ ] **Step 2 :** `yearsOf` échoue ; les tests portés passent déjà.
- [ ] **Step 3 :** écrire la page, puis supprimer l'ancien.
- [ ] **Step 4 :** `npx tsc && npm run lint && npm test` → vert ; `grep -rn "api/external\|externalWatch\|/zip\b" src server` → rien.
- [ ] **Step 5 :** essai réel : `PORT=3999 DATA_DIR=$(mktemp -d) SECOND_STORAGE_DIR=<dossier temporaire avec témoin> SYNDIC_SITE_URL= npm start` ; ajouter, ouvrir, supprimer un PDF ; retirer le témoin et vérifier l'avertissement.
- [ ] **Step 6 :** commit « Page Documents : liste par année ; retire l'analyse manuelle et le ZIP ».

### Task 8 : État de la base en pied de page

**Files:** Create `src/dbStatus.ts`, `src/dbStatus.test.ts` ; Modify `index.html`, `src/main.ts`, `src/style.css`.

**Interfaces — Produces:** `dbStatusText(s: { ok: boolean; lastCopy: string | null; reason: string | null }): string`.

- [ ] **Step 1 : tests**

```ts
expect(dbStatusText({ ok: true, lastCopy: "2026-11-29", reason: null })).toBe("✓ Base sauvegardée sur la clé : 29/11/2026");
expect(dbStatusText({ ok: false, lastCopy: "2026-11-26", reason: "Clé absente" })).toBe("⚠ Base non sauvegardée sur la clé (dernière copie : 26/11/2026) — Clé absente");
expect(dbStatusText({ ok: false, lastCopy: null, reason: "2ᵉ sauvegarde non configurée" })).toBe("⚠ Base non sauvegardée sur la clé — 2ᵉ sauvegarde non configurée");
```
- [ ] **Step 2 :** échec. **Step 3 :** `<footer id="db-status">` après `<main>` ; rafraîchi au chargement, sur `documents-changed` et au retour sur l'onglet, avec le même appel que la pastille. Erreur réseau : pied masqué.
- [ ] **Step 4 :** vert, et vérification dans le navigateur. **Step 5 :** commit « Affiche l'état de la sauvegarde de la base ».

### Task 9 : Déploiement et documentation

**Files:** Modify `.env.example`, `deploy/remote.sh`, `README.md`, `CLAUDE.md`.

- `.env.example` : les deux variables, commentées.
- `remote.sh` : comme pour `DATA_DIR`, refuser un `DOCUMENTS_DIR` ou `SECOND_STORAGE_DIR` relatif.
- README : fonctionnalités ; section « Clé USB de sauvegarde » (ligne `fstab` avec `nofail` et `x-systemd.automount`, droits de l'utilisateur du service en FAT32/exFAT par `uid`/`gid`, `touch .gestion-immo-cle`, `SECOND_STORAGE_DIR`) ; restauration après panne de la carte (réinstaller, arrêter le service, copier la base la plus récente de `base/` en `data/immo.db`, recréer le `.env`, démarrer).
- CLAUDE.md : modules, routes, règles de synchronisation et variables ; retirer ce qui décrit l'ancienne page, le ZIP et `externalWatch`.

- [ ] **Step 1 :** modifications. **Step 2 :** `bash -n deploy/remote.sh` → aucune sortie ; `npm test` → vert.
- [ ] **Step 3 :** commit « Documente la double sauvegarde et la restauration ».
- [ ] **Step 4 (par l'utilisateur, sur le Raspberry) :** monter la clé, déployer, synchroniser, débrancher la clé et voir l'alerte, rebrancher et voir le rattrapage, essayer la restauration.
