// Types d'avis reconnus : un document de ce type, ajouté à la main, crée sa dépense. Leur type est verrouillé.
import { folderKey } from "./documentPaths";
import { analyzeHomeInsurance, analyzeTaxNotice } from "./noticeAnalysis";
import type { PdfItem } from "./pdfAnalysis";

export interface NoticeKind {
  /** Nom du type de document. */
  type: string;
  /** Catégorie des dépenses créées. */
  category: string;
  /** Pourquoi le type est verrouillé : affiché tel quel par l'interface. */
  reason: string;
  /** « avis de … », pour les messages. */
  asNotice: string;
  /** Montant (centimes) et date d'échéance lus dans l'avis ; lève une HttpError s'ils sont introuvables. */
  analyze(items: PdfItem[]): { cents: number; date: string };
}

const locked = (type: string, amountTerm: string): string =>
  `« ${type} » ne peut être ni renommé ni supprimé : l'application reconnaît les avis à ce nom ` +
  `pour créer la dépense à partir ${amountTerm}.`;

export const TAX_NOTICE: NoticeKind = {
  type: "Avis de taxes foncières",
  category: "Taxe foncière",
  reason: locked("Avis de taxes foncières", "de la « Somme à payer »"),
  asNotice: "avis de taxes foncières",
  analyze: analyzeTaxNotice,
};

export const HOME_INSURANCE: NoticeKind = {
  type: "Assurance habitation",
  category: "Assurance habitation",
  reason: locked("Assurance habitation", "du « Montant à payer »"),
  asNotice: "avis d'assurance habitation",
  analyze: analyzeHomeInsurance,
};

export const NOTICE_KINDS: readonly NoticeKind[] = [TAX_NOTICE, HOME_INSURANCE];

/** Casse ignorée (comme les dossiers) : un type déjà écrit autrement est reconnu sans être renommé. */
export const noticeKindOf = (typeName: string): NoticeKind | undefined =>
  NOTICE_KINDS.find((k) => folderKey(k.type) === folderKey(typeName));
