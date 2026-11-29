// Avis de taxes foncières : noms que l'application reconnaît (type de document et catégorie).
import { folderKey } from "./documentPaths";

export const TAX_NOTICE_TYPE = "Avis de taxes foncières";
export const TAX_CATEGORY = "Taxe foncière";

/** Casse ignorée (comme les dossiers) : un type déjà écrit autrement est reconnu sans être renommé. */
export const isTaxNoticeType = (name: string): boolean => folderKey(name) === folderKey(TAX_NOTICE_TYPE);

/** Pourquoi le type est verrouillé : affiché tel quel par l'interface. */
export const TAX_NOTICE_REASON =
  "« Avis de taxes foncières » ne peut être ni renommé ni supprimé : l'application reconnaît les avis à ce nom " +
  "pour créer la dépense à partir de la « Somme à payer ».";
