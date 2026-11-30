// Ligne d'un document dans la liste.
import { operationLink } from "../hash";
import type { DocumentList, DocumentRow } from "../types";
import { docDateText, escapeHtml, fmt, frDate } from "../util";
import { printedCell } from "./documentPrinted";
import { sourceText } from "./documentSource";
import { typeCell } from "./documentTypeCell";

const mark = (ok: boolean): string => (ok ? '<span class="yes">✓</span>' : '<span class="no">✗</span>');

function expenseCell(expense: DocumentRow["expense"]): string {
  if (!expense) return "—";
  if (expense.status === "created") return fmt(expense.cents ?? 0);
  if (expense.status === "existing") {
    return expense.entryId
      ? `<a href="${escapeHtml(operationLink(expense.entryId))}" title="Voir l'opération">déjà saisie</a>`
      : "déjà saisie";
  }
  if (expense.status === "deleted") return "supprimée";
  return `<span class="error">⚠ ${escapeHtml(expense.error ?? "échec")}</span>`;
}

/** Les `data-label` nomment les cases quand le tableau devient des blocs. */
export function documentRow(d: DocumentRow, { types, lockedTypes }: DocumentList, pending?: string, printing?: boolean): string {
  return `<tr>
    <td data-label="Date doc.">${docDateText(d.docDate)}</td>
    <td data-label="Type">${typeCell(d, types, lockedTypes, pending)}</td>
    <td data-label="Nom"><a href="/api/documents/${encodeURIComponent(d.id)}/file" target="_blank" rel="noopener">${escapeHtml(d.name)}</a></td>
    <td data-label="Source">${escapeHtml(sourceText(d))}</td>
    <td data-label="Ajouté le">${frDate(d.addedDate)}</td>
    <td data-label="Local">${mark(d.local)}</td>
    <td data-label="2ᵉ sauvegarde">${mark(d.backup)}</td>
    <td data-label="Dépense">${expenseCell(d.expense)}</td>
    <td data-label="Imprimé">${printedCell(d, printing)}</td>
    <td class="num">${d.source === "manuel"
      ? `<button type="button" class="ghost danger" data-delete="${escapeHtml(d.id)}" title="Supprimer" aria-label="Supprimer">✕<span class="block-text">Supprimer</span></button>` : ""}</td>
  </tr>`;
}
