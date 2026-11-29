// Étape « dépenses » : chaque appel de fonds du syndic crée sa dépense, une seule fois.
import fs from "node:fs";
import { processDocuments, readPdfLines, recordExpense, type ExpenseReport } from "./documentExpense";
import { listDocuments, type StoredDocument } from "./documentRepository";
import { analyzeFundCall, analyzeOrchestraFundCall, type Analysis } from "./pdfAnalysis";
import { localPath } from "./storagePaths";
import { typeOfOrigin, type SiteType } from "./syndics";
import { HttpError } from "./validation";

const FUND_CALL_CATEGORY = "Appel de fonds";
/** La mise en page des appels de fonds dépend du logiciel du syndic. */
const READERS: Record<SiteType, (lines: string[]) => Analysis> = {
  crypto: analyzeFundCall,
  orchestra: analyzeOrchestraFundCall,
};

async function processFundCall(doc: StoredDocument): Promise<boolean> {
  // une année seule ne suffit pas à dater une dépense
  if (doc.docDate.length !== 10) throw new HttpError(422, "Document sans date : ajoutez la dépense à la main.");
  const read = READERS[typeOfOrigin(doc.origin)];
  const { cents } = read(await readPdfLines(fs.readFileSync(localPath(doc.relPath))));
  return recordExpense(doc.id, { category: FUND_CALL_CATEGORY, date: doc.docDate, cents });
}

export async function createFundCallExpenses(report: ExpenseReport): Promise<void> {
  const calls = listDocuments().filter((d) => d.source === "syndic" && d.fundCall);
  await processDocuments(report, calls.map((d) => d.id), processFundCall);
}
