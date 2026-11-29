import { randomUUID } from "node:crypto";
import { STEP, type Frequency } from "./recurrence";

export type Kind = "depense" | "recette";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// --- Validation ---------------------------------------------------------------
export function cleanName(v: unknown): string {
  if (typeof v !== "string" || !v.trim() || v.trim().length > 80) throw new HttpError(400, "Nom invalide (1 à 80 caractères).");
  return v.trim();
}
export function cleanId(v: unknown): string {
  if (typeof v !== "string" || !v || v.length > 100) throw new HttpError(400, "Identifiant invalide.");
  return v;
}
export function cleanEntry(x: any): { id: string; kind: Kind; date: string; label: string; cents: number } {
  if (!x || typeof x !== "object") throw new HttpError(400, "Opération invalide.");
  if (x.kind !== "depense" && x.kind !== "recette") throw new HttpError(400, "Type invalide.");
  if (typeof x.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x.date) || Number.isNaN(Date.parse(x.date)))
    throw new HttpError(400, "Date invalide.");
  if (!Number.isInteger(x.cents) || x.cents <= 0) throw new HttpError(400, "Montant invalide.");
  const id = typeof x.id === "string" && x.id ? x.id : randomUUID();
  const label = typeof x.label === "string" ? x.label.trim() : "";
  if (label.length > 80) throw new HttpError(400, "Libellé trop long (80 caractères maximum).");
  return { id, kind: x.kind, date: x.date, label, cents: x.cents };
}

/** AAAA-MM-JJ d'un jour qui existe (Date.parse reporterait le 30 février au mois de mars). */
export const isDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().startsWith(v);

/** Pourcentage saisi (« 33,33 », « 50 % ») en centièmes de pour cent ; null s'il est vide (= 100 %). */
export function cleanShare(v: unknown): number | null {
  if (v === null) return null;
  const text = typeof v === "string" ? v.trim().replace(/\s*%$/, "") : undefined;
  if (text === "") return null;
  const share = text && /^\d{1,3}([.,]\d{1,2})?$/.test(text) ? Math.round(Number(text.replace(",", ".")) * 100) : 0;
  if (share < 1 || share > 10_000)
    throw new HttpError(400, "La part doit être un pourcentage supérieur à 0 et au plus 100, avec deux décimales au plus.");
  return share;
}

export function cleanRule(x: any) {
  const base = cleanEntry({ ...x, date: x?.startDate, id: undefined });
  if (typeof x.frequency !== "string" || !Object.hasOwn(STEP, x.frequency)) throw new HttpError(400, "Fréquence invalide.");
  if (!Number.isInteger(x.day) || x.day < 1 || x.day > 31) throw new HttpError(400, "Jour du mois invalide (1 à 31).");
  let month: number | null = null;
  if (x.frequency === "yearly") {
    if (!Number.isInteger(x.month) || x.month < 1 || x.month > 12) throw new HttpError(400, "Mois invalide (1 à 12).");
    month = x.month;
  }
  let endDate: string | null = null;
  if (x.endDate) {
    if (!isDate(x.endDate)) throw new HttpError(400, "Date de fin invalide.");
    if (x.endDate < base.date) throw new HttpError(400, "La date de fin précède la date de début.");
    endDate = x.endDate;
  }
  return { kind: base.kind, label: base.label, cents: base.cents, startDate: base.date, frequency: x.frequency as Frequency, day: x.day as number, month, endDate };
}
