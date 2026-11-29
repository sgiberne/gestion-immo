import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { pdfWithLines, taxNoticeLines } from "./fixtures/data";
import { addManual, firstProperty, listFor, sync, withStorages } from "./fixtures/documents";

const TAX = "Avis de taxes foncières";
const typeId = async (api: Api, name: string): Promise<string> =>
  (await api.get("/api/document-types")).body.find((t: any) => t.name === name).id;
const shares = async (api: Api, pid: string): Promise<unknown[]> => {
  const types = (await api.get("/api/document-types")).body;
  return (await api.get(`/api/properties/${pid}/type-shares`)).body
    .map((s: any) => [types.find((t: any) => t.id === s.typeId).name, s.share]).sort();
};
const setShare = async (api: Api, pid: string, share: string, type = TAX) =>
  api.put(`/api/properties/${pid}/type-shares/${await typeId(api, type)}`, { share });
const addNotice = (api: Api, pid: string) =>
  addManual(api, pid, { type: TAX, name: "Avis", body: pdfWithLines(taxNoticeLines()) });
const amounts = async (api: Api, pid: string): Promise<number[]> => (await api.entries(pid)).map((e: any) => e.cents);

const withProperty = (fn: (api: Api, pid: string) => Promise<void>): Promise<void> =>
  withStorages(async ({ api }) => fn(api, await firstProperty(api)));

describe("part par logement", () => {
  it("est vide par défaut, pour les seuls types d'avis", async () => {
    await withProperty(async (api, pid) => {
      expect(await shares(api, pid)).toEqual([["Assurance habitation", null], [TAX, null]]);
    });
  });

  it("s'applique au montant lu, arrondi au centime", async () => {
    for (const [share, cents] of [["50", 54700], ["70", 76580], ["33,33", 36463]] as const) {
      await withProperty(async (api, pid) => {
        expect((await setShare(api, pid, share)).status).toBe(204);
        await addNotice(api, pid);
        expect(await amounts(api, pid)).toEqual([cents]);
        expect((await listFor(api, pid)).documents[0].expense.cents).toBe(cents);
      });
    }
  });

  it("vaut pour un seul logement", async () => {
    await withProperty(async (api, pid) => {
      const other = await api.property();
      await setShare(api, pid, "50");
      expect(await shares(api, other)).toContainEqual([TAX, null]);
      await addNotice(api, other);
      expect(await amounts(api, other)).toEqual([109400]);
    });
  });

  it("changée ensuite, ne touche pas la dépense existante", async () => {
    await withProperty(async (api, pid) => {
      await addNotice(api, pid);
      await setShare(api, pid, "50");
      expect(await sync(api)).toMatchObject({ expenses: 0 });
      expect(await amounts(api, pid)).toEqual([109400]);
    });
  });

  it("se vide, et refuse une valeur ou un type sans dépense", async () => {
    await withProperty(async (api, pid) => {
      await setShare(api, pid, "50");
      expect((await setShare(api, pid, "")).status).toBe(204);
      expect(await shares(api, pid)).toContainEqual([TAX, null]);
      expect((await setShare(api, pid, "abc")).status).toBe(400);
      const other = await setShare(api, pid, "50", "Assemblées Générales");
      expect([other.status, other.body.error]).toEqual([409, "Ce type ne crée pas de dépense."]);
      expect((await setShare(api, "inconnu", "50")).status).toBe(404);
      expect((await api.put(`/api/properties/${pid}/type-shares/inconnu`, { share: "50" })).status).toBe(404);
    });
  });

  it("part avec son logement vide", async () => {
    await withProperty(async (api) => {
      const empty = await api.property();
      await setShare(api, empty, "50");
      expect((await api.del(`/api/properties/${empty}`)).status).toBe(204);
    });
  });
});
