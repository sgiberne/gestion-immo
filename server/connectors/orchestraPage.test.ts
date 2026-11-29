import { describe, expect, it } from "vitest";
import { dateFromTitle, parseDocumentTree } from "./orchestraPage";

const folder = (label: string, content: string, kind = "TitreDocument"): string =>
  `<tr> <!-- Typologie --> <td><span class="${kind}"><a href="Javascript:ShowHideLine('x')">${label}</a></span>
   <table class=DetailListeInvisible id="x">${content}</table> <!-- Fin --> </td></tr>`;
const sub = (label: string, content: string): string => folder(label, content, "Style1");
const link = (name: string, title: string): string =>
  `<tr><!-- <a href="" onClick="send('00')">commenté</a> --><td><span class="DetailListeSansFond">
   <a href="#" onClick="javascript:send('${Buffer.from(name, "latin1").toString("hex")}')">${title}</a></span></td></tr>`;
const page = (content: string): string => `<html><table><tr><td><table>${content}</table></td></tr></table></html>`;
const id = (name: string): string => Buffer.from(name, "latin1").toString("hex");

describe("arbre des documents orchestra", () => {
  it("lit classeur, sous-dossier et année", () => {
    const html = page(folder("APPEL DE FONDS",
      sub("Regroupés", sub("2026", link("F1.PDF", "Appel de fonds : Regroupés du 01/01/2026")))));
    expect(parseDocumentTree(html)).toEqual([{
      id: id("F1.PDF"), title: "Appel de fonds : Regroupés du 01/01/2026", date: "2026-01-01",
      folder: "APPEL DE FONDS", fundCall: true,
    }]);
  });

  it("une facture nommée « appels de fonds » n'en est pas un ; sans date dans le titre, l'année seule", () => {
    const html = page(folder("FACTURES FOURNISSEURS",
      sub("FOURNISSEUR X", sub("2026", link("U1.PDF", "APPELS DE FONDS - FRAIS DE TIMBRES")))));
    expect(parseDocumentTree(html)[0]).toMatchObject({ fundCall: false, date: "2026" });
  });

  it("chaque document prend l'année du dossier qui le contient, et de lui seul", () => {
    const html = page(
      folder("ASSEMBLEES GENERALES", sub("2025", link("A.PDF", "PV")) + link("B.PDF", "Hors année"))
      + folder("Appel de Fonds", sub("2024", link("C.PDF", "Appel"))));
    expect(parseDocumentTree(html).map((d) => [d.title, d.date, d.folder, d.fundCall])).toEqual([
      ["PV", "2025", "ASSEMBLEES GENERALES", false],
      ["Hors année", "", "ASSEMBLEES GENERALES", false],
      ["Appel", "2024", "Appel de Fonds", true],
    ]);
  });

  it("ne garde que les PDF", () => {
    const html = page(folder("DIVERS", link("a.pdf", "un") + link("b.XLS", "deux") + link("c.PDF", "trois")));
    expect(parseDocumentTree(html).map((d) => d.title)).toEqual(["un", "trois"]);
  });

  it("décode les entités et réduit les espaces", () => {
    const html = page(folder("REGISTRE DES COPROPRI&eacute;T&Eacute;S",
      link("a.PDF", "D&eacute;p&ocirc;t &amp; cl&#39;s&nbsp; &#x41;\n  bis")));
    expect(parseDocumentTree(html)[0]).toMatchObject({ title: "Dépôt & cl's A bis", folder: "REGISTRE DES COPROPRIéTÉS" });
  });

  it("un sous-dossier à quatre chiffres ne passe pas pour l'année", () => {
    const html = page(folder("DIVERS", sub("0012", sub("2026", link("a.PDF", "Sans date")))));
    expect(parseDocumentTree(html)[0].date).toBe("2026");
  });

  it("décode toutes les lettres latin-1 et la ponctuation courante", () => {
    const html = page(folder("R&Ocirc;LES", link("a.PDF", "M&oelig;llon &ndash; n&ordm;1&hellip; &Icirc;LE &yuml;")));
    expect(parseDocumentTree(html)[0]).toMatchObject({ title: "Mœllon – nº1… ÎLE ÿ", folder: "RÔLES" });
  });

  it("refuse une page sans classeur (connexion perdue, site modifié)", () => {
    expect(() => parseDocumentTree('<html><form action="admin/pwd.php"></form></html>'))
      .toThrow(expect.objectContaining({ status: 502 }));
  });

  it("tire la date du titre, sinon l'année du dossier", () => {
    expect(dateFromTitle("Charges du 01/01/2025 au 31/12/2025", "2026")).toBe("2025-12-31");
    expect(dateFromTitle("CONVOC AGO 29-06-2026", "")).toBe("2026-06-29");
    expect(dateFromTitle("Facture 31/02/2026", "2026")).toBe("2026");
    expect(dateFromTitle("Carnet", "")).toBe("");
  });
});
