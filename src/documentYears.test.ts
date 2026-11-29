import { describe, expect, it } from "vitest";
import { pickYear, yearsOf } from "./documentYears";

const docs = (...dates: string[]) => dates.map((docDate) => ({ docDate }));

describe("pagination des documents par année", () => {
  it("liste les années de la plus récente à la plus ancienne, « sans date » en dernier", () => {
    expect(yearsOf(docs("2025-01-02", "", "2026-09-21", "2026-07-08"))).toEqual(["2026", "2025", ""]);
  });

  it("garde l'année voulue, sinon l'année en cours, sinon la plus récente", () => {
    expect(pickYear(["2026", "2025"], "2025", "2026")).toBe("2025");
    expect(pickYear(["2026", "2025", ""], "", "2026")).toBe("");
    expect(pickYear(["2027", "2026"], "2019", "2026")).toBe("2026");
    expect(pickYear(["2025", "2024"], null, "2026")).toBe("2025");
    expect(pickYear([], null, "2026")).toBe("2026");
  });
});
