// Case « Type » d'un document : une liste, sauf pour un avis ajouté à la main (types verrouillés).
import type { DocumentList, DocumentRow } from "../types";
import { escapeHtml } from "../util";
import { typeOptions } from "./documentAdd";

/** `pending` : type en cours d'application, la liste reste grisée sur ce choix. */
export function typeCell(
  d: { id: string; type: string; source: DocumentRow["source"] }, types: string[], lockedTypes: DocumentList["lockedTypes"], pending?: string,
): string {
  const manual = d.source === "manuel";
  const own = manual && lockedTypes.find((l) => l.name === d.type);
  if (own) return `<span title="${escapeHtml(own.reason)}">${escapeHtml(d.type)}</span>`;
  const free = manual ? types.filter((t) => !lockedTypes.some((l) => l.name === t)) : types;
  const options = typeOptions(free, pending ?? d.type);
  return `<select data-type="${escapeHtml(d.id)}" aria-label="Type" ${pending ? "disabled" : ""}>${options}</select>`;
}
