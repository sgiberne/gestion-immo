// Étape « dépenses » : chaque appel de fonds du syndic crée sa dépense, une seule fois.
import fs from "node:fs";
import { processDocuments, readPdfLines, recordExpense, type ExpenseReport } from "./documentExpense";
import { listDocuments, type StoredDocument } from "./documentRepository";
import { analyzeFundCall } from "./pdfAnalysis";
import { localPath } from "./storagePaths";
import { typeOfOrigin } from "./syndics";
import { HttpError } from "./validation";

const FUND_CALL_CATEGORY = "Appel de fonds";
const isFundCall = (name: string): boolean => /appels?\s+de\s+fonds/i.test(name);

async function processFundCall(doc: StoredDocument): Promise<boolean> {
  if (!doc.docDate) throw new HttpError(422, "Document sans date : ajoutez la dépense à la main.");
  const { cents } = analyzeFundCall(await readPdfLines(fs.readFileSync(localPath(doc.relPath))));
  return recordExpense(doc.id, { category: FUND_CALL_CATEGORY, date: doc.docDate, cents });
}

export async function createFundCallExpenses(report: ExpenseReport): Promise<void> {
  // ce lecteur de montant ne connaît que les appels des sites `crypto`
  const calls = listDocuments()
    .filter((d) => d.source === "syndic" && isFundCall(d.name) && typeOfOrigin(d.origin) === "crypto");
  await processDocuments(report, calls.map((d) => d.id), processFundCall);
}
