import { describe, expect, it } from "vitest";
import { dbStatusText } from "./dbStatus";

describe("dbStatusText", () => {
  it("indique la date de la copie, ou l'alerte et sa raison", () => {
    expect(dbStatusText({ ok: true, lastCopy: "2026-11-29", reason: null })).toBe("✓ Base sauvegardée sur la clé : 29/11/2026");
    expect(dbStatusText({ ok: false, lastCopy: "2026-11-26", reason: "Clé absente" }))
      .toBe("⚠ Base non sauvegardée sur la clé (dernière copie : 26/11/2026) — Clé absente");
    expect(dbStatusText({ ok: false, lastCopy: null, reason: "2ᵉ sauvegarde non configurée" }))
      .toBe("⚠ Base non sauvegardée sur la clé — 2ᵉ sauvegarde non configurée");
  });
});
