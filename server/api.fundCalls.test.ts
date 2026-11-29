import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { entryBody, pdfWithLines } from "./fixtures/data";
import { addManual, firstProperty, listFor, sync, twoProperties, withSite, withStorages } from "./fixtures/documents";

const expenses = async (api: Api, pid: string): Promise<[string, string, string, number][]> =>
  (await api.entries(pid)).map((e: any) => [e.date, e.category, e.label, e.cents] as [string, string, string, number]).sort();

/** Saisit à la main une dépense de 485,40 € dans la catégorie « Appel de fonds » du logement. */
async function manualExpense(api: Api, pid: string, date: string): Promise<void> {
  expect((await api.post(`/api/properties/${pid}/categories`, { name: "Appel de fonds" })).status).toBe(201);
  const cat = await api.categoryId(pid, "Appel de fonds");
  const body = entryBody(cat, { kind: "depense", date, cents: 48540, label: "Saisie à la main" });
  expect((await api.post(`/api/properties/${pid}/entries`, body)).status).toBe(201);
}

const statuses = async (api: Api, pid: string): Promise<unknown[]> =>
  (await listFor(api, pid)).documents.map((d: any) => [d.name, d.expense?.status ?? null]);

describe("dépenses des appels de fonds", () => {
  it("crée une dépense par appel de fonds, à la date du document", async () => {
    await withSite(async ({ api }) => {
      await sync(api);
      const pid = await firstProperty(api);
      expect(await expenses(api, pid)).toEqual([
        ["2026-07-08", "Appel de fonds", "APPELS DE FONDS 3EME TRIMESTRE", 48540],
        ["2026-09-21", "Appel de fonds", "APPELS DE FONDS 4EME TRIMESTRE", 48540],
      ]);
      const last = await api.entryOn(pid, "2026-09-21");
      const first = await api.entryOn(pid, "2026-07-08");
      expect((await listFor(api, pid)).documents.map((d: any) => d.expense)).toEqual([
        { status: "created", cents: 48540, error: null, entryId: last.id },
        { status: "created", cents: 48540, error: null, entryId: first.id },
        null,
      ]);
    });
  });

  it("ne recrée pas une dépense supprimée", async () => {
    await withSite(async ({ api }) => {
      await sync(api);
      const pid = await firstProperty(api);
      const gone = await api.entryOn(pid, "2026-09-21");
      await api.del(`/api/entries/${gone.id}`);
      expect(await sync(api)).toMatchObject({ expenses: 0 });
      expect(await api.entries(pid)).toHaveLength(1);
      expect((await listFor(api, pid)).documents[0].expense).toMatchObject({ status: "deleted", entryId: null });
    });
  });

  it("reconnaît une dépense déjà saisie, et n'en couvre qu'un document, d'une synchronisation à l'autre", async () => {
    await withSite(async ({ api, site }) => {
      await manualExpense(api, "a", "2027-02-01");
      site.addDocument(107, "APPEL DE FONDS TRAVAUX A", "2027-02-01");
      await api.put("/api/documents/syndic-property", { propertyId: "a" });
      await sync(api);
      expect((await expenses(api, "a")).filter((e) => e[0] === "2027-02-01")).toHaveLength(1);
      expect(await statuses(api, "a")).toContainEqual(["APPEL DE FONDS TRAVAUX A", "existing"]);
      const manual = (await api.entries("a")).find((e: any) => e.label === "Saisie à la main");
      const linked = (await listFor(api, "a")).documents.find((d: any) => d.name === "APPEL DE FONDS TRAVAUX A");
      expect(linked.expense.entryId).toBe(manual.id);

      site.addDocument(108, "APPEL DE FONDS TRAVAUX B", "2027-02-01");
      expect(await sync(api)).toMatchObject({ expenses: 1 });
      expect((await expenses(api, "a")).filter((e) => e[0] === "2027-02-01")).toHaveLength(2);
      expect(await statuses(api, "a")).toContainEqual(["APPEL DE FONDS TRAVAUX B", "created"]);
    }, { seed: twoProperties });
  });

  it("enregistre un échec une seule fois : montant introuvable ou document sans date", async () => {
    await withSite(async ({ api }) => {
      await api.put("/api/documents/syndic-property", { propertyId: "a" });
      expect((await sync(api)).errors).toHaveLength(2);
      const failed = (await listFor(api, "a")).documents.filter((d: any) => d.expense?.status === "failed");
      expect(failed.map((d: any) => [d.name, d.expense.error]).sort()).toEqual([
        ["APPEL DE FONDS SANS DATE", "Document sans date : ajoutez la dépense à la main."],
        ["APPEL DE FONDS SANS MONTANT", "Le terme « MONTANT A REGLER » et son montant sont introuvables dans ce PDF."],
      ]);
      expect(await sync(api)).toMatchObject({ expenses: 0, errors: [] });
      expect(await api.entries("a")).toHaveLength(2);
    }, {
      seed: twoProperties,
      prepare: (site) => {
        site.addDocument(105, "APPEL DE FONDS SANS MONTANT", "2027-01-05", ["rien"]);
        site.addDocument(106, "APPEL DE FONDS SANS DATE", null);
      },
    });
  });

  it("une panne d'écriture n'est pas un échec définitif : la dépense est créée plus tard", async () => {
    let dataDir = "";
    const sql = (statement: string): void => {
      const db = new DatabaseSync(path.join(dataDir, "immo.db"));
      db.exec(statement);
      db.close();
    };
    await withSite(async ({ api }) => {
      sql("CREATE TRIGGER panne BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT, 'disque plein'); END");
      await api.put("/api/documents/syndic-property", { propertyId: "a" });
      const report = await sync(api);
      expect(report.errors).toHaveLength(2);
      expect(report.downloaded).toBe(3);
      expect(await statuses(api, "a")).toContainEqual(["APPELS DE FONDS 4EME TRIMESTRE", null]);
      sql("DROP TRIGGER panne");
      expect(await sync(api)).toMatchObject({ expenses: 2, errors: [] });
    }, { seed: (dir) => { dataDir = dir; twoProperties(dir); } });
  });

  it("un ajout manuel nommé « Appel de fonds » ne crée rien", async () => {
    await withStorages(async ({ api }) => {
      const pid = await firstProperty(api);
      await addManual(api, pid, { name: "Appel de fonds", body: pdfWithLines(["MONTANT A REGLER : 12,00 EUR"]) });
      expect(await sync(api)).toMatchObject({ expenses: 0 });
      expect(await api.entries(pid)).toEqual([]);
    });
  });

  it("deux synchronisations simultanées : 2 dépenses, pas 4", async () => {
    await withSite(async ({ api }) => {
      await api.put("/api/documents/syndic-property", { propertyId: "a" });
      await Promise.all([sync(api), sync(api)]);
      expect(await api.entries("a")).toHaveLength(2);
    }, { seed: twoProperties });
  });
});
