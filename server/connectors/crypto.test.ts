// Le faux extranet joue le site du syndic ; on appelle directement le connecteur.
import { describe, expect, it } from "vitest";
import { FAKE_PASSWORD, FAKE_USER, startFakeExtranet, type FakeExtranet } from "../fixtures/externalSite";
import { connectCrypto } from "./crypto";
import type { SiteDocument, SiteSession } from "./types";

const connect = (url: string, password: string = FAKE_PASSWORD): Promise<SiteSession> =>
  connectCrypto({ url, user: FAKE_USER, password });
const list = async (url: string): Promise<SiteDocument[]> => (await connect(url)).list();

async function withFakeSite(
  fn: (site: FakeExtranet) => Promise<void>, options: Parameters<typeof startFakeExtranet>[0] = {},
): Promise<void> {
  const site = await startFakeExtranet(options);
  try {
    await fn(site);
  } finally {
    await site.stop();
  }
}

describe("connecteur crypto", () => {
  it("liste les PDF de tous les classeurs, du plus récent au plus ancien", async () => {
    await withFakeSite(async (site) => {
      expect(await list(site.url)).toEqual([
        { id: "101", title: "APPELS DE FONDS 4EME TRIMESTRE", date: "2026-09-21", folder: "Appels", fundCall: true },
        { id: "102", title: "APPELS DE FONDS 3EME TRIMESTRE", date: "2026-07-08", folder: "Appels", fundCall: true },
        { id: "103", title: "Règlement", date: "2025-01-02", folder: "Divers", fundCall: false },
      ]);
    });
  });

  it("garde un document sans date, avec une date vide", async () => {
    await withFakeSite(async (site) => {
      site.addDocument(106, "SANS DATE", null);
      expect((await list(site.url)).find((d) => d.id === "106")).toMatchObject({ date: "" });
    });
  });

  it("télécharge un PDF ; refuse un identifiant invalide (400) et un document absent (502)", async () => {
    await withFakeSite(async (site) => {
      const session = await connect(site.url);
      expect((await session.download("101")).subarray(0, 5).toString()).toBe("%PDF-");
      await expect(session.download("abc")).rejects.toMatchObject({ status: 400 });
      await expect(session.download("999")).rejects.toMatchObject({ status: 502 });
    });
  });

  it("signale des identifiants refusés (502) sans les afficher", async () => {
    await withFakeSite(async (site) => {
      const err = await connect(site.url, "mauvais").catch((e: Error) => e);
      expect(err).toMatchObject({ status: 502, message: expect.stringContaining("identifiants") });
      expect((err as Error).message).not.toContain("mauvais");
    });
  });

  it("signale un site injoignable (502)", async () => {
    await expect(connect("http://localhost:1")).rejects.toMatchObject({ status: 502 });
  });

  it("accepte une authentification qui répond par une redirection (le cookie est conservé)", async () => {
    await withFakeSite(async (site) => {
      expect(await list(site.url)).toHaveLength(3);
    }, { redirectLogin: true });
  });

  it("lit toutes les pages d'un classeur (plus de 100 documents)", async () => {
    await withFakeSite(async (site) => {
      for (let i = 0; i < 150; i++) site.addDocument(1000 + i, `Document ${i}`, "2020-01-01");
      expect(await list(site.url)).toHaveLength(3 + 150);
    });
  });

  it("lit tout un classeur même si le site plafonne la taille de page", async () => {
    await withFakeSite(async (site) => {
      for (let i = 0; i < 120; i++) site.addDocument(2000 + i, `Document ${i}`, "2020-01-01");
      const found = await list(site.url);
      expect(found).toHaveLength(3 + 120);
      expect(new Set(found.map((d) => d.id)).size).toBe(found.length);
    }, { maxPageSize: 50 });
  });
});
