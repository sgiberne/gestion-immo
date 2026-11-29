import { describe, expect, it } from "vitest";
import type { Entry, Kind } from "./types";
import { fmt } from "./util";
import { categoryNames, pickCategory, yearlyBars, yearlyTotals } from "./yearlyChart";

const e = (date: string, category: string, cents: number, kind: Kind = "depense"): Entry =>
  ({ id: `${date}${category}`, kind, date, categoryId: category, category, label: "", cents, recurrenceId: null });

const entries = [
  e("2026-10-15", "Taxe foncière", 100), e("2024-10-15", "Taxe foncière", 40),
  e("2024-11-01", "Taxe foncière", 2), e("2025-01-01", "Loyer", 500, "recette"),
];

describe("catégorie du graphique annuel", () => {
  it("liste les catégories utilisées", () => {
    expect(categoryNames(entries)).toEqual(["Loyer", "Taxe foncière"]);
  });

  it("garde le choix, sinon « Taxe foncière », sinon la première", () => {
    expect(pickCategory(["Loyer", "Taxe foncière"], null)).toBe("Taxe foncière");
    expect(pickCategory(["Loyer", "Taxe foncière"], "Loyer")).toBe("Loyer");
    expect(pickCategory(["Appel de fonds", "Loyer"], "Disparue")).toBe("Appel de fonds");
    expect(pickCategory([], null)).toBeNull();
    expect(pickCategory(["Assurance", "Taxe Foncière"], null)).toBe("Taxe Foncière");
  });
});

describe("évolution par année", () => {
  it("totalise chaque année, sans trou", () => {
    expect(yearlyTotals(entries, "Taxe foncière")).toEqual([
      { year: "2024", expenses: 42, income: 0 }, { year: "2025", expenses: 0, income: 0 },
      { year: "2026", expenses: 100, income: 0 },
    ]);
    expect(yearlyTotals(entries, "Disparue")).toEqual([]);
  });

  it("n'aligne pas des siècles de zéros pour une année mal saisie", () => {
    const years = yearlyTotals([e("0206-10-15", "Taxe foncière", 1), e("2026-10-15", "Taxe foncière", 2)], "Taxe foncière");
    expect(years.map((t) => t.year)).toEqual(["0206", "2026"]);
  });

  it("remplit un trou de 10 ans, pas de 11", () => {
    const span = (last: number): number => yearlyTotals(
      [e("2000-01-01", "Taxe foncière", 1), e(`${last}-01-01`, "Taxe foncière", 1)], "Taxe foncière").length;
    expect(span(2011)).toBe(12);
    expect(span(2012)).toBe(2);
  });

  it("nomme la sorte, même seule, et rattache chaque ligne à son année", () => {
    expect(yearlyBars([{ year: "2026", expenses: 0, income: 10 }])).toContain("Rentrées</span>");
    const both = yearlyBars([{ year: "2026", expenses: 5, income: 10 }]);
    expect(both).toContain('<th scope="rowgroup" rowspan="2">2026</th>');
    expect(both.match(/<tr title="Rentrées">/g)).toHaveLength(1);
    expect(both).toContain('aria-label="Rentrées"');
  });

  it("dessine une barre par année, d'une seule sorte quand il n'y en a qu'une", () => {
    const html = yearlyBars(yearlyTotals(entries, "Taxe foncière"));
    expect(html).toContain(fmt(42));
    expect(html).toContain(fmt(0));
    expect(html).toContain("width:42%");
    expect(html).not.toContain("--income");
  });

  it("sépare dépenses et rentrées quand la catégorie a les deux", () => {
    const both = yearlyBars([{ year: "2026", expenses: 5, income: 10 }]);
    expect(both).toContain("--expense");
    expect(both).toContain("--income");
    expect(both).toContain("Rentrées");
  });

  it("signale l'absence d'opération", () => {
    expect(yearlyBars([])).toContain("Aucune opération.");
  });
});
