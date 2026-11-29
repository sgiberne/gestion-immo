// Requêtes vers un site de syndic : délai, erreurs en français, contrôle des PDF.
import { HttpError } from "../validation";

const TIMEOUT_MS = 20_000;

const silent = (): HttpError => new HttpError(502, "Le site externe ne répond pas.");

export async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw silent();
  }
}

/** Le corps d'une réponse ; la coupure ou le délai dépassé pendant sa lecture est une panne du site. */
export async function readBody<T>(reading: Promise<T>): Promise<T> {
  try {
    return await reading;
  } catch {
    throw silent();
  }
}

/** La réponse si le site a accepté la requête. */
export async function accepted(res: Response): Promise<Response> {
  if (res.ok) return res;
  await res.body?.cancel();
  throw new HttpError(502, `Le site externe a refusé la requête (code ${res.status}).`);
}

export async function pdfBody(res: Response): Promise<Buffer> {
  const buffer = Buffer.from(await readBody(res.arrayBuffer()));
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new HttpError(502, "Le site externe n'a pas renvoyé un PDF.");
  return buffer;
}

export const refusedLogin = (): HttpError => new HttpError(502, "Le site externe a refusé les identifiants du fichier .env.");
