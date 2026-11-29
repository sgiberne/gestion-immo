// Clé débranchée, chaque examen de la clé peut bloquer le serveur (automontage) : une synchronisation
// ne doit pas l'examiner à chaque document.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { SYNDIC_A, syndicEnv } from "./fixtures/documents";
import { startFakeExtranet } from "./fixtures/externalSite";

let checks = 0;
vi.mock("./storage", async (original) => {
  const storage = await original<typeof import("./storage")>();
  return {
    ...storage,
    secondStorageState: (...args: Parameters<typeof storage.secondStorageState>) => {
      checks++;
      return storage.secondStorageState(...args);
    },
  };
});

const home = fs.mkdtempSync(path.join(os.tmpdir(), "immo-examens-"));
afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, { recursive: true, force: true });
});

describe("runSync", () => {
  it("examine la clé au plus deux fois, quel que soit le nombre de documents", async () => {
    const site = await startFakeExtranet();
    try {
      for (let i = 0; i < 20; i++) site.addDocument(1000 + i, `Document ${i}`, "2020-01-01");
      vi.stubEnv("DOCUMENTS_DIR", path.join(home, "local"));
      vi.stubEnv("SECOND_STORAGE_DIR", path.join(home, "cle-debranchee"));
      for (const [key, value] of Object.entries(syndicEnv(1, { name: SYNDIC_A, url: site.url }))) vi.stubEnv(key, value);
      const { openDb, run } = await import("./db");
      const { migrate } = await import("./schema");
      const { runSync } = await import("./documentSync");
      openDb(path.join(home, "immo.db"));
      migrate();
      run("UPDATE properties SET syndic = ?", SYNDIC_A);

      const report = await runSync({ force: true });
      expect(report).toMatchObject({ downloaded: 23, errors: [] });
      expect(checks).toBeLessThanOrEqual(2);
    } finally {
      await site.stop();
    }
  });
});
