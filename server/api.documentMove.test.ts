import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Api } from "./fixtures/api";
import { addManual, filesIn, firstProperty, listFor, PDF, sync, withSite, withStorages, type Storages } from "./fixtures/documents";

const OLD = "Mon logement/2025/Assemblées Générales/PV.pdf";
const MOVED = "Mon logement/2025/AG/PV.pdf";
const idOf = async (api: Api, name: string): Promise<string> =>
  (await api.get("/api/document-types")).body.find((t: any) => t.name === name).id;
const rename = async (api: Api, from: string, to: string) => api.put(`/api/document-types/${await idOf(api, from)}`, { name: to });
const keyFiles = (keyDir: string): string[] => filesIn(path.join(keyDir, "documents"));
const marker = (keyDir: string): string => path.join(keyDir, ".gestion-immo-cle");
/** Un logement avec le document manuel « PV » (Assemblées Générales, 2025). */
const withPv = (fn: (ctx: Storages & { pid: string; id: string }) => Promise<void>): Promise<void> =>
  withStorages(async (ctx) => {
    const pid = await firstProperty(ctx.api);
    const { id } = (await addManual(ctx.api, pid)).body;
    await fn({ ...ctx, pid, id });
  });
const readable = async (api: Api, id: string): Promise<boolean> => (await fetch(`${api.base}/api/documents/${id}/file`)).ok;

describe("renommer un type", () => {
  it("déplace ses documents sur les deux stockages et copie la base", async () => {
    await withPv(async ({ api, pid, localDir, keyDir }) => {
      fs.rmSync(path.join(keyDir, "base"), { recursive: true });
      expect((await rename(api, "Assemblées Générales", "AG")).status).toBe(204);
      expect(filesIn(localDir)).toEqual([MOVED]);
      expect(keyFiles(keyDir)).toEqual([MOVED]);
      expect(fs.existsSync(path.join(localDir, path.dirname(OLD)))).toBe(false);
      expect((await listFor(api, pid)).documents[0]).toMatchObject({ type: "AG", local: true, backup: true });
      expect((await listFor(api, pid)).types).toContain("AG");
      expect(filesIn(path.join(keyDir, "base"))).toHaveLength(1);
    });
  });

  it("casse seule : le fichier reste lisible des deux côtés", async () => {
    await withPv(async ({ api, pid, id, localDir, keyDir }) => {
      expect((await rename(api, "Assemblées Générales", "assemblées générales")).status).toBe(204);
      // le dossier lui-même change de casse : la base doit dire vrai même sur un disque qui la distingue
      for (const root of [localDir, path.join(keyDir, "documents")])
        expect(fs.readdirSync(path.join(root, "Mon logement", "2025"))).toEqual(["assemblées générales"]);
      expect((await listFor(api, pid)).documents[0]).toMatchObject({ type: "assemblées générales", local: true, backup: true });
      expect(await readable(api, id)).toBe(true);
      expect(filesIn(localDir)).toHaveLength(1);
    });
  });

  it("n'écrase pas un fichier inconnu à l'arrivée : « (2) »", async () => {
    await withPv(async ({ api, pid, localDir, keyDir }) => {
      const stranger = path.join(keyDir, "documents", MOVED);
      fs.mkdirSync(path.dirname(stranger), { recursive: true });
      fs.writeFileSync(stranger, "autre");
      expect((await rename(api, "Assemblées Générales", "AG")).status).toBe(204);
      expect(filesIn(localDir)).toEqual(["Mon logement/2025/AG/PV (2).pdf"]);
      expect(fs.readFileSync(stranger, "utf8")).toBe("autre");
      expect((await listFor(api, pid)).documents[0]).toMatchObject({ local: true, backup: true });
    });
  });

  it("fichier local absent : la copie de la clé suit ; absent des deux : le type change quand même", async () => {
    await withPv(async ({ api, pid, localDir, keyDir }) => {
      fs.rmSync(path.join(localDir, OLD));
      expect((await rename(api, "Assemblées Générales", "AG")).status).toBe(204);
      expect(keyFiles(keyDir)).toEqual([MOVED]);
      fs.rmSync(path.join(keyDir, "documents", MOVED));
      expect((await rename(api, "AG", "Réunions")).status).toBe(204);
      expect((await listFor(api, pid)).documents[0]).toMatchObject({ type: "Réunions", local: false, backup: false });
    });
  });

  it("clé absente ou d'une autre base : refusé, rien ne bouge ; un type vide se renomme", async () => {
    await withPv(async ({ api, pid, localDir, keyDir }) => {
      const id = fs.readFileSync(marker(keyDir), "utf8");
      fs.rmSync(marker(keyDir));
      const absent = await rename(api, "Assemblées Générales", "AG");
      expect(absent.status).toBe(409);
      expect(absent.body.error).toContain("Clé de sauvegarde absente");
      fs.writeFileSync(marker(keyDir), "autre");
      expect((await rename(api, "Assemblées Générales", "AG")).body.error).toContain("autre base");
      expect(filesIn(localDir)).toEqual([OLD]);
      expect((await listFor(api, pid)).documents[0].type).toBe("Assemblées Générales");
      expect((await rename(api, "Règlement de copropriété", "Règlement")).status).toBe(204);
      fs.writeFileSync(marker(keyDir), id);
    });
  });

  it("un stockage refuse : rien n'est changé, aucun fichier en trop", async () => {
    await withPv(async ({ api, pid, localDir, keyDir }) => {
      const year = path.join(keyDir, "documents", "Mon logement", "2025");
      fs.chmodSync(year, 0o555);
      try {
        const r = await rename(api, "Assemblées Générales", "AG");
        expect(r.status).toBe(409);
        expect(r.body.error).toBe("Le déplacement a échoué : rien n'a été changé.");
        expect(filesIn(localDir)).toEqual([OLD]);
        expect(keyFiles(keyDir)).toEqual([OLD]);
        expect((await listFor(api, pid)).documents[0].type).toBe("Assemblées Générales");
        expect(await idOf(api, "Assemblées Générales")).toBeTruthy();
      } finally {
        fs.chmodSync(year, 0o755);
      }
    });
  });

  it("une copie qui échoue ne laisse pas de dossier vide", async () => {
    // sans clé, l'échec survient bien pendant la copie, après la création du dossier d'arrivée
    await withStorages(async ({ api, localDir }) => {
      await addManual(api, await firstProperty(api));
      const file = path.join(localDir, OLD);
      fs.chmodSync(file, 0o000);
      try {
        expect((await rename(api, "Assemblées Générales", "AG")).status).toBe(409);
        expect(fs.readdirSync(path.join(localDir, "Mon logement", "2025"))).toEqual(["Assemblées Générales"]);
      } finally {
        fs.chmodSync(file, 0o644);
      }
    }, { SECOND_STORAGE_DIR: "" });
  });

  it("refuse un nom déjà pris (409), vide (400) ou un type inconnu (404)", async () => {
    await withPv(async ({ api }) => {
      expect((await rename(api, "Assemblées Générales", "règlement de copropriété")).status).toBe(409);
      expect((await rename(api, "Assemblées Générales", " ")).status).toBe(400);
      expect((await api.put("/api/document-types/inconnu", { name: "X" })).status).toBe(404);
      expect((await rename(api, "Assemblées Générales", "Assemblées Générales")).status).toBe(204);
    });
  });
});

describe("changer le type d'un document", () => {
  it("déplace le fichier des deux côtés", async () => {
    await withPv(async ({ api, pid, id, localDir, keyDir }) => {
      const to = "Mon logement/2025/Règlement de copropriété/PV.pdf";
      expect((await api.put(`/api/documents/${id}`, { type: "Règlement de copropriété" })).status).toBe(204);
      expect(filesIn(localDir)).toEqual([to]);
      expect(keyFiles(keyDir)).toEqual([to]);
      expect(fs.readFileSync(path.join(localDir, to))).toEqual(PDF);
      expect((await listFor(api, pid)).documents[0]).toMatchObject({ type: "Règlement de copropriété", local: true, backup: true });
      expect((await api.put(`/api/documents/${id}`, { type: "Inconnu" })).status).toBe(400);
      expect((await api.put("/api/documents/inconnu", { type: "Règlement de copropriété" })).status).toBe(404);
    });
  });

  it("document du syndic : le type choisi survit à la synchronisation, la dépense reste liée", async () => {
    await withSite(async ({ api }) => {
      await sync(api);
      const pid = await firstProperty(api);
      const before = (await listFor(api, pid)).documents[0];
      expect((await api.put(`/api/documents/${before.id}`, { type: "Règlement de copropriété" })).status).toBe(204);
      expect(await sync(api)).toMatchObject({ downloaded: 0, copied: 0, expenses: 0, errors: [] });
      expect((await listFor(api, pid)).documents[0]).toMatchObject({ type: "Règlement de copropriété", expense: before.expense });
    });
  });

  it("type renommé : le prochain document du classeur y va", async () => {
    await withSite(async ({ api, site }) => {
      await sync(api);
      expect((await rename(api, "Appels", "Charges")).status).toBe(204);
      site.addDocument(120, "Nouveau", "2027-01-01");
      await sync(api);
      const list = await listFor(api, await firstProperty(api));
      expect(list.documents.find((d: any) => d.name === "Nouveau")).toMatchObject({ type: "Charges", local: true, backup: true });
      expect(list.types).not.toContain("Appels");
    });
  });

  it("renommage pendant une synchronisation : un seul exemplaire de chaque document, tous présents", async () => {
    await withSite(async ({ api, site, localDir, keyDir }) => {
      await sync(api);
      const gone = "Mon logement/2026/Appels/APPELS DE FONDS 4EME TRIMESTRE.pdf";
      fs.rmSync(path.join(localDir, gone));
      fs.rmSync(path.join(keyDir, "documents", gone));
      const download = site.hold(101);
      const running = sync(api);
      await download.requested; // le renommage tombe pendant le téléchargement
      expect((await rename(api, "Appels", "Charges")).status).toBe(204);
      download.release();
      expect(await running).toMatchObject({ downloaded: 1, errors: [] });
      const docs = (await listFor(api, await firstProperty(api))).documents;
      expect(docs).toHaveLength(3);
      expect(docs.every((d: any) => d.local && d.backup)).toBe(true);
      expect(filesIn(localDir).filter((f) => f.includes("/Appels/"))).toEqual([]);
    });
  });
});
