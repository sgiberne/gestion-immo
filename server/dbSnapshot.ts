// Copie de la base sur le second stockage, et état de cette sauvegarde.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "./db";
import { getState, setState } from "./documentRepository";
import { todayLocal } from "./recurrence";
import { copyFileAtomic, secondStorageState, type SecondStorage } from "./storage";

const KEPT = 30;
const SNAPSHOT = /^immo-(\d{4}-\d{2}-\d{2})\.db$/;

const keyState = (dir: string): SecondStorage => secondStorageState(dir, getState("db_id")!);

/** Noms des copies présentes sur la clé, de la plus ancienne à la plus récente. */
function snapshots(dir: string): string[] {
  try {
    return fs.readdirSync(path.join(dir, "base")).filter((f) => SNAPSHOT.test(f)).sort();
  } catch {
    return [];
  }
}

/** Écrit la copie du jour dans `<dir>/base/` (30 conservées). Ne lève jamais : l'échec est retenu pour l'affichage. */
export function snapshotDatabase(dir: string): void {
  if (keyState(dir) !== "ok") return;
  let work: string | undefined;
  try {
    // copie cohérente faite à part, puis posée sur la clé d'un seul renommage
    work = fs.mkdtempSync(path.join(os.tmpdir(), "immo-copie-"));
    const copy = path.join(work, "immo.db");
    run("VACUUM INTO ?", copy);
    const today = todayLocal();
    copyFileAtomic(copy, path.join(dir, "base", `immo-${today}.db`), dir);
    for (const old of snapshots(dir).slice(0, -KEPT)) fs.rmSync(path.join(dir, "base", old));
    setState("last_db_copy", today);
    setState("last_db_copy_error", null);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("Copie de la base sur la clé impossible :", message);
    setState("last_db_copy_error", message);
  } finally {
    if (work) fs.rmSync(work, { recursive: true, force: true });
  }
}

export interface BackupStatus { ok: boolean; lastCopy: string | null; reason: string | null }

const REASONS: Record<Exclude<SecondStorage, "ok">, string> = {
  "non-configure": "2ᵉ sauvegarde non configurée",
  absent: "Clé absente",
  "autre-base": "Cette clé contient la sauvegarde d'une autre base",
};

const dayBefore = (day: string): string => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

export function databaseBackupStatus(dir: string, today: string = todayLocal()): BackupStatus {
  const state = keyState(dir);
  // clé lisible : ce qui s'y trouve fait foi ; sinon, le souvenir de la dernière copie réussie
  const lastCopy = state === "ok"
    ? SNAPSHOT.exec(snapshots(dir).at(-1) ?? "")?.[1] ?? null
    : state === "absent" ? getState("last_db_copy") ?? null : null;
  const reason = state !== "ok" ? REASONS[state]
    : getState("last_db_copy_error") ? "La dernière copie a échoué"
    : !lastCopy ? "Aucune copie sur la clé"
    : lastCopy < dayBefore(today) ? "Copie trop ancienne"
    : null;
  return { ok: reason === null, lastCopy, reason };
}
