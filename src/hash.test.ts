import { describe, expect, it } from "vitest";
import { addOperationLink, operationLink, parseHash } from "./hash";

describe("adresse de page", () => {
  it("sépare la page de ses paramètres", () => {
    expect(parseHash("#/operations?op=a%26b").page).toBe("operations");
    expect(parseHash("#/operations?op=a%26b").params.get("op")).toBe("a&b");
    expect(parseHash("#/documents").page).toBe("documents");
    expect(parseHash("").page).toBe("");
    expect(parseHash("#/").params.get("op")).toBeNull();
  });

  it("fabrique le lien d'ajout d'une opération", () => {
    const { page, params } = parseHash(addOperationLink);
    expect(page).toBe("operations");
    expect(params.has("ajout")).toBe(true);
  });

  it("fabrique le lien vers une opération", () => {
    expect(parseHash(operationLink("a&b")).params.get("op")).toBe("a&b");
    expect(operationLink("x1")).toBe("#/operations?op=x1");
  });
});
