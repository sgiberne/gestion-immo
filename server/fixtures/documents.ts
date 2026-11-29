// Serveur avec deux stockages temporaires (le second porte son témoin) et ajout manuel d'un document.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect } from "vitest";
import { withTestServer, type Api, type Res } from "./api";
import { pdfWithLines } from "./data";
import { FAKE_PASSWORD, FAKE_USER, startFakeExtranet, type FakeExtranet } from "./externalSite";
import { startFakeOrchestra, type FakeOrchestra } from "./orchestraSite";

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

export const SYNDIC_A = "Syndic A";
export const SYNDIC_B = "Syndic B";

/** Le bloc SYNDIC_<n> d'un faux site (tous ont le même compte). */
export function syndicEnv(n: number, syndic: { name: string; url: string; type?: string; password?: string }): Record<string, string> {
  const { name, url, type = "crypto", password = FAKE_PASSWORD } = syndic;
  const values = { NAME: name, TYPE: type, URL: url, USER: FAKE_USER, PASSWORD: password };
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [`SYNDIC_${n}_${key}`, value]));
}

export const assign = async (api: Api, pid: string, syndic: string | null): Promise<void> =>
  void expect((await api.put(`/api/properties/${pid}/syndic`, { syndic })).status).toBe(204);

/**
 * Faux extranet + serveur à deux stockages. `prepare` agit sur le site avant le démarrage du serveur.
 * « Syndic A » est celui du premier logement, sauf `assigned: false`.
 */
export async function withSite(
  fn: (ctx: Storages & { site: FakeExtranet }) => Promise<void>,
  options: { prepare?: (site: FakeExtranet) => void; seed?: (dir: string) => void; assigned?: boolean } = {},
): Promise<void> {
  const site = await startFakeExtranet();
  try {
    options.prepare?.(site);
    await withStorages(async (ctx) => {
      if (options.assigned !== false) await assign(ctx.api, await firstProperty(ctx.api), SYNDIC_A);
      await fn({ ...ctx, site });
    }, syndicEnv(1, { name: SYNDIC_A, url: site.url }), options.seed);
  } finally {
    await site.stop();
  }
}

/** Les deux faux sites, un bloc chacun : « Syndic A » (crypto) et « Syndic B » (orchestra). Aucun n'est attribué. */
export async function withTwoSites(
  fn: (ctx: Storages & { site: FakeExtranet; orchestra: FakeOrchestra }) => Promise<void>,
  env: Record<string, string> = {}, seed?: (dir: string) => void,
): Promise<void> {
  const site = await startFakeExtranet();
  const orchestra = await startFakeOrchestra();
  try {
    await withStorages((ctx) => fn({ ...ctx, site, orchestra }), {
      ...syndicEnv(1, { name: SYNDIC_A, url: site.url }),
      ...syndicEnv(2, { name: SYNDIC_B, url: orchestra.url, type: "orchestra" }),
      ...env,
    }, seed);
  } finally {
    await site.stop();
    await orchestra.stop();
  }
}

/** Synchronisation forcée ; au retour, plus aucune synchronisation ne tourne. */
export async function sync(api: Api): Promise<any> {
  const r = await api.post("/api/documents/sync");
  expect(r.status).toBe(200);
  return r.body;
}

/** Base à deux logements « a » et « b » : aucun compte du syndic n'est pris d'office, rien n'est téléchargé au démarrage. */
export function twoProperties(dir: string): void {
  const db = new DatabaseSync(path.join(dir, "immo.db"));
  db.exec("CREATE TABLE properties (id TEXT PRIMARY KEY, name TEXT NOT NULL); INSERT INTO properties VALUES ('a', 'A'), ('b', 'B')");
  db.close();
}
