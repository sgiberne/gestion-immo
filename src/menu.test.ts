import { describe, expect, it } from "vitest";
import { isActive } from "./menu";

describe("isActive", () => {
  it("marque la page courante", () => {
    expect(isActive("", "")).toBe(true);
    expect(isActive("operations", "")).toBe(false);
  });

  it("marque « Plus » sur les pages qu'il regroupe", () => {
    for (const page of ["recurrentes", "categories", "logements"]) expect(isActive("plus", page)).toBe(true);
    expect(isActive("plus", "documents")).toBe(false);
  });
});
