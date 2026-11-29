// Message en français à montrer pour une erreur ; le détail technique va dans le journal du serveur.
import { HttpError } from "./validation";

export function userMessage(err: unknown): string {
  if (err instanceof HttpError) return err.message;
  console.warn(err instanceof Error ? err.message : err);
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^E[A-Z]+$/.test(code)
    ? `Lecture ou écriture impossible (${code}).`
    : "Erreur inattendue (détail dans le journal du serveur).";
}
