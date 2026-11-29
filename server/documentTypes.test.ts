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

describe("classeurs écrits sans accents", () => {
  it("rejoignent le type existant ; un nom identique l'emporte sur un homonyme sans accents", () => {
    expect(typeForFolder("REGLEMENT DE COPROPRIETE")).toBe("Règlement de copropriété");
    expect(typeForFolder("Releves des charges et produits")).toBe("Relevés des charges et produits");
    run("INSERT INTO document_types (id, name) VALUES ('sans', 'Reglement de copropriete')");
    expect(typeForFolder("reglement de copropriete")).toBe("Reglement de copropriete");
    expect(typeForFolder("Règlement de copropriété")).toBe("Règlement de copropriété");
    run("DELETE FROM document_types WHERE id = 'sans'");
  });
});

describe("deux types qui ne diffèrent que par les accents", () => {
  it("un classeur qui n'a l'écriture d'aucun des deux n'est rangé dans aucun au hasard", () => {
    run("INSERT INTO document_types (id, name) VALUES ('x1', 'Pièces jointes'), ('x2', 'Pieces jointés')");
    expect(typeForFolder("PIECES JOINTES")).toBe("PIECES JOINTES");
    run("DELETE FROM document_types WHERE id IN ('x1', 'x2') OR name = 'PIECES JOINTES'");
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
