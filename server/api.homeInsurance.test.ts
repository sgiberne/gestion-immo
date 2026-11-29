import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { insuranceBlocks, pdfWithBlocks, pdfWithLines } from "./fixtures/data";
import { addManual, firstProperty, listFor, sync, withStorages } from "./fixtures/documents";

const TYPE = "Assurance habitation";
const NOTICE = pdfWithBlocks(insuranceBlocks());
const addNotice = (api: Api, pid: string, over: Parameters<typeof addManual>[2] = {}) =>
  addManual(api, pid, { type: TYPE, name: "Assurance", date: "2026-07-06", body: NOTICE, ...over });
const setShare = async (api: Api, pid: string, share: string): Promise<void> => {
  const id = (await api.get("/api/document-types")).body.find((t: any) => t.name === TYPE).id;
  expect((await api.put(`/api/properties/${pid}/type-shares/${id}`, { share })).status).toBe(204);
};
const operations = async (api: Api, pid: string): Promise<unknown[]> =>
  (await api.entries(pid)).map((e: any) => [e.date, e.category, e.label, e.cents, e.kind]);
const amounts = async (api: Api, pid: string): Promise<number[]> =>
  (await api.entries(pid)).map((e: any) => e.cents).sort((a: number, b: number) => a - b);
const expense = async (api: Api, pid: string): Promise<any> => (await listFor(api, pid)).documents[0].expense;

const withProperty = (fn: (api: Api, pid: string) => Promise<void>): Promise<void> =>
  withStorages(async ({ api }) => fn(api, await firstProperty(api)));

describe("dépense d'un avis d'assurance habitation", () => {
  it("est créée à l'ajout, à la part du logement", async () => {
    await withProperty(async (api, pid) => {
      await setShare(api, pid, "50");
      expect((await addNotice(api, pid)).status).toBe(201);
      expect(await operations(api, pid)).toEqual([["2026-07-06", TYPE, "Assurance", 10944, "depense"]]);
      expect(await expense(api, pid)).toMatchObject({ status: "created", cents: 10944 });
      expect(await sync(api)).toMatchObject({ expenses: 0 });
    });
  });

  it("le même avis sur deux logements suit la part de chacun", async () => {
    await withProperty(async (api, pid) => {
      const other = await api.property();
      await setShare(api, pid, "50");
      await addNotice(api, pid);
      expect((await addNotice(api, other)).status).toBe(201);
      expect(await amounts(api, pid)).toEqual([10944]);
      expect(await amounts(api, other)).toEqual([21888]);
    });
  });

  it("supprimé puis rajouté : une seule opération à part égale, deux si la part a changé", async () => {
    await withProperty(async (api, pid) => {
      const { id } = (await addNotice(api, pid)).body;
      await api.del(`/api/documents/${id}`);
      const again = (await addNotice(api, pid)).body.id;
      expect(await amounts(api, pid)).toEqual([21888]);
      expect((await expense(api, pid)).status).toBe("existing");
      await api.del(`/api/documents/${again}`);
      await setShare(api, pid, "50");
      await addNotice(api, pid);
      expect(await amounts(api, pid)).toEqual([10944, 21888]);
    });
  });

  it("disposition inconnue : document ajouté, en échec, sans dépense", async () => {
    await withProperty(async (api, pid) => {
      expect((await addNotice(api, pid, { body: pdfWithLines(["rien"]) })).status).toBe(201);
      expect(await expense(api, pid)).toMatchObject({
        status: "failed", error: "Le terme « Montant à payer » et son montant sont introuvables dans ce PDF.",
      });
      expect(await api.entries(pid)).toEqual([]);
    });
  });

  it("le même PDF sous un autre type ne crée rien", async () => {
    await withProperty(async (api, pid) => {
      await addNotice(api, pid, { type: "Assemblées Générales" });
      expect(await sync(api)).toMatchObject({ expenses: 0 });
      expect(await api.entries(pid)).toEqual([]);
    });
  });
});
