// Syndics du .env (noms seulement : ni adresse ni identifiant ne vont au navigateur) et choix par logement.
import { Router } from "express";
import { requireProperty } from "../repository";
import { assignSyndic } from "../syndicAssignment";
import { readSyndics } from "../syndics";
import { HttpError } from "../validation";

export const syndicsRouter = Router();

syndicsRouter.get("/syndics", (_req, res) => {
  const { syndics, problems } = readSyndics();
  res.json({ syndics: syndics.map(({ name }) => ({ name })), problems });
});

syndicsRouter.put("/properties/:id/syndic", (req, res) => {
  requireProperty(req.params.id);
  const syndic = (req.body as { syndic?: unknown } | undefined)?.syndic;
  if (syndic !== null && typeof syndic !== "string") throw new HttpError(400, "Syndic inconnu.");
  assignSyndic(req.params.id, syndic);
  res.status(204).end();
});
