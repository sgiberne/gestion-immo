# Types de documents gérés : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter, renommer et supprimer les types de documents, et changer le type d'un document existant, en déplaçant les fichiers sur les deux stockages.

**Architecture:** Une table `document_types` (nom, classeur du syndic d'origine) ; `documents.type` reste le nom en texte. Un seul module déplace des fichiers : il **copie** vers les nouveaux chemins, valide la base, puis efface les anciens, pour qu'une coupure ne perde jamais un fichier.

**Tech Stack:** celle du projet ; aucune dépendance ajoutée.

**Spec:** [docs/superpowers/specs/2026-11-29-types-de-documents-design.md](../specs/2026-11-29-types-de-documents-design.md)

## Global Constraints

- Interface et messages en français ; TypeScript strict ; fichiers de 300 lignes au plus.
- Branche `documents-sauvegarde`. Avant chaque commit : `/code-review` jusqu'à zéro retour, puis `npx tsc`, `npm run lint`, `npm test` verts.
- Tests sur dossiers temporaires et faux site ; jamais les vraies données. Le `npm run dev` de l'utilisateur peut tourner et se recharger sur sa vraie base : chaque état enregistré d'un fichier serveur doit être sans danger, et la migration est écrite en dernier dans une tâche, complète.
- Types d'origine : « Assemblées Générales », « Règlement de copropriété », « Relevés des charges et produits ».
- Nom de type de 1 à 80 caractères. Toute écriture sur la clé passe `secondStorageDir` comme racine. Copies et suppressions en `fs` synchrone, sans `await` entre elles et la mise à jour de la base.

## Review Focus

1. Renommage qui ne change que la casse (« Assurance » → « assurance ») sur un disque insensible à la casse : aucun fichier effacé (tâche 2).
2. Document présent d'un seul côté (ou d'aucun) au moment du déplacement : le nom change, le fichier existant suit (tâche 2).
3. Homonyme, ou fichier non enregistré, déjà au chemin d'arrivée : « (2) », rien d'écrasé (tâche 2).
4. Coupure ou échec au milieu d'un déplacement : chaque document reste lisible à l'ancien chemin (tâche 2).
5. Renommage pendant une synchronisation : ni fichier réécrit à l'ancien chemin, ni doublon (tâche 2).

---

### Task 1 : Liste des types et rattachement aux classeurs

**Files:** Create `server/documentTypes.ts`, `server/routes/documentTypes.ts`, `server/api.documentTypes.test.ts` ; Modify `server/schema.ts`, `server/documentPaths.ts`, `server/syndicDownload.ts`, `server/routes/storedDocuments.ts`, `server/app.ts`.

**Interfaces — Produces:**

```ts
// documentPaths.ts
folderKey(name: string): string                 // safeSegment(name).toLowerCase()
// documentTypes.ts
export interface DocumentType { id: string; name: string; syndicFolder: string | null }
listTypes(): (DocumentType & { documentCount: number })[]   // par nom
requireType(id: string): DocumentType                       // HttpError 404
assertNameFree(name: string, exceptId?: string): void       // 409 « Ce type existe déjà. » si même folderKey
addType(name: string, syndicFolder?: string | null): DocumentType
typeForFolder(folder: string): string                       // nom du type d'un classeur, créé au besoin
```

- Routes : `GET /api/document-types` → `[{ id, name, documentCount }]` ; `POST` `{ name }` → 201 `{ id }` ; `DELETE /:id` → 204, 409 « Ce type contient des documents : suppression impossible. »
- La liste des documents renvoie dans `types` les noms de la table ; l'ajout manuel refuse un nom absent de la table (400).
- Table : `document_types(id TEXT PRIMARY KEY, name TEXT NOT NULL, syndic_folder TEXT UNIQUE)`. Migration : les trois types d'origine (`syndic_folder` = nom) créés **une seule fois** (clé d'état `types_seeded`) ; à chaque démarrage, tout `documents.type` absent de la table y est ajouté (`syndic_folder` = nom si un document du syndic le porte).
- `typeForFolder` : type dont `syndic_folder` = classeur ; sinon type de même `folderKey` (rattaché au classeur s'il ne l'est à aucun) ; sinon créé avec le nom du classeur coupé à 80. `syndicDownload.ts` l'appelle après le téléchargement, dans le bloc sans `await`.

- [ ] **Step 1 : tests**
  - « base neuve : les trois types d'origine » ; « ajoute un type, proposé à l'ajout d'un document ».
  - « refuse vide, 81 caractères (400), doublon "assemblées générales" et même dossier "a/b" puis "a-b" (409) ».
  - « supprime un type vide ; refuse s'il a un document (409) » ; « un type d'origine supprimé ne revient pas au redémarrage ».
  - « migre une base qui a des documents d'un classeur inconnu » (`seed` : table `documents` remplie).
  - « synchronisation : les classeurs "Appels" et "Divers" deviennent des types » ; « un type du syndic supprimé réapparaît à la publication suivante ».
- [ ] **Step 2 :** lancer → échec. **Step 3 :** implémenter. **Step 4 :** `npm test` vert.
- [ ] **Step 5 :** commit « Documents : liste des types ».

### Task 2 : Renommer un type, changer le type d'un document

**Files:** Create `server/documentMove.ts`, `server/api.documentMove.test.ts` ; Modify `server/routes/documentTypes.ts`, `server/routes/storedDocuments.ts`, `server/documentStore.ts` (exporter `isOwnCopy`), `server/syndicDownload.ts`, `server/fundCallExpenses.ts`.

**Interfaces**
- Consumes : `requireType`, `assertNameFree`, `folderKey`, `documentRelPath`, `copyFileAtomic`, `isPresent`, `keyState`, `snapshotDatabase`.
- Produces : `moveToType(docs: StoredDocument[], typeName: string, alsoInTransaction?: () => void): void` ; routes `PUT /api/document-types/:id` `{ name }` → 204 et `PUT /api/documents/:id` `{ type }` → 204.

Déroulé de `moveToType` :
1. Clé « absent » → 409 « Clé de sauvegarde absente : changement impossible, pour ne pas laisser de copie à l'ancien emplacement. » ; « autre-base » → 409 « Cette clé contient la sauvegarde d'une autre base : changement impossible. »
2. Nouveaux chemins par `documentRelPath` (nom du logement actuel **non** : on garde le premier segment de l'ancien chemin), en évitant les chemins des autres documents et les fichiers existants. Un fichier qui est **le même** que la source (`stat.ino` et `stat.dev` égaux : casse seule) n'est pas « pris ».
3. Copier la source locale et, clé « ok », sa copie propre (`isOwnCopy`). Ne rien copier si source et destination sont le même fichier.
4. Vérifier la clé de nouveau, puis `tx` : `rel_path` et `type` des documents, `alsoInTransaction`.
5. Échec en 3 ou 4 : effacer les fichiers créés, 409 « Le déplacement a échoué : rien n'a été changé. »
6. Après validation : effacer les anciens (sauf même fichier) ; un échec ici est journalisé, sans erreur.

Après un `await`, `fetchOne` relit le document (`getDocument`) avant d'écrire, et `createFundCallExpenses` relit chaque document avant de lire son fichier.

Renommer : même nom exact → 204 sans effet ; `assertNameFree(name, id)` ; `moveToType(documents du type, name, () => renommer la ligne)` ; un type sans document se renomme même clé absente. Changer le type : type inconnu 400, document inconnu 404, même type sans effet. Les deux finissent par `snapshotDatabase`.

- [ ] **Step 1 : tests** (`withStorages`)

```ts
it("renomme un type et déplace ses documents sur les deux stockages", async () => {
  // addManual puis PUT { name: "AG" } → 204 ; filesIn(local) et filesIn(clé/documents) = ["Mon logement/2025/AG/PV.pdf"] ;
  // la liste montre type "AG", local et backup vrais ; base copiée sur la clé
});
```
  - « renommage de casse seule : le fichier reste lisible des deux côtés ».
  - « homonyme ou fichier inconnu à l'arrivée : (2), contenu d'origine intact ».
  - « fichier local absent : la copie de la clé suit » ; « absent des deux : le type change quand même ».
  - « clé absente ou d'une autre base : 409, rien ne bouge » ; « type vide : renommé sans clé ».
  - « un stockage refuse (dossier de destination en lecture seule sur la clé) : 409, anciens fichiers et ancien nom intacts, aucun fichier en trop ».
  - « renommer vers un nom existant : 409 ».
  - « change le type d'un document, des deux côtés ; la dépense reste liée ».
  - « document du syndic : le type choisi survit à une synchronisation ; type renommé : le nouveau document du classeur y va ».
  - « renommage pendant une synchronisation (`Promise.all`) : un seul exemplaire de chaque document, tous présents ».
- [ ] **Step 2 :** échec. **Step 3 :** implémenter. **Step 4 :** `npm test` vert.
- [ ] **Step 5 :** commit « Documents : renommage et changement de type avec déplacement ».

### Task 3 : Interface et documentation

**Files:** Create `src/pages/documentTypes.ts` ; Modify `src/pages/documents.ts`, `src/pages/documentAdd.ts`, `src/types.ts`, `src/style.css`, `CLAUDE.md`, `README.md`.

**Interfaces — Produces:** `renderTypes(box: HTMLElement, afterChange: () => Promise<void>): Promise<void>`, bâtie sur `renderNameManager` (titre « Types de documents », info « N document(s) », suppression bloquée si N > 0).

- Bouton « Types de documents » : affiche ou masque la carte, rendue une seule fois.
- Colonne Type : `<select>` des types, valeur courante ; au changement, `PUT` puis rechargement ; en cas d'erreur, `alert` et la liste revient à la valeur enregistrée.
- Après tout changement : recharger documents et types, mettre à jour la liste du formulaire d'ajout sans effacer sa saisie, émettre `documents-changed`.
- CLAUDE.md : module, table, routes, déroulé du déplacement. README : fonctionnalités.

- [ ] **Step 1 :** implémenter. **Step 2 :** `npx tsc && npm run lint && npm test` verts.
- [ ] **Step 3 :** essai sur une copie de la base et des stockages temporaires, captures : liste des types, colonne Type.
- [ ] **Step 4 :** commit « Page Documents : gestion des types ».
