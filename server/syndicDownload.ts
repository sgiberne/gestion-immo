// Étape « télécharger » : pour chaque logement qui a un syndic, les PDF de son site absents des deux stockages.
import { PARALLEL_DOWNLOADS, openSite } from "./connectors";
import type { SiteDocument, SiteSession } from "./connectors/types";
import { row, run, tx } from "./db";
import { getDocument, getState, listDocuments, setState, updateDocument, type StoredDocument } from "./documentRepository";
import { storeDocument } from "./documentStore";
import type { SyncReport } from "./documentSync";
import { typeForFolder } from "./documentTypes";
import { userMessage } from "./errorMessage";
import { mapPool } from "./pool";
import { todayLocal } from "./recurrence";
import { isPresent, writeFileAtomic } from "./storage";
import { backupPath, localPath } from "./storagePaths";
import { assignedSyndic, stillAssigned, syndicTargets } from "./syndicAssignment";
import { findSyndic, originOf, type Syndic } from "./syndics";

/** Un logement et le site qu'on relève pour lui. */
interface Target { propertyId: string; syndic: Syndic; origin: string }

/** Logement du compte au moment de la reprise : lui seul tient pour reçus les documents repris restés ailleurs. */
export const ADOPTED_ACCOUNT = "syndic_adopted_account";

/** Petites valeurs d'état propres à un logement et à un site : relevé du jour, premier relevé, dernière erreur. */
export const stateKey = (kind: "checked" | "listed" | "error", propertyId: string, origin: string): string =>
  `syndic_${kind}|${propertyId}|${origin}`;

/**
 * Le premier relevé est propre au compte : deux comptes d'un même site ont la même origine. Il est repéré par le
 * nom du bloc (jamais par l'identifiant, qui n'est pas enregistré).
 */
export const listedKey = (propertyId: string, origin: string, name: string): string =>
  `${stateKey("listed", propertyId, origin)}|${name.toLocaleLowerCase("fr")}`;

/** Erreur du dernier relevé du syndic actuel du logement. */
export function lastCheckError(propertyId: string): string | null {
  const name = assignedSyndic(propertyId);
  const syndic = name ? findSyndic(name) : undefined;
  return (syndic && getState(stateKey("error", propertyId, originOf(syndic)))) || null;
}

function isMissing(doc: StoredDocument, keyOk: boolean): boolean {
  return !isPresent(localPath(doc.relPath), doc.size) && !(keyOk && isPresent(backupPath(doc.relPath), doc.size));
}

/** Un document rangé dans deux classeurs n'est pris qu'une fois ; l'un d'eux suffit à en faire un appel de fonds. */
function unique(listed: SiteDocument[]): SiteDocument[] {
  const byId = new Map<string, SiteDocument>();
  for (const d of listed) if (!byId.has(d.id) || d.fundCall) byId.set(d.id, d);
  return [...byId.values()];
}

/** Rien du premier relevé n'est « nouveau », même téléchargé plus tard : on le retient avant de télécharger. */
function recordFirstListing({ propertyId, origin }: Target, listed: SiteDocument[]): void {
  tx(() => {
    for (const d of listed)
      run("INSERT OR IGNORE INTO syndic_first_listing (property_id, origin, external_id) VALUES (?, ?, ?)", propertyId, origin, d.id);
  });
}

const seenFlag = ({ propertyId, origin }: Target, externalId: string): number =>
  row("SELECT 1 FROM syndic_first_listing WHERE property_id = ? AND origin = ? AND external_id = ?",
    propertyId, origin, externalId) ? 1 : 0;

/** Renvoie faux si le syndic du logement a été retiré ou changé : le document n'est plus à prendre. */
async function fetchOne(
  session: SiteSession, d: SiteDocument, known: StoredDocument | undefined, target: Target, keyOk: boolean,
): Promise<boolean> {
  const data = await session.download(d.id);
  // à partir d'ici, plus d'await : chemin, écriture et enregistrement se font d'un bloc
  if (known) {
    // relu : son type, donc son chemin, a pu changer pendant le téléchargement
    writeFileAtomic(localPath(getDocument(known.id)!.relPath), data);
    updateDocument(known.id, { size: data.length });
    return true;
  }
  // syndic retiré ou changé pendant le téléchargement : ses documents ne pourraient plus être supprimés
  if (!stillAssigned(target.propertyId, target.syndic)) return false;
  storeDocument({
    propertyId: target.propertyId, name: d.title, type: typeForFolder(d.folder), source: "syndic", docDate: d.date,
    addedDate: todayLocal(), size: data.length, externalId: d.id, seen: seenFlag(target, d.id),
    origin: target.origin, fundCall: d.fundCall ? 1 : 0,
  }, data, keyOk);
  return true;
}

/** Relève le site d'un logement (une fois par jour, ou si `force`) et télécharge ce qui manque. */
async function downloadFor(report: SyncReport, target: Target, force: boolean, keyOk: boolean): Promise<void> {
  const { propertyId, syndic, origin } = target;
  const key = (kind: "checked" | "error"): string => stateKey(kind, propertyId, origin);
  const listedAt = listedKey(propertyId, origin, syndic.name);
  // changé pendant le relevé d'un autre logement : ce site n'est plus à contacter
  if (!stillAssigned(propertyId, syndic) || (!force && getState(key("checked")) === todayLocal())) return;

  let session: SiteSession;
  let listed: SiteDocument[];
  try {
    session = await openSite(syndic);
    listed = unique(await session.list());
  } catch (err) {
    const reason = userMessage(err);
    setState(key("checked"), null); // nouvel essai à l'heure suivante, même si le jour était fait
    setState(key("error"), reason);
    report.errors.push(`Syndic « ${syndic.name} » : ${reason}`);
    return;
  }
  if (!getState(listedAt)) recordFirstListing(target, listed);
  setState(listedAt, todayLocal());
  setState(key("error"), null);

  const stored = listDocuments().filter((d) => d.externalId);
  const wasAccount = getState(ADOPTED_ACCOUNT) === propertyId;
  const known = new Map(stored
    .filter((d) => d.origin === origin && (d.propertyId === propertyId || (wasAccount && d.adopted)))
    .map((d) => [d.externalId!, d]));
  // reprise en attente (voir syndicAdoption) : ces documents, déjà reçus d'un site `crypto`, ne sont pas retéléchargés
  const awaiting = new Set(syndic.type === "crypto"
    ? stored.filter((d) => d.source === "syndic" && !d.origin).map((d) => d.externalId!)
    : []);
  const wanted = listed.filter((d) => {
    const doc = known.get(d.id);
    return doc ? isMissing(doc, keyOk) : !awaiting.has(d.id);
  });
  const failures: string[] = [];
  let abandoned = false;
  await mapPool(wanted, PARALLEL_DOWNLOADS[syndic.type], async (d) => {
    // syndic retiré ou changé : on ne demande plus rien au site
    if (abandoned || !stillAssigned(propertyId, syndic)) return void (abandoned = true);
    try {
      if (await fetchOne(session, d, known.get(d.id), target, keyOk)) report.downloaded++;
      else abandoned = true;
    } catch (err) {
      const reason = userMessage(err);
      failures.push(`« ${d.title} » : ${reason}`);
      report.errors.push(`${d.title} : ${reason}`);
    }
  });
  if (abandoned) return void setState(key("checked"), null);
  // un échec : le site sera relevé à nouveau à l'heure suivante, et la page le signale
  setState(key("checked"), failures.length ? null : todayLocal());
  if (failures.length) setState(key("error"), `${failures.length} document(s) non téléchargé(s), dont ${failures[0]}`);
}

/** Un logement après l'autre : l'échec d'un syndic n'arrête pas les suivants. */
export async function downloadFromSyndics(report: SyncReport, force: boolean, keyOk: boolean): Promise<void> {
  for (const { propertyId, syndic } of syndicTargets()) {
    try {
      await downloadFor(report, { propertyId, syndic, origin: originOf(syndic) }, force, keyOk);
    } catch (err) {
      report.errors.push(`Syndic « ${syndic.name} » : ${userMessage(err)}`);
    }
  }
}
