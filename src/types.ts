export type Kind = "depense" | "recette";
export interface Property { id: string; name: string; entryCount: number }
export interface Category { id: string; name: string; used: number }
export interface Entry {
  id: string;
  kind: Kind;
  date: string; // AAAA-MM-JJ
  categoryId: string;
  category: string;
  label: string;
  cents: number; // montant en centimes (évite les erreurs d'arrondi)
  recurrenceId: string | null; // renseigné si l'opération vient d'une règle récurrente
}
export type Frequency = "monthly" | "quarterly" | "yearly";
export interface Recurrence {
  id: string;
  kind: Kind;
  categoryId: string;
  category: string;
  label: string;
  cents: number;
  frequency: Frequency;
  day: number;
  month: number | null; // échéance annuelle uniquement (1-12)
  startDate: string;
  endDate: string | null;
}

export interface DocumentRow {
  id: string; name: string; type: string; source: "syndic" | "manuel";
  /** AAAA-MM-JJ, ou "" sans date. */
  docDate: string;
  addedDate: string; local: boolean; backup: boolean; printed: boolean;
  expense: null | { status: "created" | "existing" | "deleted" | "failed"; cents: number | null; error: string | null; entryId: string | null };
}
export interface DocumentList {
  documents: DocumentRow[];
  types: string[];
  /** Types qu'on ne peut ni donner ni retirer à un document, et pourquoi. */
  lockedTypes: { name: string; reason: string }[];
  secondStorage: "ok" | "non-configure" | "absent" | "autre-base";
  syndicPropertyId: string | null;
  syndicConfigured: boolean;
  lastCheckError: string | null;
}
export interface SyncReport { downloaded: number; restored: number; copied: number; expenses: number; errors: string[] }
/** Part en centièmes de pour cent ; null = 100 %. */
export interface TypeShare { typeId: string; share: number | null }
export interface DocumentType { id: string; name: string; documentCount: number; locked: string | null }
