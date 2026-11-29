// Avis ajoutés à la main (taxes foncières, assurance habitation) : chacun crée sa dépense, une seule fois.
import fs from "node:fs";
import { processDocuments, readPdfItems, recordExpense, type ExpenseReport } from "./documentExpense";
import { listDocuments, type StoredDocument } from "./documentRepository";
import { noticeKindOf } from "./noticeTypes";
import { localPath } from "./storagePaths";
import { applyShare, shareOf } from "./typeShares";

async function processNotice(doc: StoredDocument): Promise<boolean> {
  const kind = noticeKindOf(doc.type)!; // seuls des documents d'un type d'avis sont passés ici
  const { cents, date } = kind.analyze(await readPdfItems(fs.readFileSync(localPath(doc.relPath))));
  // part lue après l'analyse : celle en vigueur à l'enregistrement
  const due = applyShare(cents, shareOf(doc.propertyId, doc.type));
  // shared : un même avis en deux fichiers différents ne donne qu'une dépense
  return recordExpense(doc.id, { category: kind.category, date, cents: due }, { shared: true });
}

/** Traite les avis qui attendent leur dépense, ou seulement `onlyId`. */
export async function createNoticeExpenses(report: ExpenseReport, onlyId?: string): Promise<void> {
  const notices = listDocuments().filter((d) =>
    d.source === "manuel" && noticeKindOf(d.type) && (!onlyId || d.id === onlyId));
  await processDocuments(report, notices.map((d) => d.id), processNotice);
}
