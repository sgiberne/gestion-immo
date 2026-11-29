import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { seedDocuments } from "./fixtures/data";
import { addManual, firstProperty, listFor, withStorages } from "./fixtures/documents";

const printedOf = async (api: Api, pid: string): Promise<unknown> => (await listFor(api, pid)).documents[0].printed;
const mark = (api: Api, id: string, printed: unknown) => api.put(`/api/documents/${id}/printed`, { printed });

/** Base d'avant la colonne `printed`, avec un document déjà enregistré. */
const legacyDocuments = seedDocuments(
  [{ id: "d", name: "PV", type: "Assemblées Générales", source: "manuel", date: "2025-05-12" }],
);

describe("documents imprimés", () => {
  it("décoché à l'ajout, se coche et se décoche, et la base est copiée sur la clé", async () => {
    await withStorages(async ({ api, keyDir }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      expect(await printedOf(api, pid)).toBe(false);
      expect((await mark(api, id, true)).status).toBe(204);
      expect(await printedOf(api, pid)).toBe(true);
      const copy = fs.readdirSync(path.join(keyDir, "base")).sort().at(-1)!; // la plus récente, même si minuit passe
      const db = new DatabaseSync(path.join(keyDir, "base", copy), { readOnly: true });
      expect(db.prepare("SELECT printed FROM documents").get()).toMatchObject({ printed: 1 });
      db.close();
      expect((await mark(api, id, false)).status).toBe(204);
      expect(await printedOf(api, pid)).toBe(false);
    });
  });

  it("refuse une valeur non booléenne ou un document inconnu", async () => {
    await withStorages(async ({ api }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      await mark(api, id, true);
      for (const value of ["false", 0, null, undefined]) {
        const r = await mark(api, id, value);
        expect(r.status, String(value)).toBe(400);
        expect(r.body.error).toBe("Valeur « imprimé » invalide.");
      }
      expect(await printedOf(api, pid)).toBe(true);
      expect((await mark(api, "inconnu", true)).status).toBe(404);
    });
  });

  it("se coche sans la clé", async () => {
    await withStorages(async ({ api, keyDir }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      fs.rmSync(path.join(keyDir, ".gestion-immo-cle"));
      expect((await mark(api, id, true)).status).toBe(204);
      expect(await printedOf(api, pid)).toBe(true);
    });
  });

  it("reste coché après un changement de type", async () => {
    await withStorages(async ({ api }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      await mark(api, id, true);
      expect((await api.put(`/api/documents/${id}`, { type: "Règlement de copropriété" })).status).toBe(204);
      expect(await printedOf(api, pid)).toBe(true);
    });
  });

  it("base existante sans la colonne : anciens documents décochés, puis cochables", async () => {
    await withStorages(async ({ api }) => {
      expect(await printedOf(api, "a")).toBe(false);
      expect((await mark(api, "d", true)).status).toBe(204);
      expect(await printedOf(api, "a")).toBe(true);
    }, {}, legacyDocuments);
  });
});
