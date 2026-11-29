// Texte du pied de page : la base est-elle sauvegardée sur la clé ?
import { frDate } from "./util";

export interface DbBackupStatus { ok: boolean; lastCopy: string | null; reason: string | null }

export function dbStatusText({ ok, lastCopy, reason }: DbBackupStatus): string {
  if (ok) return `✓ Base sauvegardée sur la clé : ${frDate(lastCopy ?? "")}`;
  const last = lastCopy ? ` (dernière copie : ${frDate(lastCopy)})` : "";
  return `⚠ Base non sauvegardée sur la clé${last} — ${reason ?? "état inconnu"}`;
}
