// Le faux extranet orchestra joue le site ; on appelle directement le connecteur.
import { describe, expect, it } from "vitest";
import { FAKE_PASSWORD, FAKE_USER } from "../fixtures/externalSite";
import { ORCHESTRA_FUND_CALL, orchestraId, startFakeOrchestra, type FakeOrchestra } from "../fixtures/orchestraSite";
import { connectOrchestra } from "./orchestra";
import type { SiteSession } from "./types";

const connect = (url: string, password: string = FAKE_PASSWORD): Promise<SiteSession> =>
  connectOrchestra({ url, user: FAKE_USER, password });

async function withFakeSite(fn: (site: FakeOrchestra) => Promise<void>): Promise<void> {
  const site = await startFakeOrchestra();
  try {
    await fn(site);
    expect(site.unexpected).toEqual([]);
  } finally {
    await site.stop();
  }
}

describe("connecteur orchestra", () => {
  it("liste les documents, accents compris, et télécharge un PDF", async () => {
    await withFakeSite(async (site) => {
      const session = await connect(site.url);
      const found = await session.list();
      expect(found.map((d) => [d.title, d.date, d.folder, d.fundCall])).toEqual([
        [ORCHESTRA_FUND_CALL, "2026-01-01", "APPEL DE FONDS", true],
        ["APPELS DE FONDS - FRAIS DE TIMBRES", "2026", "FACTURES FOURNISSEURS", false],
        ["PORTE 18/07/2026", "2026-07-18", "FACTURES FOURNISSEURS", false],
        ["PV 22-05-2025", "2025-05-22", "ASSEMBLEES GENERALES", false],
      ]);
      expect((await session.download(found[0].id)).subarray(0, 5).toString()).toBe("%PDF-");
    });
  });

  it("signale des identifiants refusés (502) sans les afficher", async () => {
    await withFakeSite(async (site) => {
      const err = await connect(site.url, "mauvais").catch((e: Error) => e);
      expect(err).toMatchObject({ status: 502, message: expect.stringContaining("identifiants") });
      expect((err as Error).message).not.toContain("mauvais");
    });
  });

  it("envoie identifiant et mot de passe en latin-1, comme le ferait le navigateur", async () => {
    await withFakeSite(async (site) => {
      await connect(site.url, "é €&=").catch(() => {});
      expect(site.loginBodies[0]).toContain("password=%E9+%80%26%3D&");
    });
  });

  it("une redirection à la connexion n'est pas un refus des identifiants", async () => {
    await withFakeSite(async (site) => {
      site.redirectLogin();
      await expect(connect(site.url)).rejects.toMatchObject({ status: 502, message: expect.stringContaining("code 302") });
    });
  });

  it("session perdue : une erreur, jamais une liste vide", async () => {
    await withFakeSite(async (site) => {
      const session = await connect(site.url);
      site.loseSession();
      await expect(session.list()).rejects.toMatchObject({ status: 502 });
    });
  });

  it("refuse un identifiant invalide (400) et une réponse qui n'est pas un PDF (502)", async () => {
    await withFakeSite(async (site) => {
      const session = await connect(site.url);
      await expect(session.download("zz")).rejects.toMatchObject({ status: 400 });
      await expect(session.download(orchestraId("ABSENT.PDF"))).rejects.toMatchObject({ status: 502 });
    });
  });

  it("signale un site injoignable (502)", async () => {
    await expect(connect("http://localhost:1")).rejects.toMatchObject({ status: 502 });
  });
});
