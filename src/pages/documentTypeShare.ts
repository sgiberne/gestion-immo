// Case « Part » d'un type d'avis dans la liste des types.
import { escapeHtml } from "../util";

export const shareText = (share: number | null): string => (share === null ? "" : String(share / 100).replace(".", ","));

/** `share` en centièmes de pour cent ; `undefined` : ce type ne crée pas de dépense. */
export function shareCell(typeId: string, share: number | null | undefined): string {
  if (share === undefined) return "—";
  return `<input class="share" data-share="${escapeHtml(typeId)}" inputmode="decimal" placeholder="100"
    aria-label="Part en pour cent" value="${shareText(share)}" /> %`;
}
