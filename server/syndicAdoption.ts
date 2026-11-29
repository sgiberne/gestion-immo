// Reprise d'une installation à compte unique : son compte et ses documents passent au bloc `crypto` (le seul type
// de site d'alors) qui propose bien ces documents. Une seule fois. Tant qu'aucun site ne l'a confirmé (adresse mal
// écrite, panne…), rien n'est touché : des documents rattachés à tort seraient tous retéléchargés ensuite.
import { openSite } from "./connectors";
import type { SiteDocument } from "./connectors/types";
import { exec, row, rows, run, tx } from "./db";
import { getState, setState } from "./documentRepository";
import { userMessage } from "./errorMessage";
import { assignedSyndic, assignSyndic } from "./syndicAssignment";
import { ADOPTED_ACCOUNT, listedKey, stateKey } from "./syndicDownload";
import { originOf, readSyndics, type Syndic } from "./syndics";
import { HttpError } from "./validation";

/** Documents de syndic dont on ne connaît pas encore le site. */
const UNKNOWN = "source = 'syndic' AND origin = ''";
const OLD_KEYS = ["syndic_property", "syndic_checked", "syndic_listed", "last_check", "last_check_error"];

const isPending = (): boolean =>
  !!getState("syndic_property") || !!row(`SELECT id FROM documents WHERE ${UNKNOWN} LIMIT 1`);

const receivedIds = (): string[] =>
  rows<{ id: string }>(`SELECT external_id AS id FROM documents WHERE ${UNKNOWN} AND external_id IS NOT NULL`).map((d) => d.id);

/** Le site propose-t-il la plupart des documents déjà reçus ? (il peut en avoir retiré) */
function offersReceived(received: string[], listed: SiteDocument[]): boolean {
  const offered = new Set(listed.map((d) => d.id));
  return received.filter((id) => offered.has(id)).length * 2 > received.length;
}

const forgetOldKeys = (): void => exec(`DELETE FROM external_state WHERE key IN (${OLD_KEYS.map((k) => `'${k}'`).join(", ")})`);

/**
 * Donne le syndic au logement du compte, sauf choix déjà fait ou syndic déjà donné à un autre logement pendant que
 * la reprise attendait : ce choix de l'utilisateur est gardé, visible sur la page Logements.
 */
function assignTo(propertyId: string, syndic: Syndic): void {
  if (assignedSyndic(propertyId) !== null) return;
  try {
    assignSyndic(propertyId, syndic.name);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
  }
}

/** L'état « déjà relevé » suit le logement du compte : ni dépense recréée ni documents « nouveaux » à tort. */
function carryState(propertyId: string, syndic: Syndic): void {
  const origin = originOf(syndic);
  const listed = getState("syndic_listed") ?? getState("last_check");
  const checked = getState("syndic_checked");
  const error = getState("last_check_error");
  if (listed) setState(listedKey(propertyId, origin, syndic.name), listed);
  if (checked) setState(stateKey("checked", propertyId, origin), checked);
  if (error) setState(stateKey("error", propertyId, origin), error);
  // documents annoncés au premier relevé : pas « nouveaux », même téléchargés plus tard
  run(`INSERT OR IGNORE INTO syndic_first_listing (property_id, origin, external_id)
       SELECT ?, ?, id FROM external_documents WHERE seen = 1`, propertyId, origin);
}

function adopt(syndic: Syndic): void {
  const account = getState("syndic_property");
  tx(() => {
    // `adopted` : restés dans un autre logement que celui du compte, ils ne seront pas retéléchargés dans ce dernier
    run(`UPDATE documents SET origin = ?, adopted = (property_id IS NOT ?) WHERE ${UNKNOWN}`, originOf(syndic), account ?? null);
    setState(ADOPTED_ACCOUNT, account ?? null);
    if (account && row("SELECT id FROM properties WHERE id = ?", account)) {
      assignTo(account, syndic);
      carryState(account, syndic);
    }
    forgetOldKeys();
  });
}

/** À faire avant tout téléchargement. Essaie les blocs `crypto` par numéro. */
export async function adoptLegacySyndic(report: { errors: string[] }): Promise<void> {
  if (!isPending()) return;
  const received = receivedIds();
  // rien reçu : aucun moyen de reconnaître le compte, et rien à protéger d'un doublon ; l'utilisateur choisira
  if (!received.length) return forgetOldKeys();
  const candidates = readSyndics().syndics.filter((s) => s.type === "crypto");
  const failures: string[] = [];
  for (const syndic of candidates) {
    try {
      const listed = await (await openSite(syndic)).list();
      if (offersReceived(received, listed)) return adopt(syndic);
    } catch (err) {
      failures.push(`Reprise des documents, syndic « ${syndic.name} » : ${userMessage(err)}`);
    }
  }
  if (failures.length) report.errors.push(...failures);
  else if (candidates.length)
    report.errors.push("Reprise des documents : aucun syndic « crypto » du .env ne propose ceux déjà reçus.");
}
