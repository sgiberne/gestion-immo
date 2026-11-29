// Liste des types de documents (communs à tous les logements), sur la page Documents.
import { api } from "../api";
import { renderNameManager, type Item } from "../nameManager";
import type { DocumentType } from "../types";

const count = (n: number): string => `${n} document${n > 1 ? "s" : ""}`;

/** `box` doit être neuf à chaque appel : la liste y attache ses écouteurs. */
export function renderTypes(box: HTMLElement, afterChange: () => Promise<void>): Promise<void> {
  let lockReasons = "";
  return renderNameManager(box, {
    title: "Types de documents",
    intro: "Communs à tous les logements. Renommer un type déplace ses documents sur les deux stockages ; un type qui a des documents ne peut pas être supprimé.",
    placeholder: "Nouveau type",
    addLabel: "Ajouter",
    confirmDelete: "Supprimer ce type ?",
    load: async (): Promise<Item[]> => {
      const types = await api<DocumentType[]>("/api/document-types");
      lockReasons = types.flatMap((t) => t.locked ?? []).join(" ");
      return types.map((t) => ({
        id: t.id,
        name: t.name,
        info: count(t.documentCount),
        blocked: t.documentCount ? `Utilisé par ${count(t.documentCount)}` : undefined,
        locked: t.locked ?? undefined,
      }));
    },
    footer: () => lockReasons,
    add: (name) => api("/api/document-types", "POST", { name }),
    rename: (id, name) => api(`/api/document-types/${encodeURIComponent(id)}`, "PUT", { name }),
    remove: (id) => api(`/api/document-types/${encodeURIComponent(id)}`, "DELETE"),
    afterChange,
  });
}
