// Table `documents` : sa définition, et la mise à niveau des bases d'avant les syndics par logement.
import { exec, rows, run, tx } from "./db";

/**
 * `origin` : site d'un document de syndic (type et adresse), "" sinon. `fund_call` : sa dépense est à créer.
 * `adopted` : repris d'avant les syndics par logement.
 */
export const documentsTable = (name: string): string => `
  CREATE TABLE IF NOT EXISTS ${name} (
    id               TEXT PRIMARY KEY,
    property_id      TEXT NOT NULL REFERENCES properties(id),
    name             TEXT NOT NULL,
    type             TEXT NOT NULL,
    source           TEXT NOT NULL CHECK (source IN ('syndic','manuel')),
    doc_date         TEXT NOT NULL,
    added_date       TEXT NOT NULL,
    rel_path         TEXT NOT NULL,
    size             INTEGER NOT NULL,
    external_id      TEXT,
    expense_status   TEXT CHECK (expense_status IN ('created','existing','failed')),
    expense_entry_id TEXT,
    expense_cents    INTEGER,
    expense_error    TEXT,
    seen             INTEGER NOT NULL DEFAULT 1,
    printed          INTEGER NOT NULL DEFAULT 0,
    origin           TEXT NOT NULL DEFAULT '',
    fund_call        INTEGER NOT NULL DEFAULT 0,
    adopted          INTEGER NOT NULL DEFAULT 0,
    UNIQUE (property_id, origin, external_id)
  );`;

/** Colonnes présentes avant la reconstruction. */
const KEPT = `id, property_id, name, type, source, doc_date, added_date, rel_path, size, external_id,
  expense_status, expense_entry_id, expense_cents, expense_error, seen, printed`;

/**
 * `external_id` était unique pour toute la table : SQLite impose de la reconstruire. Les appels de fonds d'alors
 * se reconnaissaient à leur nom. À appeler une fois la colonne `printed` présente.
 */
export function migrateDocuments(): void {
  if (rows<{ name: string }>("PRAGMA table_info(documents)").some((c) => c.name === "origin")) return;
  tx(() => {
    exec(documentsTable("documents_new"));
    exec(`INSERT INTO documents_new (${KEPT}) SELECT ${KEPT} FROM documents`);
    exec("DROP TABLE documents");
    exec("ALTER TABLE documents_new RENAME TO documents");
    for (const d of rows<{ id: string; name: string }>("SELECT id, name FROM documents WHERE source = 'syndic'"))
      if (/appels?\s+de\s+fonds/i.test(d.name)) run("UPDATE documents SET fund_call = 1 WHERE id = ?", d.id);
  });
}
