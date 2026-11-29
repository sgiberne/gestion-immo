// Étape « télécharger » : les PDF du site du syndic absents des deux stockages.
import { row, rows, run } from "./db";
import { getDocument, getState, listDocuments, setState, updateDocument, type StoredDocument } from "./documentRepository";
import { storeDocument } from "./documentStore";
import type { SyncReport } from "./documentSync";
import { typeForFolder } from "./documentTypes";
import { userMessage } from "./errorMessage";
import { connectCrypto } from "./connectors/crypto";
import type { SiteAccess, SiteDocument, SiteSession } from "./connectors/types";
import { mapPool } from "./pool";
import { todayLocal } from "./recurrence";
import { isPresent, writeFileAtomic } from "./storage";
import { backupPath, localPath } from "./storagePaths";

const CONCURRENCY = 4;

/** Compte unique des anciennes variables, en attendant le choix du syndic par logement. */
export function legacyAccess(): SiteAccess | null {
  const { SYNDIC_SITE_URL: url, SYNDIC_SITE_USER: user, SYNDIC_SITE_PASSWORD: password } = process.env;
  return url && user && password ? { url: url.replace(/\/+$/, ""), user, password } : null;
}

/**
 * Logement du compte du syndic : celui qu'on a choisi ; à défaut, s'il n'y en a qu'un, celui-là, qui est
 * alors retenu (l'ajout d'un second logement n'arrête pas les téléchargements).
 */
export function syndicPropertyId(): string | null {
  const stored = getState("syndic_property");
  if (stored && row("SELECT id FROM properties WHERE id = ?", stored)) return stored;
  const all = rows<{ id: string }>("SELECT id FROM properties LIMIT 2");
  if (all.length !== 1) return null;
  setState("syndic_property", all[0].id);
  return all[0].id;
}

function isMissing(doc: StoredDocument, keyOk: boolean): boolean {
  return !isPresent(localPath(doc.relPath), doc.size) && !(keyOk && isPresent(backupPath(doc.relPath), doc.size));
}

function recordAsSeen(docs: SiteDocument[]): void {
  for (const d of docs) {
    run("INSERT OR IGNORE INTO external_documents (id, title, doc_date, folder, seen) VALUES (?, ?, ?, ?, 1)",
      d.id, d.title, d.date, d.folder);
  }
}

/** 0 = à signaler comme nouveau. `external_documents` : ancien suivi, et documents du premier relevé. */
function seenFlag(externalId: string): number {
  return row<{ seen: number }>("SELECT seen FROM external_documents WHERE id = ?", externalId)?.seen ?? 0;
}

async function fetchOne(
  session: SiteSession, d: SiteDocument, known: StoredDocument | undefined, propertyId: string, keyOk: boolean,
): Promise<void> {
  const data = await session.download(d.id);
  // à partir d'ici, plus d'await : chemin, écriture et enregistrement se font d'un bloc
  if (known) {
    // relu : son type, donc son chemin, a pu changer pendant le téléchargement
    writeFileAtomic(localPath(getDocument(known.id)!.relPath), data);
    updateDocument(known.id, { size: data.length });
    return;
  }
  storeDocument({
    propertyId, name: d.title, type: typeForFolder(d.folder), source: "syndic", docDate: d.date, addedDate: todayLocal(),
    size: data.length, externalId: d.id, seen: seenFlag(d.id), fundCall: d.fundCall ? 1 : 0,
  }, data, keyOk);
}

/** Relève le site (une fois par jour, ou si `force`) et télécharge ce qui manque. */
export async function downloadFromSyndic(report: SyncReport, force: boolean, keyOk: boolean): Promise<void> {
  const access = legacyAccess();
  if (!access) return;
  const propertyId = syndicPropertyId();
  if (!propertyId || (!force && getState("syndic_checked") === todayLocal())) return;
  const first = !getState("syndic_listed") && !getState("last_check");

  let session: SiteSession;
  let listed: SiteDocument[];
  try {
    session = await connectCrypto(access);
    // un document rangé dans deux classeurs n'est pris qu'une fois
    listed = [...new Map((await session.list()).map((d) => [d.id, d])).values()];
  } catch (err) {
    const reason = userMessage(err);
    setState("syndic_checked", null); // nouvel essai à l'heure suivante, même si le jour était fait
    setState("last_check_error", reason);
    report.errors.push(`Site du syndic : ${reason}`);
    return;
  }
  // rien du premier relevé n'est « nouveau », même téléchargé plus tard : on le retient avant de télécharger
  if (first) recordAsSeen(listed);
  setState("syndic_listed", todayLocal());
  setState("last_check_error", null);

  const known = new Map(listDocuments().filter((d) => d.externalId).map((d) => [d.externalId!, d]));
  const wanted = listed.filter((d) => {
    const doc = known.get(d.id);
    return !doc || isMissing(doc, keyOk);
  });
  const failures: string[] = [];
  await mapPool(wanted, CONCURRENCY, async (d) => {
    try {
      await fetchOne(session, d, known.get(d.id), propertyId, keyOk);
      report.downloaded++;
    } catch (err) {
      const reason = userMessage(err);
      failures.push(`« ${d.title} » : ${reason}`);
      report.errors.push(`${d.title} : ${reason}`);
    }
  });
  // un échec : le site sera relevé à nouveau à l'heure suivante, et la page le signale
  setState("syndic_checked", failures.length ? null : todayLocal());
  if (failures.length) setState("last_check_error", `${failures.length} document(s) non téléchargé(s), dont ${failures[0]}`);
}
