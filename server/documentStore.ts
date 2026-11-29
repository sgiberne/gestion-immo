// Enregistrement d'un document : fichier local et ligne en base, puis copie sur la clé.
import fs from "node:fs";
import { secondStorageDir } from "./config";
import { deleteDocumentRow, getState, insertDocument, listDocuments, type StoredDocument } from "./documentRepository";
import { copyFileAtomic, isPresent, secondStorageState, writeFileAtomic, type SecondStorage } from "./storage";
import { backupPath, localPath, takenOnDisk } from "./storagePaths";
import { HttpError } from "./validation";

/** Examine la clé. Débranchée, cela peut bloquer le serveur (automontage) : une fois par synchronisation ou requête. */
export const keyState = (): SecondStorage => secondStorageState(secondStorageDir, getState("db_id")!);

/** Écrit le PDF sur le premier stockage et l'enregistre. Sans `await` : choix du chemin et écriture d'un bloc. */
export function storeDocument(meta: Parameters<typeof insertDocument>[0], data: Buffer, keyOk: boolean): StoredDocument {
  const doc = insertDocument(meta, takenOnDisk(keyOk));
  try {
    writeFileAtomic(localPath(doc.relPath), data);
  } catch (err) {
    deleteDocumentRow(doc.id);
    throw err;
  }
  return doc;
}

/** Document du logement dont le fichier (local, sinon sur la clé) a exactement ce contenu. */
export function findSameContent(propertyId: string, data: Buffer, keyOk: boolean): StoredDocument | undefined {
  return listDocuments(propertyId).find((doc) => {
    if (doc.size !== data.length) return false;
    const files = [localPath(doc.relPath), ...(keyOk ? [backupPath(doc.relPath)] : [])];
    for (const file of files) {
      try {
        if (isPresent(file, doc.size)) return fs.readFileSync(file).equals(data);
      } catch (err) {
        // un fichier abîmé ne doit pas empêcher d'en ajouter un autre : on essaie l'autre copie
        console.warn("Fichier illisible :", err instanceof Error ? err.message : err);
      }
    }
    return false;
  });
}

/** Copie le fichier local sur la clé (qui doit être « ok »). */
export const backupDocument = (doc: StoredDocument): void =>
  copyFileAtomic(localPath(doc.relPath), backupPath(doc.relPath), secondStorageDir);

/**
 * Le fichier de la clé est-il la copie de ce document ? Le même chemin peut porter un autre document (base
 * restaurée…). Sans fichier local à comparer, la taille fait foi. Lève si la clé ne peut pas être lue.
 */
export function isOwnCopy(key: string, doc: StoredDocument): boolean {
  const stat = fs.statSync(key, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size !== doc.size) return false;
  const local = localPath(doc.relPath);
  return !isPresent(local, doc.size) || fs.readFileSync(local).equals(fs.readFileSync(key));
}

const refused = (): HttpError => new HttpError(409, "La clé refuse la suppression : le document est conservé.");

/** Efface le document des deux stockages puis de la base ; si la clé refuse, rien d'autre n'est touché. */
export function removeDocument(doc: StoredDocument, keyOk: boolean): void {
  if (keyOk) {
    const key = backupPath(doc.relPath);
    try {
      if (isOwnCopy(key, doc)) fs.rmSync(key);
    } catch {
      throw refused();
    }
    // clé retirée entre-temps : « fichier absent » ne voulait pas dire « pas de copie »
    if (keyState() !== "ok") throw refused();
  }
  fs.rmSync(localPath(doc.relPath), { force: true });
  deleteDocumentRow(doc.id);
}
