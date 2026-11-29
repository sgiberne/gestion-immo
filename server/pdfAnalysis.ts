import { HttpError } from "./validation";

/** Un bloc de texte et sa position sur la page (origine en bas à gauche). */
export interface PdfItem { page: number; x: number; y: number; width: number; text: string }

export async function extractPdfItems(data: Uint8Array): Promise<PdfItem[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data, useSystemFonts: true, verbosity: 0 });
  const doc = await task.promise;
  const items: PdfItem[] = [];
  try {
    for (let page = 1; page <= doc.numPages; page++) {
      const content = await (await doc.getPage(page)).getTextContent();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        items.push({ page, x: item.transform[4], y: item.transform[5], width: item.width, text: item.str });
      }
    }
  } finally {
    await task.destroy();
  }
  return items;
}

/** Une chaîne par ligne visuelle (blocs regroupés par ordonnée), page après page. */
function toLines(items: PdfItem[]): string[] {
  const pages = new Map<number, Map<number, PdfItem[]>>();
  for (const item of items) {
    const byY = pages.get(item.page) ?? new Map<number, PdfItem[]>();
    pages.set(item.page, byY);
    const y = Math.round(item.y / 3);
    byY.set(y, [...(byY.get(y) ?? []), item]);
  }
  return [...pages.entries()].sort(([a], [b]) => a - b).flatMap(([, byY]) =>
    [...byY.entries()].sort(([a], [b]) => b - a).map(([, list]) =>
      list.sort((a, b) => a.x - b.x).map((i) => i.text).join(" ").replace(/\s+/g, " ").trim()));
}

/** Extrait le texte d'un PDF, une chaîne par ligne visuelle. */
export const extractPdfText = async (data: Uint8Array): Promise<string[]> => toLines(await extractPdfItems(data));

export const norm = (s: string): string =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s/g, " ").toUpperCase();

/** Premier montant (« 1 234,56 ») d'un texte, en centimes ; null s'il n'y en a pas. */
export function parseAmount(text: string): number | null {
  const m = /(\d{1,3}(?:[ .]\d{3})+|\d+)[,.](\d{2})(?!\d)/.exec(text.replace(/\s/g, " "));
  if (!m) return null;
  return parseInt(m[1].replace(/[ .]/g, ""), 10) * 100 + parseInt(m[2], 10);
}

export type Analysis = { label: string; cents: number };

/** Un montant positif et rien d'autre : ni signe, ni texte d'une colonne voisine. */
const AMOUNT_ALONE = /^\s*:?\s*(?:\d{1,3}(?:[ .]\d{3})+|\d+)[,.]\d{2}\s*(?:€|EUR)?\s*$/;

/**
 * Appel de fonds d'un site `orchestra` : le « Montant total de l'appel de fonds », et non le « Montant à payer »
 * (solde restant dû). Toutes les lignes de ce libellé doivent donner le même montant : illisible plutôt que mal lu.
 */
export function analyzeOrchestraFundCall(lines: string[]): Analysis {
  const found = new Set<number | null>();
  for (const line of lines) {
    const match = /MONTANT\s+TOTAL\s+DE\s+L.APPEL\s+DE\s+FONDS(.*)$/.exec(norm(line));
    if (match) found.add(AMOUNT_ALONE.test(match[1]) ? parseAmount(match[1]) : null);
  }
  const [cents] = found;
  if (found.size !== 1 || !cents)
    throw new HttpError(422, "La ligne « Montant total de l'appel de fonds » est introuvable ou ambiguë dans ce PDF.");
  return { label: "Appel de fonds", cents };
}

/** « Appel de fonds » : cherche « MONTANT A REGLER » et le montant associé, et le titre du document. */
export function analyzeFundCall(lines: string[]): Analysis {
  let cents: number | null = null;
  for (let i = 0; i < lines.length && cents === null; i++) {
    const n = norm(lines[i]);
    const at = n.search(/MONTANT\s+A\s+REGLER/);
    if (at < 0) continue;
    const after = lines[i].slice(at).replace(/^.*?REGLER|^.*?R[ée]gler/i, "");
    cents = parseAmount(after) ?? parseAmount(lines[i + 1] ?? "");
  }
  if (cents === null || cents <= 0) throw new HttpError(422, "Le terme « MONTANT A REGLER » et son montant sont introuvables dans ce PDF.");

  const title =
    lines.find((l) => /\b\d+\s*(?:er|ère|ere|e|ème|eme)?\s+appels?\s+de\s+fonds?\b/i.test(l)) ??
    lines.find((l) => /appels?\s+de\s+fonds?/i.test(l));
  const match = title && /\b\d+\s*(?:er|ère|ere|e|ème|eme)?\s+appels?\s+de\s+fonds?\b/i.exec(title);
  const label = (match ? match[0] : (title ?? "Appel de fonds")).trim().slice(0, 80);
  return { label, cents };
}
