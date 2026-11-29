import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { matchFolderCase } from "./folderCase";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "immo-casse-"));
  fs.mkdirSync(path.join(dir, "Factures"));
  fs.writeFileSync(path.join(dir, "Factures", "a.pdf"), "a");
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const insensitive = (): boolean => fs.existsSync(dir.toUpperCase()) || fs.existsSync(path.join(dir, "FACTURES"));

describe("matchFolderCase", () => {
  it("disque qui ignore la casse : le dossier prend la casse enregistrée", () => {
    if (!insensitive()) return; // sur un disque sensible à la casse, il n'y a rien à corriger
    matchFolderCase(path.join(dir, "factures"));
    expect(fs.readdirSync(dir)).toEqual(["factures"]);
  });

  it("renommage interrompu : le dossier retrouve son nom d'origine", () => {
    if (!insensitive()) return;
    const rename = fs.renameSync.bind(fs);
    let calls = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (++calls === 2) throw new Error("clé retirée");
      rename(from, to);
    });
    matchFolderCase(path.join(dir, "factures"));
    expect(fs.readdirSync(dir)).toEqual(["Factures"]);
  });

  it("disque qui distingue la casse : un autre dossier n'est jamais renommé", () => {
    // simulation : le chemin voulu n'existe pas, comme sur la carte SD du Raspberry (ext4)
    const wanted = path.join(dir, "factures");
    const stat = fs.statSync.bind(fs);
    vi.spyOn(fs, "statSync").mockImplementation(((file: string, options?: object) =>
      file === wanted ? undefined : stat(file, options)) as typeof fs.statSync);
    matchFolderCase(wanted);
    expect(fs.readdirSync(dir)).toEqual(["Factures"]);
  });
});
