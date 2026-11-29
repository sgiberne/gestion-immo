import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { addManual, firstProperty, listFor, withStorages } from "./fixtures/documents";
import { pdfWithLines, seedDocuments } from "./fixtures/data";

const TYPE = "Avis de taxes foncières";
const types = async (api: Api): Promise<any[]> => (await api.get("/api/document-types")).body;

describe("type « Avis de taxes foncières »", () => {
  it("existe d'office et ne peut être ni renommé ni supprimé", async () => {
    await withStorages(async ({ api }) => {
      const t = (await types(api)).find((x) => x.name === TYPE);
      expect(t.locked).toContain("ne peut être ni renommé ni supprimé");
      expect((await api.put(`/api/document-types/${t.id}`, { name: "Impôts" })).status).toBe(409);
      expect((await api.del(`/api/document-types/${t.id}`)).status).toBe(409); // sans aucun document
      expect((await types(api)).filter((x) => x.locked)).toHaveLength(1);
    });
  });

  it("le type d'un avis ne change pas, et aucun document ne peut y passer", async () => {
    await withStorages(async ({ api }) => {
      const pid = await firstProperty(api);
      const notice = (await addManual(api, pid, { type: TYPE, name: "Avis" })).body.id;
      const other = (await addManual(api, pid, { body: pdfWithLines(["autre"]) })).body.id;
      const out = await api.put(`/api/documents/${notice}`, { type: "Assemblées Générales" });
      expect([out.status, out.body.error]).toEqual([409, "Le type d'un avis de taxes foncières ne peut pas être changé."]);
      const into = await api.put(`/api/documents/${other}`, { type: TYPE });
      expect([into.status, into.body.error])
        .toEqual([409, "Le type « Avis de taxes foncières » se choisit uniquement à l'ajout d'un document."]);
      expect((await api.put(`/api/documents/${notice}`, { type: TYPE })).status).toBe(204);
      expect((await listFor(api, pid)).lockedType.name).toBe(TYPE);
    });
  });

  it("un document du syndic n'est pas verrouillé : il entre et sort de ce type", async () => {
    await withStorages(async ({ api }) => {
      expect((await api.put("/api/documents/s", { type: "Assemblées Générales" })).status).toBe(204);
      expect((await api.put("/api/documents/s", { type: TYPE })).status).toBe(204);
    }, {}, seedDocuments([{ id: "s", name: "Courrier", type: TYPE, source: "syndic", date: "2025-08-10" }]));
  });

  it("un type écrit avec une autre casse est reconnu tel quel : un seul type, verrouillé", async () => {
    const written = TYPE.toLowerCase();
    await withStorages(async ({ api }) => {
      const found = (await types(api)).filter((x) => x.name.toLowerCase() === written);
      expect(found.map((x) => [x.name, x.documentCount])).toEqual([[written, 1]]);
      expect(found[0].locked).not.toBeNull();
      expect((await listFor(api, "a")).lockedType.name).toBe(written);
      expect((await api.put("/api/documents/d", { type: "Assemblées Générales" })).status).toBe(409);
    }, {}, seedDocuments([{ id: "d", name: "Avis", type: written, source: "manuel", date: "2025-08-10" }], [written]));
  });
});
