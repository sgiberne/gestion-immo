import { describe, expect, it } from "vitest";
import { asideName, documentRelPath, safeSegment } from "./documentPaths";

describe("documentRelPath", () => {
  it("range par logement, année et type", () => {
    expect(documentRelPath("Appart", "2026-09-21", "Assemblées Générales", "PV", [])).toBe("Appart/2026/Assemblées Générales/PV.pdf");
    expect(documentRelPath("Appart", "", "Divers", "PV", [])).toBe("Appart/sans-date/Divers/PV.pdf");
  });

  it("numérote les homonymes sans tenir compte de la casse", () => {
    expect(documentRelPath("A", "2026-01-01", "T", "pv", ["A/2026/T/PV.pdf", "a/2026/t/pv (2).pdf"])).toBe("A/2026/T/pv (3).pdf");
  });

  it("reconnaît un homonyme écrit avec des accents décomposés", () => {
    const taken = ["A/2026/T/Relevé.pdf".normalize("NFD")];
    expect(documentRelPath("A", "2026-01-01", "T", "Relevé", taken)).toBe("A/2026/T/Relevé (2).pdf");
  });

  it("ne double pas l'extension d'un nom qui finit déjà par .pdf", () => {
    expect(documentRelPath("A", "2026-01-01", "T", "releve.PDF", [])).toBe("A/2026/T/releve.pdf");
  });

  it("ne crée pas de fichier caché (point en tête)", () => {
    expect(safeSegment(" . .PV AG")).toBe("PV AG");
  });

  it("neutralise un titre hostile ou trop long", () => {
    const p = documentRelPath("..", "2026-01-01", "a/b", `x\\y:z*?"<>|${"é".repeat(200)}. `, []);
    const parts = p.split("/");
    expect(parts).toHaveLength(4);
    expect(parts.every((s) => s !== ".." && s !== "." && !/[\\:*?"<>|]/.test(s))).toBe(true);
    expect(parts[3].length).toBeLessThanOrEqual(84); // 80 + « .pdf »
    expect(safeSegment("...")).toBe("document");
  });

  it("ne devient jamais « .. », même avec des espaces insécables", () => {
    expect(safeSegment("..\u00a0")).toBe("document");
    expect(safeSegment("\u3000..\u3000")).toBe("document");
    expect(safeSegment("PV.\u00a0")).toBe("PV");
    expect(safeSegment("PV .\u00a0. ")).toBe("PV");
  });

  it("limite la taille en octets sans couper un caractère (ext4 : 255 par nom)", () => {
    const name = safeSegment("🏠".repeat(80));
    expect(Buffer.byteLength(name)).toBeLessThanOrEqual(240);
    expect(name).toBe("🏠".repeat(60));
  });

  it("ne laisse ni point ni espace final après la coupe", () => {
    expect(safeSegment(`${"a".repeat(79)}. suite`)).toBe("a".repeat(79));
  });
});

describe("asideName", () => {
  it("met de côté sous un nom distinct", () => {
    expect(asideName("PV.pdf", "0123abcd")).toBe("PV (ancien 0123abcd).pdf");
  });

  it("raccourcit un nom long pour rester sous 255 octets", () => {
    const name = asideName(`${"€".repeat(80)} (2).pdf`, "0123abcd");
    expect(Buffer.byteLength(name)).toBeLessThanOrEqual(255);
    expect(name.endsWith(" (ancien 0123abcd).pdf")).toBe(true);
    expect(name.startsWith("€€€")).toBe(true);
  });
});
