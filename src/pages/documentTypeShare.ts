// Case « Part » d'un type d'avis dans la liste des types.
import { escapeHtml } from "../util";

export const shareText = (share: number | null): string => (share === null ? "" : String(share / 100).replace(".", ","));

/** Centièmes de pour cent d'une saisie que le serveur a acceptée (voir `cleanShare`). */
export function acceptedShare(typed: string): number | null {
  const text = typed.trim().replace(/\s*%$/, "").replace(",", ".");
  return text ? Math.round(Number(text) * 100) : null;
}

/** Confirmation après enregistrement ; `text` est la part enregistrée, vide si aucune. */
export const shareSaved = (text: string, propertyName: string): string =>
  `Part enregistrée : ${text ? `${text} %` : "100 % (aucun partage)"} pour ${propertyName}.`;

/** `share` en centièmes de pour cent ; `undefined` : ce type ne crée pas de dépense. */
export function shareCell(typeId: string, share: number | null | undefined): string {
  if (share === undefined) return "—";
  return `<input class="share" data-share="${escapeHtml(typeId)}" inputmode="decimal" placeholder="100"
    aria-label="Part en pour cent" value="${shareText(share)}" /> %`;
}
