// Documents d'un site `orchestra` : appels de fonds, années seules, classeurs.
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { addManual, assign, filesIn, firstProperty, listFor, sync, SYNDIC_B, withTwoSites } from "./fixtures/documents";
import { ORCHESTRA_FUND_CALL, type FakeOrchestra } from "./fixtures/orchestraSite";

const expenses = async (api: Api, pid: string): Promise<[string, string, string, number][]> =>
  (await api.entries(pid)).map((e: any) => [e.date, e.category, e.label, e.cents] as [string, string, string, number]).sort();
const documentNamed = async (api: Api, pid: string, name: string): Promise<any> =>
  (await listFor(api, pid)).documents.find((d: any) => d.name === name);
const call = (amount: string): string[] => [`Montant total de l'appel de fonds : ${amount}`];

async function withOrchestra(
  fn: (ctx: { api: Api; pid: string; localDir: string; orchestra: FakeOrchestra }) => Promise<void>,
  seed?: (dir: string) => void,
): Promise<void> {
  await withTwoSites(async ({ api, localDir, orchestra }) => {
    const pid = await firstProperty(api);
    await assign(api, pid, SYNDIC_B);
    await fn({ api, pid, localDir, orchestra });
  }, {}, seed);
}

describe("site orchestra", () => {
  it("une dépense par appel de fonds, au montant total ; aucune pour une facture du même nom", async () => {
    await withOrchestra(async ({ api, pid }) => {
      expect(await sync(api)).toMatchObject({ downloaded: 4, expenses: 1, errors: [] });
      expect(await expenses(api, pid)).toEqual([["2026-01-01", "Appel de fonds", ORCHESTRA_FUND_CALL, 12345]]);
      expect((await documentNamed(api, pid, "APPELS DE FONDS - FRAIS DE TIMBRES")).expense).toBeNull();
    });
  });

  it("deux appels de même date et de montants différents donnent deux dépenses", async () => {
    await withOrchestra(async ({ api, pid, orchestra }) => {
      orchestra.addDocument("APPEL DE FONDS", "2026", "A2.PDF", ORCHESTRA_FUND_CALL, call("50,00"));
      expect(await sync(api)).toMatchObject({ expenses: 2, errors: [] });
      expect((await expenses(api, pid)).map((e) => e[3]).sort((a, b) => a - b)).toEqual([5000, 12345]);
    });
  });

  it("un appel daté d'une année seule demande une saisie à la main", async () => {
    await withOrchestra(async ({ api, pid, orchestra }) => {
      orchestra.addDocument("APPEL DE FONDS", "2025", "A3.PDF", "Appel sans date", call("7,00"));
      expect((await sync(api)).errors).toEqual(["Appel sans date : Document sans date : ajoutez la dépense à la main."]);
      expect((await documentNamed(api, pid, "Appel sans date")).expense).toMatchObject({ status: "failed" });
    });
  });

  it("changer le type d'un appel avant son traitement n'empêche pas sa dépense", async () => {
    let dataDir = "";
    const sql = (statement: string): void => {
      const db = new DatabaseSync(path.join(dataDir, "immo.db"));
      db.exec(statement);
      db.close();
    };
    await withOrchestra(async ({ api, pid }) => {
      sql("CREATE TRIGGER panne BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT, 'disque plein'); END");
      await sync(api);
      const doc = await documentNamed(api, pid, ORCHESTRA_FUND_CALL);
      expect((await api.put(`/api/documents/${doc.id}`, { type: "Assemblées Générales" })).status).toBe(204);
      sql("DROP TRIGGER panne");
      expect(await sync(api)).toMatchObject({ expenses: 1, errors: [] });
    }, (dir) => { dataDir = dir; });
  });

  it("range les documents datés d'une année seule, et rapproche les classeurs sans accents", async () => {
    await withOrchestra(async ({ api, pid, localDir }) => {
      await sync(api);
      expect((await documentNamed(api, pid, "PV 22-05-2025")).type).toBe("Assemblées Générales");
      const bill = await documentNamed(api, pid, "APPELS DE FONDS - FRAIS DE TIMBRES");
      expect(bill).toMatchObject({ docDate: "2026", type: "FACTURES FOURNISSEURS", local: true });
      const file = (type: string): string => `Mon logement/2026/${type}/APPELS DE FONDS - FRAIS DE TIMBRES.pdf`;
      expect(filesIn(localDir)).toContain(file("FACTURES FOURNISSEURS"));
      expect((await api.put(`/api/documents/${bill.id}`, { type: "Assemblées Générales" })).status).toBe(204);
      expect(filesIn(localDir)).toContain(file("Assemblées Générales"));
      expect((await addManual(api, pid, { date: "2026" })).status).toBe(400);
    });
  });
});
