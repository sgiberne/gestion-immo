import { describe, expect, it } from "vitest";
import { categoryBars, keyFigures } from "./homeBlocks";
import { fmt, fmtSigned } from "./util";

describe("chiffres clés", () => {
  const html = keyFigures({ expenses: 200, income: 500, net: 300 }, { expenses: 900, income: 100, net: -800 }, "2026");

  it("met en avant le solde de l'année, avec celui du mois", () => {
    expect(html).toContain("Solde de l'année 2026");
    expect(html).toContain(`<b class="depense">${fmtSigned(-800)}</b>`);
    expect(html).toContain(`Solde du mois : <span class="recette">${fmtSigned(300)}</span>`);
  });

  it("donne dépenses et rentrées du mois, avec le total de l'année", () => {
    expect(html).toContain(fmt(200));
    expect(html).toContain(`${fmt(900)} sur l'année`);
    expect(html).toContain(`${fmt(100)} sur l'année`);
  });
});

describe("barres par catégorie", () => {
  it("montre montant et part, texte échappé", () => {
    const html = categoryBars("Dépenses par catégorie 2026", [{ name: "<x>", cents: 100, percent: 33.333 }], "vide");
    expect(html).toContain("&lt;x&gt;");
    expect(html).toContain(`${fmt(100)} · 33,3 %`);
    expect(html).toContain("width:33.33%");
  });

  it("annonce l'absence de montant", () => {
    expect(categoryBars("T", [], "Aucune dépense en 2026.")).toContain("Aucune dépense en 2026.");
  });
});
