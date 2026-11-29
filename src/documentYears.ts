// Pagination des documents par année de leur date ("" = sans date).

/** Années présentes, de la plus récente à la plus ancienne ; « sans date » en dernier. */
export const yearsOf = (docs: { docDate: string }[]): string[] =>
  [...new Set(docs.map((d) => d.docDate.slice(0, 4)))].sort().reverse();

/** L'année à afficher : celle voulue si elle existe, sinon l'année en cours, sinon la plus récente. */
export function pickYear(years: string[], wanted: string | null, currentYear: string): string {
  if (wanted !== null && years.includes(wanted)) return wanted;
  if (years.includes(currentYear)) return currentYear;
  return years[0] ?? currentYear;
}
