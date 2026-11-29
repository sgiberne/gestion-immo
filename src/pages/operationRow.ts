// Ligne d'une opération (page Opérations et accueil).
import type { Entry } from "../types";
import { escapeHtml, fmt, frDate } from "../util";

/** `actions` : boutons Modifier / Supprimer ; `focused` : opération visée par un lien. */
export function operationRow(e: Entry, { actions = true, focused = false }: { actions?: boolean; focused?: boolean } = {}): string {
  const recurring = e.recurrenceId ? ' <span class="badge" title="Opération créée par une règle récurrente">↻</span>' : "";
  const buttons = actions
    ? `<td class="num">
        <button class="ghost" data-act="edit" data-id="${e.id}">Modifier</button>
        <button class="ghost danger" data-act="delete" data-id="${e.id}" title="Supprimer" aria-label="Supprimer">✕</button>
      </td>`
    : "";
  return `<tr${focused ? ' class="focus"' : ""}>
      <td data-label="Date">${frDate(e.date)}</td>
      <td data-label="Catégorie">${escapeHtml(e.category)}</td>
      <td data-label="Libellé">${escapeHtml(e.label)}${recurring}</td>
      <td data-label="Montant" class="num ${e.kind}">${e.kind === "depense" ? "−" : "+"} ${fmt(e.cents)}</td>
      ${buttons}
    </tr>`;
}
