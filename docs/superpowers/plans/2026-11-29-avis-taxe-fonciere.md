# Avis de taxes foncières et évolution par année — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un avis de taxes foncières ajouté à la main crée sa dépense ; un même document n'est pas ajouté deux fois ; l'accueil montre les montants d'une catégorie année par année.

**Architecture:** La création de dépense à partir d'un document, aujourd'hui dans `fundCallExpenses.ts`, passe dans un module partagé ; un second module traite les avis, à l'ajout et à chaque synchronisation. Le type « Avis de taxes foncières » est verrouillé côté serveur. Le graphique annuel est un module de fonctions pures côté client.

**Tech Stack:** TypeScript strict, Express 4, `node:sqlite`, `pdfjs-dist`, Vite sans framework, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-taxe-fonciere-design.md`

## Global Constraints

- Interface et messages d'erreur en français ; montants en centimes ; dates `AAAA-MM-JJ`.
- Type : exactement `Avis de taxes foncières` ; catégorie : exactement `Taxe foncière`.
- Texte d'explication, verbatim : `« Avis de taxes foncières » ne peut être ni renommé ni supprimé : l'application reconnaît les avis à ce nom pour créer la dépense à partir de la « Somme à payer ».`
- L'application ne supprime **aucune opération** et ne touche à **aucune règle récurrente**.
- Base existante compatible ; les tests ne touchent jamais `data/` et ne dépendent pas de la date du jour ; aucun PDF réel dans le dépôt.
- Fichiers d'environ 300 lignes au plus ; aucune nouvelle dépendance.
- Avant chaque commit : `/code-review` jusqu'à aucun retour, puis `npx tsc`, `npm run lint`, `npm test` verts. Message terminé par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Même avis ajouté deux fois, ou supprimé puis rajouté : une seule dépense (tâche 2).
2. Avis illisible : le document est ajouté quand même, sans dépense (tâche 2).
3. Montant à cinq chiffres ou sur la même ligne que « Somme à payer » : lu en entier (tâche 2).
4. Même fichier pour un autre logement : accepté ; fichier de même taille mais différent : accepté (tâche 2).
5. Base où le type est écrit avec une autre casse : reconnu tel quel, un seul type (tâches 1 et 2).

Non testé, à garder à la relecture : un avis supprimé pendant son analyse ne doit ni planter ni créer de dépense (garde dans `recordExpense` et dans la boucle).

---

### Task 1: Type « Avis de taxes foncières » verrouillé

**Files:**
- Create: `server/taxNotice.ts`, `src/pages/documentTypeCell.ts`
- Modify: `server/schema.ts` (`createDocumentTypes`), `server/routes/documentTypes.ts`, `server/routes/storedDocuments.ts`, `src/types.ts`, `src/nameManager.ts`, `src/pages/documentTypes.ts`, `src/pages/documents.ts`
- Test: `server/api.taxNotices.test.ts` (nouveau), `src/pages/documentTypeCell.test.ts` (nouveau) ; mettre à jour les listes de types attendues dans `server/api.documentTypes.test.ts`, `server/api.storedDocuments.test.ts`, `server/documentTypes.test.ts`

**Interfaces — Produces:**
- `server/taxNotice.ts` : `TAX_NOTICE_TYPE`, `TAX_CATEGORY`, `TAX_NOTICE_REASON` (le texte ci-dessus).
- `GET /api/document-types` : chaque type gagne `locked: string | null` (la raison).
- `GET /api/properties/:pid/documents` : champ `lockedType: { name: string; reason: string }`.
- `isTaxNoticeType(name: string): boolean` (`server/taxNotice.ts`, casse ignorée).
- `typeCell(d: { id: string; type: string; source: "syndic" | "manuel" }, types: string[], lockedType: DocumentList["lockedType"], pending?: string): string`

- [ ] **Step 1: Tests qui échouent**

`server/api.taxNotices.test.ts` :

```ts
const TYPE = "Avis de taxes foncières";
// « le type existe d'office et ne peut être ni renommé ni supprimé »
const t = (await api.get("/api/document-types")).body.find((x: any) => x.name === TYPE);
expect(t.locked).toContain("ne peut être ni renommé ni supprimé");
expect((await api.put(`/api/document-types/${t.id}`, { name: "Impôts" })).status).toBe(409);
expect((await api.del(`/api/document-types/${t.id}`)).status).toBe(409); // sans aucun document
// « le type d'un avis ne change pas, et aucun document ne peut y passer »
const notice = (await addManual(api, pid, { type: TYPE, name: "Avis" })).body.id;
const other = (await addManual(api, pid)).body.id;
const out = await api.put(`/api/documents/${notice}`, { type: "Assemblées Générales" });
expect([out.status, out.body.error]).toEqual([409, "Le type d'un avis de taxes foncières ne peut pas être changé."]);
const into = await api.put(`/api/documents/${other}`, { type: TYPE });
expect([into.status, into.body.error]).toEqual([409, "Le type « Avis de taxes foncières » se choisit uniquement à l'ajout d'un document."]);
expect((await api.put(`/api/documents/${notice}`, { type: TYPE })).status).toBe(204);
expect((await listFor(api, pid)).lockedType.name).toBe(TYPE);
```

« une base qui écrit le type autrement n'en garde qu'un » : `seed` sur le modèle de « migre une base qui a des documents d'un classeur inconnu » (`api.documentTypes.test.ts`), avec une table `document_types` contenant `avis de taxes foncières` et un document de ce type ; attendre un seul type de ce nom (casse exacte `TYPE`) avec `documentCount` 1.

`src/pages/documentTypeCell.test.ts` :

```ts
const locked = { name: "Avis de taxes foncières", reason: "parce que" };
const types = ["Assemblées Générales", locked.name];
const fixed = typeCell({ id: "d", type: locked.name }, types, locked);
expect(fixed).not.toContain("<select");
expect(fixed).toContain('title="parce que"');
const free = typeCell({ id: "d", type: types[0] }, types, locked);
expect(free).toContain('data-type="d"');
expect(free).not.toContain(locked.name);
expect(typeCell({ id: "d", type: types[0] }, types, locked, types[0])).toContain("disabled");
```

- [ ] **Step 2:** `npx vitest run server/api.taxNotices.test.ts src/pages/documentTypeCell.test.ts` → échec.

- [ ] **Step 3: Serveur**
  - `schema.ts` : à la fin de la transaction de `createDocumentTypes`, garantir le type. S'il existe sous un nom de même `folderKey`, ne rien changer ; s'il manque, l'insérer avec `syndic_folder` nul.
  - `routes/documentTypes.ts` : `PUT` et `DELETE` sur ce type → `HttpError(409, TAX_NOTICE_REASON)` ; `GET` ajoute `locked`.
  - `routes/storedDocuments.ts` : dans `PUT /documents/:id`, seulement si `type !== doc.type`, refuser avec les deux messages du test ; `GET` ajoute `lockedType`.

- [ ] **Step 4: Interface**
  - `documentTypeCell.ts` : texte avec `title` pour le type verrouillé, sinon la liste actuelle (`data-type`, `aria-label="Type"`) sans le type verrouillé. `documents.ts` : `rowHtml` l'utilise.
  - `nameManager.ts` : `Item.locked?: string` désactive « Modifier » **et** « Supprimer » avec cette raison en `title` ; `ManagerOptions.footer?: string`, texte échappé affiché sous le tableau (`<p class="muted">`).
  - `pages/documentTypes.ts` : renseigner `locked`, et `footer` avec la raison du type verrouillé (reçue de l'API).
  - `types.ts` : compléter `DocumentType` et `DocumentList`.
  - Le formulaire d'ajout continue de proposer tous les types.

- [ ] **Step 5:** `npm test` ; ajouter « Avis de taxes foncières » (2ᵉ dans l'ordre alphabétique) aux listes attendues des trois fichiers existants (`toHaveLength(3)` → 4). Puis `npx tsc && npm run lint && npm test` → verts.

- [ ] **Step 6: Commit** (après `/code-review`) : `Documents : type « Avis de taxes foncières » verrouillé`

---

### Task 2: Dépense automatique et refus des doublons

**Files:**
- Create: `server/documentExpense.ts` (commun), `server/taxNoticeExpenses.ts`
- Modify: `server/fundCallExpenses.ts`, `server/pdfAnalysis.ts`, `server/documentStore.ts`, `server/documentSync.ts`, `server/routes/storedDocuments.ts`, `server/fixtures/data.ts` (`pdfWithLines`), `README.md`, `CLAUDE.md`
- Test: `server/pdfAnalysis.test.ts`, `server/api.taxNotices.test.ts`

**Interfaces:**
- Consumes: `TAX_NOTICE_TYPE`, `TAX_CATEGORY` (tâche 1).
- Produces :
  - `analyzeTaxNotice(lines: string[]): { cents: number; date: string }` (`pdfAnalysis.ts`, lève `HttpError(422, …)`).
  - `documentExpense.ts` : `type ExpenseReport = Pick<SyncReport, "expenses" | "errors">` ; `readPdfLines(pdf: Buffer): Promise<string[]>` ; `recordExpense(docId: string, e: { category: string; date: string; cents: number }, options?: { shared?: boolean }): boolean` (vrai si une dépense est créée ; `shared` rattache aussi une dépense qu'un autre document référence) ; `processDocuments(report: ExpenseReport, ids: string[], process: (doc: StoredDocument) => Promise<boolean>): Promise<void>`.
  - `createTaxNoticeExpenses(report: ExpenseReport, onlyId?: string): Promise<void>`.
  - `findSameContent(propertyId: string, data: Buffer): StoredDocument | undefined` (`documentStore.ts`).

- [ ] **Step 1: Fixture** — `pdfWithLines` accepte accents et « € » : police avec `/Encoding /WinAnsiEncoding`, « € » écrit `\x80`. Adapter son commentaire.

- [ ] **Step 2: Tests d'analyse qui échouent** (`pdfAnalysis.test.ts`)

```ts
const notice = (amount: string) => ["Somme à payer", "NIEVRE", "194", amount, "NEVERS", "Date limite de paiement : 15/10/2026"];
expect(analyzeTaxNotice(notice("1 094,00 €"))).toEqual({ cents: 109400, date: "2026-10-15" });
expect(analyzeTaxNotice(notice("12 345,67 €")).cents).toBe(1234567);
expect(analyzeTaxNotice(["Somme à payer : 580,00 €", "Date limite de paiement : 15/10/2026"]).cents).toBe(58000);
// un montant sans « € » n'est pas retenu
expect(analyzeTaxNotice(["Somme à payer", "12,50", "99,00 €", "Date limite de paiement : 15/10/2026"]).cents).toBe(9900);
expect(() => analyzeTaxNotice(["Date limite de paiement : 15/10/2026"])).toThrow("Le terme « Somme à payer » et son montant sont introuvables dans ce PDF.");
expect(() => analyzeTaxNotice(notice("0,00 €"))).toThrow("La somme à payer est nulle : aucune dépense.");
expect(() => analyzeTaxNotice(["Somme à payer", "10,00 €"])).toThrow("« Date limite de paiement » introuvable dans ce PDF.");
expect(() => analyzeTaxNotice(["Somme à payer", "10,00 €", "Date limite de paiement : 31/02/2026"])).toThrow("Date limite de paiement");
```

- [ ] **Step 3: Tests d'API qui échouent** (`api.taxNotices.test.ts`, avec `withStorages`)

Données : `const body = pdfWithLines(notice("1 094,00 €"))` ; `other = pdfWithLines([...notice("1 094,00 €"), "copie"])`.

| Test | Attendu |
|---|---|
| ajout d'un avis | juste après le `POST` (201), sans synchroniser : une opération `["2026-10-15", "Taxe foncière", "Avis", 109400]` de type `depense` ; document `expense.status` `created` ; `sync` rend `expenses: 0` |
| dépense identique déjà saisie (`addEntry` avec `kind`, `date`, `cents`) | une seule opération, statut `existing` |
| même fichier ajouté deux fois (nom et date différents au second) | second `POST` : 409, « Ce document est déjà présent : « Avis ». » ; un document, une opération, un seul fichier sur chaque stockage |
| même fichier sous un autre type | 409 aussi |
| même fichier pour un second logement ; fichier de même taille au contenu différent | 201 |
| avis supprimé puis rajouté | 201, une seule opération, statut `existing` |
| `body` puis `other` | deux documents, une seule opération, second statut `existing` |
| une règle « Taxe foncière » existe | toujours là après l'ajout |
| avis illisible (`Buffer.from("%PDF-1.4 cassé")`) | `POST` 201, statut `failed`, aucune opération |
| même PDF sous le type « Assemblées Générales » | aucune opération |
| avis présent avant la mise à jour : `CREATE TRIGGER panne BEFORE INSERT ON entries …` (comme dans `api.fundCalls.test.ts`), ajout, suppression du trigger, `sync` | à l'ajout : 201, `expense` nul ; après `sync` : `expenses: 1` |
| deux `sync` simultanés après la même panne | une seule opération |

- [ ] **Step 4:** `npx vitest run server/pdfAnalysis.test.ts server/api.taxNotices.test.ts` → échec.

- [ ] **Step 5: Analyse** — `analyzeTaxNotice` : comparer sur le texte normalisé (`norm`). Montant : pour chaque ligne contenant `SOMME A PAYER`, chercher dans le reste de la ligne puis les 6 suivantes le premier montant `1 234,56 €` (« € » obligatoire). Date : `DATE LIMITE DE PAIEMENT : JJ/MM/AAAA`, validée par `isDate`.

- [ ] **Step 6: Module commun** — déplacer dans `documentExpense.ts` la lecture du PDF, `recordExpense`, `recordFailure` et la boucle de `fundCallExpenses.ts`, sans changer le comportement des appels de fonds (libellé `doc.name.slice(0, 80)`). Deux gardes nouvelles, car l'ajout et la synchronisation peuvent se croiser pendant l'analyse :
  - `recordExpense` relit le document **dans** la transaction et ne fait rien s'il a disparu ou a déjà un `expenseStatus` ;
  - la boucle et `recordFailure` ignorent un document disparu ou déjà traité.

- [ ] **Step 7: Avis** — `taxNoticeExpenses.ts` : documents `source === "manuel"`, `isTaxNoticeType(type)`, sans `expenseStatus`. Appeler `recordExpense` avec `shared: true` ; les appels de fonds gardent leur règle (dépense non référencée).

- [ ] **Step 8: Doublons et déclenchements**
  - `findSameContent` : parmi les documents du logement de même `size`, celui dont le fichier (local, sinon sur la clé si `keyState()` vaut `ok`) a les mêmes octets. `POST` l'appelle avant `storeDocument` : `HttpError(409, "Ce document est déjà présent : « <nom> ».")`. Le formulaire affiche déjà le message d'erreur.
  - `documentSync.ts` : appeler `createTaxNoticeExpenses(report)` après les appels de fonds.
  - `POST /properties/:pid/documents` : après la copie sur la clé, `await createTaxNoticeExpenses(report, doc.id)` puis la copie de la base ; le gestionnaire devient asynchrone (erreurs passées à `next`). Un échec du traitement est journalisé (`console.warn`) et la réponse reste 201 `{ id, backup }`.

- [ ] **Step 9:** `npx tsc && npm run lint && npm test` → verts.

- [ ] **Step 10: Contrôle sur le vrai avis** (lecture seule, rien à commiter) : script jetable dans le dossier temporaire qui passe `data/documents/Boulevard de tassigny/2026/Avis de taxes foncières/Avis_de_taxes_foncieres_2026.pdf` à `extractPdfText` puis `analyzeTaxNotice`. Attendu : `{ cents: 109400, date: "2026-10-15" }`.

- [ ] **Step 11: Documentation** — README (fonctionnalités) : la dépense des avis (supprimer à la main l'ancienne règle « Taxe foncière »), le refus des doublons, le type verrouillé. CLAUDE.md : les nouveaux modules et une puce « Avis de taxes foncières » à côté de « Appels de fonds ».

- [ ] **Step 12: Commit** (après `/code-review`) : `Documents : dépense automatique des avis de taxes foncières`

---

### Task 3: Évolution par année sur l'accueil

**Files:**
- Create: `src/yearlyChart.ts`, `src/yearlyChart.test.ts`
- Modify: `src/pages/home.ts`, `src/style.css`, `README.md`, `CLAUDE.md`

**Interfaces — Produces:**
- `categoryNames(entries: Entry[]): string[]` — sans doublon, ordre `fr`.
- `pickCategory(names: string[], wanted: string | null): string | null` — `wanted` s'il existe, sinon `Taxe foncière`, sinon le premier, `null` si vide.
- `yearlyTotals(entries: Entry[], category: string): { year: string; expenses: number; income: number }[]`
- `yearlyBars(totals: ReturnType<typeof yearlyTotals>): string`

- [ ] **Step 1: Tests qui échouent** (`yearlyChart.test.ts` ; `e(date, category, cents, kind = "depense")` fabrique une `Entry`)

```ts
const entries = [e("2026-10-15", "Taxe foncière", 100), e("2024-10-15", "Taxe foncière", 40),
  e("2024-11-01", "Taxe foncière", 2), e("2025-01-01", "Loyer", 500, "recette")];
expect(categoryNames(entries)).toEqual(["Loyer", "Taxe foncière"]);
expect(pickCategory(["Loyer", "Taxe foncière"], null)).toBe("Taxe foncière");
expect(pickCategory(["Loyer", "Taxe foncière"], "Loyer")).toBe("Loyer");
expect(pickCategory(["Appel de fonds", "Loyer"], "Disparue")).toBe("Appel de fonds");
expect(pickCategory([], null)).toBeNull();
expect(yearlyTotals(entries, "Taxe foncière")).toEqual([
  { year: "2024", expenses: 42, income: 0 }, { year: "2025", expenses: 0, income: 0 }, { year: "2026", expenses: 100, income: 0 }]);
const html = yearlyBars(yearlyTotals(entries, "Taxe foncière"));
expect(html).toContain(fmt(42));
expect(html).toContain(fmt(0));
expect(html).not.toContain("--income"); // une seule sorte : une seule barre par année
const both = yearlyBars([{ year: "2026", expenses: 5, income: 10 }]);
expect(both).toContain("--expense");
expect(both).toContain("--income");
expect(yearlyBars([])).toContain("Aucune opération.");
```

- [ ] **Step 2:** `npx vitest run src/yearlyChart.test.ts` → échec.

- [ ] **Step 3: Module** — barres horizontales en HTML : une ligne par année (année, barre, montant `fmt`), largeur proportionnelle au plus grand montant, couleurs `--expense` / `--income`. Une sorte n'a de barre que si au moins une année en a ; avec les deux, une légende « Dépenses » / « Rentrées ». Styles préfixés `.yearly` dans `style.css`.

- [ ] **Step 4: Accueil** — carte « Évolution par année » juste après `#chart`, avec dans son en-tête une `<select aria-label="Catégorie">` stable et un corps redessiné. Choix mémorisé dans une variable du module (comme `homeMonth`), indépendant du mois affiché. Sans opération : pas de liste, « Aucune opération. ».

- [ ] **Step 5:** `npx tsc && npm run lint && npm test` → verts.

- [ ] **Step 6: Contrôle à l'écran** — lancer l'application sur un `DATA_DIR` temporaire (`PORT=3999`, `SYNDIC_SITE_URL=` et `SECOND_STORAGE_DIR=` vides) avec quelques opérations sur plusieurs années ; vérifier l'accueil (changement de catégorie, de mois), la page Documents (type d'un avis en texte) et la liste des types (boutons grisés, explication).

- [ ] **Step 7: Documentation** — README (fonctionnalités) et CLAUDE.md (`yearlyChart.ts`).

- [ ] **Step 8: Commit** (après `/code-review`) : `Accueil : évolution des montants par année`
