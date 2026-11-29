import { describe, expect, it } from "vitest";
import { loadUnovertaken, printedCell, storePrinted } from "./documentPrinted";

const d = { id: "a", name: 'Avis "2026"', printed: false };

describe("printedCell", () => {
  it("reflète l'état enregistré", () => {
    expect(printedCell(d)).not.toContain("checked");
    expect(printedCell(d)).not.toContain("disabled");
    expect(printedCell({ ...d, printed: true })).toContain("checked");
  });

  it("entoure la case d'une zone tactile", () => {
    expect(printedCell(d)).toMatch(/^<label class="check"><input type="checkbox"[^>]*><\/label>$/);
  });

  it("nomme la case, texte échappé", () => {
    expect(printedCell(d)).toContain("Imprimé : Avis &quot;2026&quot;");
  });

  it("enregistrement en cours : la case reste sur le choix fait, grisée", () => {
    expect(printedCell(d, true)).toContain("checked");
    expect(printedCell(d, true)).toContain("disabled");
    expect(printedCell({ ...d, printed: true }, false)).not.toContain("checked");
  });
});

describe("storePrinted", () => {
  const fail = (): Promise<never> => Promise.reject(new Error("coupure"));

  it("met à jour la ligne affichée à la fin, même si la liste a été remplacée entre-temps", async () => {
    let shown = { printed: false };
    const old = shown;
    await storePrinted(() => shown, true, () => { shown = { printed: false }; return Promise.resolve(); }, fail);
    expect(shown.printed).toBe(true);
    expect(old.printed).toBe(false);
  });

  it("enregistrement en échec : on redemande l'état au serveur et seule la première erreur remonte", async () => {
    const row = { printed: false };
    // réponse perdue : le serveur avait enregistré, le rechargement le montre
    const refresh = () => { row.printed = true; return Promise.resolve(); };
    await expect(storePrinted(() => row, true, fail, refresh)).rejects.toThrow("coupure");
    expect(row.printed).toBe(true);
    const other = { printed: false };
    await expect(storePrinted(() => other, true, fail, () => Promise.reject(new Error("autre")))).rejects.toThrow("coupure");
    expect(other.printed).toBe(false);
  });
});

describe("loadUnovertaken", () => {
  it("recommence un chargement doublé par un enregistrement", async () => {
    let saves = 0;
    let loads = 0;
    const load = () => {
      if (++loads === 1) saves++; // une coche est enregistrée pendant le premier chargement
      return Promise.resolve(loads);
    };
    expect(await loadUnovertaken(load, () => saves)).toBe(2);
  });
});
