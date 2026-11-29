import { api } from "../api";
import { attachTooltip, groupedBarChart } from "../chart";
import { addOperationLink } from "../hash";
import { categoryBars, keyFigures } from "../homeBlocks";
import { categoryTotals, isMonth, monthlyValues, monthTitle, recentEntries, totalsFor, type Totals } from "../homeData";
import { current } from "../state";
import type { Entry } from "../types";
import { $, escapeHtml, fmt, fmtSigned, today } from "../util";
import { categoryNames, pickCategory, yearlyBars, yearlyTotals } from "../yearlyChart";
import { operationRow } from "./operationRow";

const totalsHtml = (t: Totals): string => `
  <dt>Total des dépenses</dt><dd class="depense">${fmt(t.expenses)}</dd>
  <dt>Total des rentrées</dt><dd class="recette">${fmt(t.income)}</dd>
  <dt class="strong">Solde (rentrées − dépenses)</dt><dd class="strong ${t.net > 0 ? "recette" : t.net < 0 ? "depense" : ""}">${fmtSigned(t.net)}</dd>`;

let homeMonth = today().slice(0, 7);
/** Catégorie choisie pour « Évolution par année ». */
let yearlyCategory: string | null = null;

export async function renderHome(box: HTMLElement): Promise<void> {
  const property = current();
  const entries = await api<Entry[]>(`/api/properties/${property.id}/entries`);

  const recent = recentEntries(entries);
  box.innerHTML = `
    <div class="head home-head">
      <h1 id="home-title"></h1>
      <div class="actions">
        <input id="month" type="month" aria-label="Mois affiché" title="Mois affiché (AAAA-MM)" />
        <a class="btn primary wide-only" href="${addOperationLink}">Ajouter une opération</a>
      </div>
    </div>
    <section class="kpis" id="figures" aria-label="Chiffres clés de ${escapeHtml(property.name)}"></section>
    <div class="home-split">
      <section class="card" id="chart"><div id="chart-body"></div></section>
      <div>
        <section class="card" id="cat-expenses"></section>
        <section class="card" id="cat-income"></section>
      </div>
    </div>
    <section class="card">
      <div class="head">
        <h2>Dernières opérations</h2>
        <a class="more-link" href="#/operations">Toutes les opérations</a>
      </div>
      ${recent.length
        ? `<div class="table-scroll stack"><table>
             <thead><tr><th>Date</th><th>Catégorie</th><th>Libellé</th><th class="num">Montant</th></tr></thead>
             <tbody>${recent.map((e) => operationRow(e, { actions: false })).join("")}</tbody>
           </table></div>`
        : '<p class="empty">Aucune opération saisie.</p>'}
    </section>
    <section class="card">
      <div class="head">
        <h2>Évolution par année</h2>
        <select id="yearly-category" aria-label="Catégorie"></select>
      </div>
      <div id="yearly-body"></div>
    </section>
    <section class="card" id="forecast"><div id="forecast-body"></div></section>
    <a class="fab" href="${addOperationLink}">+ Opération</a>`;

  const monthInput = $<HTMLInputElement>(box, "#month");
  monthInput.value = homeMonth;

  const update = (): void => {
    if (isMonth(monthInput.value)) homeMonth = monthInput.value;
    const year = homeMonth.slice(0, 4);
    $(box, "#home-title").textContent = monthTitle(homeMonth);
    $(box, "#figures").innerHTML = keyFigures(totalsFor(entries, homeMonth), totalsFor(entries, year), year);
    $(box, "#chart-body").innerHTML = groupedBarChart("Dépenses et rentrées", year, [
      { name: "Dépenses", values: monthlyValues(entries, year, "depense"), colorVar: "--expense" },
      { name: "Rentrées", values: monthlyValues(entries, year, "recette"), colorVar: "--income" },
    ]);
    $(box, "#cat-expenses").innerHTML = categoryBars(`Dépenses par catégorie ${year}`, categoryTotals(entries, year, "depense"), `Aucune dépense en ${year}.`);
    $(box, "#cat-income").innerHTML = categoryBars(`Rentrées par catégorie ${year}`, categoryTotals(entries, year, "recette"), `Aucune rentrée en ${year}.`);
    void renderForecast(year);
  };
  // Aperçu de l'année suivante : opérations déjà saisies cette année-là + échéances des règles (non créées)
  const forecasts = new Map<string, Promise<Entry[]>>();
  const renderForecast = async (year: string): Promise<void> => {
    const next = String(Number(year) + 1);
    const body = $(box, "#forecast-body");
    let projected: Entry[];
    // pendant le chargement d'une autre année, ne pas laisser l'aperçu (ou l'erreur) de la précédente
    if (body.dataset.year !== year) body.innerHTML = '<p class="muted">Chargement…</p>';
    body.dataset.year = year;
    try {
      let pending = forecasts.get(next);
      if (!pending) {
        pending = api<Entry[]>(`/api/properties/${property.id}/forecast?year=${next}`);
        forecasts.set(next, pending);
      }
      projected = await pending;
    } catch (err) {
      forecasts.delete(next); // un échec passager n'est pas gardé : le prochain affichage réessaie
      if (homeMonth.slice(0, 4) !== year) return; // année quittée entre-temps
      body.innerHTML = `<p class="error">${escapeHtml((err as Error).message)}</p>`;
      return;
    }
    if (homeMonth.slice(0, 4) !== year) return; // l'utilisateur a changé d'année entre-temps
    const all = [...entries.filter((e) => e.date.startsWith(next)), ...projected];
    body.innerHTML = `
      <h2>Aperçu ${next}</h2>
      <p class="muted">Estimation : opérations déjà saisies pour ${next} et échéances des règles récurrentes. Aucune opération n'est créée.</p>
      <div class="totals"><dl>${totalsHtml(totalsFor(all, next))}</dl></div>
      ${groupedBarChart("Prévisionnel", next, [
        { name: "Dépenses", values: monthlyValues(all, next, "depense"), colorVar: "--expense" },
        { name: "Rentrées", values: monthlyValues(all, next, "recette"), colorVar: "--income" },
      ])}`;
  };

  // indépendante du mois affiché : dessinée à part
  const categories = categoryNames(entries);
  const categorySelect = $<HTMLSelectElement>(box, "#yearly-category");
  const selected = pickCategory(categories, yearlyCategory);
  categorySelect.hidden = !categories.length;
  categorySelect.innerHTML = categories.map((c) =>
    `<option value="${escapeHtml(c)}" ${c === selected ? "selected" : ""}>${escapeHtml(c)}</option>`).join("");
  const drawYearly = (category: string | null): void => {
    $(box, "#yearly-body").innerHTML = yearlyBars(category === null ? [] : yearlyTotals(entries, category));
  };
  categorySelect.addEventListener("change", () => {
    yearlyCategory = categorySelect.value;
    drawYearly(yearlyCategory);
  });
  drawYearly(selected);

  monthInput.addEventListener("change", update);
  attachTooltip($(box, "#chart"));
  attachTooltip($(box, "#forecast"));
  update();
}
