// Serveur avec deux stockages temporaires (le second porte son témoin) et ajout manuel d'un document.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, type Api, type Res } from "./api";
import { pdfWithLines } from "./data";

export interface Storages { api: Api; localDir: string; keyDir: string }

export async function withStorages(
  fn: (ctx: Storages) => Promise<void>, env: Record<string, string> = {}, seed?: (dir: string) => void,
): Promise<void> {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "immo-stockages-"));
  const localDir = path.join(home, "local");
  const keyDir = path.join(home, "cle");
  fs.mkdirSync(keyDir);
  fs.writeFileSync(path.join(keyDir, ".gestion-immo-cle"), "");
  try {
    await withTestServer((api) => fn({ api, localDir, keyDir }), seed,
      { DOCUMENTS_DIR: localDir, SECOND_STORAGE_DIR: keyDir, ...env });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

export const PDF = pdfWithLines(["Procès-verbal"]);

export async function addManual(
  api: Api, pid: string,
  over: { name?: string; type?: string; date?: string; body?: Buffer; contentType?: string } = {},
): Promise<Res> {
  const { name = "PV", type = "Assemblées Générales", date = "2025-05-12", body = PDF, contentType = "application/pdf" } = over;
  const query = new URLSearchParams({ name, type, date });
  const res = await fetch(`${api.base}/api/properties/${pid}/documents?${query}`, {
    method: "POST", headers: { "content-type": contentType }, body: new Uint8Array(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : undefined };
}

/** Id du logement créé d'office par une base neuve (« Mon logement »). */
export const firstProperty = async (api: Api): Promise<string> => (await api.get("/api/properties")).body[0].id;

export const listFor = async (api: Api, pid: string): Promise<any> => (await api.get(`/api/properties/${pid}/documents`)).body;

/** Tous les fichiers d'un dossier, en chemins relatifs triés. */
export const filesIn = (dir: string): string[] =>
  fs.existsSync(dir)
    ? (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort()
    : [];
