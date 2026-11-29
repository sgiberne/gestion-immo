import { describe, expect, it } from "vitest";
import { acceptedShare, shareCell, shareSaved, shareText } from "./documentTypeShare";

describe("part d'un type de document", () => {
  it("rien à saisir pour un type sans dépense", () => {
    expect(shareCell("t", undefined)).toBe("—");
  });

  it("affiche la part en pour cent, avec une virgule", () => {
    expect(shareCell("t", null)).toContain('value=""');
    expect(shareCell("t", 3333)).toContain('value="33,33"');
    expect(shareCell("t", 5000)).toContain('value="50"');
    expect(shareCell("t", 5000)).toContain('data-share="t"');
  });

  it("réécrit la valeur enregistrée", () => {
    expect([shareText(null), shareText(5000), shareText(7050)]).toEqual(["", "50", "70,5"]);
  });

  it("annonce ce qui a été enregistré", () => {
    expect(shareSaved("50", "Tassigny")).toBe("Part enregistrée : 50 % pour Tassigny.");
    expect(shareSaved("", "Tassigny")).toBe("Part enregistrée : 100 % (aucun partage) pour Tassigny.");
  });

  it("relit une saisie que le serveur a acceptée", () => {
    expect([acceptedShare(""), acceptedShare(" 050 % "), acceptedShare("70,5"), acceptedShare("33.33")])
      .toEqual([null, 5000, 7050, 3333]);
  });
});
