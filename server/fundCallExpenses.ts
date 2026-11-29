// Étape « dépenses » : chaque appel de fonds du syndic crée sa dépense, une seule fois.
import fs from "node:fs";
import { row, tx } from "./db";
import { getDocument, listDocuments, updateDocument, type StoredDocument } from "./documentRepository";
import type { SyncReport } from "./documentSync";
import { userMessage } from "./errorMessage";
import { analyzeFundCall, extractPdfText } from "./pdfAnalysis";
import { findOrCreateCategory, upsertEntry } from "./repository";
import { isPresent } from "./storage";
import { localPath } from "./storagePaths";
import { cleanEntry, HttpError } from "./validation";

const FUND_CALL_CATEGORY = "Appel de fonds";
const isFundCall = (name: string): boolean => /appels?\s+de\s+fonds/i.test(name);

/** Montant à régler lu dans le PDF. */
async function readAmount(pdf: Buffer): Promise<number> {
  let lines: string[];
  try {
    lines = await extractPdfText(new Uint8Array(pdf));
  } catch (err) {
    // seul un fichier illisible l'est pour toujours (pas une panne, comme pdfjs qui ne se charge pas)
    const name = err instanceof Error ? err.name : "";
    if (name !== "InvalidPDFException" && name !== "PasswordException") throw err;
    throw new HttpError(422, "Impossible de lire ce PDF.");
  }
  return analyzeFundCall(lines).cents;
}

/**
 * Rattache à ce document une dépense de même date et même montant qu'aucun autre ne référence, sinon la crée.
 * Renvoie vrai si une dépense a été créée.
 */
function recordExpense(doc: StoredDocument, cents: number): boolean {
  return tx(() => {
    const entry = cleanEntry({ kind: "depense", date: doc.docDate, label: doc.name.slice(0, 80), cents });
    const category = findOrCreateCategory(doc.propertyId, FUND_CALL_CATEGORY);
    const existing = row<{ id: string }>(
      `SELECT e.id FROM entries e WHERE e.property_id = ? AND e.category_id = ? AND e.kind = 'depense'
         AND e.date = ? AND e.cents = ?
         AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.expense_entry_id = e.id) LIMIT 1`,
      doc.propertyId, category, entry.date, cents,
    );
    if (!existing) upsertEntry(entry, doc.propertyId, category);
    updateDocument(doc.id, {
      expenseStatus: existing ? "existing" : "created", expenseEntryId: existing?.id ?? entry.id, expenseCents: cents,
    });
    return !existing;
  });
}

function recordFailure(report: SyncReport, doc: StoredDocument, reason: string): void {
  updateDocument(doc.id, { expenseStatus: "failed", expenseError: reason });
  report.errors.push(`${doc.name} : ${reason}`);
}

async function processFundCall(report: SyncReport, doc: StoredDocument): Promise<void> {
  if (!doc.docDate) return recordFailure(report, doc, "Document sans date : ajoutez la dépense à la main.");
  const pdf = fs.readFileSync(localPath(doc.relPath));
  if (recordExpense(doc, await readAmount(pdf))) report.expenses++;
}

/** Traite les appels de fonds pas encore traités. Un fichier absent le sera quand il sera revenu. */
export async function createFundCallExpenses(report: SyncReport): Promise<void> {
  const pending = listDocuments().filter((d) => d.source === "syndic" && !d.expenseStatus && isFundCall(d.name));
  for (const { id } of pending) {
    // relu : son type, donc son chemin, a pu changer pendant l'analyse du précédent
    const doc = getDocument(id)!;
    if (!isPresent(localPath(doc.relPath), doc.size)) continue;
    try {
      await processFundCall(report, doc);
    } catch (err) {
      // HttpError : le document ne donnera jamais de dépense. Le reste (disque, base) sera retenté.
      if (err instanceof HttpError) recordFailure(report, doc, err.message);
      else report.errors.push(`${doc.name} : ${userMessage(err)}`);
    }
  }
}
