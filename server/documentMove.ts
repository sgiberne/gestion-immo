// Changement de type : les fichiers sont copiés au nouvel emplacement, la base est mise à jour, puis les
// anciens sont effacés. Une coupure peut laisser un fichier en double, jamais en perdre un. Tout est
// synchrone : aucun ajout ni synchronisation ne s'intercale.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { secondStorageDir } from "./config";
import { tx } from "./db";
import { documentRelPath } from "./documentPaths";
import { listDocuments, updateDocument, type StoredDocument } from "./documentRepository";
import { isOwnCopy, keyState } from "./documentStore";
import { copyFileAtomic, isPresent } from "./storage";
import { backupPath, localPath } from "./storagePaths";
import { HttpError } from "./validation";

interface Copy { from: string; to: string; root?: string }

/** Les deux chemins désignent-ils le même fichier ? (casse seule différente sur un disque qui l'ignore) */
function sameFile(a: string, b: string): boolean {
  const [x, y] = [a, b].map((f) => fs.statSync(f, { throwIfNoEntry: false }));
  return !!x && !!y && x.ino === y.ino && x.dev === y.dev;
}

const occupied = (from: string, to: string): boolean => fs.existsSync(to) && !sameFile(from, to);

/** Nouveau chemin dans le dossier du type : ni celui d'un autre document, ni celui d'un fichier existant. */
function newRelPath(doc: StoredDocument, typeName: string, taken: string[], keyOk: boolean): string {
  const property = doc.relPath.split("/")[0]; // le dossier du logement ne change pas, même renommé depuis
  const used = [...taken];
  for (;;) {
    const rel = documentRelPath(property, doc.docDate, typeName, doc.name, used);
    if (!occupied(localPath(doc.relPath), localPath(rel)) &&
        !(keyOk && occupied(backupPath(doc.relPath), backupPath(rel)))) return rel;
    used.push(rel);
  }
}

/** Copies à faire pour un document : sa copie locale et, sur la clé, seulement sa propre copie. */
function copiesFor(doc: StoredDocument, rel: string, keyOk: boolean): Copy[] {
  const copies: Copy[] = [];
  const local = { from: localPath(doc.relPath), to: localPath(rel) };
  if (isPresent(local.from, doc.size) && !sameFile(local.from, local.to)) copies.push(local);
  if (keyOk) {
    const key = { from: backupPath(doc.relPath), to: backupPath(rel), root: secondStorageDir };
    if (isOwnCopy(key.from, doc) && !sameFile(key.from, key.to)) copies.push(key);
  }
  return copies;
}

/** Efface un fichier devenu inutile, et son dossier s'il est vide. Un échec laisse un double : on le note. */
function removeOld(file: string): void {
  try {
    fs.rmSync(file, { force: true });
  } catch (err) {
    console.warn("Fichier en double non effacé :", file, err instanceof Error ? err.message : err);
    return;
  }
  try {
    fs.rmdirSync(path.dirname(file));
  } catch {
    // dossier non vide : on le garde
  }
}

const sameName = (a: string, b: string): boolean => a.normalize("NFC") === b.normalize("NFC");

/**
 * Sur un disque qui ignore la casse (Mac, clé), le dossier du type peut exister sous une autre casse que celle
 * enregistrée : on le renomme, en deux temps, pour que la base dise vrai aussi sur un disque qui la distingue.
 */
function matchFolderCase(folder: string): void {
  const parent = path.dirname(folder);
  const wanted = path.basename(folder);
  try {
    const entries = fs.readdirSync(parent);
    if (entries.some((e) => sameName(e, wanted))) return;
    const other = entries.find((e) => sameName(e.toLowerCase(), wanted.toLowerCase()));
    if (!other) return;
    const middle = path.join(parent, `.move-${randomUUID().slice(0, 8)}`);
    fs.renameSync(path.join(parent, other), middle);
    fs.renameSync(middle, folder);
  } catch (err) {
    console.warn("Casse du dossier non corrigée :", folder, err instanceof Error ? err.message : err);
  }
}

/** Range `docs` sous le type `typeName`. `alsoInTransaction` est validé avec eux (renommage du type). */
export function moveToType(docs: StoredDocument[], typeName: string, alsoInTransaction: () => void = () => {}): void {
  if (!docs.length) return tx(alsoInTransaction);
  const state = keyState();
  if (state === "absent")
    throw new HttpError(409, "Clé de sauvegarde absente : changement impossible, pour ne pas laisser de copie à l'ancien emplacement.");
  if (state === "autre-base")
    throw new HttpError(409, "Cette clé contient la sauvegarde d'une autre base : changement impossible.");
  const keyOk = state === "ok";

  const all = listDocuments();
  const assigned: string[] = [];
  const copies: Copy[] = [];
  const created: string[] = [];
  try {
    for (const doc of docs) {
      const taken = [...all.filter((d) => d.id !== doc.id).map((d) => d.relPath), ...assigned];
      const rel = newRelPath(doc, typeName, taken, keyOk);
      assigned.push(rel);
      copies.push(...copiesFor(doc, rel, keyOk));
    }
    for (const copy of copies) {
      created.push(copy.to); // avant : même ratée, la copie a pu créer des dossiers (la destination était libre)
      copyFileAtomic(copy.from, copy.to, copy.root);
    }
    // clé retirée entre-temps : « fichier absent » ne voulait pas dire « pas de copie »
    if (keyOk && keyState() !== "ok") throw new Error("Clé retirée pendant le déplacement.");
    tx(() => {
      docs.forEach((doc, i) => updateDocument(doc.id, { relPath: assigned[i], type: typeName }));
      alsoInTransaction();
    });
  } catch (err) {
    console.warn("Déplacement de documents impossible :", err instanceof Error ? err.message : err);
    for (const file of created) removeOld(file);
    throw new HttpError(409, "Le déplacement a échoué : rien n'a été changé.");
  }
  for (const copy of copies) removeOld(copy.from);
  for (const rel of assigned) {
    matchFolderCase(path.dirname(localPath(rel)));
    if (keyOk) matchFolderCase(path.dirname(backupPath(rel)));
  }
}
