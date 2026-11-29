# Interface responsive : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rendre l'application lisible sur ordinateur, tablette et téléphone, au style « A · Clair », avec l'accueil réorganisé.

**Architecture:** Seul `src/` (et `index.html`) change. Le style est découpé dans `src/styles/`, les tableaux deviennent des blocs par CSS à partir d'attributs `data-label`, et les calculs et le HTML de l'accueil sont des fonctions pures testées sans navigateur.

**Tech Stack:** TypeScript sans framework, Vite, CSS (media et container queries), Vitest (environnement `node`, sans DOM).

**Spec:** `docs/superpowers/specs/2026-11-29-interface-responsive-design.md`

## Global Constraints

- Aucun changement dans `server/`, l'API ou les données. Aucune dépendance ajoutée.
- Interface en français, thème clair, police de l'appareil, aucune ressource chargée depuis internet, icônes en SVG dans la page.
- Aucun défilement horizontal de 360 px à l'ordinateur. Toutes les informations et actions actuelles restent accessibles.
- Largeurs : bureau ≥ 1000 px, tablette 600 à 999 px, téléphone < 600 px.
- Texte au contraste ≥ 4,5:1 ; zones tactiles ≥ 44 px sous 1000 px ; champs en 16 px au moins sous 600 px (pas de zoom automatique sur iPhone).
- Couleurs : `--bg #f4f5f7`, `--card #fff`, `--ink #18202e`, `--muted #586173`, `--line #e3e6eb`, `--acc #1d4ed8`, `--acc-soft #e8eefc`, `--radius 12px` ; barres `--expense #eb6834`, `--income #2a78d6` ; texte `.depense #a83c0a`, `.recette #1a55a8`.
- Aucun fichier au-delà de 300 lignes (règle ESLint `max-lines`).
- Gestionnaires `async` passés par `handler()` ; écouteurs attachés une seule fois sur le `box` de la page.
- Texte venant des données toujours passé par `escapeHtml`.
- Avant **chaque** commit de code : `/code-review` jusqu'à zéro retour, puis `npx tsc`, `npm run lint`, `npm test` verts.

## Review Focus

1. Nom de document, libellé ou catégorie très long et sans espace à 360 px : il revient à la ligne, la page ne défile pas de côté (tâche 3).
2. Infobulle sur la barre de décembre : elle reste dans le graphique (tâche 5, `tooltipLeft`).
3. Montants à six chiffres dans les chiffres clés à 360 px : pas de débordement (tâche 6).
4. « + Opération » sur un logement sans catégorie : le formulaire s'ouvre avec le message et le lien existants, « Ajouter » grisé (tâche 4).
5. Modifier un nom (catégorie, logement, type) sur téléphone : champ et boutons « Enregistrer / Annuler » visibles dans le bloc (tâche 3).

## Vérification dans le navigateur

Utilisée par les tâches 1, 3, 4, 5 et 6. Jamais sur les vraies données :

```bash
npm run build
NO_ENV_FILE=1 PORT=3999 DATA_DIR=<dossier temporaire> npx tsx server/index.ts
```

Remplir la base d'essai par l'API (`curl`) avec quelques opérations, une règle et des cas longs (libellé de 80 caractères sans espace, montant de 250 000 €). Contrôler à 360, 390, 820 et 1280 px. Dans la console, `document.documentElement.scrollWidth <= innerWidth` doit valoir `true` sur chaque page. Sans outil de navigateur disponible, le dire et demander à la personne de contrôler ; ne pas déclarer ce contrôle fait.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/style.css` | uniquement les `@import` des fichiers ci-dessous |
| `src/styles/base.css` | variables, typographie, cartes, utilitaires |
| `src/styles/layout.css` | menu, en-tête, pied, bouton flottant |
| `src/styles/forms.css` | champs et boutons |
| `src/styles/lists.css` | tableaux, blocs sur petit écran, pagination, pastilles |
| `src/styles/charts.css` | graphique mensuel, barres, infobulle, chiffres clés |
| `src/menu.ts` | quelle entrée de menu est active |
| `src/pages/documentRow.ts` | ligne d'un document |
| `src/pages/operationRow.ts` | ligne d'une opération (Opérations et Accueil) |
| `src/homeData.ts` | calculs de l'accueil |
| `src/homeBlocks.ts` | HTML des chiffres clés et des barres par catégorie |

---

### Task 1: Style, mise en page et menu

**Files:**
- Create: `src/styles/{base,layout,forms,lists,charts}.css`, `src/menu.ts`, `src/menu.test.ts`
- Modify: `src/style.css`, `index.html`, `src/main.ts`

**Interfaces:**
- Produces: `MORE_PAGES: readonly string[]` ; `isActive(route: string, page: string): boolean`. Classes `.card`, `.fab`, `.wide-only` (masqué sous 600 px).

- [ ] **Step 1: Test** (`src/menu.test.ts`)

```ts
it("marque la page courante", () => {
  expect(isActive("", "")).toBe(true);
  expect(isActive("operations", "")).toBe(false);
});
it("marque « Plus » sur les pages qu'il regroupe", () => {
  for (const page of ["recurrentes", "categories", "logements"]) expect(isActive("plus", page)).toBe(true);
  expect(isActive("plus", "documents")).toBe(false);
});
```

- [ ] **Step 2:** `npx vitest run src/menu.test.ts` → échec (module absent).
- [ ] **Step 3:** Écrire `src/menu.ts`, relancer → succès.
- [ ] **Step 4:** Répartir le CSS actuel dans les cinq fichiers sans perdre de règle, puis appliquer les couleurs des Global Constraints.
- [ ] **Step 5:** `index.html` : `nav#nav` (marque, six liens avec SVG et libellé, bouton `data-route="plus"` avec `aria-expanded` et `aria-controls="more-menu"`), `div#more-menu[hidden]` (liens Récurrentes, Catégories, Logements), puis `div.page` contenant `header.top` (marque affichée sur téléphone seulement, sélecteur `#property`), `main#view`, `footer#db-status`. La pastille `#docs-badge` reste dans le lien Documents.
- [ ] **Step 6:** `layout.css` : ≥ 1000 px, menu de 220 px à gauche ; 600 à 999 px, colonne de 76 px (icône au-dessus d'un petit libellé) ; < 600 px, barre fixe en bas avec Accueil, Opérations, Documents, Plus, et assez de marge sous le contenu et le pied de page. « Plus » n'existe que sous 600 px.
- [ ] **Step 7:** `main.ts` : appliquer `isActive` à tous les éléments `[data-route]` ; le bouton ouvre et ferme `#more-menu` ; il se ferme à chaque navigation, à Échap, au clic ailleurs.
- [ ] **Step 8:** Vérification dans le navigateur aux quatre largeurs : menu, « Plus », pastille.
- [ ] **Step 9:** Revue, `npx tsc && npm run lint && npm test`, commit `Interface : style clair et menu responsive`.

### Task 2: Ligne de document à part

**Files:**
- Create: `src/pages/documentRow.ts`, `src/pages/documentRow.test.ts`
- Modify: `src/pages/documents.ts` (retirer `mark`, `expenseCell`, `rowHtml`)

**Interfaces:**
- Produces: `documentRow(d: DocumentRow, list: DocumentList, pending?: string, printing?: boolean): string`, avec sur les cellules `data-label` : `Date doc.`, `Type`, `Nom`, `Source`, `Ajouté le`, `Local`, `2ᵉ sauvegarde`, `Dépense`, `Imprimé`.

- [ ] **Step 1: Test** avec un document manuel et une liste minimale :

```ts
const html = documentRow(doc, list);
for (const label of ["Date doc.", "Type", "Nom", "Source", "Ajouté le", "Local", "2ᵉ sauvegarde", "Dépense", "Imprimé"])
  expect(html).toContain(`data-label="${label}"`);
expect(html).toContain(`data-delete="${doc.id}"`);
expect(documentRow({ ...doc, source: "syndic" }, list)).not.toContain("data-delete");
expect(documentRow({ ...doc, name: "<b>" }, list)).toContain("&lt;b&gt;");
```

- [ ] **Step 2:** `npx vitest run src/pages/documentRow.test.ts` → échec.
- [ ] **Step 3:** Déplacer le code tel quel, ajouter les `data-label`.
- [ ] **Step 4:** Relancer, puis `npm test` → succès.
- [ ] **Step 5:** Revue, contrôles, commit `Documents : ligne dans son propre module`.

### Task 3: Les listes en blocs

**Files:**
- Create: `src/pages/operationRow.ts`, `src/pages/operationRow.test.ts`
- Modify: `src/styles/lists.css`, `src/pages/{operations,recurrences,documents,propertySyndics}.ts`, `src/nameManager.ts`, `src/pages/propertySyndics.test.ts`

**Interfaces:**
- Produces: `operationRow(e: Entry, options?: { actions?: boolean; focused?: boolean }): string` (`actions` vrai par défaut ; faux : pas de cellule de boutons). `data-label` : `Date`, `Catégorie`, `Libellé`, `Montant`.
- Produces (CSS) : `div.stack > table` devient des blocs sous 640 px de conteneur ; `div.stack.stack-wide` sous 900 px.

- [ ] **Step 1: Tests**

```ts
// operationRow.test.ts, e = dépense du 2026-11-15, 17250 centimes, issue d'une règle
expect(operationRow(e)).toContain('data-label="Catégorie"');
expect(operationRow(e)).toContain("15/11/2026");
expect(operationRow(e)).toContain("↻");
expect(operationRow(e)).toContain(`− ${fmt(17250)}`);
expect(operationRow(e)).toContain('data-act="delete"');
expect(operationRow(e, { actions: false })).not.toContain("data-act");
expect(operationRow(e, { focused: true })).toContain('class="focus"');
// propertySyndics.test.ts
expect(syndicRows(properties, names)).toContain('data-label="Syndic"');
```

- [ ] **Step 2:** `npx vitest run src/pages/operationRow.test.ts src/pages/propertySyndics.test.ts` → échec.
- [ ] **Step 3:** Écrire `operationRow` (HTML actuel d'`operations.ts`), l'utiliser, ajouter `data-label` aux règles (`Libellé`, `Catégorie`, `Montant`, `Rythme`, `Période`), aux listes de noms (`Nom`, `Utilisation`, titre de la colonne) et aux syndics (`Logement`, `Syndic`).
- [ ] **Step 4:** Relancer → succès.
- [ ] **Step 5:** `lists.css` : envelopper les tableaux dans `.stack` (`container-type: inline-size`). En blocs : `thead` masqué visuellement mais lisible par un lecteur d'écran, `td[data-label]::before` affiche le libellé, les cellules vides sans bouton sont masquées, `overflow-wrap: anywhere`, boutons de 44 px, champ `.edit` et `select` sur toute la largeur. Le bloc `tr.focus` reste surligné ; la ligne `.empty` reste centrée. `form.add-form` passe sur une colonne sous 600 px.
- [ ] **Step 6:** Vérification dans le navigateur : toutes les listes, les cas longs, la modification d'un nom à 360 px.
- [ ] **Step 7:** Revue, contrôles, commit `Interface : listes en blocs sur petit écran`.

### Task 4: Saisie repliée et « + Opération »

**Files:**
- Modify: `src/hash.ts`, `src/hash.test.ts`, `src/pages/operations.ts`, `src/styles/layout.css`

**Interfaces:**
- Produces: `addOperationLink = "#/operations?ajout=1"` dans `hash.ts` ; classe `.fab` (bouton flottant sous 600 px seulement).

- [ ] **Step 1: Test**

```ts
const { page, params } = parseHash(addOperationLink);
expect(page).toBe("operations");
expect(params.has("ajout")).toBe(true);
```

- [ ] **Step 2:** `npx vitest run src/hash.test.ts` → échec ; ajouter la constante ; succès.
- [ ] **Step 3:** `operations.ts` : carte du formulaire masquée au départ ; boutons « Ajouter une opération » (`.wide-only`) et « + Opération » (`.fab`) qui l'ouvrent et donnent le focus au premier champ. « Modifier » l'ouvre. Le bouton `#cancel`, toujours visible, s'intitule « Fermer » en ajout et « Annuler » en modification ; il referme. Après une modification enregistrée le formulaire se referme ; après un ajout il reste ouvert. Supprimer l'opération en cours de modification le referme.
- [ ] **Step 4:** Arrivée par `?ajout` : formulaire ouvert, puis `history.replaceState` vers `#/operations` (comme pour `op`).
- [ ] **Step 5:** Marge basse sur `main:has(.fab)` pour que le bouton ne masque pas la dernière ligne ; le bouton est au-dessus de la barre du bas.
- [ ] **Step 6:** Vérification dans le navigateur : ajouter deux opérations de suite, modifier, annuler, logement sans catégorie.
- [ ] **Step 7:** Revue, contrôles, commit `Opérations : saisie repliée et bouton « + Opération »`.

### Task 5: Graphique mensuel lisible sur téléphone

**Files:**
- Modify: `src/chart.ts`, `src/chart.test.ts`, `src/styles/charts.css`

**Interfaces:**
- Produces: `groupedBarChart(title: string, year: string, series: Series[]): string` (signature inchangée, barres en HTML) ; `tooltipLeft(x: number, tipWidth: number, containerWidth: number): number`.

- [ ] **Step 1: Tests** (ajoutés à `chart.test.ts`)

```ts
const values = [10000, 5000, ...Array<number>(10).fill(0)];
const html = groupedBarChart("T", "2026", [{ name: "Dépenses", values, colorVar: "--expense" }]);
expect(html.match(/data-tip=/g)).toHaveLength(12);
expect(html.match(/class="bar"/g)).toHaveLength(2);   // aucun trait pour un mois à 0
expect(html).toContain("height:100%");                // 100 € = haut de l'échelle (pas de 25 €)
expect(html).toContain("height:50%");
expect(html).toContain(`janvier 2026 · Dépenses : ${fmt(10000)}`);
expect(html).toContain("Voir le tableau");
expect(html).not.toContain("<svg");

expect(tooltipLeft(100, 80, 360)).toBe(112);  // à droite du pointeur
expect(tooltipLeft(340, 150, 360)).toBe(210); // ramenée dans le cadre
expect(tooltipLeft(0, 400, 360)).toBe(0);
```

- [ ] **Step 2:** `npx vitest run src/chart.test.ts` → échec.
- [ ] **Step 3:** Réécrire le dessin : colonne de graduations (4 pas de `niceStep`, comme aujourd'hui) et 12 colonnes cliquables portant `data-tip`, hauteurs en pourcentage ; mois abrégé, initiale sous 600 px ; `aria-label` sur l'ensemble ; légende et tableau inchangés. Texte jamais sous 11 px.
- [ ] **Step 4:** `attachTooltip` place l'infobulle avec `tooltipLeft` (largeur mesurée) et la montre aussi au `click`, pour le toucher ; sous 600 px son texte peut revenir à la ligne.
- [ ] **Step 5:** Relancer → succès ; vérification dans le navigateur (360 px, toucher décembre, accueil et aperçu).
- [ ] **Step 6:** Revue, contrôles, commit `Graphique mensuel : lisible sur téléphone`.

### Task 6: Accueil réorganisé

**Files:**
- Create: `src/homeData.ts`, `src/homeData.test.ts`, `src/homeBlocks.ts`, `src/homeBlocks.test.ts`
- Modify: `src/pages/home.ts`, `src/styles/charts.css`, `src/chart.ts`, `src/chart.test.ts`, `CLAUDE.md`

**Interfaces:**
- Consumes: `operationRow(e, { actions: false })`, `addOperationLink`, `.fab`, `.wide-only`, `.stack`, `groupedBarChart`.
- Produces (`homeData.ts`) : `Totals { expenses; income; net }` ; `totalsFor(entries, prefix): Totals` et `monthlyValues(entries, year, kind): number[]` (déplacés) ; `categoryTotals(entries: Entry[], year: string, kind: Kind): { name: string; cents: number; percent: number }[]` ; `recentEntries(entries: Entry[], count = 5): Entry[]`.
- Produces (`homeBlocks.ts`) : `keyFigures(month: Totals, year: Totals, yearLabel: string): string` ; `categoryBars(title: string, totals: ReturnType<typeof categoryTotals>, emptyText: string): string`.

- [ ] **Step 1: Tests**

```ts
// homeData.test.ts : Eau 100 et Taxe 300 en dépenses 2026, Loyer 900 en rentrée 2026, Eau 50 en 2025
expect(categoryTotals(entries, "2026", "depense")).toEqual([
  { name: "Taxe", cents: 300, percent: 75 }, { name: "Eau", cents: 100, percent: 25 },
]);
expect(categoryTotals(entries, "2030", "depense")).toEqual([]);
// à montant égal : ordre alphabétique français ; 9 catégories → 9 lignes (pas de « Autres »)
// recentEntries : 7 opérations dans le désordre → les 5 dates les plus récentes, décroissantes ; l'entrée n'est pas modifiée

// homeBlocks.test.ts
const figures = keyFigures({ expenses: 200, income: 500, net: 300 }, { expenses: 900, income: 100, net: -800 }, "2026");
expect(figures).toContain(`Solde de l'année 2026`);
expect(figures).toContain(fmtSigned(-800));
expect(figures).toContain(fmtSigned(300));   // solde du mois
expect(figures).toContain(fmt(900));         // dépenses de l'année
expect(categoryBars("Dépenses par catégorie 2026", [{ name: "<x>", cents: 100, percent: 100 }], "vide")).toContain("&lt;x&gt;");
expect(categoryBars("T", [], "Aucune dépense en 2026.")).toContain("Aucune dépense en 2026.");
```

- [ ] **Step 2:** `npx vitest run src/homeData.test.ts src/homeBlocks.test.ts` → échec.
- [ ] **Step 3:** Écrire les deux modules. Barres : une couleur `--acc`, largeur = `percent`, montant et pourcentage (une décimale, `fr-FR`). Solde coloré selon son signe.
- [ ] **Step 4:** Relancer → succès.
- [ ] **Step 5:** `home.ts`, dans l'ordre : titre « Novembre 2026 » (mois affiché), `input#month`, lien « Ajouter une opération » (`addOperationLink`, `.wide-only`) ; chiffres clés ; graphique mensuel et barres de dépenses puis de rentrées (côte à côte ≥ 1000 px) ; « Dernières opérations » avec lien « Toutes les opérations » et « Aucune opération saisie. » si vide ; évolution par année ; aperçu ; lien `.fab` « + Opération ». Chaque infobulle garde un conteneur stable.
- [ ] **Step 6:** Supprimer `pieChart`, `categorySlices`, la palette, leurs tests et leur CSS. `grep -rn "pieChart\|categorySlices\|pie-" src` → rien.
- [ ] **Step 7:** `CLAUDE.md` : paragraphe `src/` (nouveaux modules, graphiques, `?ajout`) et « Pièges côté interface » (couleurs, styles dans `src/styles/`, `data-label` des listes).
- [ ] **Step 8:** Vérification dans le navigateur de **toutes** les pages aux quatre largeurs, avec les cinq points de Review Focus.
- [ ] **Step 9:** Revue, contrôles, `npm run build`, commit `Accueil : chiffres clés, barres par catégorie et dernières opérations`.
