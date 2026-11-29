// Table `documents` et petites valeurs d'état (table `external_state`).
import { randomUUID } from "node:crypto";
import { row, rows, run } from "./db";
import { documentRelPath } from "./documentPaths";

export type Source = "syndic" | "manuel";

export interface StoredDocument {
  id: string; propertyId: string; name: string; type: string; source: Source;
  /** AAAA-MM-JJ, ou "" sans date. */
  docDate: string;
  addedDate: string; relPath: string; size: number; externalId: string | null;
  expenseStatus: "created" | "existing" | "failed" | null;
  expenseEntryId: string | null; expenseCents: number | null; expenseError: string | null;
  seen: number;
  /** 0/1, coché à la main. */
  printed: number;
  /** Site d'un document de syndic (type et adresse), "" sinon. */
  origin: string;
  /** 0/1 : appel de fonds, dont la dépense est à créer. */
  fundCall: number;
  /** 0/1 : repris d'avant les syndics par logement. */
  adopted: number;
}

const COLUMNS: Record<keyof StoredDocument, string> = {
  id: "id", propertyId: "property_id", name: "name", type: "type", source: "source", docDate: "doc_date",
  addedDate: "added_date", relPath: "rel_path", size: "size", externalId: "external_id",
  expenseStatus: "expense_status", expenseEntryId: "expense_entry_id", expenseCents: "expense_cents",
  expenseError: "expense_error", seen: "seen", printed: "printed", origin: "origin", fundCall: "fund_call",
  adopted: "adopted",
};
const SELECT = `SELECT ${Object.entries(COLUMNS).map(([key, col]) => `${col} AS ${key}`).join(", ")} FROM documents`;
const ORDER = "ORDER BY doc_date DESC, name COLLATE NOCASE";

/** Documents d'un logement, ou tous, par date de document décroissante. */
export const listDocuments = (propertyId?: string): StoredDocument[] =>
  propertyId === undefined
    ? rows<StoredDocument>(`${SELECT} ${ORDER}`)
    : rows<StoredDocument>(`${SELECT} WHERE property_id = ? ${ORDER}`, propertyId);

export const getDocument = (id: string): StoredDocument | undefined => row<StoredDocument>(`${SELECT} WHERE id = ?`, id);

type NewDocument = Omit<StoredDocument,
  "id" | "relPath" | "expenseStatus" | "expenseEntryId" | "expenseCents" | "expenseError" | "printed"
  | "origin" | "fundCall" | "adopted">
  & Partial<Pick<StoredDocument, "origin" | "fundCall">>;

/**
 * Enregistre un document et fixe son chemin. Le fichier reste à écrire (supprimer la ligne si cela échoue).
 * `exists` : un fichier occupe déjà ce chemin (base restaurée plus ancienne que la clé) — ne pas l'écraser.
 */
export function insertDocument(d: NewDocument, exists: (relPath: string) => boolean = () => false): StoredDocument {
  const property = row<{ name: string }>("SELECT name FROM properties WHERE id = ?", d.propertyId)!.name;
  const taken = rows<{ relPath: string }>("SELECT rel_path AS relPath FROM documents").map((r) => r.relPath);
  const id = randomUUID();
  let relPath = documentRelPath(property, d.docDate, d.type, d.name, taken);
  while (exists(relPath)) {
    taken.push(relPath);
    relPath = documentRelPath(property, d.docDate, d.type, d.name, taken);
  }
  run(
    `INSERT INTO documents (id, property_id, name, type, source, doc_date, added_date, rel_path, size, external_id, seen,
                            origin, fund_call)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, d.propertyId, d.name, d.type, d.source, d.docDate, d.addedDate, relPath, d.size, d.externalId, d.seen,
    d.origin ?? "", d.fundCall ?? 0,
  );
  return getDocument(id)!;
}

export function updateDocument(id: string, patch: Partial<StoredDocument>): void {
  // undefined = inchangé ; null = effacé
  const keys = (Object.keys(patch) as (keyof StoredDocument)[]).filter((k) => patch[k] !== undefined);
  if (!keys.length) return;
  run(`UPDATE documents SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(", ")} WHERE id = ?`,
    ...keys.map((k) => patch[k] ?? null), id);
}

export const deleteDocumentRow = (id: string): void => void run("DELETE FROM documents WHERE id = ?", id);

export const getState = (key: string): string | undefined =>
  row<{ value: string }>("SELECT value FROM external_state WHERE key = ?", key)?.value;

export function setState(key: string, value: string | null): void {
  if (value === null) run("DELETE FROM external_state WHERE key = ?", key);
  else run("INSERT INTO external_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
}
