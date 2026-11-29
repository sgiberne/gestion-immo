import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { addManual, firstProperty, listFor, sync, withSite, withStorages } from "./fixtures/documents";
import { startTestServer } from "./testServer";

const DEFAULTS = ["Assemblées Générales", "Règlement de copropriété", "Relevés des charges et produits"];
const types = async (api: Api): Promise<any[]> => (await api.get("/api/document-types")).body;
const names = async (api: Api): Promise<string[]> => (await types(api)).map((t) => t.name);
const idOf = async (api: Api, name: string): Promise<string> => (await types(api)).find((t) => t.name === name).id;

describe("types de documents", () => {
  it("part des trois types d'origine ; un type ajouté est proposé à l'ajout d'un document", async () => {
    await withStorages(async ({ api }) => {
      const pid = await firstProperty(api);
      expect(await names(api)).toEqual(DEFAULTS);
      expect((await api.post("/api/document-types", { name: " Assurance " })).status).toBe(201);
      expect(await names(api)).toEqual(["Assemblées Générales", "Assurance", ...DEFAULTS.slice(1)]);
      expect((await listFor(api, pid)).types).toEqual(await names(api));
      expect((await addManual(api, pid, { type: "Assurance" })).status).toBe(201);
      expect((await types(api)).find((t) => t.name === "Assurance").documentCount).toBe(1);
    });
  });

  it("refuse un nom vide, trop long, en double ou donnant le même dossier", async () => {
    await withStorages(async ({ api }) => {
      for (const name of ["  ", "x".repeat(81)]) expect((await api.post("/api/document-types", { name })).status).toBe(400);
      const twice = await api.post("/api/document-types", { name: "assemblées générales" });
      expect(twice.status).toBe(409);
      expect(twice.body.error).toBe("Ce type existe déjà.");
      expect((await api.post("/api/document-types", { name: "a/b" })).status).toBe(201);
      expect((await api.post("/api/document-types", { name: "A-B" })).status).toBe(409);
    });
  });

  it("supprime un type vide, refuse s'il a un document", async () => {
    await withStorages(async ({ api }) => {
      await addManual(api, await firstProperty(api));
      const used = await api.del(`/api/document-types/${await idOf(api, "Assemblées Générales")}`);
      expect(used.status).toBe(409);
      expect(used.body.error).toBe("Ce type contient des documents : suppression impossible.");
      expect((await api.del(`/api/document-types/${await idOf(api, "Règlement de copropriété")}`)).status).toBe(204);
      expect((await api.del("/api/document-types/inconnu")).status).toBe(404);
      expect(await names(api)).toEqual(["Assemblées Générales", "Relevés des charges et produits"]);
    });
  });

  it("un type d'origine supprimé ne revient pas au redémarrage", async () => {
    let dir = "";
    const first = await startTestServer((d) => { dir = d; });
    const saved = `${dir}.db`;
    try {
      const { Api: Client } = await import("./fixtures/api");
      const api = new Client(first.base);
      await api.del(`/api/document-types/${await idOf(api, "Règlement de copropriété")}`);
      const db = new DatabaseSync(path.join(dir, "immo.db"), { readOnly: true });
      db.prepare("VACUUM INTO ?").run(saved);
      db.close();
    } finally {
      await first.stop();
    }
    const { copyFileSync, rmSync } = await import("node:fs");
    const second = await startTestServer((d) => copyFileSync(saved, path.join(d, "immo.db")));
    try {
      const { Api: Client } = await import("./fixtures/api");
      expect(await names(new Client(second.base))).toEqual(["Assemblées Générales", "Relevés des charges et produits"]);
    } finally {
      await second.stop();
      rmSync(saved, { force: true });
    }
  });

  it("migre une base qui a des documents d'un classeur inconnu", async () => {
    const seed = (dir: string): void => {
      const db = new DatabaseSync(path.join(dir, "immo.db"));
      db.exec(`
        CREATE TABLE properties (id TEXT PRIMARY KEY, name TEXT NOT NULL);
        INSERT INTO properties VALUES ('a', 'A');
        CREATE TABLE documents (id TEXT PRIMARY KEY, property_id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
          source TEXT NOT NULL, doc_date TEXT NOT NULL, added_date TEXT NOT NULL, rel_path TEXT NOT NULL, size INTEGER NOT NULL,
          external_id TEXT UNIQUE, expense_status TEXT, expense_entry_id TEXT, expense_cents INTEGER, expense_error TEXT,
          seen INTEGER NOT NULL DEFAULT 1);
        INSERT INTO documents (id, property_id, name, type, source, doc_date, added_date, rel_path, size)
          VALUES ('d', 'a', 'Vieux', 'Courriers', 'syndic', '2024-01-01', '2026-01-01', 'A/2024/Courriers/Vieux.pdf', 3);
        INSERT INTO documents (id, property_id, name, type, source, doc_date, added_date, rel_path, size)
          VALUES ('e', 'a', 'PV', 'Assemblées générales', 'syndic', '2024-01-01', '2026-01-01', 'A/2024/Assemblées générales/PV.pdf', 3);
      `);
      db.close();
    };
    await withStorages(async ({ api }) => {
      expect(await names(api)).toEqual(["Assemblées Générales", "Courriers", ...DEFAULTS.slice(1)]);
      expect((await types(api)).find((t) => t.name === "Courriers").documentCount).toBe(1);
      // même dossier qu'un type d'origine : pas de second type, le document le rejoint
      expect((await types(api)).find((t) => t.name === "Assemblées Générales").documentCount).toBe(1);
    }, {}, seed);
  });

  it("les classeurs du syndic deviennent des types, qu'on ne peut pas supprimer tant qu'ils ont des documents", async () => {
    await withSite(async ({ api }) => {
      await sync(api);
      expect(await names(api)).toEqual(["Appels", "Assemblées Générales", "Divers", ...DEFAULTS.slice(1)]);
      expect((await api.del(`/api/document-types/${await idOf(api, "Appels")}`)).status).toBe(409);
    });
  });
});
