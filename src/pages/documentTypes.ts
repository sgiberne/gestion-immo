// Liste des types de documents (communs à tous les logements), sur la page Documents.
import { api } from "../api";
import { renderNameManager, type Item } from "../nameManager";
import type { DocumentType, Property, TypeShare } from "../types";
import { acceptedShare, shareCell, shareSaved, shareText } from "./documentTypeShare";

const count = (n: number): string => `${n} document${n > 1 ? "s" : ""}`;

/** `box` doit être neuf à chaque appel : la liste y attache ses écouteurs. Les parts sont celles de `property`. */
export function renderTypes(box: HTMLElement, property: Property, afterChange: () => Promise<void>): Promise<void> {
  let lockReasons = "";
  let shares = new Map<string, number | null>();
  const sharesUrl = `/api/properties/${encodeURIComponent(property.id)}/type-shares`;
  return renderNameManager(box, {
    title: "Types de documents",
    intro: "Communs à tous les logements. Renommer un type déplace ses documents sur les deux stockages ; un type qui a des documents ne peut pas être supprimé.",
    placeholder: "Nouveau type",
    addLabel: "Ajouter",
    confirmDelete: "Supprimer ce type ?",
    load: async (): Promise<Item[]> => {
      const [types, saved] = await Promise.all([api<DocumentType[]>("/api/document-types"), api<TypeShare[]>(sharesUrl)]);
      shares = new Map(saved.map((s) => [s.typeId, s.share]));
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
    column: {
      title: `Part pour ${property.name}`,
      cell: (id) => shareCell(id, shares.get(id)),
      save: async (id, share) => {
        await api(`${sharesUrl}/${encodeURIComponent(id)}`, "PUT", { share });
        // enregistrée : si sa relecture échoue, ce n'est pas une erreur à annoncer
        const saved = await api<TypeShare[]>(sharesUrl)
          .then((all) => all.find((s) => s.typeId === id)?.share ?? null)
          .catch(() => acceptedShare(share));
        shares.set(id, saved);
        return shareText(saved);
      },
      confirmation: (saved) => shareSaved(saved, property.name),
    },
    add: (name) => api("/api/document-types", "POST", { name }),
    rename: (id, name) => api(`/api/document-types/${encodeURIComponent(id)}`, "PUT", { name }),
    remove: (id) => api(`/api/document-types/${encodeURIComponent(id)}`, "DELETE"),
    afterChange,
  });
}
