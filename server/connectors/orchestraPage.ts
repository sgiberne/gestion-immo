// Lecture de la page des documents d'un site `orchestra` (arbre de tables imbriquées) : fonctions pures.
// La forme de la page n'est pas documentée par l'éditeur ; elle est décrite dans docs/superpowers/specs.
import { HttpError, isDate } from "../validation";
import { decodeEntities } from "./htmlEntities";
import type { SiteDocument } from "./types";

/** Le texte d'un fragment : sans balises, entités décodées, espaces réduits. */
const textOf = (fragment: string): string =>
  decodeEntities(fragment.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

const DAY = String.raw`(\d{2})[/-](\d{2})[/-](\d{4})`;

/** Date de fin d'une période « du … au … », sinon première date du titre, sinon `year` (l'année du dossier, ou ""). */
export function dateFromTitle(title: string, year: string): string {
  const period = new RegExp(String.raw`\bdu\s+${DAY}\s+au\s+${DAY}`, "i").exec(title);
  const found = period ? period.slice(4, 7) : new RegExp(String.raw`(?<!\d)${DAY}(?!\d)`).exec(title)?.slice(1, 4);
  const date = found ? `${found[2]}-${found[1]}-${found[0]}` : "";
  return isDate(date) ? date : year;
}

const isFundCallFolder = (folder: string): boolean =>
  folder.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase() === "APPEL DE FONDS";

interface Header { kind: "folder" | "sub"; label: string }

const TOKENS = new RegExp([
  String.raw`<!--[\s\S]*?-->`,
  String.raw`<table\b[^>]*>`,
  String.raw`</table\s*>`,
  String.raw`<span\s+class="?(TitreDocument|Style1)\b"?[^>]*>([\s\S]*?)</span>`,
  String.raw`<a\b[^>]*\bsend\('([0-9a-fA-F]+)'\)[^>]*>([\s\S]*?)</a>`,
].join("|"), "gi");

/** Les PDF de l'arbre. Lève si aucun classeur n'est reconnu : mieux qu'une liste vide prise pour vraie. */
export function parseDocumentTree(html: string): SiteDocument[] {
  const documents: SiteDocument[] = [];
  const open: (Header | null)[] = []; // une entrée par table ouverte
  let pending: Header | null = null; // libellé qui nommera la prochaine table
  let folders = 0;

  for (const [token, spanClass, label, hex, title] of html.matchAll(TOKENS)) {
    if (token.startsWith("<!--")) continue;
    if (/^<table/i.test(token)) {
      open.push(pending);
      pending = null;
    } else if (/^<\/table/i.test(token)) {
      open.pop();
    } else if (spanClass) {
      const kind = spanClass.toLowerCase() === "titredocument" ? "folder" : "sub";
      if (kind === "folder") folders++;
      pending = { kind, label: textOf(label) };
    } else {
      // un nom de fichier en latin-1, écrit en hexadécimal
      if (!/\.pdf$/i.test(Buffer.from(hex, "hex").toString("latin1"))) continue;
      const folder = open.find((h) => h?.kind === "folder")?.label ?? "";
      // le dossier le plus proche : un sous-dossier (fournisseur, lot) peut aussi porter quatre chiffres
      const year = [...open].reverse().find((h) => h?.kind === "sub" && /^\d{4}$/.test(h.label))?.label ?? "";
      const name = textOf(title);
      documents.push({ id: hex, title: name, date: dateFromTitle(name, year), folder, fundCall: isFundCallFolder(folder) });
    }
  }
  if (!folders) throw new HttpError(502, "La page des documents du site externe est illisible (connexion perdue, ou site modifié).");
  return documents;
}
