import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openDb } from "./db";
import { databaseBackupStatus, snapshotDatabase } from "./dbSnapshot";
import { setState } from "./documentRepository";
import { todayLocal } from "./recurrence";
import { migrate } from "./schema";
import { MARKER } from "./storage";

let home: string;
let key: string;
beforeAll(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "immo-snap-"));
  openDb(path.join(home, "immo.db"));
  migrate();
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });
beforeEach(() => {
  key = fs.mkdtempSync(path.join(os.tmpdir(), "immo-key-"));
  fs.writeFileSync(path.join(key, MARKER), "");
  setState("last_db_copy", null);
  setState("last_db_copy_error", null);
});
afterEach(() => { fs.rmSync(key, { recursive: true, force: true }); });

const base = (): string => path.join(key, "base");
const todayFile = (): string => `immo-${todayLocal()}.db`;

describe("copie de la base sur la clé", () => {
  it("écrit une copie lisible du jour et la remplace au second appel", () => {
    snapshotDatabase(key);
    snapshotDatabase(key);
    expect(fs.readdirSync(base())).toEqual([todayFile()]);
    const copy = new DatabaseSync(path.join(base(), todayFile()));
    expect(copy.prepare("SELECT COUNT(*) AS n FROM documents").get()).toEqual({ n: 0 });
    copy.close();
    expect(databaseBackupStatus(key)).toEqual({ ok: true, lastCopy: todayLocal(), reason: null });
  });

  it("garde les 30 plus récentes et ne touche pas aux autres fichiers", () => {
    fs.mkdirSync(base());
    for (let d = 1; d <= 31; d++) fs.writeFileSync(path.join(base(), `immo-2000-01-${String(d).padStart(2, "0")}.db`), "x");
    fs.writeFileSync(path.join(base(), "notes.txt"), "x");
    snapshotDatabase(key);
    const files = fs.readdirSync(base());
    expect(files.filter((f) => f.endsWith(".db"))).toHaveLength(30);
    expect(files).toContain("notes.txt");
    expect(files).toContain(todayFile());
    expect(files).not.toContain("immo-2000-01-02.db");
    expect(files).toContain("immo-2000-01-03.db");
  });

  it("clé non configurée, absente ou d'une autre base : rien n'est écrit, alerte avec sa raison", () => {
    snapshotDatabase("");
    expect(databaseBackupStatus("")).toEqual({ ok: false, lastCopy: null, reason: "2ᵉ sauvegarde non configurée" });
    fs.rmSync(path.join(key, MARKER));
    snapshotDatabase(key);
    expect(fs.readdirSync(key)).toEqual([]);
    expect(databaseBackupStatus(key).reason).toBe("Clé absente");
    fs.writeFileSync(path.join(key, MARKER), "autre");
    snapshotDatabase(key);
    expect(fs.readdirSync(key)).toEqual([MARKER]);
    expect(databaseBackupStatus(key)).toEqual({ ok: false, lastCopy: null, reason: "Cette clé contient la sauvegarde d'une autre base" });
  });

  it("clé débranchée : la date de la dernière copie reste affichée", () => {
    snapshotDatabase(key);
    fs.rmSync(path.join(key, MARKER));
    expect(databaseBackupStatus(key)).toEqual({ ok: false, lastCopy: todayLocal(), reason: "Clé absente" });
  });

  it("échec d'écriture : pas d'exception, alerte", () => {
    fs.writeFileSync(base(), "pas un dossier");
    expect(() => snapshotDatabase(key)).not.toThrow();
    expect(databaseBackupStatus(key)).toEqual({ ok: false, lastCopy: null, reason: "La dernière copie a échoué" });
  });

  it("copie d'avant-veille : alerte ; de la veille : bonne", () => {
    fs.mkdirSync(base());
    fs.writeFileSync(path.join(base(), "immo-2026-02-28.db"), "x");
    expect(databaseBackupStatus(key, "2026-03-01")).toEqual({ ok: true, lastCopy: "2026-02-28", reason: null });
    expect(databaseBackupStatus(key, "2026-03-02")).toEqual({ ok: false, lastCopy: "2026-02-28", reason: "Copie trop ancienne" });
    fs.rmSync(path.join(base(), "immo-2026-02-28.db"));
    expect(databaseBackupStatus(key, "2026-03-02")).toEqual({ ok: false, lastCopy: null, reason: "Aucune copie sur la clé" });
  });
});
