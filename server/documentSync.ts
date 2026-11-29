// Synchronisation des documents : télécharger, restaurer, créer les dépenses, copier sur la clé et la base.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { documentsDir, secondStorageDir } from "./config";
import { snapshotDatabase } from "./dbSnapshot";
import { asideName } from "./documentPaths";
import { getState, listDocuments, type StoredDocument } from "./documentRepository";
import { backupDocument, keyState } from "./documentStore";
import { userMessage } from "./errorMessage";
import { createFundCallExpenses } from "./fundCallExpenses";
import { createNoticeExpenses } from "./noticeExpenses";
import { copyFileAtomic, isPresent, removeTemporaries } from "./storage";
import { backupPath, localPath } from "./storagePaths";
import { adoptLegacySyndic } from "./syndicAdoption";
import { downloadFromSyndics } from "./syndicDownload";

export interface SyncReport { downloaded: number; restored: number; copied: number; expenses: number; errors: string[] }

const HOUR_MS = 3_600_000;

/** Applique `step` à chaque document ; l'échec de l'un n'arrête pas les autres. */
function eachDocument(report: SyncReport, step: (doc: StoredDocument) => void): void {
  for (const doc of listDocuments()) {
    try {
      step(doc);
    } catch (err) {
      report.errors.push(`${doc.name} : ${userMessage(err)}`);
    }
  }
}

/** Reprend sur la clé les fichiers qui manquent au premier stockage. */
function restore(report: SyncReport, keyOk: boolean): void {
  if (!keyOk) return;
  eachDocument(report, (doc) => {
    const local = localPath(doc.relPath);
    const key = backupPath(doc.relPath);
    if (isPresent(local, doc.size) || !isPresent(key, doc.size)) return;
    copyFileAtomic(key, local);
    report.restored++;
  });
}

/** Copie sur la clé tout ce qui n'y est pas. Un autre fichier trouvé au même chemin est mis de côté, pas écrasé. */
function copyToKey(report: SyncReport, keyOk: boolean): void {
  if (!keyOk) return;
  eachDocument(report, (doc) => {
    const key = backupPath(doc.relPath);
    if (!isPresent(localPath(doc.relPath), doc.size) || isPresent(key, doc.size)) return;
    if (fs.existsSync(key)) {
      fs.renameSync(key, path.join(path.dirname(key), asideName(path.basename(key), randomUUID().slice(0, 8))));
    }
    backupDocument(doc);
    report.copied++;
  });
}

/** Efface les temporaires abandonnés. Sur la clé, seuls nos dossiers sont parcourus (pas « lost+found »). */
function cleanTemporaries(report: SyncReport, keyOk: boolean): void {
  const dirs = [documentsDir];
  if (keyOk) dirs.push(path.join(secondStorageDir, "documents"), path.join(secondStorageDir, "base"));
  for (const dir of dirs) {
    try {
      removeTemporaries(dir);
    } catch (err) {
      report.errors.push(`Nettoyage de ${dir} : ${userMessage(err)}`);
    }
  }
}

async function execute(force: boolean): Promise<SyncReport> {
  const report: SyncReport = { downloaded: 0, restored: 0, copied: 0, expenses: 0, errors: [] };
  try {
    // examinée une seule fois : une clé retirée ensuite fait échouer les écritures, qui vérifient le témoin
    const keyOk = keyState() === "ok";
    cleanTemporaries(report, keyOk);
    await adoptLegacySyndic(report); // sinon des documents sans origine seraient retéléchargés
    await downloadFromSyndics(report, force, keyOk);
    restore(report, keyOk);
    await createFundCallExpenses(report);
    await createNoticeExpenses(report);
    copyToKey(report, keyOk);
    snapshotDatabase(secondStorageDir);
    const copyError = keyOk ? getState("last_db_copy_error") : undefined;
    if (copyError) report.errors.push("Base : la copie sur la clé a échoué.");
  } catch (err) {
    report.errors.push(userMessage(err));
  }
  // une synchronisation automatique n'a personne pour lire son rapport
  for (const error of report.errors) console.warn("Synchronisation :", error);
  return report;
}

let current: { promise: Promise<SyncReport>; force: boolean } | null = null;
let queued: Promise<SyncReport> | null = null;

/**
 * Une seule synchronisation à la fois. Un appel reçoit celle en cours ; un appel forcé pendant une
 * synchronisation ordinaire s'enchaîne après elle. La promesse ne rejette pas : les échecs sont dans `errors`.
 */
export function runSync({ force = false } = {}): Promise<SyncReport> {
  if (!current) {
    const promise = execute(force).finally(() => { current = null; });
    current = { promise, force };
    return promise;
  }
  if (!force || current.force) return current.promise;
  queued ??= current.promise.then(() => {
    queued = null;
    return runSync({ force: true });
  });
  return queued;
}

/** Au démarrage, puis toutes les heures (le site n'est relevé qu'une fois par jour). */
export function startDocumentSync(): void {
  void runSync();
  setInterval(() => void runSync(), HOUR_MS).unref();
}
