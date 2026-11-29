// Lecture des avis (taxes foncières, assurance habitation) d'après la position des blocs de texte.
import { norm, type PdfItem } from "./pdfAnalysis";
import { HttpError, isDate } from "./validation";

// Chaque motif couvre un bloc entier : une phrase qui cite le terme, ou un nombre voisin, n'est jamais pris.
/** « 1 094,00 € ». Un « 0 » suivi de chiffres est la fin d'un montant coupé : refusé. L'avis d'assurance
 *  restitue « € » par « ¤ ». */
const EUROS = /^[\s:]*(?!0\d)(\d{1,3}(?:[ .]\d{3})+|\d+),(\d{2})\s*[€¤]\s*$/;
/** Le terme seul, ou suivi de son montant. */
const AMOUNT_LABEL = /^\s*SOMME A PAYER(?![A-Z])(.*)$/;
const DUE_DATE = /^\s*DATE LIMITE DE PAIEMENT\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})\s*$/;
/** Distance maximale, en points, entre le terme et le montant placé dessous. */
const BELOW = 60;
/** Un bloc qui a l'air d'un montant, quelle que soit son écriture. */
const LOOKS_LIKE_AMOUNT = /[€¤]|\d[,.]\d{2}(?!\d)/;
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

/** JJ/MM/AAAA capturés → AAAA-MM-JJ, ou "". */
const isoDate = (m: RegExpExecArray | null | undefined): string => (m ? `${m[3]}-${m[2]}-${m[1]}` : "");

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
  const date = isoDate(due);
  if (!isDate(date)) throw new HttpError(422, "« Date limite de paiement » introuvable dans ce PDF.");
  return { cents, date };
}

/** Le terme seul, et la date écrite sous lui. */
const INSURANCE_LABEL = /^\s*MONTANT A PAYER\s*:?\s*$/;
const BEFORE_DATE = /^\s*AVANT LE (\d{2})\/(\d{2})\/(\d{4})\s*$/;
/** Écart de hauteur maximal, en points, entre le terme et le montant placé à sa droite. */
const SAME_ROW = 12;

/** Le « Montant à payer » suivi à sa droite d'un montant, et d'un seul ; plusieurs candidats sont refusés. */
function insuranceAmount(items: PdfItem[]): { label: PdfItem; cents: number } | null {
  const candidates = items.filter((i) => INSURANCE_LABEL.test(norm(i.text))).flatMap((label) => {
    const beside = items.filter((i) => i.page === label.page && Math.abs(i.y - label.y) <= SAME_ROW &&
      i.x >= label.x + label.width && LOOKS_LIKE_AMOUNT.test(i.text));
    return beside.length ? [{ label, beside }] : [];
  });
  if (!candidates.length) return null;
  if (candidates.length > 1 || candidates[0].beside.length > 1)
    throw new HttpError(422, "Plusieurs montants à côté de « Montant à payer » : aucune dépense créée.");
  const { label, beside: [amount] } = candidates[0];
  const cents = isCut(amount, items) ? null : euros(amount.text);
  return cents === null ? null : { label, cents };
}

/** Avis d'échéance d'assurance habitation : « Montant à payer » et « avant le JJ/MM/AAAA ». */
export function analyzeHomeInsurance(items: PdfItem[]): { cents: number; date: string } {
  const found = insuranceAmount(items);
  if (!found) throw new HttpError(422, "Le terme « Montant à payer » et son montant sont introuvables dans ce PDF.");
  const { label, cents } = found;
  if (cents <= 0) throw new HttpError(422, "Le montant à payer est nul : aucune dépense.");
  const dates = items
    .filter((i) => i.page === label.page && i.y < label.y && label.y - i.y <= BELOW &&
      i.x < label.x + label.width && i.x + i.width > label.x)
    .map((i) => BEFORE_DATE.exec(norm(i.text)))
    .filter((m) => m !== null);
  // deux dates possibles : on ne choisit pas
  const date = dates.length === 1 ? isoDate(dates[0]) : "";
  if (!isDate(date)) throw new HttpError(422, "La date « avant le » est introuvable dans ce PDF.");
  return { cents, date };
}
