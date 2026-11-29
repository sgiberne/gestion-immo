// Le faux extranet joue le site du syndic ; on appelle directement les fonctions d'accès.
import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadExternalDocument, listExternalDocuments } from "./externalSite";
import { FAKE_PASSWORD, FAKE_USER, startFakeExtranet, type FakeExtranet } from "./fixtures/externalSite";

afterEach(() => { vi.unstubAllEnvs(); });

function configure(url: string, password: string = FAKE_PASSWORD): void {
  vi.stubEnv("SYNDIC_SITE_URL", url);
  vi.stubEnv("SYNDIC_SITE_USER", FAKE_USER);
  vi.stubEnv("SYNDIC_SITE_PASSWORD", password);
}

async function withFakeSite(
  fn: (site: FakeExtranet) => Promise<void>, options: Parameters<typeof startFakeExtranet>[0] = {},
): Promise<void> {
  const site = await startFakeExtranet(options);
  try {
    configure(site.url);
    await fn(site);
  } finally {
    await site.stop();
  }
}

describe("site du syndic", () => {
  it("liste les PDF de tous les classeurs, du plus récent au plus ancien", async () => {
    await withFakeSite(async () => {
      expect(await listExternalDocuments()).toEqual([
        { id: "101", title: "APPELS DE FONDS 4EME TRIMESTRE", date: "2026-09-21", folder: "Appels" },
        { id: "102", title: "APPELS DE FONDS 3EME TRIMESTRE", date: "2026-07-08", folder: "Appels" },
        { id: "103", title: "Règlement", date: "2025-01-02", folder: "Divers" },
      ]);
    });
  });

  it("garde un document sans date, avec une date vide", async () => {
    await withFakeSite(async (site) => {
      site.addDocument(106, "SANS DATE", null);
      expect((await listExternalDocuments()).find((d) => d.id === "106")).toMatchObject({ date: "" });
    });
  });

  it("télécharge un PDF ; refuse un identifiant invalide (400) et un document absent (502)", async () => {
    await withFakeSite(async () => {
      expect((await downloadExternalDocument("101")).subarray(0, 5).toString()).toBe("%PDF-");
      await expect(downloadExternalDocument("abc")).rejects.toMatchObject({ status: 400 });
      await expect(downloadExternalDocument("999")).rejects.toMatchObject({ status: 502 });
    });
  });

  it("explique comment configurer le site quand .env est incomplet (503)", async () => {
    configure("");
    await expect(listExternalDocuments()).rejects.toMatchObject({ status: 503, message: expect.stringContaining(".env") });
  });

  it("signale des identifiants refusés (502) sans les afficher", async () => {
    await withFakeSite(async (site) => {
      configure(site.url, "mauvais");
      const err = await listExternalDocuments().catch((e: Error) => e);
      expect(err).toMatchObject({ status: 502, message: expect.stringContaining("identifiants") });
      expect((err as Error).message).not.toContain("mauvais");
    });
  });

  it("signale un site injoignable (502)", async () => {
    configure("http://localhost:1");
    await expect(listExternalDocuments()).rejects.toMatchObject({ status: 502 });
  });

  it("accepte une authentification qui répond par une redirection (le cookie est conservé)", async () => {
    await withFakeSite(async () => {
      expect(await listExternalDocuments()).toHaveLength(3);
    }, { redirectLogin: true });
  });

  it("lit toutes les pages d'un classeur (plus de 100 documents)", async () => {
    await withFakeSite(async (site) => {
      for (let i = 0; i < 150; i++) site.addDocument(1000 + i, `Document ${i}`, "2020-01-01");
      expect(await listExternalDocuments()).toHaveLength(3 + 150);
    });
  });

  it("lit tout un classeur même si le site plafonne la taille de page", async () => {
    await withFakeSite(async (site) => {
      for (let i = 0; i < 120; i++) site.addDocument(2000 + i, `Document ${i}`, "2020-01-01");
      const list = await listExternalDocuments();
      expect(list).toHaveLength(3 + 120);
      expect(new Set(list.map((d) => d.id)).size).toBe(list.length);
    }, { maxPageSize: 50 });
  });
});
