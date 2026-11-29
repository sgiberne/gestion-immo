import { describe, expect, it } from "vitest";
import { categoryTotals, isMonth, monthTitle, recentEntries, totalsFor } from "./homeData";
import type { Entry, Kind } from "./types";

const e = (date: string, category: string, cents: number, kind: Kind = "depense"): Entry =>
  ({ id: `${date}${category}`, kind, date, categoryId: category, category, label: "", cents, recurrenceId: null });

const entries = [
  e("2026-01-05", "Eau", 100), e("2026-02-05", "Taxe", 300), e("2026-03-05", "Loyer", 900, "recette"), e("2025-01-05", "Eau", 50),
];

describe("totaux de l'accueil", () => {
  it("totalise un mois ou une année", () => {
    expect(totalsFor(entries, "2026")).toEqual({ expenses: 400, income: 900, net: 500 });
    expect(totalsFor(entries, "2026-02")).toEqual({ expenses: 300, income: 0, net: -300 });
  });

  it("refuse un mois mal formé (champ en texte libre sur certains navigateurs)", () => {
    expect(isMonth("2026-11")).toBe(true);
    for (const typed of ["11/2026", "2026-1", "2026-13", "2026-00", "2026-11-01", ""]) expect(isMonth(typed)).toBe(false);
  });

  it("nomme le mois affiché", () => {
    expect(monthTitle("2026-11")).toBe("Novembre 2026");
  });
});

describe("categoryTotals", () => {
  it("classe les catégories de l'année par montant, avec leur part", () => {
    expect(categoryTotals(entries, "2026", "depense")).toEqual([
      { name: "Taxe", cents: 300, percent: 75 }, { name: "Eau", cents: 100, percent: 25 },
    ]);
    expect(categoryTotals(entries, "2030", "depense")).toEqual([]);
  });

  it("départage à montant égal par ordre alphabétique et ne regroupe rien", () => {
    const nine = ["I", "Étage", "A", "B", "C", "D", "F", "G", "Z"].map((c) => e("2026-01-01", c, 10));
    expect(categoryTotals(nine, "2026", "depense").map((c) => c.name))
      .toEqual(["A", "B", "C", "D", "Étage", "F", "G", "I", "Z"]);
  });
});

describe("recentEntries", () => {
  it("garde les 5 dates les plus récentes, sans modifier la liste", () => {
    const list = [3, 7, 1, 5, 2, 6, 4].map((d) => e(`2026-01-0${d}`, "Eau", d));
    expect(recentEntries(list).map((x) => x.cents)).toEqual([7, 6, 5, 4, 3]);
    expect(list[0].cents).toBe(3);
  });
});
