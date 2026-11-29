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

  it("ne présélectionne jamais le type verrouillé", () => {
    expect(addFormOptions(["Avis", "B"], null, ["Avis"])).toContain('value="B" selected');
    expect(addFormOptions(["Avis", "B"], null, ["Avis"])).not.toContain('value="Avis" selected');
    // seul type disponible : il faut le choisir
    expect(addFormOptions(["Avis"], null, ["Avis"])).toContain("à choisir");
    // choisi par l'utilisateur : conservé
    expect(addFormOptions(["Avis", "B"], "Avis", ["Avis"])).toContain('value="Avis" selected');
    // seul type, déjà choisi : le choix vide reste proposé, pour qu'« Annuler » y revienne
    expect(addFormOptions(["Avis"], "Avis", ["Avis"])).toContain("à choisir");
    expect(addFormOptions(["Avis"], "Avis", ["Avis"])).toContain('value="Avis" selected');
  });

  it("avec plusieurs types verrouillés, présélectionne le premier libre", () => {
    const html = addFormOptions(["Assurance habitation", "Avis", "B"], null, ["Assurance habitation", "Avis"]);
    expect(html).toContain('value="B" selected');
  });
});
