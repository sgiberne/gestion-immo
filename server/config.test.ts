import path from "node:path";
import { describe, expect, it, vi } from "vitest";

describe("stockages des documents", () => {
  it("rend absolu un chemin relatif, depuis la racine du projet ; vide = non configuré", async () => {
    vi.stubEnv("DOCUMENTS_DIR", "docs");
    vi.stubEnv("SECOND_STORAGE_DIR", "");
    vi.resetModules();
    const config = await import("./config");
    expect(config.documentsDir).toBe(path.join(config.root, "docs"));
    expect(config.secondStorageDir).toBe("");
    vi.unstubAllEnvs();
  });
});
