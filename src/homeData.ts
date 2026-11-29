// Calculs de l'accueil (fonctions pures).
import type { Entry, Kind } from "./types";

export interface Totals { expenses: number; income: number; net: number }

/** Totaux des opérations dont la date commence par `prefix` (année ou mois). */
export function totalsFor(entries: Entry[], prefix: string): Totals {
  let expenses = 0;
  let income = 0;
  for (const e of entries) {
    if (!e.date.startsWith(prefix)) continue;
    if (e.kind === "depense") expenses += e.cents;
    else income += e.cents;
  }
  return { expenses, income, net: income - expenses };
}

export function monthlyValues(entries: Entry[], year: string, kind: Kind): number[] {
  const values = new Array<number>(12).fill(0);
  for (const e of entries) {
    if (e.kind === kind && e.date.startsWith(year)) values[Number(e.date.slice(5, 7)) - 1] += e.cents;
  }
  return values;
}

const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

/** Là où `type="month"` est un champ texte, la saisie peut être n'importe quoi. */
export const isMonth = (value: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** « AAAA-MM » → « Novembre 2026 ». */
export const monthTitle = (month: string): string => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

export interface CategoryTotal { name: string; cents: number; percent: number }

/** Montants d'une année par catégorie, du plus gros au plus petit, avec leur part du total. */
export function categoryTotals(entries: Entry[], year: string, kind: Kind): CategoryTotal[] {
  const amounts = new Map<string, number>();
  for (const e of entries) {
    if (e.kind === kind && e.date.startsWith(year)) amounts.set(e.category, (amounts.get(e.category) ?? 0) + e.cents);
  }
  const total = [...amounts.values()].reduce((a, b) => a + b, 0);
  return [...amounts]
    .map(([name, cents]) => ({ name, cents, percent: (cents / total) * 100 }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name, "fr"));
}

/** Les opérations les plus récentes (à date égale, l'ordre reçu est gardé). */
export const recentEntries = (entries: Entry[], count = 5): Entry[] =>
  [...entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, count);
