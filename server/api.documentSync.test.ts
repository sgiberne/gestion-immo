import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  addManual, assign, filesIn, firstProperty, listFor, sync, SYNDIC_A, syndicEnv, twoProperties, withSite, withStorages,
} from "./fixtures/documents";

const marker = (keyDir: string): string => path.join(keyDir, ".gestion-immo-cle");
const R101 = "Mon logement/2026/Appels/APPELS DE FONDS 4EME TRIMESTRE.pdf";
const ALL = [
  "Mon logement/2025/Divers/Règlement.pdf",
  "Mon logement/2026/Appels/APPELS DE FONDS 3EME TRIMESTRE.pdf",
  R101,
];
const titles = (list: any): string[] => list.documents.map((d: any) => d.name);
const newCount = async (api: { get(url: string): Promise<{ body: any }> }): Promise<number> =>
  (await api.get("/api/documents/status")).body.newCount;

describe("synchronisation avec le syndic et la clé", () => {
  it("télécharge les PDF du site aux deux endroits, sans doublon à la relance", async () => {
    await withSite(async ({ api, localDir, keyDir }) => {
      expect((await sync(api)).errors).toEqual([]);
      const pid = await firstProperty(api);
      const list = await listFor(api, pid);
      expect(list).toMatchObject({ syndic: SYNDIC_A, syndicMissing: false, lastCheckError: null });
      expect(list.documents.map((d: any) => [d.name, d.type, d.source, d.docDate, d.local, d.backup])).toEqual([
        ["APPELS DE FONDS 4EME TRIMESTRE", "Appels", "syndic", "2026-09-21", true, true],
        ["APPELS DE FONDS 3EME TRIMESTRE", "Appels", "syndic", "2026-07-08", true, true],
        ["Règlement", "Divers", "syndic", "2025-01-02", true, true],
      ]);
      expect(filesIn(localDir)).toEqual(ALL);
      expect(filesIn(path.join(keyDir, "documents"))).toEqual(ALL);
      expect(await sync(api)).toMatchObject({ downloaded: 0, restored: 0, copied: 0, errors: [] });
    });
  });

  it("deux synchronisations simultanées ne créent pas de doublon", async () => {
    await withSite(async ({ api }) => {
      await Promise.all([sync(api), sync(api), sync(api)]);
      expect((await listFor(api, await firstProperty(api))).documents).toHaveLength(3);
    });
  });

  it("clé débranchée : rien n'y est écrit ; rebranchée : les retards sont copiés", async () => {
    await withSite(async ({ api, keyDir }) => {
      await sync(api);
      fs.rmSync(marker(keyDir));
      fs.rmSync(path.join(keyDir, "documents"), { recursive: true });
      fs.rmSync(path.join(keyDir, "base"), { recursive: true });
      expect(await sync(api)).toMatchObject({ copied: 0, errors: [] });
      expect(filesIn(keyDir)).toEqual([]);
      const pid = await firstProperty(api);
      expect((await listFor(api, pid)).documents.map((d: any) => d.backup)).toEqual([false, false, false]);
      fs.writeFileSync(marker(keyDir), "");
      expect(await sync(api)).toMatchObject({ copied: 3 });
      expect(filesIn(path.join(keyDir, "base"))).toHaveLength(1);
    });
  });

  it("restaure un fichier local effacé, sans le retélécharger, et efface les temporaires", async () => {
    await withSite(async ({ api, localDir }) => {
      await sync(api);
      fs.rmSync(path.join(localDir, R101));
      fs.writeFileSync(path.join(localDir, "Mon logement", ".tmp-0123abcd"), "reste");
      expect(await sync(api)).toMatchObject({ restored: 1, downloaded: 0, errors: [] });
      expect(filesIn(localDir)).toEqual(ALL);
    });
  });

  it("retélécharge un document absent des deux stockages, même si sa taille a changé sur le site", async () => {
    await withSite(async ({ api, site, localDir, keyDir }) => {
      await sync(api);
      fs.rmSync(path.join(localDir, R101));
      fs.rmSync(path.join(keyDir, "documents", R101));
      site.setLines(101, ["APPELS DE FONDS 4EME TRIMESTRE", "version corrigée, plus longue", "MONTANT A REGLER : 485,40 EUR"]);
      expect(await sync(api)).toMatchObject({ downloaded: 1, copied: 1 });
      const list = await listFor(api, await firstProperty(api));
      expect(list.documents).toHaveLength(3);
      expect(list.documents[0]).toMatchObject({ local: true, backup: true });
    });
  });

  it("ne remplace jamais un autre fichier trouvé sur la clé : il est mis de côté", async () => {
    await withSite(async ({ api, keyDir }) => {
      await sync(api);
      const file = path.join(keyDir, "documents", R101);
      fs.writeFileSync(file, "un autre document");
      expect(await sync(api)).toMatchObject({ copied: 1, errors: [] });
      const folder = path.dirname(file);
      const aside = fs.readdirSync(folder).filter((f) => f.includes("(ancien "));
      expect(aside).toHaveLength(1);
      expect(aside[0]).toMatch(/^APPELS DE FONDS 4EME TRIMESTRE \(ancien [0-9a-f]{8}\)\.pdf$/);
      expect(fs.readFileSync(path.join(folder, aside[0]), "utf8")).toBe("un autre document");
      expect(fs.readFileSync(file).subarray(0, 5).toString()).toBe("%PDF-");
    });
  });

  it("témoin d'une autre base : rien n'est lu ni écrit sur la clé", async () => {
    await withSite(async ({ api, localDir, keyDir }) => {
      await sync(api);
      fs.writeFileSync(marker(keyDir), "autre");
      fs.rmSync(path.join(localDir, R101));
      const before = filesIn(keyDir);
      expect(await sync(api)).toMatchObject({ restored: 0, copied: 0, downloaded: 1 });
      expect(filesIn(keyDir)).toEqual(before);
    });
  });

  it("clé qui refuse l'écriture : erreurs dans le rapport, le serveur répond toujours", async () => {
    await withSite(async ({ api, keyDir }) => {
      await sync(api);
      const documents = path.join(keyDir, "documents");
      fs.rmSync(path.join(documents, "Mon logement"), { recursive: true });
      fs.chmodSync(documents, 0o555);
      try {
        const report = await sync(api);
        expect(report.copied).toBe(0);
        expect(report.errors).toHaveLength(3);
        const list = await listFor(api, await firstProperty(api));
        expect(list.documents.map((d: any) => d.backup)).toEqual([false, false, false]);
      } finally {
        fs.chmodSync(documents, 0o755);
      }
    });
  });

  it("garde le syndic du logement après l'ajout d'un second logement", async () => {
    await withSite(async ({ api, site }) => {
      await sync(api);
      const first = await firstProperty(api);
      const other = await api.property("Zzz");
      site.addDocument(105, "Nouveau", "2027-01-05");
      expect(await sync(api)).toMatchObject({ downloaded: 1 });
      expect(titles(await listFor(api, first))).toContain("Nouveau");
      expect(await listFor(api, other)).toMatchObject({ documents: [], syndic: null });
    });
  });

  it("sans syndic choisi, ne télécharge rien ; puis télécharge après le choix", async () => {
    await withSite(async ({ api }) => {
      expect(await sync(api)).toMatchObject({ downloaded: 0, errors: [] });
      expect((await listFor(api, "b")).syndic).toBeNull();
      await assign(api, "b", SYNDIC_A);
      expect(await sync(api)).toMatchObject({ downloaded: 3 });
      expect((await listFor(api, "b")).documents).toHaveLength(3);
    }, { seed: twoProperties, assigned: false });
  });

  it("site injoignable : signalé, et les copies sur la clé ont quand même lieu", async () => {
    await withStorages(async ({ api, keyDir }) => {
      const pid = await firstProperty(api);
      await assign(api, pid, SYNDIC_A);
      await sync(api);
      fs.rmSync(marker(keyDir));
      await addManual(api, pid);
      fs.writeFileSync(marker(keyDir), "");
      const report = await sync(api);
      expect(report.copied).toBe(1);
      expect(report.errors).toEqual(["Syndic « Syndic A » : Le site externe ne répond pas."]);
      expect((await listFor(api, pid)).lastCheckError).toBe("Le site externe ne répond pas.");
    }, syndicEnv(1, { name: SYNDIC_A, url: "http://localhost:1" }));
  });

  it("signale les nouveaux documents : aucun au premier relevé, puis jusqu'à « vus »", async () => {
    await withSite(async ({ api, site }) => {
      await sync(api);
      expect(await newCount(api)).toBe(0);
      site.addDocument(105, "Nouveau", "2027-01-05");
      await sync(api);
      expect(await newCount(api)).toBe(1);
      expect((await api.post("/api/documents/seen")).status).toBe(204);
      expect(await newCount(api)).toBe(0);
      const status = (await api.get("/api/documents/status")).body;
      expect(status.database).toMatchObject({ ok: true, reason: null });
    });
  });

  it("un document toujours en échec ne bloque pas la pastille", async () => {
    await withSite(async ({ api, site }) => {
      expect((await sync(api)).errors).toEqual(["Cassé : Le site externe n'a pas renvoyé un PDF."]);
      site.addDocument(106, "Nouveau", "2027-01-05");
      await sync(api);
      expect(await newCount(api)).toBe(1);
    }, { prepare: (site) => site.addDocument(105, "Cassé", "2026-01-01", null) });
  });

  it("un dossier illisible à la racine de la clé n'arrête pas la synchronisation", async () => {
    await withSite(async ({ api, keyDir }) => {
      const reserved = path.join(keyDir, "lost+found");
      fs.mkdirSync(reserved, { mode: 0o000 });
      try {
        expect((await sync(api)).errors).toEqual([]);
        expect(filesIn(path.join(keyDir, "documents"))).toEqual(ALL);
      } finally {
        fs.chmodSync(reserved, 0o755);
      }
    });
  });

  it("un document du premier relevé téléchargé plus tard n'est pas « nouveau »", async () => {
    await withSite(async ({ api, site }) => {
      await sync(api);
      site.setLines(105, ["enfin disponible"]);
      expect((await sync(api)).errors).toEqual([]);
      expect(titles(await listFor(api, await firstProperty(api)))).toContain("Cassé");
      expect(await newCount(api)).toBe(0);
    }, { prepare: (site) => site.addDocument(105, "Cassé", "2026-01-01", null) });
  });

  it("après un échec, le site sera relevé à nouveau le jour même, et la page le signale", async () => {
    let dataDir = "";
    const checked = (): unknown => {
      const db = new DatabaseSync(path.join(dataDir, "immo.db"), { readOnly: true });
      const found = db.prepare("SELECT value FROM external_state WHERE key LIKE 'syndic_checked|%'").get();
      db.close();
      return found;
    };
    await withSite(async ({ api, site }) => {
      await sync(api);
      expect(checked()).toBeDefined();
      site.addDocument(105, "Cassé", "2026-01-01", null);
      await sync(api);
      expect(checked()).toBeUndefined();
      const list = await listFor(api, await firstProperty(api));
      expect(list.lastCheckError).toBe("1 document(s) non téléchargé(s), dont « Cassé » : Le site externe n'a pas renvoyé un PDF.");
    }, { seed: (dir) => { dataDir = dir; } });
  });

  it("retient à la réception quels documents sont des appels de fonds", async () => {
    let dataDir = "";
    await withSite(async ({ api }) => {
      await sync(api);
      const db = new DatabaseSync(path.join(dataDir, "immo.db"), { readOnly: true });
      const found = db.prepare("SELECT external_id AS id, fund_call AS call FROM documents ORDER BY external_id").all();
      db.close();
      expect(found).toEqual([{ id: "101", call: 1 }, { id: "102", call: 1 }, { id: "103", call: 0 }]);
    }, { seed: (dir) => { dataDir = dir; } });
  });

  it("supprimer un logement efface le souvenir de son premier relevé", async () => {
    let dataDir = "";
    const seed = (dir: string): void => {
      dataDir = dir;
      twoProperties(dir);
      const db = new DatabaseSync(path.join(dir, "immo.db"));
      db.exec(`CREATE TABLE syndic_first_listing (property_id TEXT NOT NULL, origin TEXT NOT NULL,
        external_id TEXT NOT NULL, PRIMARY KEY (property_id, origin, external_id));
        INSERT INTO syndic_first_listing VALUES ('a', 'o', '1'), ('b', 'o', '1');
        CREATE TABLE external_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT INTO external_state VALUES ('syndic_listed|a|o|n', 'x'), ('syndic_listed|b|o|n', 'x'), ('syndic_checked|b|o', 'x')`);
      db.close();
    };
    await withStorages(async ({ api }) => {
      expect((await api.del("/api/properties/b")).status).toBe(204);
      const db = new DatabaseSync(path.join(dataDir, "immo.db"), { readOnly: true });
      const left = db.prepare("SELECT property_id AS id FROM syndic_first_listing").all();
      const state = db.prepare("SELECT key FROM external_state WHERE key LIKE 'syndic_%|%'").all();
      db.close();
      expect(left).toEqual([{ id: "a" }]);
      expect(state).toEqual([{ key: "syndic_listed|a|o|n" }]);
    }, {}, seed);
  });

  it("un document rangé dans deux classeurs n'est téléchargé qu'une fois", async () => {
    await withSite(async ({ api }) => {
      expect(await sync(api)).toMatchObject({ downloaded: 3, errors: [] });
      expect((await listFor(api, "a")).documents).toHaveLength(3);
    }, { seed: twoProperties, prepare: (site) => site.addDocument(101, "APPELS DE FONDS 4EME TRIMESTRE", "2026-09-21", undefined, 12) });
  });

  it("refuse de supprimer un document du syndic (409)", async () => {
    await withSite(async ({ api }) => {
      await sync(api);
      const [doc] = (await listFor(api, await firstProperty(api))).documents;
      const r = await api.del(`/api/documents/${doc.id}`);
      expect(r.status).toBe(409);
      expect(r.body.error).toBe("Un document du syndic ne peut pas être supprimé.");
    });
  });
});
