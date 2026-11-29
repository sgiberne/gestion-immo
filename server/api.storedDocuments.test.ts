import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pdfWithLines } from "./fixtures/data";
import { addManual, filesIn, firstProperty, listFor, PDF, withStorages } from "./fixtures/documents";

const REL = "Mon logement/2025/Assemblées Générales/PV.pdf";
const unmount = (keyDir: string): void => fs.rmSync(path.join(keyDir, ".gestion-immo-cle"));

describe("documents ajoutés à la main", () => {
  it("ajoute un document aux deux endroits, copie la base et le liste", async () => {
    await withStorages(async ({ api, localDir, keyDir }) => {
      const pid = await firstProperty(api);
      const r = await addManual(api, pid);
      expect(r.status).toBe(201);
      expect(r.body.backup).toBe(true);
      const list = await listFor(api, pid);
      expect(list.secondStorage).toBe("ok");
      expect(list.types).toEqual(["Assemblées Générales", "Assurance habitation", "Avis de taxes foncières", "Règlement de copropriété", "Relevés des charges et produits"]);
      expect(list.documents).toEqual([{
        id: r.body.id, name: "PV", type: "Assemblées Générales", source: "manuel", docDate: "2025-05-12",
        addedDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), local: true, backup: true, expense: null, printed: false, syndicName: null,
      }]);
      expect(fs.readFileSync(path.join(localDir, REL))).toEqual(PDF);
      expect(fs.readFileSync(path.join(keyDir, "documents", REL))).toEqual(PDF);
      expect(filesIn(path.join(keyDir, "base"))).toHaveLength(1);
    });
  });

  it("refuse une saisie invalide sans rien écrire", async () => {
    await withStorages(async ({ api, localDir, keyDir }) => {
      const pid = await firstProperty(api);
      for (const over of [
        { type: "Autre" }, { name: "  " }, { name: "x".repeat(81) }, { date: "" }, { date: "2025-13-40" }, { date: "2025-02-30" },
        { body: Buffer.from("bonjour") }, { contentType: "text/plain" },
      ]) {
        expect((await addManual(api, pid, over)).status, JSON.stringify(Object.keys(over))).toBe(400);
      }
      expect((await addManual(api, "inconnu")).status).toBe(404);
      const big = await addManual(api, pid, { body: Buffer.concat([PDF, Buffer.alloc(30 * 1024 * 1024)]) });
      expect(big.status).toBe(413);
      expect(filesIn(localDir)).toEqual([]);
      expect(filesIn(path.join(keyDir, "documents"))).toEqual([]);
      expect((await listFor(api, pid)).documents).toEqual([]);
    });
  });

  it("clé absente : l'ajout réussit, sans 2e copie ni écriture sur la clé", async () => {
    await withStorages(async ({ api, keyDir }) => {
      unmount(keyDir);
      const pid = await firstProperty(api);
      const added = await addManual(api, pid);
      expect(added.status).toBe(201);
      expect(added.body.backup).toBe(false); // la page annonce « 2ᵉ sauvegarde en attente »
      const list = await listFor(api, pid);
      expect(list.secondStorage).toBe("absent");
      expect(list.documents[0]).toMatchObject({ local: true, backup: false });
      expect(fs.existsSync(path.join(keyDir, "documents"))).toBe(false);
    });
  });

  it("sert le PDF depuis la clé si le fichier local manque ; 404 si les deux manquent", async () => {
    await withStorages(async ({ api, localDir, keyDir }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid, { name: "Procès-verbal d'AG" })).body;
      const url = `${api.base}/api/documents/${id}/file`;
      const rel = "Mon logement/2025/Assemblées Générales/Procès-verbal d'AG.pdf";
      fs.rmSync(path.join(localDir, rel));
      const res = await fetch(url);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toBe("inline; filename*=UTF-8''Proc%C3%A8s-verbal%20d%27AG.pdf");
      expect(Buffer.from(await res.arrayBuffer())).toEqual(PDF);
      fs.rmSync(path.join(keyDir, "documents", rel));
      expect((await fetch(url)).status).toBe(404);
      expect((await api.get("/api/documents/inconnu/file")).status).toBe(404);
    });
  });

  it("supprime des deux stockages ; refuse si la clé configurée est absente", async () => {
    await withStorages(async ({ api, localDir, keyDir }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      unmount(keyDir);
      const refused = await api.del(`/api/documents/${id}`);
      expect(refused.status).toBe(409);
      expect(refused.body.error).toContain("Clé de sauvegarde absente");
      expect((await listFor(api, pid)).documents).toHaveLength(1);
      expect(filesIn(localDir)).toEqual([REL]);

      fs.writeFileSync(path.join(keyDir, ".gestion-immo-cle"), "");
      expect((await api.del(`/api/documents/${id}`)).status).toBe(204);
      expect((await listFor(api, pid)).documents).toEqual([]);
      expect(filesIn(localDir)).toEqual([]);
      expect(filesIn(path.join(keyDir, "documents"))).toEqual([]);
      expect((await api.del(`/api/documents/${id}`)).status).toBe(404);
    });
  });

  it("clé d'une autre base : le refus de suppression le dit", async () => {
    await withStorages(async ({ api, keyDir }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      fs.writeFileSync(path.join(keyDir, ".gestion-immo-cle"), "autre");
      const r = await api.del(`/api/documents/${id}`);
      expect(r.status).toBe(409);
      expect(r.body.error).toContain("autre base");
    });
  });

  it("clé qui refuse l'écriture : message clair, document conservé", async () => {
    await withStorages(async ({ api, localDir, keyDir }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      const folder = path.dirname(path.join(keyDir, "documents", REL));
      fs.chmodSync(folder, 0o555);
      try {
        const r = await api.del(`/api/documents/${id}`);
        expect(r.status).toBe(409);
        expect(r.body.error).toBe("La clé refuse la suppression : le document est conservé.");
        expect(filesIn(localDir)).toEqual([REL]);
        expect((await listFor(api, pid)).documents).toHaveLength(1);
      } finally {
        fs.chmodSync(folder, 0o755);
      }
    });
  });

  it("une plage de lecture impossible ne parle pas de JSON", async () => {
    await withStorages(async ({ api }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      const res = await fetch(`${api.base}/api/documents/${id}/file`, { headers: { range: "bytes=999999999-" } });
      expect(res.status).toBe(416);
      expect(await res.json()).toEqual({ error: "Requête invalide." });
    });
  });

  it("la suppression n'efface pas un autre fichier trouvé au même chemin sur la clé", async () => {
    await withStorages(async ({ api, keyDir }) => {
      const pid = await firstProperty(api);
      unmount(keyDir);
      const { id } = (await addManual(api, pid)).body;
      const other = path.join(keyDir, "documents", REL);
      fs.mkdirSync(path.dirname(other), { recursive: true });
      fs.writeFileSync(other, "un autre document");
      fs.writeFileSync(path.join(keyDir, ".gestion-immo-cle"), "");
      expect((await api.del(`/api/documents/${id}`)).status).toBe(204);
      expect(fs.readFileSync(other, "utf8")).toBe("un autre document");
    });
  });

  it("la suppression garde un autre fichier de même taille au même chemin sur la clé", async () => {
    await withStorages(async ({ api, keyDir }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      const other = path.join(keyDir, "documents", REL);
      fs.writeFileSync(other, Buffer.alloc(PDF.length, "z"));
      expect((await api.del(`/api/documents/${id}`)).status).toBe(204);
      expect(fs.existsSync(other)).toBe(true);
    });
  });

  it("copie de la clé illisible : suppression refusée, rien n'est touché", async () => {
    await withStorages(async ({ api, localDir, keyDir }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      const folder = path.dirname(path.join(keyDir, "documents", REL));
      fs.chmodSync(folder, 0o000);
      try {
        expect((await api.del(`/api/documents/${id}`)).status).toBe(409);
        expect(filesIn(localDir)).toEqual([REL]);
        expect((await listFor(api, pid)).documents).toHaveLength(1);
      } finally {
        fs.chmodSync(folder, 0o755);
      }
    });
  });

  it("sans second stockage configuré : ajout et suppression fonctionnent", async () => {
    await withStorages(async ({ api }) => {
      const pid = await firstProperty(api);
      const { id } = (await addManual(api, pid)).body;
      const list = await listFor(api, pid);
      expect(list.secondStorage).toBe("non-configure");
      expect((await api.del(`/api/documents/${id}`)).status).toBe(204);
    }, { SECOND_STORAGE_DIR: "" });
  });

  it("après renommage du logement, l'ancien document reste et le nouveau va dans le nouveau dossier", async () => {
    await withStorages(async ({ api, localDir }) => {
      const pid = await firstProperty(api);
      await addManual(api, pid);
      await api.put(`/api/properties/${pid}`, { name: "Appart Lyon" });
      // même nom, autre contenu : un fichier identique serait refusé
      await addManual(api, pid, { body: pdfWithLines(["Procès-verbal 2"]) });
      expect(filesIn(localDir)).toEqual(["Appart Lyon/2025/Assemblées Générales/PV.pdf", REL]);
      expect((await listFor(api, pid)).documents.map((d: any) => d.local)).toEqual([true, true]);
    });
  });

  it("refuse de supprimer un logement qui a un document (409)", async () => {
    await withStorages(async ({ api }) => {
      const pid = await api.property("Cave");
      await addManual(api, pid);
      const r = await api.del(`/api/properties/${pid}`);
      expect(r.status).toBe(409);
      expect(r.body.error).toBe("Ce logement contient des documents : suppression impossible.");
    });
  });
});
