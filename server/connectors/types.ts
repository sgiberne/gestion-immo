// Ce que tout connecteur de site de syndic fournit.
import type { Syndic } from "../syndics";

export interface SiteDocument {
  /** Identifiant sur le site, propre au site. */
  id: string;
  title: string;
  /** AAAA-MM-JJ, AAAA si le site ne donne que l'année, ou "". */
  date: string;
  /** Nom du classeur qui contient le document. */
  folder: string;
  /** Appel de fonds, selon la règle de ce type de site : sa dépense sera créée. */
  fundCall: boolean;
}

/** Une connexion ouverte sur un site. */
export interface SiteSession {
  list(): Promise<SiteDocument[]>;
  download(id: string): Promise<Buffer>;
}

export type SiteAccess = Pick<Syndic, "url" | "user" | "password">;
