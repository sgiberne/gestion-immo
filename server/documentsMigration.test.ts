// Une base d'avant les syndics par logement, migrée par `migrate()`.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, row, rows, run } from "./db";
import { getDocument } from "./documentRepository";
import { seedDocuments } from "./fixtures/data";
import { migrate } from "./schema";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "immo-migration-"));
beforeAll(() => {
  seedDocuments([
    { id: "s1", name: "APPEL DE FONDS 1T", type: "Appels", source: "syndic", date: "2026-01-01" },
    { id: "s2", name: "Règlement", type: "Divers", source: "syndic", date: "2025-01-02" },
    { id: "m1", name: "APPEL DE FONDS scanné", type: "Divers", source: "manuel", date: "2025-03-04" },
  ])(dir);
  const old = new DatabaseSync(path.join(dir, "immo.db"));
  old.exec("ALTER TABLE documents ADD COLUMN printed INTEGER NOT NULL DEFAULT 0");
  old.exec("UPDATE documents SET printed = 1, expense_status = 'created', external_id = '101' WHERE id = 's1'");
  old.close();
  openDb(path.join(dir, "immo.db"));
  migrate();
  migrate();
});
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const add = (id: string, property: string, origin: string): void => void run(
  `INSERT INTO documents (id, property_id, name, type, source, doc_date, added_date, rel_path, size, external_id, origin)
   VALUES (?, ?, 'n', 't', 'syndic', '', '2026-01-01', ?, 1, '500', ?)`, id, property, id, origin);

describe("migration des documents", () => {
  it("garde les lignes et leurs valeurs", () => {
    expect(rows("SELECT id FROM documents ORDER BY id")).toEqual([{ id: "m1" }, { id: "s1" }, { id: "s2" }]);
    expect(getDocument("s1")).toMatchObject({
      name: "APPEL DE FONDS 1T", externalId: "101", printed: 1, expenseStatus: "created", seen: 1,
      relPath: "A/2026/Appels/APPEL DE FONDS 1T.pdf", origin: "", adopted: 0,
    });
  });

  it("marque les appels de fonds du syndic, et eux seuls", () => {
    expect(["s1", "s2", "m1"].map((id) => getDocument(id)!.fundCall)).toEqual([1, 0, 0]);
  });

  it("un identifiant de site n'est unique que pour un logement et une origine", () => {
    run("INSERT INTO properties (id, name) VALUES ('b', 'B')");
    add("x1", "a", "crypto https://un.example");
    add("x2", "a", "orchestra https://deux.example");
    add("x3", "b", "crypto https://un.example");
    expect(() => add("x4", "a", "crypto https://un.example")).toThrow(/UNIQUE/);
  });

  it("ajoute le syndic du logement et la table du premier relevé", () => {
    expect(row("SELECT syndic FROM properties WHERE id = 'a'")).toEqual({ syndic: null });
    run("INSERT INTO syndic_first_listing (property_id, origin, external_id) VALUES ('a', 'o', '1')");
    expect(rows("SELECT external_id FROM syndic_first_listing")).toHaveLength(1);
  });
});
