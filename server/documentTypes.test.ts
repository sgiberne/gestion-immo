import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, run } from "./db";
import { listTypes, typeForFolder } from "./documentTypes";
import { migrate } from "./schema";

let dir: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "immo-types-"));
  openDb(path.join(dir, "immo.db"));
  migrate();
});
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe("typeForFolder", () => {
  it("reconnaît un classeur écrit autrement, même après renommage de son type", () => {
    expect(typeForFolder("assemblées générales ")).toBe("Assemblées Générales");
    run("UPDATE document_types SET name = 'AG' WHERE name = 'Assemblées Générales'");
    expect(typeForFolder("Assemblées générales")).toBe("AG");
    expect(listTypes()).toHaveLength(5);
  });
});

describe("type du syndic supprimé", () => {
  it("réapparaît à la publication suivante dans son classeur", () => {
    expect(typeForFolder("Courriers")).toBe("Courriers");
    run("DELETE FROM document_types WHERE name = 'Courriers'");
    expect(listTypes().map((t) => t.name)).not.toContain("Courriers");
    expect(typeForFolder("Courriers")).toBe("Courriers");
    expect(listTypes().map((t) => t.name)).toContain("Courriers");
  });
});
