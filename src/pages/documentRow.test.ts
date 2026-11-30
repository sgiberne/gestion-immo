import { describe, expect, it } from "vitest";
import type { DocumentList, DocumentRow } from "../types";
import { documentRow } from "./documentRow";

const doc: DocumentRow = {
  id: "d1", name: "Facture", type: "Divers", source: "manuel", docDate: "2026-09-12", addedDate: "2026-09-13",
  local: true, backup: false, printed: false, syndicName: null, expense: null,
};
const list: DocumentList = {
  documents: [doc], types: ["Divers"], lockedTypes: [], secondStorage: "ok",
  syndic: null, syndicMissing: false, lastCheckError: null,
};

describe("documentRow", () => {
  it("nomme chaque case, pour l'affichage en blocs", () => {
    const html = documentRow(doc, list);
    for (const label of ["Date doc.", "Type", "Nom", "Source", "Ajouté le", "Local", "2ᵉ sauvegarde", "Dépense", "Imprimé"])
      expect(html).toContain(`data-label="${label}"`);
  });

  it("ne propose de supprimer qu'un document ajouté à la main", () => {
    expect(documentRow(doc, list)).toContain('data-delete="d1"');
    expect(documentRow({ ...doc, source: "syndic" }, list)).not.toContain("data-delete");
  });

  it("nomme la suppression : en blocs, un ✕ seul ressemble à la marque d'absence", () => {
    const html = documentRow(doc, list);
    expect(html).toContain('aria-label="Supprimer"');
    expect(html).toContain('<span class="block-text">Supprimer</span>');
  });

  it("échappe le nom", () => {
    expect(documentRow({ ...doc, name: "<b>" }, list)).toContain("&lt;b&gt;");
  });
});
