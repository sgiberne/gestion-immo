import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, row } from "./db";
import {
  deleteDocumentRow, getDocument, getState, insertDocument, listDocuments, setState, updateDocument,
} from "./documentRepository";
import { migrate } from "./schema";

let dir: string;
let pid: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "immo-repo-"));
  openDb(path.join(dir, "immo.db"));
  migrate();
  pid = row<{ id: string }>("SELECT id FROM properties")!.id;
});
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const doc = (over: object = {}) => ({
  propertyId: pid, name: "PV", type: "Assemblées Générales", source: "manuel" as const,
  docDate: "2025-05-12", addedDate: "2026-11-29", size: 3, externalId: null, seen: 1, ...over,
});

describe("documentRepository", () => {
  it("crée un identifiant de base, stable d'une migration à l'autre", () => {
    const id = getState("db_id");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    migrate();
    expect(getState("db_id")).toBe(id);
  });

  it("enregistre, numérote les homonymes, trie par date et met à jour", () => {
    const a = insertDocument(doc());
    const b = insertDocument(doc());
    const c = insertDocument(doc({ docDate: "2026-01-01", externalId: "7", source: "syndic" }));
    expect(a.relPath).toBe("Mon logement/2025/Assemblées Générales/PV.pdf");
    expect(b.relPath).toBe("Mon logement/2025/Assemblées Générales/PV (2).pdf");
    expect(listDocuments(pid).map((d) => d.id)[0]).toBe(c.id);
    expect(listDocuments("autre")).toEqual([]);
    updateDocument(c.id, { size: 9, expenseStatus: "failed", expenseError: "non" });
    expect(getDocument(c.id)).toMatchObject({ size: 9, expenseStatus: "failed", expenseError: "non", externalId: "7" });
    deleteDocumentRow(a.id);
    expect(getDocument(a.id)).toBeUndefined();
    expect(listDocuments()).toHaveLength(2);
  });

  it("n'attribue pas le chemin d'un fichier déjà présent sur un stockage", () => {
    const onDisk = new Set(["Mon logement/2030/Assemblées Générales/PV.pdf"]);
    const d = insertDocument(doc({ docDate: "2030-01-01" }), (rel) => onDisk.has(rel));
    expect(d.relPath).toBe("Mon logement/2030/Assemblées Générales/PV (2).pdf");
    deleteDocumentRow(d.id);
  });

  it("enregistre l'origine et la marque d'appel de fonds, vides par défaut", () => {
    const plain = insertDocument(doc({ docDate: "2032-01-01" }));
    const call = insertDocument(doc({ docDate: "2032-01-01", origin: "crypto https://un.example", fundCall: 1 }));
    expect(plain).toMatchObject({ origin: "", fundCall: 0, adopted: 0 });
    expect(call).toMatchObject({ origin: "crypto https://un.example", fundCall: 1, adopted: 0 });
    deleteDocumentRow(plain.id);
    deleteDocumentRow(call.id);
  });

  it("une valeur undefined laisse la colonne inchangée", () => {
    const d = insertDocument(doc({ docDate: "2031-01-01" }));
    updateDocument(d.id, { expenseEntryId: "e1" });
    updateDocument(d.id, { expenseEntryId: undefined, name: undefined, size: 4 });
    expect(getDocument(d.id)).toMatchObject({ expenseEntryId: "e1", name: "PV", size: 4 });
    deleteDocumentRow(d.id);
  });

  it("écrit, remplace et efface une clé d'état", () => {
    setState("k", "1");
    setState("k", "2");
    expect(getState("k")).toBe("2");
    setState("k", null);
    expect(getState("k")).toBeUndefined();
  });
});
