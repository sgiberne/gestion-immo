import { describe, expect, it } from "vitest";
import { sourceText, syndicWarnings } from "./documentSource";

describe("origine d'un document dans la liste", () => {
  it("nomme le syndic d'origine quand il est connu", () => {
    expect(sourceText({ source: "syndic", syndicName: "Syndic A" })).toBe("Syndic · Syndic A");
    expect(sourceText({ source: "syndic", syndicName: null })).toBe("Syndic");
    expect(sourceText({ source: "manuel", syndicName: null })).toBe("manuel");
  });
});

describe("avertissements du syndic sur la page Documents", () => {
  const base = { syndic: "Syndic A", syndicMissing: false, lastCheckError: null };

  it("rien quand tout va bien, ou sans syndic", () => {
    expect(syndicWarnings(base)).toEqual([]);
    expect(syndicWarnings({ ...base, syndic: null })).toEqual([]);
  });

  it("signale un syndic absent du .env et un relevé en échec", () => {
    expect(syndicWarnings({ ...base, syndicMissing: true })).toEqual([
      "Syndic « Syndic A » introuvable ou incomplet dans le fichier .env : rien n'est téléchargé. Voyez la page Logements.",
    ]);
    expect(syndicWarnings({ ...base, lastCheckError: "Le site externe ne répond pas." }))
      .toEqual(["Dernière vérification du syndic en échec : Le site externe ne répond pas."]);
  });
});
