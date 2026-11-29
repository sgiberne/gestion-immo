// Évolution d'une catégorie d'une année à l'autre : calculs et barres horizontales (fonctions pures).
import type { Entry } from "./types";
import { fmt } from "./util";

const DEFAULT_CATEGORY = "Taxe foncière";

export const categoryNames = (entries: Entry[]): string[] =>
  [...new Set(entries.map((e) => e.category))].sort((a, b) => a.localeCompare(b, "fr"));

/** La catégorie choisie si elle existe encore, sinon « Taxe foncière », sinon la première. */
export function pickCategory(names: string[], wanted: string | null): string | null {
  if (wanted !== null && names.includes(wanted)) return wanted;
  // casse ignorée, comme les noms de catégories dans la base
  const fallback = names.find((n) => n.toLocaleLowerCase("fr") === DEFAULT_CATEGORY.toLocaleLowerCase("fr"));
  return fallback ?? names[0] ?? null;
}

export interface YearTotal { year: string; expenses: number; income: number }

/** Au-delà, un trou vient sans doute d'une année mal saisie : ses années vides ne sont pas affichées. */
const MAX_GAP = 10;

/** Totaux de la catégorie, de sa première à sa dernière année (les années vides à 0). */
export function yearlyTotals(entries: Entry[], category: string): YearTotal[] {
  const byYear = new Map<number, YearTotal>();
  const empty = (year: number): YearTotal => ({ year: String(year).padStart(4, "0"), expenses: 0, income: 0 });
  for (const e of entries) {
    if (e.category !== category) continue;
    const year = Number(e.date.slice(0, 4));
    const total = byYear.get(year) ?? empty(year);
    total[e.kind === "depense" ? "expenses" : "income"] += e.cents;
    byYear.set(year, total);
  }
  const years = [...byYear.keys()].sort((a, b) => a - b);
  return years.flatMap((year, i) => {
    const gap = i ? year - years[i - 1] - 1 : 0;
    const zeros = gap <= MAX_GAP ? Array.from({ length: gap }, (_, k) => empty(year - gap + k)) : [];
    return [...zeros, byYear.get(year)!];
  });
}

const SERIES = [
  { key: "expenses", name: "Dépenses", colorVar: "--expense" },
  { key: "income", name: "Rentrées", colorVar: "--income" },
] as const;

export function yearlyBars(totals: YearTotal[]): string {
  if (!totals.length) return '<p class="empty">Aucune opération.</p>';
  const shown = SERIES.filter((s) => totals.some((t) => t[s.key] > 0));
  const max = Math.max(...totals.flatMap((t) => shown.map((s) => t[s.key])));
  const legend = `<div class="legend">${shown.map((s) =>
    `<span class="legend-item"><i class="swatch" style="background:var(${s.colorVar})"></i>${s.name}</span>`).join("")}</div>`;
  // une ligne par sorte ; l'année couvre les lignes de son groupe
  const groups = totals.map((t) => `<tbody>${shown.map((s, i) => `<tr title="${s.name}">
      ${i === 0 ? `<th scope="rowgroup" rowspan="${shown.length}">${t.year}</th>` : ""}
      <td class="yearly-track" aria-label="${s.name}"><div class="yearly-bar" style="width:${(t[s.key] / max) * 100}%;background:var(${s.colorVar})"></div></td>
      <td class="num">${fmt(t[s.key])}</td>
    </tr>`).join("")}</tbody>`).join("");
  return `${legend}<table class="yearly">${groups}</table>`;
}
