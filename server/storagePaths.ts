// Emplacement des fichiers d'après les réglages. Séparé de storage.ts, qui ne dépend pas de la configuration
// (ses tests ne lisent donc jamais le vrai .env).
import fs from "node:fs";
import path from "node:path";
import { documentsDir, secondStorageDir } from "./config";

export const localPath = (relPath: string): string => path.join(documentsDir, relPath);
/** À n'utiliser que si `secondStorageState` vaut « ok ». */
export const backupPath = (relPath: string): string => path.join(secondStorageDir, "documents", relPath);

/** Un fichier occupe-t-il déjà ce chemin ? `keyOk` : le second stockage est utilisable. */
export const takenOnDisk = (keyOk: boolean) => (relPath: string): boolean =>
  fs.existsSync(localPath(relPath)) || (keyOk && fs.existsSync(backupPath(relPath)));
