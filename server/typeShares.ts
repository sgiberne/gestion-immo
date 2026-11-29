// Part du montant d'un avis payée par un logement, par type d'avis, en centièmes de pour cent (10000 = 100 %).
import { row, rows, run } from "./db";
import { listTypes } from "./documentTypes";
import { noticeKindOf } from "./noticeTypes";

const WHOLE = 10_000;

/** Part du logement pour les avis de ce type ; la totalité si rien n'est saisi. */
export function shareOf(propertyId: string, typeName: string): number {
  return row<{ share: number }>(
    `SELECT s.share FROM type_shares s JOIN document_types t ON t.id = s.type_id
     WHERE s.property_id = ? AND t.name = ?`, propertyId, typeName,
  )?.share ?? WHOLE;
}

export function setShare(propertyId: string, typeId: string, share: number | null): void {
  if (share === null) {
    run("DELETE FROM type_shares WHERE type_id = ? AND property_id = ?", typeId, propertyId);
    return;
  }
  run(`INSERT INTO type_shares (type_id, property_id, share) VALUES (?, ?, ?)
       ON CONFLICT(type_id, property_id) DO UPDATE SET share = excluded.share`, typeId, propertyId, share);
}

/** Une ligne par type d'avis ; `share` nul si rien n'est saisi. */
export function listShares(propertyId: string): { typeId: string; share: number | null }[] {
  const saved = new Map(rows<{ typeId: string; share: number }>(
    "SELECT type_id AS typeId, share FROM type_shares WHERE property_id = ?", propertyId,
  ).map((s) => [s.typeId, s.share]));
  return listTypes().filter((t) => noticeKindOf(t.name))
    .map((t) => ({ typeId: t.id, share: saved.get(t.id) ?? null }));
}

export const applyShare = (cents: number, share: number): number => Math.round((cents * share) / WHOLE);
