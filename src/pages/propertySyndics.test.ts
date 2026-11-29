import { describe, expect, it } from "vitest";
import { needsConfirm, syndicRows } from "./propertySyndics";

const property = (id: string, name: string, syndic: string | null) => ({ id, name, syndic, entryCount: 0 });
const NAMES = ["Syndic A", "Syndic B"];
/** La ligne d'un logement. */
const rowOf = (html: string, id: string): string => html.split("</tr>").find((r) => r.includes(`data-syndic="${id}"`))!;

describe("choix du syndic sur la page Logements", () => {
  it("propose « aucun » et les syndics du .env, le syndic du logement sélectionné", () => {
    const html = syndicRows([property("a", "A", "syndic b"), property("b", "B", null)], NAMES);
    expect(rowOf(html, "a")).toContain('<option value="Syndic B" selected>Syndic B</option>');
    expect(rowOf(html, "a")).toContain('<option value="">aucun</option>');
    expect(rowOf(html, "b")).toContain('<option value="" selected>aucun</option>');
  });

  it("grise un syndic déjà pris par un autre logement", () => {
    const html = syndicRows([property("a", "Maison", "Syndic A"), property("b", "B", null)], NAMES);
    expect(rowOf(html, "b")).toContain('<option value="Syndic A" disabled>Syndic A — pris par Maison</option>');
    expect(rowOf(html, "a")).toContain('<option value="Syndic A" selected>Syndic A</option>');
  });

  it("montre un syndic qui n'est plus dans le .env", () => {
    expect(rowOf(syndicRows([property("a", "A", "Ancien")], NAMES), "a"))
      .toContain('<option value="Ancien" selected disabled>Ancien — introuvable ou incomplet dans le .env</option>');
  });

  it("ne demande confirmation que s'il y avait un syndic encore joignable", () => {
    expect(needsConfirm(null, NAMES)).toBe(false);
    expect(needsConfirm("Ancien", NAMES)).toBe(false);
    expect(needsConfirm("syndic a", NAMES)).toBe(true);
  });

  it("nomme chaque case, pour l'affichage en blocs", () => {
    const html = syndicRows([property("a", "A", null)], NAMES);
    expect(html).toContain('<td data-label="Logement">A</td>');
    expect(html).toContain('<td data-label="Syndic">');
  });

  it("échappe les noms", () => {
    const html = syndicRows([property("a", "<b>", null)], ['A "&" <i>']);
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>");
  });
});
