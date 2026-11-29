import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copyFileAtomic, isPresent, MARKER, removeTemporaries, secondStorageState, writeFileAtomic } from "./storage";

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "immo-storage-")); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe("secondStorageState", () => {
  it("n'utilise la clé qu'avec son témoin, et pour la bonne base", () => {
    expect(secondStorageState("", "a")).toBe("non-configure");
    expect(secondStorageState(path.join(dir, "pas-monte"), "a")).toBe("absent");
    expect(fs.existsSync(path.join(dir, "pas-monte"))).toBe(false);
    expect(secondStorageState(dir, "a")).toBe("absent");
    fs.writeFileSync(path.join(dir, MARKER), "");
    expect(secondStorageState(dir, "a")).toBe("ok");
    expect(fs.readFileSync(path.join(dir, MARKER), "utf8").trim()).toBe("a");
    expect(secondStorageState(dir, "b")).toBe("autre-base");
  });

  it("témoin vide non inscriptible : clé absente, sans exception", () => {
    fs.writeFileSync(path.join(dir, MARKER), "", { mode: 0o444 });
    expect(secondStorageState(dir, "a")).toBe("absent");
  });
});

describe("écritures", () => {
  it("sur la clé : ne crée que sous une racine qui porte le témoin, jamais la racine", () => {
    const key = path.join(dir, "cle");
    const target = path.join(key, "documents", "a.pdf");
    expect(() => writeFileAtomic(target, Buffer.from("a"), key)).toThrow("Clé absente");
    expect(fs.existsSync(key)).toBe(false);
    fs.mkdirSync(key);
    expect(() => writeFileAtomic(target, Buffer.from("a"), key)).toThrow("Clé absente");
    expect(fs.readdirSync(key)).toEqual([]);
    fs.writeFileSync(path.join(key, MARKER), "a");
    writeFileAtomic(target, Buffer.from("a"), key);
    copyFileAtomic(target, path.join(key, "documents", "x", "b.pdf"), key);
    expect(fs.readFileSync(path.join(key, "documents", "x", "b.pdf"), "utf8")).toBe("a");
  });

  it("efface les temporaires abandonnés, et eux seuls", () => {
    fs.mkdirSync(path.join(dir, "a", "b"), { recursive: true });
    fs.writeFileSync(path.join(dir, "a", "b", ".tmp-0a1b2c3d"), "x");
    fs.writeFileSync(path.join(dir, "a", "b", ".tmp-notes.pdf"), "x");
    removeTemporaries(dir);
    removeTemporaries(path.join(dir, "absent"));
    expect(fs.readdirSync(path.join(dir, "a", "b"))).toEqual([".tmp-notes.pdf"]);
  });

  it("écrit et copie en créant les dossiers", () => {
    writeFileAtomic(path.join(dir, "a", "b.pdf"), Buffer.from("abc"));
    copyFileAtomic(path.join(dir, "a", "b.pdf"), path.join(dir, "c", "d.pdf"));
    expect(fs.readFileSync(path.join(dir, "c", "d.pdf"), "utf8")).toBe("abc");
    expect(fs.readdirSync(path.join(dir, "c"))).toEqual(["d.pdf"]);
  });

  it("une écriture ratée ne laisse ni fichier final ni temporaire", () => {
    fs.mkdirSync(path.join(dir, "cible"));
    fs.writeFileSync(path.join(dir, "cible", "x"), "x");
    expect(() => writeFileAtomic(path.join(dir, "cible"), Buffer.from("abc"))).toThrow();
    expect(() => copyFileAtomic(path.join(dir, "cible", "x"), path.join(dir, "cible"))).toThrow();
    expect(fs.readdirSync(dir)).toEqual(["cible"]);
    expect(fs.readdirSync(path.join(dir, "cible"))).toEqual(["x"]);
  });

  it("présent = fichier de la bonne taille", () => {
    const file = path.join(dir, "f");
    fs.writeFileSync(file, "abc");
    expect(isPresent(file, 3)).toBe(true);
    expect(isPresent(file, 4)).toBe(false);
    expect(isPresent(path.join(dir, "absent"), 3)).toBe(false);
    expect(isPresent(dir, fs.statSync(dir).size)).toBe(false);
  });
});
