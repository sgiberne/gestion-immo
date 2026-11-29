import { describe, expect, it } from "vitest";
import { addFormOptions } from "./documentAdd";

describe("types du formulaire d'ajout", () => {
  it("garde le type choisi ; au premier affichage, ne force rien", () => {
    expect(addFormOptions(["A", "B"], "B")).toContain('value="B" selected');
    expect(addFormOptions(["A", "B"], null)).not.toContain("à choisir");
  });

  it("type choisi renommé ou supprimé : demande de choisir, sans en prendre un autre", () => {
    const html = addFormOptions(["A", "B"], "Assurance");
    expect(html.startsWith('<option value="" selected disabled>— à choisir —</option>')).toBe(true);
    expect(html).not.toMatch(/value="[AB]" selected/);
    // au rafraîchissement suivant, la liste est toujours sur « à choisir » (valeur vide)
    expect(addFormOptions(["A", "B"], "")).toContain("à choisir");
  });
});
