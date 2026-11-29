// Connecteur `crypto` (extranet de type crypto-extranet) : connexion, liste des PDF, téléchargement.
// Les identifiants viennent uniquement de l'environnement (.env) ; ils ne vont jamais au navigateur.
import { HttpError } from "../validation";
import { accepted, pdfBody, readBody, refusedLogin, send } from "./http";
import type { SiteAccess, SiteDocument, SiteSession } from "./types";

interface Session { base: string; cookie: string }

/** Se connecte et renvoie le cookie de session à présenter aux requêtes suivantes. */
async function connect({ url, user, password }: SiteAccess): Promise<Session> {
  const res = await send(`${url}/authenticate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login: user, password }),
    // une redirection ferait perdre le cookie de session : on le lit sur la réponse d'origine
    redirect: "manual",
  });
  await res.body?.cancel();
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  if (res.status === 401 || res.status === 403 || (res.status < 400 && !cookie)) throw refusedLogin();
  if (res.status >= 400) throw new HttpError(502, `Connexion au site externe impossible (code ${res.status}).`);
  return { base: url, cookie };
}

const getFrom = async (s: Session, path: string): Promise<Response> =>
  accepted(await send(s.base + path, { headers: { cookie: s.cookie } }));

interface FolderInfo { id: number; nom: string; fileCount: number }
interface DocumentInfo { id: number; title: string; file_name: string; mime_type: string; date_commit?: string | null }

const SORT = "sortColumn=date_commit&sortOrder=DESC";
const PAGE_SIZE = 100;
/** Garde-fou contre un site qui répondrait indéfiniment de nouveaux documents. */
const MAX_PAGES = 50;

/** AAAA-MM-JJ tiré de la date du site, ou "" si elle manque ou n'est pas lisible. */
const isoDay = (raw: unknown): string => {
  const day = typeof raw === "string" ? raw.slice(0, 10) : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
};

/**
 * Tous les documents d'un classeur. On ne se fie pas à la taille de page réellement appliquée par le site :
 * on lit les pages jusqu'à avoir les `expected` documents annoncés par le classeur, ou jusqu'à une page qui
 * n'apporte rien de nouveau (page vide, ou site qui ignorerait le numéro de page).
 */
async function folderDocuments(s: Session, folderId: number, expected: number): Promise<DocumentInfo[]> {
  const byId = new Map<number, DocumentInfo>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await getFrom(
      s, `/api/extranet/coproprietaire/documents/classeur/${folderId}?${SORT}&itemCountPerPage=${PAGE_SIZE}&currentPageNumber=${page}`);
    const batch = ((await readBody(res.json())) as { data?: { Documents?: DocumentInfo[] } }).data?.Documents ?? [];
    const before = byId.size;
    for (const d of batch) byId.set(d.id, d);
    if (byId.size === before || byId.size >= expected) break; // plus rien de nouveau, ou tout le classeur est lu
  }
  return [...byId.values()];
}

/** Tous les PDF de tous les classeurs, du plus récent au plus ancien (date vide en dernier). */
async function listDocuments(session: Session): Promise<SiteDocument[]> {
  const res = await getFrom(session, `/api/extranet/coproprietaire/documents/classeur?${SORT}`);
  const root = (await readBody(res.json())) as { allClasseurs?: Record<string, FolderInfo> };
  const folders = Object.values(root.allClasseurs ?? {}).filter((f) => f.fileCount > 0);
  const lists = await Promise.all(
    folders.map(async (f) =>
      (await folderDocuments(session, f.id, f.fileCount))
        .filter((d) => d.mime_type === "application/pdf")
        .map((d): SiteDocument => {
          const title = d.title || d.file_name;
          const fundCall = /appels?\s+de\s+fonds/i.test(title);
          return { id: String(d.id), title, date: isoDay(d.date_commit), folder: f.nom, fundCall };
        })),
  );
  return lists.flat().sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

async function download(s: Session, id: string): Promise<Buffer> {
  if (!/^\d+$/.test(id)) throw new HttpError(400, "Identifiant de document invalide.");
  return pdfBody(await getFrom(s, `/api/extranet/documents/download/${id}`));
}

export async function connectCrypto(access: SiteAccess): Promise<SiteSession> {
  const session = await connect(access);
  return { list: () => listDocuments(session), download: (id) => download(session, id) };
}
