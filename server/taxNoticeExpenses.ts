// Avis de taxes foncières ajoutés à la main : chacun crée sa dépense, une seule fois.
import fs from "node:fs";
import { processDocuments, readPdfItems, recordExpense, type ExpenseReport } from "./documentExpense";
import { listDocuments, type StoredDocument } from "./documentRepository";
import { analyzeTaxNotice } from "./pdfAnalysis";
import { localPath } from "./storagePaths";
import { applyShare, shareOf } from "./typeShares";
import { noticeKindOf, TAX_NOTICE } from "./noticeTypes";

async function processTaxNotice(doc: StoredDocument): Promise<boolean> {
  const { cents, date } = analyzeTaxNotice(await readPdfItems(fs.readFileSync(localPath(doc.relPath))));
  // part lue après l'analyse : celle en vigueur à l'enregistrement
  const due = applyShare(cents, shareOf(doc.propertyId, doc.type));
  // shared : un même avis en deux fichiers différents ne donne qu'une dépense
  return recordExpense(doc.id, { category: TAX_NOTICE.category, date, cents: due }, { shared: true });
}

/** Traite les avis qui attendent leur dépense, ou seulement `onlyId`. */
export async function createTaxNoticeExpenses(report: ExpenseReport, onlyId?: string): Promise<void> {
  const notices = listDocuments().filter((d) =>
    d.source === "manuel" && noticeKindOf(d.type) === TAX_NOTICE && (!onlyId || d.id === onlyId));
  await processDocuments(report, notices.map((d) => d.id), processTaxNotice);
}
