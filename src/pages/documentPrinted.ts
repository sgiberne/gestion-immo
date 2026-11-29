// Case « Imprimé » d'un document, cochée à la main.
import { escapeHtml } from "../util";

/** `pending` : coche en cours d'enregistrement, la case reste grisée sur ce choix. */
export function printedCell(d: { id: string; name: string; printed: boolean }, pending?: boolean): string {
  const checked = pending ?? d.printed;
  return `<label class="check"><input type="checkbox" data-printed="${escapeHtml(d.id)}" aria-label="Imprimé : ${escapeHtml(d.name)}"` +
    `${checked ? " checked" : ""}${pending === undefined ? "" : " disabled"}></label>`;
}

/**
 * Enregistre la coche, puis la reporte sur la ligne en mémoire à ce moment-là (la liste a pu être rechargée).
 * En échec, `refresh` redemande l'état : seule la réponse du serveur a pu se perdre.
 */
export async function storePrinted(
  row: () => { printed: boolean } | undefined, printed: boolean,
  save: () => Promise<unknown>, refresh: () => Promise<unknown>,
): Promise<void> {
  try {
    await save();
  } catch (err) {
    await refresh().catch(() => {}); // serveur injoignable : la première erreur suffit
    throw err;
  }
  const saved = row();
  if (saved) saved.printed = printed;
}

/** Charge à nouveau tant qu'un enregistrement a eu lieu pendant le chargement : sa réponse peut dater d'avant. */
export async function loadUnovertaken<T>(load: () => Promise<T>, saves: () => number): Promise<T> {
  for (;;) {
    const before = saves();
    const result = await load();
    if (saves() === before) return result;
  }
}
