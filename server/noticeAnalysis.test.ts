import { describe, expect, it } from "vitest";
import { insuranceBlocks, pdfWithBlocks, pdfWithLines, taxNoticeLines } from "./fixtures/data";
import { analyzeHomeInsurance, analyzeTaxNotice } from "./noticeAnalysis";
import { extractPdfItems, type PdfItem } from "./pdfAnalysis";

describe("analyzeTaxNotice", () => {
  const item = (text: string, x: number, y: number, width = 60, page = 1): PdfItem => ({ page, x, y, width, text });
  const label = item("Somme à payer", 446, 540, 89);
  const due = item("Date limite de paiement : 15/10/2026", 400, 480, 180);
  const amount = (text: string): PdfItem => item(text, 469, 518, 66);
  const missing = "Le terme « Somme à payer » et son montant sont introuvables dans ce PDF.";

  it("lit le montant placé sous « Somme à payer » et la date limite", () => {
    expect(analyzeTaxNotice([label, amount("1 094,00 €"), due])).toEqual({ cents: 109400, date: "2026-10-15" });
    expect(analyzeTaxNotice([label, amount("12\u202f345,67 €"), due]).cents).toBe(1234567);
    expect(analyzeTaxNotice([item("Somme à payer : 580,00 €", 50, 540, 150), due]).cents).toBe(58000);
  });

  it("ne colle pas au montant un nombre voisin de la même ligne", () => {
    expect(analyzeTaxNotice([label, item("194", 300, 518, 20), amount("580,00 €"), due]).cents).toBe(58000);
  });

  it("ignore un montant d'une autre colonne et un texte sans montant", () => {
    const others = [item("32,00 €", 100, 525, 40), item("NEVERS 221", 480, 522, 50)];
    expect(analyzeTaxNotice([label, ...others, amount("99,00 €"), due]).cents).toBe(9900);
    expect(() => analyzeTaxNotice([label, ...others, due])).toThrow(missing);
  });

  it("refuse plutôt que de prendre un montant plus bas quand le premier est écrit autrement", () => {
    for (const first of ["1 094 €", "12,50", "dont frais de gestion 32,00 €"])
      expect(() => analyzeTaxNotice([label, amount(first), item("32,00 €", 469, 500, 40), due])).toThrow(missing);
  });

  it("ne prend pas un montant trop loin, au-dessus ou sur une autre page", () => {
    for (const far of [item("10,00 €", 469, 400), item("10,00 €", 469, 560), item("10,00 €", 469, 518, 60, 2)])
      expect(() => analyzeTaxNotice([label, far, due])).toThrow(missing);
  });

  it("refuse un avis sans terme, de montant nul ou sans date limite valide", () => {
    expect(() => analyzeTaxNotice([amount("10,00 €"), due])).toThrow(missing);
    expect(() => analyzeTaxNotice([label, amount("0,00 €"), due])).toThrow("La somme à payer est nulle : aucune dépense.");
    expect(() => analyzeTaxNotice([label, amount("10,00 €")])).toThrow("« Date limite de paiement » introuvable dans ce PDF.");
    expect(() => analyzeTaxNotice([label, amount("10,00 €"), item("Date limite de paiement : 31/02/2026", 400, 480, 180)]))
      .toThrow("Date limite de paiement");
  });

  it("ne prend pas pour libellé une phrase qui cite le terme ou la date limite", () => {
    const sentences = [
      item("Le détail de la somme à payer figure ci-dessous", 400, 700, 300), item("32,00 €", 469, 680, 40),
      item("Avant la date limite de paiement : 01/01/2026, vous pouvez adhérer", 100, 600, 400),
    ];
    expect(analyzeTaxNotice([...sentences, label, amount("99,00 €"), item("NEVERS", 100, 480), due]))
      .toEqual({ cents: 9900, date: "2026-10-15" });
  });

  it("refuse un montant coupé en deux blocs plutôt que d'en lire la fin", () => {
    expect(() => analyzeTaxNotice([label, item("1", 461, 518, 6), item("094,00 €", 469, 518, 60), due])).toThrow(missing);
    expect(() => analyzeTaxNotice([label, amount("094,00 €"), due])).toThrow(missing);
    expect(() => analyzeTaxNotice([label, item("12.", 454, 518, 14), amount("345,00 €"), due])).toThrow(missing);
    expect(() => analyzeTaxNotice([label, item("12", 455, 518, 12), item("345,00 €", 469, 518, 60), due])).toThrow(missing);
  });

  it("refuse si un montant suit le terme sur sa ligne, dans un autre bloc", () => {
    expect(() => analyzeTaxNotice([label, item("1 094,00 €", 600, 540), amount("32,00 €"), due])).toThrow(missing);
  });

  it("ne s'enlise pas sur une longue référence de la ligne du montant", () => {
    const reference = item(`${"1".repeat(32)}x`, 100, 518, 200);
    const start = performance.now();
    expect(analyzeTaxNotice([label, reference, amount("99,00 €"), due]).cents).toBe(9900);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it("lit un vrai PDF", async () => {
    const items = await extractPdfItems(new Uint8Array(pdfWithLines(taxNoticeLines())));
    expect(analyzeTaxNotice(items)).toEqual({ cents: 109400, date: "2026-10-15" });
  });
});

describe("analyzeHomeInsurance", () => {
  const item = (text: string, x: number, y: number, width = 60): PdfItem => ({ page: 1, x, y, width, text });
  const label = item("MONTANT À PAYER", 333, 567, 106);
  const due = item("avant le 06/07/2026", 341, 555, 89);
  const amount = (text: string, y = 560): PdfItem => item(text, 503, y, 55);
  const missing = "Le terme « Montant à payer » et son montant sont introuvables dans ce PDF.";

  it("lit le montant à droite du terme et la date « avant le »", () => {
    expect(analyzeHomeInsurance([label, due, amount("218,88 ¤")])).toEqual({ cents: 21888, date: "2026-07-06" });
    expect(analyzeHomeInsurance([label, due, amount("1 218,88 €")]).cents).toBe(121888);
  });

  it("refuse une autre disposition ou un montant douteux", () => {
    for (const blocks of [
      [due, amount("218,88 ¤")], [label, due], [label, due, item("218,88 ¤", 333, 540, 55)], [label, due, amount("218 ¤")],
      [label, due, item("1", 495, 560, 6), amount("094,00 ¤")], [label, due, item("1", 495, 560, 6), amount("218,88 ¤")],
    ]) expect(() => analyzeHomeInsurance(blocks), blocks.map((b) => b.text).join("|")).toThrow(missing);
    expect(() => analyzeHomeInsurance([label, due, amount("0,00 ¤")])).toThrow("Le montant à payer est nul : aucune dépense.");
  });

  it("refuse un avis sans date « avant le » valide sous le terme", () => {
    for (const dates of [[], [item("avant le 31/02/2026", 341, 555, 89)], [item("avant le 06/07/2026", 40, 555, 89)]])
      expect(() => analyzeHomeInsurance([label, ...dates, amount("218,88 ¤")]))
        .toThrow("La date « avant le » est introuvable dans ce PDF.");
  });

  it("refuse deux « Montant à payer » suivis chacun d'un montant", () => {
    const second = [item("MONTANT À PAYER", 333, 200, 106), item("99,00 ¤", 503, 193, 55)];
    const several = "Plusieurs montants à côté de « Montant à payer » : aucune dépense créée.";
    expect(() => analyzeHomeInsurance([label, due, amount("218,88 ¤"), ...second])).toThrow(several);
    expect(() => analyzeHomeInsurance([label, due, amount("218,88 ¤"), item("12,00 ¤", 450, 566, 40)])).toThrow(several);
    // le terme répété sans montant à côté ne gêne pas
    expect(analyzeHomeInsurance([second[0], label, due, amount("218,88 ¤")]).cents).toBe(21888);
  });

  it("refuse deux dates « avant le » sous le terme", () => {
    const other = item("avant le 20/06/2026", 341, 530, 89);
    expect(() => analyzeHomeInsurance([label, other, due, amount("218,88 ¤")]))
      .toThrow("La date « avant le » est introuvable dans ce PDF.");
  });

  it("lit un vrai PDF", async () => {
    const items = await extractPdfItems(new Uint8Array(pdfWithBlocks(insuranceBlocks())));
    expect(analyzeHomeInsurance(items)).toEqual({ cents: 21888, date: "2026-07-06" });
  });
});
