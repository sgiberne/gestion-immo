// Fichiers des deux stockages : écriture atomique, présence, état du second stockage (clé USB).
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { HttpError } from "./validation";

/** Fichier témoin, créé une fois à la main sur la clé : sans lui, rien n'y est lu ni écrit. */
export const MARKER = ".gestion-immo-cle";

export type SecondStorage = "ok" | "non-configure" | "absent" | "autre-base";

/**
 * État du second stockage. Un témoin vide reçoit l'identifiant de la base ; un autre identifiant signifie
 * que la clé contient la sauvegarde d'une autre base. Le dossier `dir` n'est jamais créé.
 */
export function secondStorageState(dir: string, dbId: string): SecondStorage {
  if (!dir) return "non-configure";
  const marker = path.join(dir, MARKER);
  try {
    const owner = fs.readFileSync(marker, "utf8").trim();
    if (owner) return owner === dbId ? "ok" : "autre-base";
    // forcé sur le disque : une clé retirée trop tôt garderait un témoin vide, adoptable par une autre base
    fs.writeFileSync(marker, dbId, { flush: true });
    return "ok";
  } catch {
    return "absent";
  }
}

/**
 * Crée le dossier de `file`. Avec `root` (la clé), le témoin doit être là et seuls les dossiers situés
 * sous `root` sont créés : clé démontée, rien n'est écrit à sa place sur la carte.
 */
function makeParent(file: string, root?: string): void {
  const parent = path.dirname(file);
  if (!root) return void fs.mkdirSync(parent, { recursive: true });
  if (!fs.existsSync(path.join(root, MARKER))) throw new HttpError(409, "Clé absente.");
  let dir = root;
  for (const part of path.relative(root, parent).split(path.sep).filter(Boolean)) {
    dir = path.join(dir, part);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
  }
}

const TEMPORARY = /^\.tmp-[0-9a-f]{8}$/;

/** Efface les fichiers temporaires laissés par une coupure ou un retrait de la clé en cours d'écriture. */
export function removeTemporaries(dir: string): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) removeTemporaries(full);
    else if (TEMPORARY.test(entry.name)) fs.rmSync(full, { force: true });
  }
}

/** Force l'entrée de répertoire sur le disque (la clé ne journalise pas) ; sans effet là où c'est impossible. */
function syncFolder(dir: string): void {
  try {
    const fd = fs.openSync(dir, "r");
    try {
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // certains systèmes de fichiers refusent : le contenu du fichier, lui, est déjà sur le disque
  }
}

/** Produit un fichier sous un nom temporaire, le force sur le disque, puis le renomme. */
function atomically(file: string, root: string | undefined, produce: (tmp: string) => void): void {
  makeParent(file, root);
  const tmp = path.join(path.dirname(file), `.tmp-${randomUUID().slice(0, 8)}`);
  try {
    produce(tmp);
    // sans fsync, une clé retirée peu après pourrait n'avoir qu'un fichier vide
    const fd = fs.openSync(tmp, "r+");
    try {
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
    syncFolder(path.dirname(file));
  } catch (err) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // clé retirée : l'erreur d'origine est la plus utile ; removeTemporaries repassera
    }
    throw err;
  }
}

export const writeFileAtomic = (file: string, data: Buffer, root?: string): void =>
  atomically(file, root, (tmp) => fs.writeFileSync(tmp, data));

export const copyFileAtomic = (from: string, to: string, root?: string): void =>
  atomically(to, root, (tmp) => {
    fs.copyFileSync(from, tmp);
    fs.chmodSync(tmp, 0o644);
  });

/** Un document est présent si le fichier existe avec la taille enregistrée. */
export function isPresent(file: string, size: number): boolean {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size === size;
  } catch {
    return false;
  }
}
