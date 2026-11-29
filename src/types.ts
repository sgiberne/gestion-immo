export type Kind = "depense" | "recette";
export interface Property { id: string; name: string; entryCount: number; syndic: string | null }
/** Syndics du fichier .env, et ce qu'il faut y corriger. */
export interface SyndicList { syndics: { name: string }[]; problems: string[] }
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
  /** Syndic d'origine, null s'il n'est plus dans le .env ou pour un ajout manuel. */
  syndicName: string | null;
  expense: null | { status: "created" | "existing" | "deleted" | "failed"; cents: number | null; error: string | null; entryId: string | null };
}
export interface DocumentList {
  documents: DocumentRow[];
  types: string[];
  /** Types qu'on ne peut ni donner ni retirer à un document, et pourquoi. */
  lockedTypes: { name: string; reason: string }[];
  secondStorage: "ok" | "non-configure" | "absent" | "autre-base";
  /** Nom du syndic du logement, et s'il manque au fichier .env. */
  syndic: string | null;
  syndicMissing: boolean;
  lastCheckError: string | null;
}
export interface SyncReport { downloaded: number; restored: number; copied: number; expenses: number; errors: string[] }
/** Part en centièmes de pour cent ; null = 100 %. */
export interface TypeShare { typeId: string; share: number | null }
export interface DocumentType { id: string; name: string; documentCount: number; locked: string | null }
