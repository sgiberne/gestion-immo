// Connecteur `orchestra` (extranet PHP) : connexion par formulaire, arbre des documents, téléchargement.
// Seules les quatre adresses ci-dessous sont appelées ; aucun formulaire du site n'est envoyé hors connexion.
import { HttpError } from "../validation";
import { accepted, pdfBody, readBody, refusedLogin, send } from "./http";
import { latin1Form } from "./latin1Form";
import { parseDocumentTree } from "./orchestraPage";
import type { SiteAccess, SiteSession } from "./types";

type Cookies = Map<string, string>;

/** Retient les cookies d'une réponse, dans l'ordre : le dernier gagne, « deleted » retire. */
function keepCookies(jar: Cookies, res: Response): void {
  for (const cookie of res.headers.getSetCookie()) {
    const pair = cookie.split(";")[0];
    const at = pair.indexOf("=");
    const name = pair.slice(0, at).trim();
    const value = pair.slice(at + 1);
    if (value === "deleted") jar.delete(name);
    else jar.set(name, value);
  }
}

const cookieHeader = (jar: Cookies): string => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");

const postForm = (url: string, jar: Cookies, fields: Record<string, string>): Promise<Response> =>
  send(url, {
    method: "POST",
    headers: { cookie: cookieHeader(jar), "content-type": "application/x-www-form-urlencoded" },
    body: latin1Form(fields),
    redirect: "manual",
  });

/** Les pages du site sont en latin-1. */
const pageText = async (res: Response): Promise<string> =>
  new TextDecoder("windows-1252").decode(await readBody(res.arrayBuffer()));

async function connect({ url, user, password }: SiteAccess): Promise<Cookies> {
  const jar: Cookies = new Map();
  const home = await accepted(await send(`${url}/index.php`, { redirect: "manual" }));
  keepCookies(jar, home);
  await home.body?.cancel();
  // `comment` est un champ piège : il doit rester vide
  const res = await postForm(`${url}/admin/pwd.php`, jar, {
    login: user, password, url_param: "", comment: "", Submit: "Connexion",
  });
  // une redirection HTTP (adresse déplacée…) ne dit rien des identifiants
  if (res.status >= 300) {
    await res.body?.cancel();
    throw new HttpError(502, `Connexion au site externe impossible (code ${res.status}).`);
  }
  keepCookies(jar, res);
  // le succès est une redirection écrite en JavaScript ; tout le reste est un refus
  const success = res.status === 200 && /window\.location\s*=\s*['"][^'"]*login-2\.php/.test(await pageText(res));
  if (!success) throw refusedLogin();
  return jar;
}

export async function connectOrchestra(access: SiteAccess): Promise<SiteSession> {
  const jar = await connect(access);
  return {
    async list() {
      const res = await send(`${access.url}/Works/Docnew.php`, { headers: { cookie: cookieHeader(jar) } });
      return parseDocumentTree(await pageText(await accepted(res)));
    },
    async download(id) {
      if (!/^[0-9a-fA-F]+$/.test(id)) throw new HttpError(400, "Identifiant de document invalide.");
      const res = await postForm(`${access.url}/Works/document.php`, jar, { DocName: id, rgpd_confirm: "" });
      return pdfBody(await accepted(res));
    },
  };
}
