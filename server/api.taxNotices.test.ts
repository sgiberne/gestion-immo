import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { addManual, filesIn, firstProperty, listFor, sync, withStorages, type Storages } from "./fixtures/documents";
import { entryBody, NEXT_YEAR, pdfWithLines, seedDocuments, taxNoticeLines } from "./fixtures/data";

const TYPE = "Avis de taxes foncières";
const types = async (api: Api): Promise<any[]> => (await api.get("/api/document-types")).body;
const HOME = "Assurance habitation";

describe("type « Avis de taxes foncières »", () => {
  it("existe d'office et ne peut être ni renommé ni supprimé", async () => {
    await withStorages(async ({ api }) => {
      const t = (await types(api)).find((x) => x.name === TYPE);
      expect(t.locked).toContain("ne peut être ni renommé ni supprimé");
      expect((await api.put(`/api/document-types/${t.id}`, { name: "Impôts" })).status).toBe(409);
      expect((await api.del(`/api/document-types/${t.id}`)).status).toBe(409); // sans aucun document
      expect((await types(api)).filter((x) => x.locked).map((x) => x.name)).toEqual(["Assurance habitation", TYPE]);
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
      expect((await listFor(api, pid)).lockedTypes.map((t: any) => t.name)).toEqual([HOME, TYPE]);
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
      expect((await listFor(api, "a")).lockedTypes.map((t: any) => t.name)).toContain(written);
      expect((await api.put("/api/documents/d", { type: "Assemblées Générales" })).status).toBe(409);
    }, {}, seedDocuments([{ id: "d", name: "Avis", type: written, source: "manuel", date: "2025-08-10" }], [written]));
  });
});

describe("type « Assurance habitation »", () => {
  it("existe d'office, ne peut être ni renommé ni supprimé", async () => {
    await withStorages(async ({ api }) => {
      const t = (await types(api)).find((x) => x.name === HOME);
      expect(t.locked).toContain("« Montant à payer »");
      expect((await api.put(`/api/document-types/${t.id}`, { name: "Impôts" })).status).toBe(409);
      expect((await api.del(`/api/document-types/${t.id}`)).status).toBe(409);
    });
  });

  it("le type d'un avis ne change pas, et aucun document ne peut y passer", async () => {
    await withStorages(async ({ api }) => {
      const pid = await firstProperty(api);
      const notice = (await addManual(api, pid, { type: HOME, name: "Avis" })).body.id;
      const other = (await addManual(api, pid, { body: pdfWithLines(["autre"]) })).body.id;
      const out = await api.put(`/api/documents/${notice}`, { type: TYPE });
      expect([out.status, out.body.error]).toEqual([409, "Le type d'un avis d'assurance habitation ne peut pas être changé."]);
      const into = await api.put(`/api/documents/${other}`, { type: HOME });
      expect([into.status, into.body.error])
        .toEqual([409, "Le type « Assurance habitation » se choisit uniquement à l'ajout d'un document."]);
    });
  });

  it("un type déjà créé à la main avec des documents est reconnu, sans second type", async () => {
    const written = HOME.toLowerCase();
    await withStorages(async ({ api }) => {
      const found = (await types(api)).filter((x) => x.name.toLowerCase() === written);
      expect(found.map((x) => [x.name, x.documentCount, x.locked !== null])).toEqual([[written, 1, true]]);
    }, {}, seedDocuments([{ id: "d", name: "Avis", type: written, source: "manuel", date: "2026-07-06" }], [written]));
  });
});

const NOTICE = pdfWithLines(taxNoticeLines());
/** Même avis (montant, date), fichier différent. */
const OTHER_FILE = pdfWithLines([...taxNoticeLines(), "copie"]);

const addNotice = (api: Api, pid: string, over: Parameters<typeof addManual>[2] = {}) =>
  addManual(api, pid, { type: TYPE, name: "Avis", date: "2026-08-10", body: NOTICE, ...over });
const operations = async (api: Api, pid: string): Promise<unknown[]> =>
  (await api.entries(pid)).map((e: any) => [e.date, e.category, e.label, e.cents, e.kind]);
const statuses = async (api: Api, pid: string): Promise<unknown[]> =>
  (await listFor(api, pid)).documents.map((d: any) => d.expense?.status ?? null);
const EXPECTED = [["2026-10-15", "Taxe foncière", "Avis", 109400, "depense"]];

const withProperty = (fn: (ctx: Storages & { pid: string }) => Promise<void>): Promise<void> =>
  withStorages(async (ctx) => fn({ ...ctx, pid: await firstProperty(ctx.api) }));

/** Panne à l'écriture de la dépense, levée par la fonction `repair` : l'avis reste à traiter. */
async function withPendingNotice(fn: (ctx: { api: Api; pid: string; repair: () => void }) => Promise<void>): Promise<void> {
  let dataDir = "";
  const sql = (statement: string): void => {
    const db = new DatabaseSync(path.join(dataDir, "immo.db"));
    db.exec(statement);
    db.close();
  };
  await withStorages(async ({ api }) => {
    sql("CREATE TRIGGER panne BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT, 'disque plein'); END");
    expect((await addNotice(api, "a")).status).toBe(201);
    await fn({ api, pid: "a", repair: () => sql("DROP TRIGGER panne") });
  }, {}, (dir) => { dataDir = dir; seedDocuments([])(dir); });
}

describe("dépense d'un avis de taxes foncières", () => {
  it("est créée dès l'ajout, à la date limite de paiement, une seule fois", async () => {
    await withProperty(async ({ api, pid }) => {
      expect((await addNotice(api, pid)).status).toBe(201);
      expect(await operations(api, pid)).toEqual(EXPECTED);
      expect(await statuses(api, pid)).toEqual(["created"]);
      expect(await sync(api)).toMatchObject({ expenses: 0 });
      expect(await operations(api, pid)).toEqual(EXPECTED);
    });
  });

  it("reconnaît une dépense déjà saisie", async () => {
    await withProperty(async ({ api, pid }) => {
      const cat = await api.categoryId(pid, "Taxe foncière");
      const body = entryBody(cat, { kind: "depense", date: "2026-10-15", cents: 109400, label: "Saisie" });
      expect((await api.post(`/api/properties/${pid}/entries`, body)).status).toBe(201);
      await addNotice(api, pid);
      expect(await api.entries(pid)).toHaveLength(1);
      expect(await statuses(api, pid)).toEqual(["existing"]);
    });
  });

  it("refuse un fichier déjà présent, même renommé ou sous un autre type", async () => {
    await withProperty(async ({ api, pid, localDir, keyDir }) => {
      await addNotice(api, pid);
      for (const over of [{ name: "Copie", date: "2025-01-01" }, { type: "Assemblées Générales" }]) { // type indifférent
        const again = await addNotice(api, pid, over);
        expect([again.status, again.body.error]).toEqual([409, "Ce document est déjà présent : « Avis »."]);
      }
      expect((await listFor(api, pid)).documents).toHaveLength(1);
      expect(await operations(api, pid)).toEqual(EXPECTED);
      expect(filesIn(localDir)).toHaveLength(1);
      expect(filesIn(path.join(keyDir, "documents"))).toHaveLength(1);
    });
  });

  it("avis d'abord ajouté sous un autre type : le refus dit comment faire", async () => {
    await withProperty(async ({ api, pid }) => {
      await addNotice(api, pid, { type: "Assemblées Générales" });
      const again = await addNotice(api, pid);
      expect([again.status, again.body.error]).toEqual([409,
        "Ce document est déjà présent : « Avis ». Il a un autre type : supprimez-le puis rajoutez le fichier comme avis de taxes foncières."]);
    });
  });

  it("accepte le même fichier pour un autre logement, et un autre contenu de même taille", async () => {
    await withProperty(async ({ api, pid }) => {
      await addNotice(api, pid);
      expect((await addNotice(api, await api.property())).status).toBe(201);
      const sameSize = pdfWithLines(taxNoticeLines("1 095,00 €"));
      expect(sameSize.length).toBe(NOTICE.length);
      expect((await addNotice(api, pid, { body: sameSize })).status).toBe(201);
    });
  });

  it("avis supprimé puis rajouté : une seule opération", async () => {
    await withProperty(async ({ api, pid }) => {
      const { id } = (await addNotice(api, pid)).body;
      expect((await api.del(`/api/documents/${id}`)).status).toBe(204);
      expect((await addNotice(api, pid)).status).toBe(201);
      expect(await operations(api, pid)).toEqual(EXPECTED);
      expect(await statuses(api, pid)).toEqual(["existing"]);
    });
  });

  it("deux fichiers différents pour le même avis : deux documents, une seule opération", async () => {
    await withProperty(async ({ api, pid }) => {
      await addNotice(api, pid);
      expect((await addNotice(api, pid, { name: "Avis bis", body: OTHER_FILE })).status).toBe(201);
      expect(await operations(api, pid)).toEqual(EXPECTED);
      expect((await statuses(api, pid)).sort()).toEqual(["created", "existing"]);
    });
  });

  it("ne touche pas aux règles récurrentes", async () => {
    await withProperty(async ({ api, pid }) => {
      await api.addRule(pid, { day: 1, startDate: `${NEXT_YEAR}-01-01`, endDate: null }, "Taxe foncière");
      await addNotice(api, pid);
      expect(await api.rules(pid)).toHaveLength(1);
    });
  });

  it("avis illisible : le document est ajouté, sans dépense", async () => {
    await withProperty(async ({ api, pid }) => {
      expect((await addNotice(api, pid, { body: Buffer.from("%PDF-1.4 cassé") })).status).toBe(201);
      expect(await statuses(api, pid)).toEqual(["failed"]);
      expect(await api.entries(pid)).toEqual([]);
    });
  });

  it("le même PDF sous un autre type ne crée rien", async () => {
    await withProperty(async ({ api, pid }) => {
      await addNotice(api, pid, { type: "Assemblées Générales" });
      expect(await sync(api)).toMatchObject({ expenses: 0 });
      expect(await api.entries(pid)).toEqual([]);
    });
  });

  it("un fichier enregistré illisible ne bloque pas l'ajout, et sa copie sur la clé reste comparée", async () => {
    await withProperty(async ({ api, pid, localDir }) => {
      await addNotice(api, pid);
      const stored = path.join(localDir, filesIn(localDir)[0]);
      fs.chmodSync(stored, 0o000);
      try {
        expect((await addNotice(api, pid)).status).toBe(409); // comparé à la copie de la clé
        expect((await addNotice(api, pid, { body: pdfWithLines(taxNoticeLines("1 095,00 €")) })).status).toBe(201);
      } finally {
        fs.chmodSync(stored, 0o600);
      }
    });
  });

  it("une panne à l'ajout est rattrapée par la synchronisation, une seule fois", async () => {
    await withPendingNotice(async ({ api, pid, repair }) => {
      expect(await statuses(api, pid)).toEqual([null]);
      repair();
      await Promise.all([sync(api), sync(api)]);
      expect(await api.entries(pid)).toHaveLength(1);
      expect(await statuses(api, pid)).toEqual(["created"]);
    });
  });
});
