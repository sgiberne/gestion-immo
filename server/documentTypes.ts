// Types de documents : liste gérée par l'utilisateur, rattachée aux classeurs du syndic.
import { randomUUID } from "node:crypto";
import { row, rows, run } from "./db";
import { folderKey } from "./documentPaths";
import { HttpError } from "./validation";

export interface DocumentType { id: string; name: string; syndicFolder: string | null }

const SELECT = "SELECT id, name, syndic_folder AS syndicFolder FROM document_types";

/** Tous les types, par nom, avec leur nombre de documents (tous logements). */
export function listTypes(): (DocumentType & { documentCount: number })[] {
  return rows<DocumentType & { documentCount: number }>(
    `SELECT id, name, syndic_folder AS syndicFolder,
            (SELECT COUNT(*) FROM documents d WHERE d.type = t.name) AS documentCount
     FROM document_types t`,
  ).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export function requireType(id: string): DocumentType {
  const type = row<DocumentType>(`${SELECT} WHERE id = ?`, id);
  if (!type) throw new HttpError(404, "Type introuvable.");
  return type;
}

const sameFolder = (name: string, exceptId?: string): DocumentType | undefined => {
  const key = folderKey(name);
  return rows<DocumentType>(SELECT).find((t) => t.id !== exceptId && folderKey(t.name) === key);
};

const looseKey = (name: string): string => folderKey(name).normalize("NFD").replace(/\p{M}/gu, "");

/** Deux types ne peuvent pas partager un nom de dossier (casse ignorée). */
export function assertNameFree(name: string, exceptId?: string): void {
  if (sameFolder(name, exceptId)) throw new HttpError(409, "Ce type existe déjà.");
}

export function addType(name: string, syndicFolder: string | null = null): DocumentType {
  assertNameFree(name);
  const type = { id: randomUUID(), name, syndicFolder };
  run("INSERT INTO document_types (id, name, syndic_folder) VALUES (?, ?, ?)", type.id, name, syndicFolder);
  return type;
}

/** Nom du type des documents d'un classeur du syndic (suit les renommages), créé au besoin. */
export function typeForFolder(folder: string): string {
  const name = folder.trim().slice(0, 80).trim() || "Sans classeur";
  // le site peut changer la casse ou les espaces d'un classeur : on compare comme des dossiers, puis, d'un
  // syndic à l'autre, sans les accents. Une écriture identique l'emporte.
  const types = rows<DocumentType>(SELECT);
  const linked = (key: (s: string) => string): DocumentType | undefined =>
    types.find((t) => t.syndicFolder !== null && key(t.syndicFolder) === key(folder));
  const named = (key: (s: string) => string): DocumentType | undefined => types.find((t) => key(t.name) === key(name));
  /** Le seul type qui convient sans les accents : entre plusieurs, aucun n'est choisi au hasard. */
  const only = (): DocumentType | undefined => {
    const close = types.filter((t) => looseKey(t.name) === looseKey(name)
      || (t.syndicFolder !== null && looseKey(t.syndicFolder) === looseKey(folder)));
    return close.length === 1 ? close[0] : undefined;
  };
  const exact = linked(folderKey);
  if (exact) return exact.name;
  const found = named(folderKey) ?? only();
  if (!found) return addType(name, folder).name;
  if (!found.syndicFolder) run("UPDATE document_types SET syndic_folder = ? WHERE id = ?", folder, found.id);
  return found.name;
}
