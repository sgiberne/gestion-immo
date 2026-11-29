import { describe, expect, it } from "vitest";
import { shareCell, shareText } from "./documentTypeShare";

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
});
