// Ce que la page Documents dit du syndic : l'origine de chaque document et les avertissements.
import type { DocumentList, DocumentRow } from "../types";

/** Texte de la colonne « Source » (non échappé). */
export const sourceText = (d: Pick<DocumentRow, "source" | "syndicName">): string =>
  d.source === "manuel" ? "manuel" : d.syndicName ? `Syndic · ${d.syndicName}` : "Syndic";

export function syndicWarnings({ syndic, syndicMissing, lastCheckError }: Pick<DocumentList, "syndic" | "syndicMissing" | "lastCheckError">): string[] {
  if (syndic === null) return [];
  if (syndicMissing)
    return [`Syndic « ${syndic} » introuvable ou incomplet dans le fichier .env : rien n'est téléchargé. Voyez la page Logements.`];
  return lastCheckError ? [`Dernière vérification du syndic en échec : ${lastCheckError}`] : [];
}
