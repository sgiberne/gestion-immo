import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Variables du fichier .env (site externe, PORT, DATA_DIR…). Les variables déjà définies dans
// l'environnement l'emportent sur le fichier. NO_ENV_FILE (tests) : le fichier est ignoré.
const envFile = path.join(root, ".env");
if (!process.env.NO_ENV_FILE && fs.existsSync(envFile)) process.loadEnvFile(envFile);

export const dataDir = process.env.DATA_DIR || path.join(root, "data");
export const backupDir = path.join(dataDir, "backups");
export const dbFile = path.join(dataDir, "immo.db");
// Documents : premier stockage, et second stockage (clé USB), vide s'il n'est pas configuré.
// Toujours absolus (un chemin relatif part de la racine du projet, pas du dossier de lancement).
export const documentsDir = path.resolve(root, process.env.DOCUMENTS_DIR || path.join(dataDir, "documents"));
export const secondStorageDir = process.env.SECOND_STORAGE_DIR ? path.resolve(root, process.env.SECOND_STORAGE_DIR) : "";
export const distDir = path.join(root, "dist");
export const port = Number(process.env.PORT || 3000);
