// Dépense tirée d'un document PDF : commun aux appels de fonds et aux avis de taxes foncières.
import { row, tx } from "./db";
import { getDocument, updateDocument, type StoredDocument } from "./documentRepository";
import type { SyncReport } from "./documentSync";
import { userMessage } from "./errorMessage";
import { extractPdfItems, extractPdfText, type PdfItem } from "./pdfAnalysis";
import { findOrCreateCategory, upsertEntry } from "./repository";
import { isPresent } from "./storage";
import { localPath } from "./storagePaths";
import { cleanEntry, HttpError } from "./validation";

export type ExpenseReport = Pick<SyncReport, "expenses" | "errors">;

async function readPdf<T>(pdf: Buffer, extract: (data: Uint8Array) => Promise<T>): Promise<T> {
  try {
    return await extract(new Uint8Array(pdf));
  } catch (err) {
    // seul un fichier illisible l'est pour toujours (pas une panne, comme pdfjs qui ne se charge pas)
    const name = err instanceof Error ? err.name : "";
    if (name !== "InvalidPDFException" && name !== "PasswordException") throw err;
    throw new HttpError(422, "Impossible de lire ce PDF.");
  }
}

export const readPdfLines = (pdf: Buffer): Promise<string[]> => readPdf(pdf, extractPdfText);
export const readPdfItems = (pdf: Buffer): Promise<PdfItem[]> => readPdf(pdf, extractPdfItems);

/** Le document s'il attend encore sa dépense : il a pu être supprimé ou traité pendant une analyse. */
function pendingDocument(id: string): StoredDocument | undefined {
  const doc = getDocument(id);
  return doc && !doc.expenseStatus ? doc : undefined;
}

/**
 * Rattache au document une dépense de même logement, catégorie, date et montant, sinon la crée. Sans
 * `shared`, une dépense qu'un autre document référence déjà ne compte pas. Renvoie vrai si elle est créée.
 */
export function recordExpense(
  docId: string, e: { category: string; date: string; cents: number }, { shared = false } = {},
): boolean {
  return tx(() => {
    const doc = pendingDocument(docId);
    if (!doc) return false;
    const entry = cleanEntry({ kind: "depense", date: e.date, label: doc.name.slice(0, 80), cents: e.cents });
    const category = findOrCreateCategory(doc.propertyId, e.category);
    const unreferenced = shared ? "" : "AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.expense_entry_id = e.id)";
    const existing = row<{ id: string }>(
      `SELECT e.id FROM entries e WHERE e.property_id = ? AND e.category_id = ? AND e.kind = 'depense'
         AND e.date = ? AND e.cents = ? ${unreferenced} LIMIT 1`,
      doc.propertyId, category, entry.date, entry.cents,
    );
    if (!existing) upsertEntry(entry, doc.propertyId, category);
    updateDocument(doc.id, {
      expenseStatus: existing ? "existing" : "created", expenseEntryId: existing?.id ?? entry.id, expenseCents: entry.cents,
    });
    return !existing;
  });
}

function recordFailure(report: ExpenseReport, id: string, reason: string): void {
  const doc = pendingDocument(id);
  if (!doc) return;
  updateDocument(doc.id, { expenseStatus: "failed", expenseError: reason });
  report.errors.push(`${doc.name} : ${reason}`);
}

/**
 * Applique `process` (vrai = dépense créée) aux documents qui attendent leur dépense. Un fichier absent sera
 * traité quand il sera revenu.
 */
export async function processDocuments(
  report: ExpenseReport, ids: string[], process: (doc: StoredDocument) => Promise<boolean>,
): Promise<void> {
  for (const id of ids) {
    // relu : son type, donc son chemin, a pu changer pendant l'analyse du précédent
    const doc = pendingDocument(id);
    if (!doc || !isPresent(localPath(doc.relPath), doc.size)) continue;
    try {
      if (await process(doc)) report.expenses++;
    } catch (err) {
      // HttpError : le document ne donnera jamais de dépense. Le reste (disque, base) sera retenté.
      if (err instanceof HttpError) recordFailure(report, id, err.message);
      else report.errors.push(`${doc.name} : ${userMessage(err)}`);
    }
  }
}
