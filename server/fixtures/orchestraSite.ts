// Faux extranet de type `orchestra` : mêmes chemins et même forme d'arbre que le vrai, un seul compte,
// pages en latin-1. Tous les contenus sont inventés.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { pdfWithLines } from "./data";
import { FAKE_PASSWORD, FAKE_USER } from "./externalSite";

interface FakeDoc { folder: string; year: string; name: string; title: string; lines?: string[] | null }

/** Identifiant d'un document : son nom de fichier en hexadécimal. */
export const orchestraId = (fileName: string): string => Buffer.from(fileName, "latin1").toString("hex");

export const ORCHESTRA_FUND_CALL = "Appel de fonds : Regroupés du 01/01/2026";
const DOCUMENTS: FakeDoc[] = [
  {
    folder: "APPEL DE FONDS", year: "2026", name: "A1.PDF", title: ORCHESTRA_FUND_CALL,
    lines: ["Montant total de l'appel de fonds : 123,45", "Montant à payer: 99,00 EUR"],
  },
  { folder: "FACTURES FOURNISSEURS", year: "2026", name: "U1.PDF", title: "APPELS DE FONDS - FRAIS DE TIMBRES" },
  { folder: "FACTURES FOURNISSEURS", year: "2026", name: "U2.PDF", title: "PORTE 18/07/2026" },
  { folder: "ASSEMBLEES GENERALES", year: "2025", name: "D1.PDF", title: "PV 22-05-2025" },
];
/** Les classeurs qui ont des sous-dossiers ; les autres rangent les années directement. */
const SUB_FOLDERS: Record<string, string> = { "APPEL DE FONDS": "Regroupés", "FACTURES FOURNISSEURS": "FOURNISSEUR X" };

const unique = (values: string[]): string[] => [...new Set(values)];

const block = (kind: string, label: string, id: string, content: string): string => `
<tr> <!-- ${kind} -->
  <td class="typo_document"><span class="${kind === "Typologie" ? "TitreDocument" : "Style1"}"><a href="Javascript:ShowHideLine('${id}')">${label}</a></span>
    <table class=DetailListeInvisible id="${id}">${content}
    </table> <!-- Fin ${kind} -->
  </td>
</tr>`;

const line = (d: FakeDoc): string => `
<tr> <!-- Documents --> <!-- <td id=""><span class=""><a href="" target="_blank"></a></span></td>-->
  <td class="typo_document2" id="@1"><span class="DetailListeSansFond"><a href="#" onClick="javascript:send('${orchestraId(d.name)}')">${d.title}</a></span></td>
</tr>`;

function tree(docs: FakeDoc[]): string {
  const folders = unique(docs.map((d) => d.folder)).map((folder, i) => {
    const inside = docs.filter((d) => d.folder === folder);
    const years = unique(inside.map((d) => d.year))
      .map((year) => block("Année", year, `@${i}${year}`, inside.filter((d) => d.year === year).map(line).join("")))
      .join("");
    const sub = SUB_FOLDERS[folder];
    return block("Typologie", folder, `@${i}`, sub ? block("Sous type", sub, `@${i}s`, years) : years);
  });
  return `<html><head><title>Documents</title></head><body>
<script>function send(n) { document.forms['formdoc'].DocName.value=n; }</script>
<form name="formdoc" action="document.php" method="post"><input name="DocName" type="hidden" value="" /></form>
<table><tr><td><table>${folders.join("")}</table></td></tr></table></body></html>`;
}

export interface FakeOrchestra {
  url: string;
  /** Adresses demandées en dehors des quatre que le connecteur doit connaître. */
  unexpected: string[];
  addDocument(folder: string, year: string, name: string, title: string, lines?: string[] | null): void;
  /** La liste répond par la page de connexion, comme quand la session est perdue. */
  loseSession(): void;
  /** Corps bruts des formulaires de connexion reçus. */
  loginBodies: string[];
  /** La connexion répond désormais par une redirection HTTP. */
  redirectLogin(): void;
  stop(): Promise<void>;
}

const LOGIN_FORM = '<html><form action="admin/pwd.php"><input name="login"></form></html>';

export async function startFakeOrchestra(): Promise<FakeOrchestra> {
  const docs = [...DOCUMENTS];
  const unexpected: string[] = [];
  let lost = false;
  let moved = false;
  let sessions = 0;
  const loginBodies: string[] = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const html = (body: string, cookies: string[] = []): void => {
      res.writeHead(200, { "content-type": "text/html; charset=iso-8859-1", ...(cookies.length ? { "set-cookie": cookies } : {}) });
      res.end(Buffer.from(body, "latin1"));
    };
    const logged = (req.headers.cookie ?? "") === `PHPSESSID=s${sessions}`;
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const form = new URLSearchParams(raw);
      if (req.method === "GET" && url.pathname === "/index.php") return html(LOGIN_FORM, ["PHPSESSID=accueil; path=/"]);
      if (req.method === "POST" && url.pathname === "/admin/pwd.php") {
        loginBodies.push(raw);
        if (moved) {
          res.writeHead(302, { location: "/ailleurs" });
          return void res.end();
        }
        const ok = req.headers.cookie === "PHPSESSID=accueil" && form.get("login") === FAKE_USER
          && form.get("password") === FAKE_PASSWORD && form.get("comment") === "";
        if (!ok) return html(LOGIN_FORM);
        sessions++;
        // comme le vrai : plusieurs cookies, dont une suppression ; seul le dernier vaut
        return html("<script language=Javascript>window.location='../admin/login-2.php'</script>", [
          "PHPSESSID=perime; path=/", "PHPSESSID=deleted; Max-Age=0", `PHPSESSID=s${sessions}; path=/`,
        ]);
      }
      if (req.method === "GET" && url.pathname === "/Works/Docnew.php") return html(logged && !lost ? tree(docs) : LOGIN_FORM);
      if (req.method === "POST" && url.pathname === "/Works/document.php") {
        const doc = docs.find((d) => orchestraId(d.name) === form.get("DocName"));
        if (!logged || !doc || doc.lines === null) return html(LOGIN_FORM);
        res.writeHead(200, { "content-type": "application/pdf" });
        return void res.end(pdfWithLines(doc.lines ?? [doc.title]));
      }
      unexpected.push(`${req.method} ${url.pathname}`);
      res.writeHead(404);
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}`,
    unexpected,
    addDocument: (folder, year, name, title, lines) => void docs.push({ folder, year, name, title, lines }),
    loseSession: () => { lost = true; },
    loginBodies,
    redirectLogin: () => { moved = true; },
    stop: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
