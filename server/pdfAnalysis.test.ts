import { describe, expect, it } from "vitest";
import { pdfWithLines, taxNoticeLines } from "./fixtures/data";
import { analyzeFundCall, analyzeOrchestraFundCall, extractPdfText, parseAmount } from "./pdfAnalysis";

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

describe("analyzeOrchestraFundCall", () => {
  const line = "Montant total de l'appel de fonds : 1 123,45";

  it("lit le montant total, pas le montant à payer, avec l'une ou l'autre apostrophe", () => {
    expect(analyzeOrchestraFundCall([line, "Montant à payer: 99,00 €"]).cents).toBe(112345);
    expect(analyzeOrchestraFundCall(["Montant total de l’appel de fonds : 678,90"]).cents).toBe(67890);
  });

  it("exige le montant juste après le libellé, et seul : ni avoir, ni montant d'une autre colonne", () => {
    for (const rest of ["-45,00", "45,00-", "- 45,00", "Montant à payer: 99,00 €", "678,90 99,00", ""])
      expect(() => analyzeOrchestraFundCall([`Montant total de l'appel de fonds : ${rest}`])).toThrow(/introuvable ou ambiguë/);
    expect(analyzeOrchestraFundCall(["Montant total de l'appel de fonds : 678,90 €"]).cents).toBe(67890);
  });

  it("une ligne à 0,00 ou illisible sous le même libellé rend le montant ambigu", () => {
    for (const other of ["Montant total de l'appel de fonds : 0,00", "Montant total de l'appel de fonds : voir détail"])
      expect(() => analyzeOrchestraFundCall([line, other])).toThrow(/introuvable ou ambiguë/);
  });

  it("accepte la ligne répétée à l'identique", () => {
    expect(analyzeOrchestraFundCall([line, line]).cents).toBe(112345);
  });

  it("refuse deux montants différents, ou aucun", () => {
    for (const lines of [[line, "Montant total de l'appel de fonds : 2,00"], ["Montant à payer: 99,00 €"], []])
      expect(() => analyzeOrchestraFundCall(lines)).toThrow(expect.objectContaining({ status: 422 }));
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
