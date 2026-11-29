// Un syndic par logement : choix, synchronisation, changement.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { Api } from "./fixtures/api";
import {
  assign, filesIn, firstProperty, listFor, sync, SYNDIC_A, SYNDIC_B, syndicEnv, twoProperties, withSite, withTwoSites,
} from "./fixtures/documents";
import { FAKE_PASSWORD, startFakeExtranet } from "./fixtures/externalSite";
import { startTestServer } from "./testServer";

const documentsOf = async (api: Api, pid: string): Promise<[string, string | null][]> =>
  (await listFor(api, pid)).documents.map((d: any) => [d.name, d.syndicName] as [string, string | null]);
const put = (api: Api, pid: string, syndic: unknown) => api.put(`/api/properties/${pid}/syndic`, { syndic });

describe("choix du syndic d'un logement", () => {
  it("liste les noms, sans adresse ni identifiants", async () => {
    await withTwoSites(async ({ api, site, orchestra }) => {
      const body = (await api.get("/api/syndics")).body;
      expect(body).toEqual({ syndics: [{ name: SYNDIC_A }, { name: SYNDIC_B }], problems: [] });
      const text = JSON.stringify(body);
      for (const secret of [FAKE_PASSWORD, site.url, orchestra.url]) expect(text).not.toContain(secret);
    });
  });

  it("attribue, refuse un nom inconnu ou déjà pris, et libère", async () => {
    await withTwoSites(async ({ api }) => {
      expect((await put(api, "a", " syndic a ")).status).toBe(204);
      const properties = (await api.get("/api/properties")).body;
      expect(properties.map((p: any) => [p.id, p.syndic])).toEqual([["a", SYNDIC_A], ["b", null]]);
      expect((await put(api, "a", "Syndic Z")).status).toBe(400);
      expect((await put(api, "a", 3)).status).toBe(400);
      expect((await put(api, "inconnu", SYNDIC_B)).status).toBe(404);
      const taken = await put(api, "b", SYNDIC_A);
      expect(taken).toMatchObject({ status: 409, body: { error: "Ce syndic est déjà attribué au logement « A »." } });
      expect((await put(api, "a", SYNDIC_A)).status).toBe(204);
      expect((await put(api, "a", null)).status).toBe(204);
      expect((await put(api, "b", SYNDIC_A)).status).toBe(204);
    }, {}, twoProperties);
  });

  it("aucun syndic n'est pris d'office, même pour un logement unique", async () => {
    await withSite(async ({ api }) => {
      expect(await sync(api)).toMatchObject({ downloaded: 0, errors: [] });
      expect(await listFor(api, await firstProperty(api))).toMatchObject({ syndic: null, syndicMissing: false });
    }, { assigned: false });
  });

  it("deux logements, deux syndics : chacun reçoit ses documents", async () => {
    await withTwoSites(async ({ api }) => {
      await assign(api, "a", SYNDIC_A);
      await assign(api, "b", SYNDIC_B);
      expect(await sync(api)).toMatchObject({ downloaded: 7, errors: [] });
      expect((await documentsOf(api, "a")).map((d) => d[1])).toEqual([SYNDIC_A, SYNDIC_A, SYNDIC_A]);
      expect((await documentsOf(api, "b")).map((d) => d[1])).toEqual([SYNDIC_B, SYNDIC_B, SYNDIC_B, SYNDIC_B]);
      expect(await listFor(api, "b")).toMatchObject({ syndic: SYNDIC_B, syndicMissing: false, lastCheckError: null });
    }, {}, twoProperties);
  });

  it("changement puis retour : les anciens documents restent et ne sont pas retéléchargés", async () => {
    await withTwoSites(async ({ api, localDir }) => {
      const pid = await firstProperty(api);
      await assign(api, pid, SYNDIC_A);
      await sync(api);
      const first = filesIn(localDir);
      await assign(api, pid, SYNDIC_B);
      expect(await sync(api)).toMatchObject({ downloaded: 4, errors: [] });
      expect(filesIn(localDir)).toEqual(expect.arrayContaining(first));
      expect(await documentsOf(api, pid)).toHaveLength(7);
      expect((await api.get("/api/documents/status")).body.newCount).toBe(0);
      await assign(api, pid, SYNDIC_A);
      expect(await sync(api)).toMatchObject({ downloaded: 0, errors: [] });
    });
  });

  it("bloc renommé : rien n'est téléchargé, puis rien n'est retéléchargé après réattribution", async () => {
    let dataDir = "";
    await withSite(async ({ api, site, localDir, keyDir }) => {
      await sync(api);
      const renamed = await startTestServer(
        (dir) => fs.copyFileSync(path.join(dataDir, "immo.db"), path.join(dir, "immo.db")),
        { DOCUMENTS_DIR: localDir, SECOND_STORAGE_DIR: keyDir, ...syndicEnv(1, { name: "Syndic C", url: site.url }) },
      );
      try {
        const other = new Api(renamed.base);
        const pid = await firstProperty(other);
        expect(await listFor(other, pid)).toMatchObject({ syndic: SYNDIC_A, syndicMissing: true });
        site.addDocument(105, "Nouveau", "2027-01-05");
        expect(await sync(other)).toMatchObject({ downloaded: 0, errors: [] });
        await assign(other, pid, "Syndic C");
        expect(await sync(other)).toMatchObject({ downloaded: 1, errors: [] });
        expect((await documentsOf(other, pid)).map((d) => d[1])).toEqual(["Syndic C", "Syndic C", "Syndic C", "Syndic C"]);
      } finally {
        await renamed.stop();
      }
    }, { seed: (dir) => { dataDir = dir; } });
  });

  it("NAME réécrit avec une autre casse : le logement garde son syndic et reçoit ses documents", async () => {
    let dataDir = "";
    await withSite(async ({ api, site, localDir, keyDir }) => {
      await sync(api);
      const rewritten = await startTestServer(
        (dir) => fs.copyFileSync(path.join(dataDir, "immo.db"), path.join(dir, "immo.db")),
        { DOCUMENTS_DIR: localDir, SECOND_STORAGE_DIR: keyDir, ...syndicEnv(1, { name: "SYNDIC A", url: site.url }) },
      );
      try {
        site.addDocument(105, "Nouveau", "2027-01-05");
        expect(await sync(new Api(rewritten.base))).toMatchObject({ downloaded: 1, errors: [] });
      } finally {
        await rewritten.stop();
      }
    }, { seed: (dir) => { dataDir = dir; } });
  });

  it("autre compte du même site : son premier relevé n'a rien de « nouveau »", async () => {
    const shared = await startFakeExtranet();
    try {
      await withTwoSites(async ({ api }) => {
        const pid = await firstProperty(api);
        await assign(api, pid, SYNDIC_A);
        await sync(api);
        shared.addDocument(105, "Propre à l'autre compte", "2027-01-05");
        await assign(api, pid, SYNDIC_B);
        expect(await sync(api)).toMatchObject({ downloaded: 1, errors: [] });
        expect((await api.get("/api/documents/status")).body.newCount).toBe(0);
      }, { ...syndicEnv(1, { name: SYNDIC_A, url: shared.url }), ...syndicEnv(2, { name: SYNDIC_B, url: shared.url }) });
    } finally {
      await shared.stop();
    }
  });

  it("l'échec d'un syndic n'arrête pas les autres et n'apparaît que sur son logement", async () => {
    await withTwoSites(async ({ api }) => {
      await assign(api, "a", SYNDIC_A);
      await assign(api, "b", SYNDIC_B);
      const report = await sync(api);
      expect(report.downloaded).toBe(4);
      expect(report.errors).toEqual(["Syndic « Syndic A » : Le site externe ne répond pas."]);
      expect((await listFor(api, "a")).lastCheckError).toBe("Le site externe ne répond pas.");
      expect((await listFor(api, "b")).lastCheckError).toBeNull();
    }, syndicEnv(1, { name: SYNDIC_A, url: "http://localhost:1" }), twoProperties);
  });

  it("deux comptes d'un même site : chaque logement reçoit ses documents", async () => {
    const shared = await startFakeExtranet();
    try {
      await withTwoSites(async ({ api }) => {
        await assign(api, "a", SYNDIC_A);
        await assign(api, "b", SYNDIC_B);
        expect(await sync(api)).toMatchObject({ downloaded: 6, errors: [] });
        expect(await documentsOf(api, "a")).toHaveLength(3);
        expect((await documentsOf(api, "b")).map((d) => d[1])).toEqual([SYNDIC_B, SYNDIC_B, SYNDIC_B]);
      }, { ...syndicEnv(1, { name: SYNDIC_A, url: shared.url }), ...syndicEnv(2, { name: SYNDIC_B, url: shared.url }) },
      twoProperties);
    } finally {
      await shared.stop();
    }
  });

  it("supprimer un logement sans document libère son syndic", async () => {
    await withTwoSites(async ({ api }) => {
      await assign(api, "b", SYNDIC_A);
      expect((await api.del("/api/properties/b")).status).toBe(204);
      await assign(api, "a", SYNDIC_A);
    }, {}, twoProperties);
  });

  it("syndic retiré pendant le téléchargement : le reste n'est pas rangé, et le relevé n'est pas tenu pour fait", async () => {
    let dataDir = "";
    await withSite(async ({ api, site }) => {
      const pid = await firstProperty(api);
      const held = site.hold(101);
      const running = sync(api);
      await held.requested;
      await assign(api, pid, null);
      held.release();
      await running;
      expect((await documentsOf(api, pid)).map((d) => d[0])).not.toContain("APPELS DE FONDS 4EME TRIMESTRE");
      const db = new DatabaseSync(path.join(dataDir, "immo.db"), { readOnly: true });
      const checked = db.prepare("SELECT key FROM external_state WHERE key LIKE 'syndic_checked|%'").all();
      db.close();
      expect(checked).toEqual([]);
    }, { seed: (dir) => { dataDir = dir; } });
  });
});
