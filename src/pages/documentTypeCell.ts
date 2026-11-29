// Case « Type » d'un document : une liste, sauf pour un avis ajouté à la main (type verrouillé).
import type { DocumentList, DocumentRow } from "../types";
import { escapeHtml } from "../util";
import { typeOptions } from "./documentAdd";

/** `pending` : type en cours d'application, la liste reste grisée sur ce choix. */
export function typeCell(
  d: { id: string; type: string; source: DocumentRow["source"] }, types: string[], lockedType: DocumentList["lockedType"], pending?: string,
): string {
  const manual = d.source === "manuel";
  if (manual && d.type === lockedType.name)
    return `<span title="${escapeHtml(lockedType.reason)}">${escapeHtml(d.type)}</span>`;
  const options = typeOptions(manual ? types.filter((t) => t !== lockedType.name) : types, pending ?? d.type);
  return `<select data-type="${escapeHtml(d.id)}" aria-label="Type" ${pending ? "disabled" : ""}>${options}</select>`;
}
