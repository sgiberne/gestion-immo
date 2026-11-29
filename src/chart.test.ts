import { describe, expect, it } from "vitest";
import { groupedBarChart, tooltipLeft } from "./chart";
import { fmt } from "./util";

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
