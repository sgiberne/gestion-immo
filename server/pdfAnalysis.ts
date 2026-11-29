import { HttpError, isDate } from "./validation";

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

const norm = (s: string): string =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s/g, " ").toUpperCase();

/** Premier montant (« 1 234,56 ») d'un texte, en centimes ; null s'il n'y en a pas. */
export function parseAmount(text: string): number | null {
  const m = /(\d{1,3}(?:[ .]\d{3})+|\d+)[,.](\d{2})(?!\d)/.exec(text.replace(/\s/g, " "));
  if (!m) return null;
  return parseInt(m[1].replace(/[ .]/g, ""), 10) * 100 + parseInt(m[2], 10);
}

export type Analysis = { label: string; cents: number };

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

// Chaque motif couvre un bloc entier : une phrase qui cite le terme, ou un nombre voisin, n'est jamais pris.
/** « 1 094,00 € ». Un « 0 » suivi de chiffres est la fin d'un montant coupé : refusé. */
const EUROS = /^[\s:]*(?!0\d)(\d{1,3}(?:[ .]\d{3})+|\d+),(\d{2})\s*€\s*$/;
/** Le terme seul, ou suivi de son montant. */
const AMOUNT_LABEL = /^\s*SOMME A PAYER(?![A-Z])(.*)$/;
const DUE_DATE = /^\s*DATE LIMITE DE PAIEMENT\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})\s*$/;
/** Distance maximale, en points, entre le terme et le montant placé dessous. */
const BELOW = 60;
/** Un bloc qui a l'air d'un montant, quelle que soit son écriture. */
const LOOKS_LIKE_AMOUNT = /€|\d[,.]\d{2}(?!\d)/;
/** Écart maximal, en points, entre deux morceaux d'un même nombre. */
const GLUED = 8;

const euros = (text: string): number | null => {
  const m = EUROS.exec(norm(text));
  return m ? parseInt(m[1].replace(/[ .]/g, ""), 10) * 100 + parseInt(m[2], 10) : null;
};

/** Des chiffres collés à gauche : le bloc n'est que la fin d'un montant coupé en deux. */
const isCut = (block: PdfItem, items: PdfItem[]): boolean =>
  items.some((i) => i.page === block.page && Math.abs(i.y - block.y) < 2 &&
    Math.abs(block.x - (i.x + i.width)) <= GLUED && /^\d[\d .]*$/.test(norm(i.text).trim()));

/**
 * Le montant est un bloc de texte à part, sous « Somme à payer » et dans la même colonne (ou à sa suite dans le
 * même bloc). La position évite de lui coller un nombre voisin ou de prendre celui d'une autre colonne.
 */
function amountToPay(items: PdfItem[]): number | null {
  for (const label of items) {
    const rest = AMOUNT_LABEL.exec(norm(label.text))?.[1];
    if (rest === undefined) continue;
    if (/^[\s:]*$/.test(rest)) {
      // un montant à la suite du terme : autre mise en page, celui de dessous ne serait pas la somme à payer
      const beside = items.some((i) => i.page === label.page && Math.abs(i.y - label.y) < 2 &&
        i.x >= label.x + label.width && LOOKS_LIKE_AMOUNT.test(i.text));
      if (beside) return null;
      const below = items
        .filter((i) => i.page === label.page && i.y < label.y && label.y - i.y <= BELOW &&
          i.x < label.x + label.width && i.x + i.width > label.x && LOOKS_LIKE_AMOUNT.test(i.text))
        .sort((a, b) => b.y - a.y)[0];
      // le plus proche seulement : s'il est illisible, un montant plus bas n'est pas la somme à payer
      if (below) return isCut(below, items) ? null : euros(below.text);
    } else if (euros(rest) !== null) {
      return euros(rest);
    }
  }
  return null;
}

/** Avis de taxes foncières : « Somme à payer » et « Date limite de paiement » (AAAA-MM-JJ). */
export function analyzeTaxNotice(items: PdfItem[]): { cents: number; date: string } {
  const cents = amountToPay(items);
  if (cents === null) throw new HttpError(422, "Le terme « Somme à payer » et son montant sont introuvables dans ce PDF.");
  if (cents <= 0) throw new HttpError(422, "La somme à payer est nulle : aucune dépense.");
  const due = items.map((i) => DUE_DATE.exec(norm(i.text))).find((m) => m !== null);
  const date = due ? `${due[3]}-${due[2]}-${due[1]}` : "";
  if (!isDate(date)) throw new HttpError(422, "« Date limite de paiement » introuvable dans ce PDF.");
  return { cents, date };
}
