# Assurance habitation et part par logement — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un avis d'assurance habitation ajouté à la main crée sa dépense ; chaque logement fixe la part du montant qu'il paie, pour les assurances comme pour les taxes foncières.

**Architecture:** Un registre des « types d'avis » (nom, catégorie, textes, lecture) remplace les règles écrites pour les seules taxes ; un seul module traite les avis. Les parts sont une table (type, logement), réglée dans la liste des types.

**Tech Stack:** TypeScript strict, Express 4, `node:sqlite`, `pdfjs-dist`, Vite sans framework, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-assurance-habitation-design.md`

## Global Constraints

- Interface et messages en français ; montants en centimes ; dates `AAAA-MM-JJ`.
- Type : exactement `Assurance habitation` ; catégorie : exactement `Assurance habitation` ; types reconnus casse ignorée.
- Explication verbatim : `« Assurance habitation » ne peut être ni renommé ni supprimé : l'application reconnaît les avis à ce nom pour créer la dépense à partir du « Montant à payer ».`
- Part vide = 100 % ; sinon supérieure à 0, au plus 100, deux décimales au plus (virgule ou point). Montant = lu × part, arrondi au centime.
- Ni opération ni règle récurrente supprimée ; base existante compatible ; tests sans date du jour ni PDF réel.
- Travail sur la branche `assurance-habitation`.
- **L'utilisateur a `npm run dev` ouvert sur ses vraies données.** Avant la tâche 3, vérifier en lecture seule qu'aucun document manuel `Assurance habitation` sans `expense_status` n'existe dans `data/immo.db` ; s'il y en a un, s'arrêter et demander à l'utilisateur de le supprimer.
- Fichiers d'environ 300 lignes au plus ; aucune nouvelle dépendance.
- Avant chaque commit : `/code-review` jusqu'à aucun retour, puis `npx tsc`, `npm run lint`, `npm test` verts. Message terminé par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Le type `Assurance habitation` existe déjà dans la base, avec des documents : un seul type, désormais verrouillé (tâche 1).
2. Part changée après le traitement : les dépenses existantes ne bougent pas (tâche 2).
3. Part saisie `33,33`, `33.33`, ` 50 ` ou `50 %` : acceptée ; `0`, `101`, `1,234`, `abc` : refusée avec un message (tâche 2).
4. Même avis sur deux logements aux parts différentes : chacun sa dépense, à sa part (tâche 3).
5. Autre disposition ou deux montants à côté de « Montant à payer » : échec avec message, aucune dépense (tâche 3).

---

### Task 1: Registre des types d'avis et type « Assurance habitation » verrouillé

**Files:**
- Create: `server/noticeTypes.ts` (remplace `server/taxNotice.ts`, supprimé)
- Modify: `server/schema.ts`, `server/routes/documentTypes.ts`, `server/routes/storedDocuments.ts`, `server/taxNoticeExpenses.ts`, `src/types.ts`, `src/pages/documentTypeCell.ts`, `src/pages/documentAdd.ts`, `src/pages/documents.ts`, `CLAUDE.md`
- Test: `server/api.taxNotices.test.ts`, `src/pages/documentTypeCell.test.ts`, `src/pages/documentAdd.test.ts` ; listes de types attendues dans les tests existants

**Interfaces — Produces:**
- `server/noticeTypes.ts` :
  - `interface NoticeKind { type: string; category: string; reason: string; asNotice: string }`
  - `NOTICE_KINDS: readonly NoticeKind[]` — taxes (`asNotice` = `avis de taxes foncières`, textes actuels) puis assurance (`avis d'assurance habitation`)
  - `noticeKindOf(typeName: string): NoticeKind | undefined` (comparaison `folderKey`)
- `GET /api/properties/:pid/documents` : `lockedTypes: { name: string; reason: string }[]` remplace `lockedType`.
- `typeCell(d, types, lockedTypes: DocumentList["lockedTypes"], pending?)` ; `addFormOptions(types, previous, locked: string[] = [])` ; `setTypeOptions(box, types, locked: string[])`.

- [ ] **Step 1: Tests qui échouent**
  - `api.taxNotices.test.ts` : « les deux types d'avis existent d'office et sont verrouillés » (`filter(t => t.locked)` → noms `["Assurance habitation", "Avis de taxes foncières"]`, `PUT`/`DELETE` 409) ; changement de type d'un document manuel `Assurance habitation` → 409 `Le type d'un avis d'assurance habitation ne peut pas être changé.` ; vers ce type → 409 `Le type « Assurance habitation » se choisit uniquement à l'ajout d'un document.` ; base écrite `assurance habitation` avec un document (`seedDocuments`) → un seul type, verrouillé ; `lockedTypes.map(t => t.name)`.
  - `documentTypeCell.test.ts` : avec deux types verrouillés, un document de chacun donne un texte avec sa raison ; la liste d'un autre document n'en propose aucun.
  - `documentAdd.test.ts` : `addFormOptions(["Assurance habitation", "Avis", "B"], null, ["Assurance habitation", "Avis"])` présélectionne `B`.
- [ ] **Step 2:** `npx vitest run server/api.taxNotices.test.ts src/pages` → échec.
- [ ] **Step 3: Implémenter** — `schema.ts` garantit chaque type de `NOTICE_KINDS` ; routes : raisons, refus et message de doublon tirés du registre (`… rajoutez le fichier comme <asNotice>.`) ; `taxNoticeExpenses.ts` ne traite que le type des taxes, via le registre. Interface selon les signatures.
- [ ] **Step 4:** ajouter `Assurance habitation` aux listes de types attendues (ordre : après `Assemblées Générales`, avant `Avis de taxes foncières`) ; `npx tsc && npm run lint && npm test` → verts. CLAUDE.md : le registre.
- [ ] **Step 5: Commit** : `Documents : type « Assurance habitation » verrouillé`

---

### Task 2: Part par logement

**Files:**
- Create: `server/typeShares.ts`, `src/pages/documentTypeShare.ts`
- Modify: `server/schema.ts`, `server/validation.ts`, `server/routes/documentTypes.ts`, `server/routes/properties.ts`, `server/taxNoticeExpenses.ts`, `src/types.ts`, `src/nameManager.ts`, `src/pages/documentTypes.ts`, `src/pages/documents.ts`, `src/style.css`, `README.md`, `CLAUDE.md`
- Test: `server/validation.test.ts`, `server/api.typeShares.test.ts`, `src/pages/documentTypeShare.test.ts`

**Interfaces:**
- Consumes: `NOTICE_KINDS`, `noticeKindOf`.
- Produces:
  - Table `type_shares (type_id TEXT, property_id TEXT, share INTEGER CHECK (share BETWEEN 1 AND 10000), PRIMARY KEY (type_id, property_id))` — `share` en centièmes de pour cent.
  - `cleanShare(value: unknown): number | null` (`validation.ts`) ; message `La part doit être un pourcentage supérieur à 0 et au plus 100, avec deux décimales au plus.`
  - `typeShares.ts` : `shareOf(propertyId: string, typeName: string): number` (10000 par défaut) ; `setShare(propertyId: string, typeId: string, share: number | null): void` ; `listShares(propertyId: string): { typeId: string; share: number | null }[]` (un par type d'avis) ; `applyShare(cents: number, share: number): number` = `Math.round(cents * share / 10000)`.
  - `GET /api/properties/:pid/type-shares` ; `PUT /api/properties/:pid/type-shares/:typeId` corps `{ share: string }` → 204 ; type sans dépense → 409 `Ce type ne crée pas de dépense.`
  - `shareCell(typeId: string, share: number | null | undefined): string` — `undefined` (type sans dépense) → `—` ; sinon `<input class="share" data-share="…" inputmode="decimal" placeholder="100" aria-label="Part en pour cent">` suivi de `%`, valeur avec virgule (`3333` → `33,33`, `5000` → `50`, `null` → vide).

- [ ] **Step 1: Tests qui échouent**

```ts
// validation.test.ts
for (const [text, share] of [["50", 5000], ["33,33", 3333], ["33.33", 3333], [" 50 ", 5000], ["50 %", 5000], ["100", 10000], ["0,01", 1]])
  expect(cleanShare(text)).toBe(share);
for (const empty of ["", "  ", null]) expect(cleanShare(empty)).toBeNull();
for (const bad of ["0", "101", "100,01", "1,234", "abc", "-5", 50, undefined]) expect(() => cleanShare(bad)).toThrow(/La part doit être/);
```

`api.typeShares.test.ts` (`withStorages`, avis de taxes `pdfWithLines(taxNoticeLines())`) :

| Test | Attendu |
|---|---|
| aucune part | `GET` : les deux types d'avis, `share: null` |
| `PUT` `"50"` sur les taxes, puis ajout d'un avis | opération et `expense.cents` à `54700` |
| `"70"` pour `"1 094,00 €"` | `76580` |
| part d'un second logement | indépendante ; le premier reste inchangé |
| part changée après l'ajout, puis `sync` | l'opération garde son montant, aucune nouvelle |
| `PUT ""` après `"50"` | `share: null` |
| `"abc"` ; type `Assemblées Générales` ; logement ou type inconnu | 400 ; 409 ; 404 |
| suppression d'un logement vide qui a une part | 204 |

```ts
// documentTypeShare.test.ts
expect(shareCell("t", undefined)).toBe("—");
expect(shareCell("t", null)).toContain('value=""');
expect(shareCell("t", 3333)).toContain('value="33,33"');
expect(shareCell("t", 5000)).toContain('value="50"');
expect(shareCell("t", 5000)).toContain('data-share="t"');
```

- [ ] **Step 2:** lancer ces trois fichiers → échec.
- [ ] **Step 3: Serveur** — table dans `migrate`, validation, module, routes (copie de la base après `PUT`), suppression des parts avec le logement, `applyShare(cents, shareOf(doc.propertyId, doc.type))` dans le traitement des avis (lue après l'analyse, juste avant `recordExpense`).
- [ ] **Step 4: Interface** — `nameManager.ts` : option `column?: { title: string; cell(id: string): string; save(id: string, value: string): Promise<void> }`, colonne placée après « Utilisation », `change` sur `input.share` → `save` puis rechargement (en cas de refus : `alert` et valeur enregistrée réaffichée). `renderTypes(box, property: Property, afterChange)` : titre `Part pour <nom du logement>` (échappé). `documents.ts` : ne pas redessiner la liste des types pendant qu'un champ `.share` a le focus.
- [ ] **Step 5:** `npx tsc && npm run lint && npm test` → verts. README et CLAUDE.md.
- [ ] **Step 6: Commit** : `Documents : part du montant par logement`

---

### Task 3: Lecture et dépense de l'assurance habitation

**Files:**
- Create: `server/noticeAnalysis.ts` (reçoit `analyzeTaxNotice` et ses fonctions depuis `pdfAnalysis.ts`), `server/noticeExpenses.ts` (remplace `taxNoticeExpenses.ts`)
- Modify: `server/pdfAnalysis.ts` (exporte `norm`), `server/noticeTypes.ts`, `server/documentSync.ts`, `server/routes/storedDocuments.ts`, `server/fixtures/data.ts`, `README.md`, `CLAUDE.md`
- Test: `server/noticeAnalysis.test.ts` (reçoit les tests des taxes), `server/api.homeInsurance.test.ts`

**Interfaces:**
- Consumes: `applyShare`, `shareOf`, `NOTICE_KINDS`, `recordExpense(…, { shared: true })`.
- Produces: `analyzeHomeInsurance(items: PdfItem[]): { cents: number; date: string }` ; `NoticeKind.analyze(items: PdfItem[]): { cents: number; date: string }` ; `createNoticeExpenses(report: ExpenseReport, onlyId?: string): Promise<void>` ; fixtures `pdfWithBlocks(blocks: { x: number; y: number; text: string }[]): Buffer` (que `pdfWithLines` réutilise) et `insuranceBlocks(amount = "218,88 ¤", due = "06/07/2026")` : `MONTANT À PAYER` (333, 567), `avant le <due>` (341, 555), `<amount>` (503, 560).

- [ ] **Step 1: Tests d'analyse qui échouent** (`item(text, x, y, width)` comme dans les tests des taxes)

```ts
const label = item("MONTANT À PAYER", 333, 567, 106);
const due = item("avant le 06/07/2026", 341, 555, 89);
const amount = (text: string, y = 560) => item(text, 503, y, 55);
expect(analyzeHomeInsurance([label, due, amount("218,88 ¤")])).toEqual({ cents: 21888, date: "2026-07-06" });
expect(analyzeHomeInsurance([label, due, amount("1 218,88 €")]).cents).toBe(121888);
const missing = "Le terme « Montant à payer » et son montant sont introuvables dans ce PDF.";
for (const blocks of [
  [due, amount("218,88 ¤")], [label, due], [label, due, item("218,88 ¤", 333, 540, 55)],
  [label, due, amount("218,88 ¤"), item("12,00 ¤", 450, 566, 40)], [label, due, amount("218 ¤")],
  [label, due, item("1", 495, 560, 6), amount("094,00 ¤")],
]) expect(() => analyzeHomeInsurance(blocks)).toThrow(missing);
expect(() => analyzeHomeInsurance([label, due, amount("0,00 ¤")])).toThrow("Le montant à payer est nul : aucune dépense.");
for (const dates of [[], [item("avant le 31/02/2026", 341, 555, 89)], [item("avant le 06/07/2026", 40, 555, 89)]])
  expect(() => analyzeHomeInsurance([label, ...dates, amount("218,88 ¤")])).toThrow("La date « avant le » est introuvable dans ce PDF.");
// sur un PDF généré
expect(analyzeHomeInsurance(await extractPdfItems(new Uint8Array(pdfWithBlocks(insuranceBlocks())))))
  .toEqual({ cents: 21888, date: "2026-07-06" });
```

Règles : bloc réduit à « Montant à payer » ; un seul bloc ressemblant à un montant à sa droite, à 12 points près en hauteur, suivi de « € » ou « ¤ » ; « avant le JJ/MM/AAAA » dessous (60 points au plus), chevauchant le libellé.

- [ ] **Step 2: Tests d'API qui échouent** (`api.homeInsurance.test.ts`)

| Test | Attendu |
|---|---|
| ajout avec la part `"50"` | opération `["2026-07-06", "Assurance habitation", "<nom>", 10944, "depense"]`, `expense.status` `created` |
| même fichier sur deux logements, parts `"50"` et aucune | `10944` et `21888` |
| même avis supprimé puis rajouté à la même part | une seule opération, `existing` |
| rajouté après changement de part | deux opérations, l'ancienne inchangée |
| disposition inconnue (`pdfWithLines(["rien"])`) | document ajouté, `failed`, aucune opération |
| même PDF sous `Assemblées Générales` | aucune opération après `sync` |

- [ ] **Step 3:** lancer les deux fichiers → échec.
- [ ] **Step 4: Implémenter** — déplacer la lecture des taxes sans la changer ; ajouter celle de l'assurance ; `analyze` dans le registre ; `noticeExpenses.ts` traite tout document manuel dont `noticeKindOf` répond, avec sa catégorie et sa part.
- [ ] **Step 5:** `npx tsc && npm run lint && npm test` → verts.
- [ ] **Step 6: Contrôle sur le vrai avis** (lecture seule) : `analyzeHomeInsurance` sur la copie `avis-assurance.pdf` du dossier temporaire de session (ou sur le fichier que l'utilisateur indique). Attendu : `{ cents: 21888, date: "2026-07-06" }`.
- [ ] **Step 7: Contrôle à l'écran** sur un `DATA_DIR` temporaire (`PORT=3999`, `SYNDIC_SITE_URL=`, `SECOND_STORAGE_DIR=`) : colonne « Part pour … », saisie d'une part, ajout d'un avis fictif.
- [ ] **Step 8:** README et CLAUDE.md. **Commit** : `Documents : dépense automatique de l'assurance habitation`
