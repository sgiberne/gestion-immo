// Page Logements : le syndic de chaque logement, parmi ceux décrits dans le fichier .env.
import { api } from "../api";
import type { Property, SyndicList } from "../types";
import { escapeHtml, handler } from "../util";

const same = (a: string, b: string): boolean => a.toLocaleLowerCase("fr") === b.toLocaleLowerCase("fr");

const option = (value: string, text: string, attributes = ""): string =>
  `<option value="${escapeHtml(value)}"${attributes}>${escapeHtml(text)}</option>`;

/** Changer ne demande confirmation que si l'ancien syndic pouvait encore être synchronisé. */
export const needsConfirm = (previous: string | null, names: string[]): boolean =>
  previous !== null && names.some((name) => same(name, previous));

function options(property: Property, properties: Property[], names: string[]): string {
  const current = property.syndic;
  const known = names.map((name) => {
    if (current !== null && same(name, current)) return option(name, name, " selected");
    const taker = properties.find((p) => p.id !== property.id && p.syndic !== null && same(p.syndic, name));
    return taker ? option(name, `${name} — pris par ${taker.name}`, " disabled") : option(name, name);
  });
  const missing = current !== null && !names.some((name) => same(name, current))
    ? [option(current, `${current} — introuvable ou incomplet dans le .env`, " selected disabled")] : [];
  return [option("", "aucun", current === null ? " selected" : ""), ...missing, ...known].join("");
}

/** Les lignes du tableau : un logement, sa liste. */
export const syndicRows = (properties: Property[], names: string[]): string =>
  properties.map((p) => `<tr>
    <td data-label="Logement">${escapeHtml(p.name)}</td>
    <td data-label="Syndic"><select data-syndic="${escapeHtml(p.id)}" aria-label="Syndic de ${escapeHtml(p.name)}">${options(p, properties, names)}</select></td>
  </tr>`).join("");

/** Carte « Syndics ». `box` doit être neuf à chaque appel : la carte y attache son écouteur. */
export async function renderSyndics(box: HTMLElement): Promise<void> {
  let properties: Property[] = [];
  let names: string[] = [];

  const draw = async (): Promise<void> => {
    const [list, syndics] = await Promise.all([api<Property[]>("/api/properties"), api<SyndicList>("/api/syndics")]);
    properties = list;
    names = syndics.syndics.map((s) => s.name);
    box.innerHTML = `
      <section class="card">
        <h2>Syndics</h2>
        <p class="muted">${names.length
          ? "Les documents du syndic d'un logement sont téléchargés chaque jour. Les syndics se décrivent dans le fichier .env."
          : "Aucun syndic n'est décrit dans le fichier .env."}</p>
        ${syndics.problems.map((p) => `<p class="warning">⚠ ${escapeHtml(p)}</p>`).join("")}
        <div class="table-scroll stack"><table>
          <thead><tr><th>Logement</th><th>Syndic</th></tr></thead>
          <tbody>${syndicRows(properties, names)}</tbody>
        </table></div>
      </section>`;
  };

  const choose = async (select: HTMLSelectElement): Promise<void> => {
    const id = select.dataset.syndic ?? "";
    const previous = properties.find((p) => p.id === id)?.syndic ?? null;
    const chosen = select.value;
    const focused = document.activeElement === select;
    // la liste revient à la valeur enregistrée tant que le serveur n'a pas accepté l'autre
    const revert = (): void => {
      const saved = [...select.options].find((o) => (previous === null ? o.value === "" : same(o.value, previous)));
      if (saved) saved.selected = true;
    };
    select.disabled = true;
    try {
      if (!needsConfirm(previous, names) || confirm(
        "Changer de syndic ? Les documents déjà reçus restent. Synchronisez d'abord pour ne rien manquer de l'ancien.",
      )) {
        await api(`/api/properties/${encodeURIComponent(id)}/syndic`, "PUT", { syndic: chosen || null });
        const property = properties.find((p) => p.id === id);
        if (property) property.syndic = chosen || null; // enregistré, même si la relecture échoue
      } else revert();
    } catch (err) {
      revert();
      alert((err as Error).message);
    }
    try {
      await draw();
    } catch (err) {
      select.disabled = false; // la liste garde ce qui est enregistré
      alert((err as Error).message);
    }
    // désactivée puis redessinée, la liste a perdu le focus : on le rend au clavier
    if (focused && document.activeElement === document.body)
      box.querySelector<HTMLSelectElement>(`select[data-syndic="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  };

  box.addEventListener("change", handler(async (ev) => {
    const select = (ev.target as HTMLElement).closest<HTMLSelectElement>("select[data-syndic]");
    if (select) await choose(select);
  }));

  await draw();
}
