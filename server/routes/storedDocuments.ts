// Documents conservés : liste par logement, ajout manuel, ouverture et suppression.
import express, { Router } from "express";
import { secondStorageDir } from "../config";
import { row, run } from "../db";
import { databaseBackupStatus, snapshotDatabase } from "../dbSnapshot";
import { moveToType } from "../documentMove";
import { getDocument, listDocuments, updateDocument, type StoredDocument } from "../documentRepository";
import { backupDocument, findSameContent, keyState, removeDocument, storeDocument } from "../documentStore";
import { runSync } from "../documentSync";
import { listTypes } from "../documentTypes";
import { todayLocal } from "../recurrence";
import { requireProperty } from "../repository";
import { isPresent } from "../storage";
import { backupPath, localPath } from "../storagePaths";
import { assignedSyndic } from "../syndicAssignment";
import { lastCheckError } from "../syndicDownload";
import { findSyndic, nameOfOrigin, readSyndics, type SyndicConfig } from "../syndics";
import { createNoticeExpenses } from "../noticeExpenses";
import { noticeKindOf } from "../noticeTypes";
import { cleanName, HttpError, isDate } from "../validation";

export const storedDocumentsRouter = Router();

function expenseView(d: StoredDocument) {
  if (!d.expenseStatus) return null;
  const gone = !!d.expenseEntryId && !row("SELECT id FROM entries WHERE id = ?", d.expenseEntryId);
  return {
    status: gone ? "deleted" : d.expenseStatus, cents: d.expenseCents, error: d.expenseError,
    entryId: gone ? null : d.expenseEntryId, // pour le lien vers l'opération
  };
}

function view(d: StoredDocument, keyOk: boolean, config: SyndicConfig, assigned: string | null) {
  return {
    id: d.id, name: d.name, type: d.type, source: d.source, docDate: d.docDate, addedDate: d.addedDate,
    syndicName: d.origin ? nameOfOrigin(d.origin, config, assigned) : null,
    local: isPresent(localPath(d.relPath), d.size),
    backup: keyOk && isPresent(backupPath(d.relPath), d.size),
    expense: expenseView(d),
    printed: d.printed === 1,
  };
}

storedDocumentsRouter.get("/properties/:pid/documents", (req, res) => {
  requireProperty(req.params.pid);
  const secondStorage = keyState();
  const types = listTypes().map((t) => t.name);
  const config = readSyndics();
  const syndic = assignedSyndic(req.params.pid);
  res.json({
    documents: listDocuments(req.params.pid).map((d) => view(d, secondStorage === "ok", config, syndic)),
    types,
    // les noms tels qu'écrits dans la base ; ces types existent toujours
    lockedTypes: types.flatMap((name) => {
      const kind = noticeKindOf(name);
      return kind ? [{ name, reason: kind.reason }] : [];
    }),
    secondStorage,
    syndic,
    syndicMissing: syndic !== null && !findSyndic(syndic, config),
    lastCheckError: lastCheckError(req.params.pid),
  });
});

const pdfBody = express.raw({ type: "application/pdf", limit: "30mb" });

/** Dépense d'un avis ajouté à l'instant. Un échec n'annule pas l'ajout : la synchronisation reprendra. */
async function processNewDocument(id: string): Promise<void> {
  const report = { expenses: 0, errors: [] as string[] };
  try {
    await createNoticeExpenses(report, id);
  } catch (err) {
    report.errors.push(err instanceof Error ? err.message : String(err));
  }
  for (const error of report.errors) console.warn("Dépense du document :", error);
}

async function addDocument(req: express.Request, res: express.Response): Promise<void> {
  const pid = req.params.pid;
  requireProperty(pid);
  const name = cleanName(req.query.name);
  const { type, date } = req.query;
  if (typeof type !== "string" || !listTypes().some((t) => t.name === type)) throw new HttpError(400, "Type de document inconnu.");
  if (!isDate(date)) throw new HttpError(400, "Date du document invalide.");
  const data: unknown = req.body;
  if (!Buffer.isBuffer(data) || data.subarray(0, 5).toString("latin1") !== "%PDF-")
    throw new HttpError(400, "Ce fichier n'est pas un PDF.");

  const keyOk = keyState() === "ok";
  // aucun « await » avant l'enregistrement : deux envois simultanés ne passent pas tous les deux
  const same = findSameContent(pid, data, keyOk);
  if (same) {
    // avis ajouté sous un autre type : il faut le supprimer, la liste ne permet pas de le requalifier
    const kind = noticeKindOf(type);
    const retype = same.source === "manuel" && kind && noticeKindOf(same.type) !== kind
      ? ` Il a un autre type : supprimez-le puis rajoutez le fichier comme ${kind.asNotice}.` : "";
    throw new HttpError(409, `Ce document est déjà présent : « ${same.name} ».${retype}`);
  }
  const doc = storeDocument({
    propertyId: pid, name, type, source: "manuel", docDate: date, addedDate: todayLocal(),
    size: data.length, externalId: null, seen: 1,
  }, data, keyOk);
  let backup = false;
  if (keyOk) {
    try {
      backupDocument(doc);
      backup = true;
    } catch (err) {
      // le document est enregistré : la copie sera retentée par la synchronisation
      console.warn("Copie sur la clé impossible :", err instanceof Error ? err.message : err);
    }
  }
  await processNewDocument(doc.id);
  snapshotDatabase(secondStorageDir);
  res.status(201).json({ id: doc.id, backup });
}

storedDocumentsRouter.post("/properties/:pid/documents", pdfBody, (req, res, next) => {
  addDocument(req, res).catch(next);
});

function requireDocument(id: string): StoredDocument {
  const doc = getDocument(id);
  if (!doc) throw new HttpError(404, "Document introuvable.");
  return doc;
}

storedDocumentsRouter.get("/documents/:id/file", (req, res, next) => {
  const doc = requireDocument(req.params.id);
  const local = localPath(doc.relPath);
  const file = isPresent(local, doc.size) ? local
    : keyState() === "ok" && isPresent(backupPath(doc.relPath), doc.size) ? backupPath(doc.relPath)
    : null;
  if (!file) throw new HttpError(404, "Fichier introuvable sur les deux stockages.");
  const fileName = encodeURIComponent(`${doc.name.replace(/\.pdf$/i, "")}.pdf`).replace(/'/g, "%27");
  const headers = { "content-type": "application/pdf", "content-disposition": `inline; filename*=UTF-8''${fileName}` };
  // dotfiles : les dossiers de stockage peuvent se trouver sous un dossier caché
  res.sendFile(file, { headers, dotfiles: "allow" }, (err) => {
    if (!err) return;
    // lecture interrompue en cours d'envoi (clé retirée) : couper, sinon le navigateur attend sans fin
    if (res.headersSent) return void res.destroy();
    res.removeHeader("content-disposition");
    res.type("json"); // les en-têtes du PDF ne valent plus pour le message d'erreur
    next(err);
  });
});

function assertUnlockedTypeChange(from: string, to: string): void {
  const source = noticeKindOf(from);
  if (source) throw new HttpError(409, `Le type d'un ${source.asNotice} ne peut pas être changé.`);
  const target = noticeKindOf(to);
  if (target) throw new HttpError(409, `Le type « ${target.type} » se choisit uniquement à l'ajout d'un document.`);
}

storedDocumentsRouter.put("/documents/:id", (req, res) => {
  const doc = requireDocument(req.params.id);
  const type = (req.body as { type?: unknown } | undefined)?.type;
  if (typeof type !== "string" || !listTypes().some((t) => t.name === type)) throw new HttpError(400, "Type de document inconnu.");
  if (type !== doc.type) {
    // seuls les documents ajoutés à la main sont verrouillés : ceux du syndic ne sont jamais des avis à traiter
    if (doc.source === "manuel") assertUnlockedTypeChange(doc.type, type);
    moveToType([doc], type);
    snapshotDatabase(secondStorageDir);
  }
  res.status(204).end();
});

/** Coche « Imprimé » : aucun fichier n'est touché, la clé n'est donc pas exigée. */
storedDocumentsRouter.put("/documents/:id/printed", (req, res) => {
  const doc = requireDocument(req.params.id);
  const printed = (req.body as { printed?: unknown } | undefined)?.printed;
  if (typeof printed !== "boolean") throw new HttpError(400, "Valeur « imprimé » invalide.");
  if (Number(printed) !== doc.printed) {
    updateDocument(doc.id, { printed: Number(printed) });
    snapshotDatabase(secondStorageDir);
  }
  res.status(204).end();
});

storedDocumentsRouter.delete("/documents/:id", (req, res) => {
  const doc = requireDocument(req.params.id);
  if (doc.source === "syndic") throw new HttpError(409, "Un document du syndic ne peut pas être supprimé.");
  const state = keyState();
  if (state === "absent")
    throw new HttpError(409, "Clé de sauvegarde absente : suppression impossible, pour ne pas y laisser de copie.");
  if (state === "autre-base")
    throw new HttpError(409, "Cette clé contient la sauvegarde d'une autre base : suppression impossible.");
  removeDocument(doc, state === "ok");
  snapshotDatabase(secondStorageDir);
  res.status(204).end();
});

storedDocumentsRouter.post("/documents/sync", (_req, res, next) => {
  runSync({ force: true }).then((report) => res.json(report)).catch(next);
});

/** Pour le menu et le pied de page : documents du syndic pas encore vus, et sauvegarde de la base. */
storedDocumentsRouter.get("/documents/status", (_req, res) => {
  res.json({
    newCount: row<{ n: number }>("SELECT COUNT(*) AS n FROM documents WHERE seen = 0")!.n,
    database: databaseBackupStatus(secondStorageDir),
  });
});

storedDocumentsRouter.post("/documents/seen", (_req, res) => {
  run("UPDATE documents SET seen = 1 WHERE seen = 0");
  res.status(204).end();
});
