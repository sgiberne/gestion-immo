import { describe, expect, it } from "vitest";
import { categorySlices, groupedBarChart, tooltipLeft } from "./chart";
import { fmt } from "./util";

describe("categorySlices", () => {
  it("ignore les montants nuls ou négatifs et trie les parts par montant décroissant", () => {
    const slices = categorySlices(["Eau", "Loyer", "Taxe"], new Map([["Eau", 100], ["Loyer", 900], ["Taxe", 0]]));
    expect(slices.map((s) => s.name)).toEqual(["Loyer", "Eau"]);
  });

  it("attribue la couleur selon l'ordre alphabétique des catégories, quel que soit le montant", () => {
    const a = categorySlices(["B", "A"], new Map([["A", 1], ["B", 2]]));
    const b = categorySlices(["A", "B"], new Map([["B", 2], ["A", 1]]));
    expect(a).toEqual(b);
    expect(a.find((s) => s.name === "A")!.color).not.toBe(a.find((s) => s.name === "B")!.color);
  });

  it("regroupe au-delà de 8 catégories (et les inconnues) dans « Autres », en dernier", () => {
    const names = "ABCDEFGHIJ".split("");
    const amounts = new Map(names.map((n, i) => [n, (i + 1) * 100]));
    const slices = categorySlices(names, amounts);
    expect(slices).toHaveLength(9);
    const last = slices[slices.length - 1];
    expect(last.name).toBe("Autres");
    expect(last.cents).toBe(900 + 1000); // I et J
  });

  it("renvoie une liste vide sans montant positif", () => {
    expect(categorySlices(["A"], new Map())).toEqual([]);
  });
});

describe("groupedBarChart", () => {
  const values = [10000, 5000, ...Array<number>(10).fill(0)];
  const html = groupedBarChart("T", "2026", [{ name: "Dépenses", values, colorVar: "--expense" }]);

  it("dessine douze mois en HTML, sans trait pour un mois à 0", () => {
    expect(html).not.toContain("<svg");
    expect(html.match(/data-tip=/g)).toHaveLength(12);
    expect(html.match(/class="bar"/g)).toHaveLength(2);
  });

  it("proportionne les barres à une échelle de quatre pas", () => {
    expect(html).toContain("height:50%"); // 100 € sur 200 € (pas de 50 €)
    expect(html).toContain("height:25%");
  });

  it("donne les montants à l'infobulle et dans le tableau", () => {
    expect(html).toContain(`janvier 2026 · Dépenses : ${fmt(10000)}`);
    expect(html).toContain("Voir le tableau");
  });
});

describe("tooltipLeft", () => {
  it("place l'infobulle à droite du pointeur sans sortir du cadre", () => {
    expect(tooltipLeft(100, 80, 360)).toBe(112);
    expect(tooltipLeft(340, 150, 360)).toBe(210);
    expect(tooltipLeft(0, 400, 360)).toBe(0);
  });
});
