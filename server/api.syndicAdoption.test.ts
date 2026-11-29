// Mise à jour d'une installation à compte unique : ses documents et son logement passent au premier bloc `crypto`.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { Api } from "./fixtures/api";
import { seedDocuments, type SeedDocument } from "./fixtures/data";
import { assign, listFor, sync, SYNDIC_A, SYNDIC_B, syndicEnv } from "./fixtures/documents";
import { FAKE_DOCUMENTS, startFakeExtranet, type FakeExtranet } from "./fixtures/externalSite";
import { startTestServer } from "./testServer";

/** Les trois PDF du faux site, tels qu'une installation d'avant les syndics par logement les a reçus. */
const RECEIVED: SeedDocument[] = FAKE_DOCUMENTS.filter((d) => d.mime_type === "application/pdf").map((d) => ({
  id: `d${d.id}`, name: d.title, type: d.folder === 11 ? "Appels" : "Divers", source: "syndic",
  date: d.date_commit.slice(0, 10), externalId: String(d.id),
}));

/** `property` : le logement où se trouvent les documents (« a » est celui du compte). */
function oldInstall(property = "a") {
  return (dir: string): void => {
    seedDocuments(RECEIVED)(dir);
    const db = new DatabaseSync(path.join(dir, "immo.db"));
    db.exec(`
      INSERT INTO properties VALUES ('b', 'B');
      UPDATE documents SET property_id = '${property}', expense_status = CASE WHEN name LIKE 'APPELS%' THEN 'created' END;
      CREATE TABLE external_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO external_state VALUES ('syndic_property', 'a'), ('syndic_listed', '2026-01-01');
      -- annoncé au premier relevé, pas encore téléchargé
      CREATE TABLE external_documents (id TEXT PRIMARY KEY, title TEXT NOT NULL, doc_date TEXT NOT NULL,
        folder TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
      INSERT INTO external_documents VALUES ('105', 't', '', 'Appels', 1);
    `);
    db.close();
    for (const d of RECEIVED) {
      const file = path.join(dir, "documents", "A", d.date.slice(0, 4), d.type, `${d.name}.pdf`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "pdf");
    }
  };
}

interface Server { api: Api; dir: string; stop(): Promise<void> }

async function start(seed: (dir: string) => void, env: Record<string, string>): Promise<Server> {
  const server = await startTestServer(seed, env);
  return { api: new Api(server.base), dir: server.dir, stop: () => server.stop() };
}

/** Redémarre sur une copie des données, avec un autre .env. */
async function restart(previous: Server, env: Record<string, string>): Promise<Server> {
  await sync(previous.api); // plus aucune synchronisation n'écrit pendant la copie
  const next = await start((dir) => fs.cpSync(previous.dir, dir, { recursive: true }), env);
  await previous.stop();
  return next;
}

async function withSite(fn: (site: FakeExtranet) => Promise<void>): Promise<void> {
  const site = await startFakeExtranet();
  try {
    await fn(site);
  } finally {
    await site.stop();
  }
}

const syndicsByProperty = async (api: Api): Promise<[string, string | null][]> =>
  (await api.get("/api/properties")).body.map((p: any) => [p.id, p.syndic] as [string, string | null]);

describe("reprise du compte et des documents existants", () => {
  it("le logement reçoit le syndic ; ni retéléchargement, ni dépense, ni « nouveau » à tort", async () => {
    await withSite(async (site) => {
      const server = await start(oldInstall(), syndicEnv(1, { name: SYNDIC_A, url: site.url }));
      try {
        const { api } = server;
        expect(await sync(api)).toMatchObject({ downloaded: 0, expenses: 0, errors: [] });
        expect(await syndicsByProperty(api)).toEqual([["a", SYNDIC_A], ["b", null]]);
        expect((await listFor(api, "a")).documents.map((d: any) => d.syndicName)).toEqual([SYNDIC_A, SYNDIC_A, SYNDIC_A]);
        expect(await sync(api)).toMatchObject({ downloaded: 0, expenses: 0, errors: [] });
        expect((await api.get("/api/documents/status")).body.newCount).toBe(0);
        site.addDocument(105, "Du premier relevé", "2027-01-05");
        site.addDocument(106, "Vraiment nouveau", "2027-01-06");
        expect(await sync(api)).toMatchObject({ downloaded: 2 });
        expect((await api.get("/api/documents/status")).body.newCount).toBe(1);
      } finally {
        await server.stop();
      }
    });
  });

  it("n'a lieu qu'une fois : un syndic retiré n'est pas réattribué au redémarrage", async () => {
    await withSite(async (site) => {
      const env = syndicEnv(1, { name: SYNDIC_A, url: site.url });
      let server = await start(oldInstall(), env);
      try {
        await sync(server.api);
        await assign(server.api, "a", null);
        server = await restart(server, env);
        expect(await syndicsByProperty(server.api)).toEqual([["a", null], ["b", null]]);
      } finally {
        await server.stop();
      }
    });
  });

  it("sans bloc crypto, attend ; elle a lieu au démarrage suivant", async () => {
    await withSite(async (site) => {
      let server = await start(oldInstall(), syndicEnv(1, { name: SYNDIC_B, url: site.url, type: "orchestra" }));
      try {
        await sync(server.api);
        expect(await syndicsByProperty(server.api)).toEqual([["a", null], ["b", null]]);
        expect((await listFor(server.api, "a")).documents.map((d: any) => d.syndicName)).toEqual([null, null, null]);
        server = await restart(server, syndicEnv(2, { name: SYNDIC_A, url: site.url }));
        expect(await sync(server.api)).toMatchObject({ downloaded: 0, expenses: 0 });
        expect(await syndicsByProperty(server.api)).toEqual([["a", SYNDIC_A], ["b", null]]);
      } finally {
        await server.stop();
      }
    });
  });

  it("de deux blocs crypto, prend celui de plus petit numéro", async () => {
    await withSite(async (site) => {
      const server = await start(oldInstall(), {
        ...syndicEnv(5, { name: SYNDIC_B, url: "http://localhost:1" }),
        ...syndicEnv(3, { name: SYNDIC_A, url: site.url }),
      });
      try {
        await sync(server.api);
        expect(await syndicsByProperty(server.api)).toEqual([["a", SYNDIC_A], ["b", null]]);
      } finally {
        await server.stop();
      }
    });
  });

  it("adresse mal écrite : rien n'est repris ; corrigée, la reprise a lieu sans doublon", async () => {
    await withSite(async (site) => {
      let server = await start(oldInstall(), syndicEnv(1, { name: SYNDIC_A, url: "http://localhost:1" }));
      try {
        const report = await sync(server.api);
        expect(report.errors).toContain("Reprise des documents, syndic « Syndic A » : Le site externe ne répond pas.");
        expect(await syndicsByProperty(server.api)).toEqual([["a", null], ["b", null]]);
        server = await restart(server, syndicEnv(1, { name: SYNDIC_A, url: site.url }));
        expect(await sync(server.api)).toMatchObject({ downloaded: 0, expenses: 0, errors: [] });
        expect((await listFor(server.api, "a")).documents).toHaveLength(3);
      } finally {
        await server.stop();
      }
    });
  });

  it("écarte un compte qui ne propose pas les documents déjà reçus", async () => {
    const other = await startFakeExtranet({ empty: true });
    other.addDocument(900, "D'un autre compte", "2027-01-05");
    try {
      await withSite(async (site) => {
        const server = await start(oldInstall(), {
          ...syndicEnv(1, { name: SYNDIC_B, url: other.url }), ...syndicEnv(2, { name: SYNDIC_A, url: site.url }),
        });
        try {
          expect(await sync(server.api)).toMatchObject({ downloaded: 0, errors: [] });
          expect(await syndicsByProperty(server.api)).toEqual([["a", SYNDIC_A], ["b", null]]);
        } finally {
          await server.stop();
        }
      });
    } finally {
      await other.stop();
    }
  });

  it("reprise en attente : les documents déjà reçus ne sont pas retéléchargés", async () => {
    // quatre documents que le site ne propose plus : trop peu des autres pour confirmer la reprise
    const gone: SeedDocument[] = [801, 802, 803, 804].map((id) => ({
      id: `g${id}`, name: `Retiré ${id}`, type: "Divers", source: "syndic", date: "2020-01-01", externalId: String(id),
    }));
    await withSite(async (site) => {
      const server = await start((dir) => {
        oldInstall()(dir);
        const db = new DatabaseSync(path.join(dir, "immo.db"));
        const add = db.prepare(`INSERT INTO documents (id, property_id, name, type, source, doc_date, added_date, rel_path, size,
          external_id) VALUES (?, 'a', ?, ?, 'syndic', ?, '2026-01-01', ?, 3, ?)`);
        for (const d of gone) add.run(d.id, d.name, d.type, d.date, `A/2020/Divers/${d.name}.pdf`, d.externalId!);
        db.close();
      }, syndicEnv(1, { name: SYNDIC_A, url: site.url }));
      try {
        await assign(server.api, "a", SYNDIC_A);
        const report = await sync(server.api);
        expect(report.downloaded).toBe(0);
        expect(report.errors).toContain("Reprise des documents : aucun syndic « crypto » du .env ne propose ceux déjà reçus.");
        expect((await listFor(server.api, "a")).documents).toHaveLength(7);
      } finally {
        await server.stop();
      }
    });
  });

  it("syndic déjà donné à un autre logement avant la reprise : elle le signale", async () => {
    await withSite(async (site) => {
      let server = await start(oldInstall(), syndicEnv(1, { name: SYNDIC_A, url: "http://localhost:1" }));
      try {
        await assign(server.api, "b", SYNDIC_A);
        server = await restart(server, syndicEnv(1, { name: SYNDIC_A, url: site.url }));
        await sync(server.api);
        expect(await syndicsByProperty(server.api)).toEqual([["a", null], ["b", SYNDIC_A]]);
        expect((await listFor(server.api, "a")).documents.map((d: any) => d.syndicName)).toEqual([SYNDIC_A, SYNDIC_A, SYNDIC_A]);
      } finally {
        await server.stop();
      }
    });
  });

  it("sans document déjà reçu, rien ne permet de reconnaître le compte : aucun syndic n'est attribué", async () => {
    await withSite(async (site) => {
      const server = await start((dir) => {
        oldInstall()(dir);
        const db = new DatabaseSync(path.join(dir, "immo.db"));
        db.exec("DELETE FROM documents");
        db.close();
      }, syndicEnv(1, { name: SYNDIC_A, url: site.url }));
      try {
        expect(await sync(server.api)).toMatchObject({ downloaded: 0, errors: [] });
        expect(await syndicsByProperty(server.api)).toEqual([["a", null], ["b", null]]);
        await assign(server.api, "b", SYNDIC_A);
        expect(await sync(server.api)).toMatchObject({ downloaded: 3, errors: [] });
      } finally {
        await server.stop();
      }
    });
  });

  it("l'exception des documents restés ailleurs ne vaut que pour le logement du compte", async () => {
    await withSite(async (site) => {
      const server = await start(oldInstall("b"), {
        ...syndicEnv(1, { name: SYNDIC_A, url: site.url }), ...syndicEnv(2, { name: SYNDIC_B, url: site.url }),
      });
      try {
        await sync(server.api);
        const third = await server.api.property("C");
        await assign(server.api, third, SYNDIC_B);
        expect(await sync(server.api)).toMatchObject({ downloaded: 3, errors: [] });
        expect((await listFor(server.api, third)).documents).toHaveLength(3);
        expect((await listFor(server.api, "a")).documents).toEqual([]);
      } finally {
        await server.stop();
      }
    });
  });

  it("un second compte du même site reçoit ses documents, même communs avec ceux repris", async () => {
    await withSite(async (site) => {
      const server = await start(oldInstall(), {
        ...syndicEnv(1, { name: SYNDIC_A, url: site.url }), ...syndicEnv(2, { name: SYNDIC_B, url: site.url }),
      });
      try {
        await sync(server.api);
        await assign(server.api, "b", SYNDIC_B);
        expect(await sync(server.api)).toMatchObject({ downloaded: 3, errors: [] });
      } finally {
        await server.stop();
      }
    });
  });

  it("des documents restés dans un autre logement ne sont pas retéléchargés dans celui du compte", async () => {
    await withSite(async (site) => {
      const server = await start(oldInstall("b"), syndicEnv(1, { name: SYNDIC_A, url: site.url }));
      try {
        expect(await sync(server.api)).toMatchObject({ downloaded: 0, errors: [] });
        expect((await listFor(server.api, "a")).documents).toEqual([]);
        expect((await listFor(server.api, "b")).documents).toHaveLength(3);
      } finally {
        await server.stop();
      }
    });
  });
});
