// Types de documents : liste, ajout, renommage, suppression.
import { Router } from "express";
import { secondStorageDir } from "../config";
import { run } from "../db";
import { snapshotDatabase } from "../dbSnapshot";
import { moveToType } from "../documentMove";
import { listDocuments } from "../documentRepository";
import { addType, assertNameFree, listTypes, requireType } from "../documentTypes";
import { cleanName, HttpError } from "../validation";

export const documentTypesRouter = Router();

documentTypesRouter.get("/document-types", (_req, res) => {
  res.json(listTypes().map(({ id, name, documentCount }) => ({ id, name, documentCount })));
});

documentTypesRouter.post("/document-types", (req, res) => {
  const type = addType(cleanName((req.body as { name?: unknown } | undefined)?.name));
  snapshotDatabase(secondStorageDir);
  res.status(201).json({ id: type.id });
});

// Renommer déplace les documents du type, de tous les logements, dans le dossier du nouveau nom.
documentTypesRouter.put("/document-types/:id", (req, res) => {
  const type = requireType(req.params.id);
  const name = cleanName((req.body as { name?: unknown } | undefined)?.name);
  if (name !== type.name) {
    assertNameFree(name, type.id);
    moveToType(listDocuments().filter((d) => d.type === type.name), name,
      () => void run("UPDATE document_types SET name = ? WHERE id = ?", name, type.id));
    snapshotDatabase(secondStorageDir);
  }
  res.status(204).end();
});

documentTypesRouter.delete("/document-types/:id", (req, res) => {
  const type = requireType(req.params.id);
  if (listTypes().some((t) => t.id === type.id && t.documentCount > 0))
    throw new HttpError(409, "Ce type contient des documents : suppression impossible.");
  run("DELETE FROM document_types WHERE id = ?", type.id);
  snapshotDatabase(secondStorageDir);
  res.status(204).end();
});
