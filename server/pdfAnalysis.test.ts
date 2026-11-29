import { describe, expect, it } from "vitest";
import { pdfWithLines, taxNoticeLines } from "./fixtures/data";
import { analyzeFundCall, analyzeTaxNotice, extractPdfItems, extractPdfText, parseAmount, type PdfItem } from "./pdfAnalysis";

describe("parseAmount", () => {
  it("lit les formats français", () => {
    expect(parseAmount("1 234,56 EUR")).toBe(123456);
    expect(parseAmount("1 234,56")).toBe(123456);
    expect(parseAmount("987,50")).toBe(98750);
    expect(parseAmount("pas de montant")).toBeNull();
  });
});

describe("analyzeFundCall", () => {
  it("trouve le montant sur la même ligne et le titre", () => {
    expect(analyzeFundCall(["Copropriete X", "1er appel de fonds", "MONTANT A REGLER : 1 234,56 EUR"]))
      .toEqual({ label: "1er appel de fonds", cents: 123456 });
  });
  it("trouve le montant sur la ligne suivante, tolère accents et casse", () => {
    expect(analyzeFundCall(["Montant à régler", "450,00"]).cents).toBe(45000);
  });
  it("titre par défaut", () => {
    expect(analyzeFundCall(["MONTANT A REGLER 10,00"]).label).toBe("Appel de fonds");
  });
  it("refuse un document sans montant", () => {
    expect(() => analyzeFundCall(["rien ici"])).toThrow(/introuvables/);
  });
});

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

describe("extractPdfText", () => {
  it("lit les accents et « € » d'un PDF de test", async () => {
    expect(await extractPdfText(new Uint8Array(pdfWithLines(taxNoticeLines())))).toEqual(taxNoticeLines());
  });

  it("extrait les lignes d'un vrai PDF", async () => {
    const lines = await extractPdfText(new Uint8Array(pdfWithLines(["2e appel de fonds", "MONTANT A REGLER 99,90"])));
    expect(lines).toEqual(["2e appel de fonds", "MONTANT A REGLER 99,90"]);
  });
});
