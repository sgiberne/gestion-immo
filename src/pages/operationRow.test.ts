import { describe, expect, it } from "vitest";
import type { Entry } from "../types";
import { fmt } from "../util";
import { operationRow } from "./operationRow";

const e: Entry = {
  id: "e1", kind: "depense", date: "2026-11-15", categoryId: "c", category: "Travaux", label: "<Plombier>",
  cents: 17250, recurrenceId: "r1",
};

describe("operationRow", () => {
  it("montre date, montant signé et origine récurrente, texte échappé", () => {
    const html = operationRow(e);
    for (const label of ["Date", "Catégorie", "Libellé", "Montant"]) expect(html).toContain(`data-label="${label}"`);
    expect(html).toContain("15/11/2026");
    expect(html).toContain("↻");
    expect(html).toContain(`− ${fmt(17250)}`);
    expect(html).toContain("&lt;Plombier&gt;");
  });

  it("propose les actions, sauf demande contraire", () => {
    expect(operationRow(e)).toContain('data-act="delete"');
    expect(operationRow(e, { actions: false })).not.toContain("data-act");
  });

  it("met en évidence l'opération visée", () => {
    expect(operationRow(e)).not.toContain('class="focus"');
    expect(operationRow(e, { focused: true })).toContain('class="focus"');
  });
});
