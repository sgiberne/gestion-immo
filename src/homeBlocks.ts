// HTML des chiffres clés et des barres par catégorie de l'accueil.
import type { CategoryTotal, Totals } from "./homeData";
import { escapeHtml, fmt, fmtSigned } from "./util";

const sign = (net: number): string => (net > 0 ? "recette" : net < 0 ? "depense" : "");

const figure = (title: string, value: string, tone: string, detail: string, extra = ""): string =>
  `<div class="card kpi${extra}"><small>${title}</small><b class="${tone}">${value}</b><em>${detail}</em></div>`;

export const keyFigures = (month: Totals, year: Totals, yearLabel: string): string =>
  figure(`Solde de l'année ${yearLabel}`, fmtSigned(year.net), sign(year.net), `Solde du mois : <span class="${sign(month.net)}">${fmtSigned(month.net)}</span>`, " hero") +
  figure("Dépenses du mois", fmt(month.expenses), "depense", `${fmt(year.expenses)} sur l'année`) +
  figure("Rentrées du mois", fmt(month.income), "recette", `${fmt(year.income)} sur l'année`);

const percent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export function categoryBars(title: string, totals: CategoryTotal[], emptyText: string): string {
  const heading = `<h2>${escapeHtml(title)}</h2>`;
  if (!totals.length) return `${heading}<p class="empty">${escapeHtml(emptyText)}</p>`;
  const rows = totals.map((c) => `<li>
      <span class="cat-name">${escapeHtml(c.name)}</span><span class="cat-value">${fmt(c.cents)} · ${percent.format(c.percent)} %</span>
      <span class="cat-track" aria-hidden="true"><i style="width:${Math.round(c.percent * 100) / 100}%"></i></span>
    </li>`).join("");
  return `${heading}<ul class="cat-bars">${rows}</ul>`;
}
