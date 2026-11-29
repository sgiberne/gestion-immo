// Schéma de la base et migrations, exécutés à chaque démarrage. Toute évolution doit rester compatible
// avec une base existante de l'utilisateur (voir les migrations conditionnelles ci-dessous).
import { randomUUID } from "node:crypto";
import { exec, row, rows, run, tx } from "./db";
import { DOCUMENT_TYPES, folderKey } from "./documentPaths";
import { createProperty, findOrCreateCategory } from "./repository";
import { NOTICE_KINDS, noticeKindOf } from "./noticeTypes";
import type { Kind } from "./validation";

const hasColumn = (table: string, column: string): boolean =>
  rows<{ name: string }>(`PRAGMA table_info(${table})`).some((c) => c.name === column);

export function migrate(): void {
  // Très ancienne version : table `entries` sans logement -> on la met de côté, ses données sont reprises plus bas.
  const entryColumns = rows<{ name: string }>("PRAGMA table_info(entries)");
  const isLegacy = entryColumns.length > 0 && !entryColumns.some((c) => c.name === "property_id");
  if (isLegacy) exec("ALTER TABLE entries RENAME TO entries_old");

  exec(`
    CREATE TABLE IF NOT EXISTS properties (
      id   TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS categories (
      id          TEXT PRIMARY KEY,
      property_id TEXT NOT NULL REFERENCES properties(id),
      name        TEXT NOT NULL COLLATE NOCASE,
      UNIQUE (property_id, name)
    );
    CREATE TABLE IF NOT EXISTS recurrences (
      id              TEXT PRIMARY KEY,
      property_id     TEXT NOT NULL REFERENCES properties(id),
      category_id     TEXT NOT NULL REFERENCES categories(id),
      kind            TEXT NOT NULL CHECK (kind IN ('depense','recette')),
      label           TEXT NOT NULL,
      cents           INTEGER NOT NULL CHECK (cents > 0),
      frequency       TEXT NOT NULL CHECK (frequency IN ('monthly','quarterly','yearly')),
      day             INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
      start_date      TEXT NOT NULL,
      end_date        TEXT,
      generated_until TEXT
    );
    CREATE TABLE IF NOT EXISTS entries (
      id          TEXT PRIMARY KEY,
      property_id TEXT NOT NULL REFERENCES properties(id),
      category_id TEXT NOT NULL REFERENCES categories(id),
      kind        TEXT NOT NULL CHECK (kind IN ('depense','recette')),
      date        TEXT NOT NULL,
      label       TEXT NOT NULL,
      cents       INTEGER NOT NULL CHECK (cents > 0)
    );
    -- Documents du site externe déjà relevés (seen = 0 : nouveau, pas encore vu par l'utilisateur)
    CREATE TABLE IF NOT EXISTS external_documents (
      id       TEXT PRIMARY KEY,
      title    TEXT NOT NULL,
      doc_date TEXT NOT NULL,
      folder   TEXT NOT NULL,
      seen     INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS external_state (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    -- Documents conservés (fichiers dans DOCUMENTS_DIR et sur la clé, chemin relatif rel_path)
    CREATE TABLE IF NOT EXISTS documents (
      id               TEXT PRIMARY KEY,
      property_id      TEXT NOT NULL REFERENCES properties(id),
      name             TEXT NOT NULL,
      type             TEXT NOT NULL,
      source           TEXT NOT NULL CHECK (source IN ('syndic','manuel')),
      doc_date         TEXT NOT NULL,
      added_date       TEXT NOT NULL,
      rel_path         TEXT NOT NULL,
      size             INTEGER NOT NULL,
      external_id      TEXT UNIQUE,
      expense_status   TEXT CHECK (expense_status IN ('created','existing','failed')),
      expense_entry_id TEXT,
      expense_cents    INTEGER,
      expense_error    TEXT,
      seen             INTEGER NOT NULL DEFAULT 1
    );
    -- Part d'un avis payée par un logement, en centièmes de pour cent (absente = 100 %)
    CREATE TABLE IF NOT EXISTS type_shares (
      type_id     TEXT NOT NULL,
      property_id TEXT NOT NULL,
      share       INTEGER NOT NULL CHECK (share BETWEEN 1 AND 10000),
      PRIMARY KEY (type_id, property_id)
    );
  `);
  createDocumentTypes();
  // Identifiant de cette base : il protège la sauvegarde d'une clé contre une autre base.
  run("INSERT OR IGNORE INTO external_state (key, value) VALUES ('db_id', ?)", randomUUID());

  // Colonnes ajoutées après coup
  if (!hasColumn("entries", "recurrence_id")) exec("ALTER TABLE entries ADD COLUMN recurrence_id TEXT");
  if (!hasColumn("recurrences", "month")) {
    exec("ALTER TABLE recurrences ADD COLUMN month INTEGER");
    exec("UPDATE recurrences SET month = CAST(substr(start_date, 6, 2) AS INTEGER) WHERE frequency = 'yearly'");
  }

  if (!hasColumn("documents", "printed")) exec("ALTER TABLE documents ADD COLUMN printed INTEGER NOT NULL DEFAULT 0");

  if (isLegacy) importLegacyEntries();
  if (!row("SELECT id FROM properties LIMIT 1")) createProperty("Mon logement", true);
}

/**
 * Liste des types de documents. Les types d'origine ne sont créés qu'une fois (un type supprimé ne revient
 * pas) ; un type porté par un document mais absent de la liste y est toujours ajouté.
 */
function createDocumentTypes(): void {
  exec(`CREATE TABLE IF NOT EXISTS document_types (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, syndic_folder TEXT UNIQUE
  )`);
  const add = "INSERT OR IGNORE INTO document_types (id, name, syndic_folder) VALUES (?, ?, ?)";
  tx(() => {
    if (!row("SELECT value FROM external_state WHERE key = 'types_seeded'")) {
      for (const name of DOCUMENT_TYPES) run(add, randomUUID(), name, name);
      run("INSERT INTO external_state (key, value) VALUES ('types_seeded', '1')");
    }
    const missing = rows<{ type: string; fromSyndic: number }>(
      `SELECT type, MAX(source = 'syndic') AS fromSyndic FROM documents
       WHERE type NOT IN (SELECT name FROM document_types) GROUP BY type`,
    );
    for (const m of missing) {
      const key = folderKey(m.type);
      const same = rows<{ name: string }>("SELECT name FROM document_types").find((t) => folderKey(t.name) === key);
      // écrit autrement qu'un type existant (même dossier) : ses documents le rejoignent, sans bouger
      if (same) run("UPDATE documents SET type = ? WHERE type = ?", same.name, m.type);
      else run(add, randomUUID(), m.type, m.fromSyndic ? m.type : null);
    }
    ensureNoticeTypes();
  });
}

/** Les types d'avis reconnus existent toujours. */
function ensureNoticeTypes(): void {
  const present = rows<{ name: string }>("SELECT name FROM document_types").map((t) => noticeKindOf(t.name));
  for (const kind of NOTICE_KINDS)
    if (!present.includes(kind)) run("INSERT INTO document_types (id, name) VALUES (?, ?)", randomUUID(), kind.type);
}

/** Rattache les opérations de l'ancienne table à un logement « Mon logement » et recrée leurs catégories. */
function importLegacyEntries(): void {
  tx(() => {
    const pid = createProperty("Mon logement", false);
    const old = rows<{ id: string; kind: Kind; date: string; category: string; label: string; cents: number }>(
      "SELECT * FROM entries_old",
    );
    for (const o of old) {
      run(
        "INSERT INTO entries (id, property_id, category_id, kind, date, label, cents) VALUES (?, ?, ?, ?, ?, ?, ?)",
        o.id, pid, findOrCreateCategory(pid, o.category), o.kind, o.date, o.label, o.cents,
      );
    }
    exec("DROP TABLE entries_old");
  });
}
