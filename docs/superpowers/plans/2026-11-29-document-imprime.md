# Case « Imprimé » sur les documents — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cocher à la main, sur la liste des documents, ceux qui ont été imprimés.

**Architecture:** Une colonne `printed` dans la table `documents`, une route dédiée qui l'écrit, et une case par ligne sur la page Documents. La cellule vit dans son propre module, comme `documentTypeCell.ts`.

**Tech Stack:** TypeScript strict, Express 4, `node:sqlite`, Vite, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-document-imprime-design.md`

## Global Constraints

- Interface et messages d'erreur en français ; colonne « Imprimé ».
- Case décochée à l'ajout (manuel ou syndic) et pour les documents déjà présents.
- La migration doit rester compatible avec une base existante dans `data/`.
- Pas de bouton d'impression, de date, de filtre ni de « tout cocher » ; pas d'export JSON.
- La case se coche même sans la clé ; la base est recopiée sur la clé après un changement.
- Avant chaque commit : `/code-review` jusqu'à zéro retour, puis `npx tsc`, `npm run lint`, `npm test` (CLAUDE.md).

## Review Focus

- Base existante sans la colonne : démarrage sans erreur, anciens documents décochés (tâche 1).
- Valeur non booléenne (`"false"`, `0`, absente) : refusée, rien n'est modifié (tâche 1).
- Changement de type après coche : la coche reste (tâche 1).
- Liste redessinée pendant l'enregistrement (changement d'année) : la case reste grisée sur le choix fait (tâche 2).
- Enregistrement en échec : message, et la case revient à l'état enregistré (tâche 2, vérification à la main).

---

### Task 1: Serveur — enregistrer l'état « imprimé »

**Files:**
- Modify: `server/schema.ts`, `server/documentRepository.ts`, `server/routes/storedDocuments.ts`
- Modify: `server/api.storedDocuments.test.ts` (le `toEqual` de la liste attend `printed: false`)
- Create: `server/api.documentPrinted.test.ts`

**Interfaces:**
- Produces: `PUT /api/documents/:id/printed`, corps `{ "printed": boolean }` → 204 ; 400 `{ error: "Valeur « imprimé » invalide." }` ; 404 `Document introuvable.`
- Produces: chaque document de `GET /api/properties/:pid/documents` porte `printed: boolean`.
- Produces: `StoredDocument.printed: number` (0/1), absent de `NewDocument` (la base met 0).

- [ ] **Step 1: Écrire les tests**

Dans `server/api.documentPrinted.test.ts`, avec les fixtures `withStorages`, `addManual`, `firstProperty`, `listFor` :

```ts
const printedOf = async (api: Api, pid: string) => (await listFor(api, pid)).documents[0].printed;
const mark = (api: Api, id: string, printed: unknown) => api.put(`/api/documents/${id}/printed`, { printed });
```

- `"décoché à l'ajout, se coche et se décoche, et la base est copiée sur la clé"` : `printedOf` vaut `false` ; `mark(id, true)` → 204, `true` ; la copie dans `<keyDir>/base/` (ouverte avec `DatabaseSync`) a `SELECT printed FROM documents` = 1 ; `mark(id, false)` → 204, `false`.
- `"refuse une valeur non booléenne ou un document inconnu"` : après `mark(id, true)`, `"false"`, `0`, `null` et `undefined` → 400 et `printedOf` reste `true` ; `mark("inconnu", true)` → 404.
- `"se coche sans la clé"` : témoin `.gestion-immo-cle` retiré, `mark` → 204, `true`.
- `"reste coché après un changement de type"` : coché, puis `PUT /api/documents/:id` `{ type: "Règlement de copropriété" }` → 204, toujours `true`.
- `"base existante sans la colonne : anciens documents décochés, puis cochables"` : `seed` qui crée avec `DatabaseSync` la table `properties` (un logement `a`) et la table `documents` **telle qu'elle est aujourd'hui dans `schema.ts`** (sans `printed`) avec une ligne `source = 'manuel'` ; la liste donne `printed: false`, `mark` → 204.

- [ ] **Step 2: Vérifier l'échec**

Run: `npx vitest run server/api.documentPrinted.test.ts`
Expected: FAIL (404 sur la route, `printed` absent).

- [ ] **Step 3: Implémenter**

- `schema.ts` : parmi les « Colonnes ajoutées après coup », `ALTER TABLE documents ADD COLUMN printed INTEGER NOT NULL DEFAULT 0` si `!hasColumn("documents", "printed")`. Ne pas toucher au `CREATE TABLE`.
- `documentRepository.ts` : champ `printed` dans `StoredDocument` et `COLUMNS` ; l'ajouter aux clés omises de `NewDocument`.
- `storedDocuments.ts` : `printed: d.printed === 1` dans `view` ; route `PUT /documents/:id/printed` : `requireDocument`, contrôle `typeof printed === "boolean"`, `updateDocument`, `snapshotDatabase(secondStorageDir)` seulement si la valeur change, 204.
- `api.storedDocuments.test.ts` : ajouter `printed: false` à l'objet attendu.

- [ ] **Step 4: Vérifier**

Run: `npx tsc && npm run lint && npm test`
Expected: tout passe.

- [ ] **Step 5: Revue puis commit**

`/code-review`, puis :

```bash
git add server
git commit -m "Documents : enregistre l'état « imprimé »"
```

### Task 2: Interface — colonne « Imprimé »

**Files:**
- Create: `src/pages/documentPrinted.ts`, `src/pages/documentPrinted.test.ts`
- Modify: `src/pages/documents.ts`, `src/types.ts`, `README.md`, `CLAUDE.md`

**Interfaces:**
- Consumes: la route et le champ `printed` de la tâche 1 ; `DocumentRow.printed: boolean` à ajouter dans `src/types.ts`.
- Produces: `printedCell(d: { id: string; name: string; printed: boolean }, pending?: boolean): string` — le contenu de la cellule : `<input type="checkbox" data-printed="{id}" aria-label="Imprimé : {name}">`, id et nom échappés ; cochée selon `pending ?? d.printed` ; `disabled` si `pending !== undefined`.

- [ ] **Step 1: Écrire les tests** (même style que `documentTypeCell.test.ts`)

```ts
const d = { id: "a", name: 'Avis "2026"', printed: false };
expect(printedCell(d)).not.toContain("checked");
expect(printedCell(d)).not.toContain("disabled");
expect(printedCell({ ...d, printed: true })).toContain("checked");
expect(printedCell(d)).toContain("Imprimé : Avis &quot;2026&quot;");
// enregistrement en cours : la case reste sur le choix fait, grisée
expect(printedCell(d, true)).toContain("checked");
expect(printedCell(d, true)).toContain("disabled");
expect(printedCell({ ...d, printed: true }, false)).not.toContain("checked");
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npx vitest run src/pages/documentPrinted.test.ts`
Expected: FAIL (module introuvable).

- [ ] **Step 3: Implémenter**

- `documentPrinted.ts` : `printedCell`.
- `documents.ts` : en-tête `<th>Imprimé</th>` et cellule entre « Dépense » et le bouton de suppression ; `colspan` 9 → 10. Une `Map<string, boolean>` des coches en cours, à côté de `applying`, passée à `rowHtml`. Dans l'écouteur `change` existant de `#rows` (ne pas en ajouter sur `box`), traiter `input[data-printed]` : noter la coche en cours, griser, `PUT …/printed` puis `reload` via `attempt`, retirer de la `Map`, `drawList()` (en cas d'échec la case revient à l'état enregistré). Puis émettre `documents-changed` : la base est recopiée sur la clé, le pied de page doit se mettre à jour. Pas de `drawTypes`.
- `README.md` : sur la ligne « Documents de chaque logement », mentionner la case « Imprimé » cochée à la main.
- `CLAUDE.md` : ajouter `PUT /api/documents/:id/printed` à la liste des routes de `storedDocuments.ts` (état manuel, colonne `printed`, case : `src/pages/documentPrinted.ts`).

- [ ] **Step 4: Vérifier**

Run: `npx tsc && npm run lint && npm test && npm run build`
Expected: tout passe.

Puis dans l'application, sur des données temporaires (`PORT=3999 DATA_DIR=<dossier temporaire> npx tsx server/index.ts`, après le build) : ajouter un document, cocher, recharger la page (reste coché), décocher ; arrêter le serveur et cocher (message d'erreur, la case revient).

- [ ] **Step 5: Revue puis commit**

`/code-review`, puis :

```bash
git add src README.md CLAUDE.md
git commit -m "Documents : case « Imprimé » sur la liste"
```
