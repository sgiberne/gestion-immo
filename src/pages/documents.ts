// Page Documents : liste par année, synchronisation avec le syndic et la clé, ajout et suppression.
import { api } from "../api";
import { pickYear, yearsOf } from "../documentYears";
import { operationLink } from "../hash";
import { current, state } from "../state";
import type { DocumentList, DocumentRow, SyncReport } from "../types";
import { $, escapeHtml, fmt, frDate, handler, today } from "../util";
import { renderAddForm, setTypeOptions } from "./documentAdd";
import { typeCell } from "./documentTypeCell";
import { renderTypes } from "./documentTypes";

const STORAGE_WARNINGS: Record<DocumentList["secondStorage"], string> = {
  ok: "",
  "non-configure": "2ᵉ sauvegarde non configurée : renseignez SECOND_STORAGE_DIR dans le fichier .env.",
  absent: "Clé de sauvegarde absente : les documents ne sont pas copiés pour l'instant.",
  "autre-base": "Cette clé contient la sauvegarde d'une autre base : rien n'y est lu ni écrit.",
};

const mark = (ok: boolean): string => (ok ? '<span class="recette">✓</span>' : '<span class="depense">✗</span>');
const frOrDash = (iso: string): string => (iso ? frDate(iso) : "—");

function expenseCell(expense: DocumentRow["expense"]): string {
  if (!expense) return "—";
  if (expense.status === "created") return fmt(expense.cents ?? 0);
  if (expense.status === "existing") {
    return expense.entryId
      ? `<a href="${escapeHtml(operationLink(expense.entryId))}" title="Voir l'opération">déjà saisie</a>`
      : "déjà saisie";
  }
  if (expense.status === "deleted") return "supprimée";
  return `<span class="error">⚠ ${escapeHtml(expense.error ?? "échec")}</span>`;
}

function rowHtml(d: DocumentRow, { types, lockedTypes }: DocumentList, pending?: string): string {
  return `<tr>
    <td>${frOrDash(d.docDate)}</td>
    <td>${typeCell(d, types, lockedTypes, pending)}</td>
    <td><a href="/api/documents/${encodeURIComponent(d.id)}/file" target="_blank" rel="noopener">${escapeHtml(d.name)}</a></td>
    <td>${d.source}</td>
    <td>${frDate(d.addedDate)}</td>
    <td>${mark(d.local)}</td>
    <td>${mark(d.backup)}</td>
    <td>${expenseCell(d.expense)}</td>
    <td class="num">${d.source === "manuel"
      ? `<button type="button" class="ghost danger" data-delete="${escapeHtml(d.id)}" title="Supprimer">✕</button>` : ""}</td>
  </tr>`;
}

function reportHtml(r: SyncReport): string {
  const summary = `Synchronisation terminée : ${r.downloaded} téléchargé(s), ${r.restored} restauré(s), ` +
    `${r.copied} copié(s) sur la clé, ${r.expenses} dépense(s) ajoutée(s).`;
  const errors = r.errors.length
    ? `<ul class="error">${r.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>` : "";
  return `<p>${summary}</p>${errors}`;
}

export async function renderDocuments(box: HTMLElement): Promise<void> {
  const property = current();
  const url = `/api/properties/${property.id}/documents`;
  let data = await api<DocumentList>(url);
  let wanted: string | null = null;

  box.innerHTML = `
    <div class="head">
      <h1>Documents — ${escapeHtml(property.name)}</h1>
      <div class="actions">
        <button type="button" id="sync">Synchroniser maintenant</button>
        <button type="button" id="show-add">Ajouter un document</button>
        <button type="button" id="show-types">Types de documents</button>
      </div>
    </div>
    <div id="warnings"></div>
    <div id="syndic"></div>
    <div id="report"></div>
    <section class="card" id="add" hidden></section>
    <div id="types" hidden></div>
    <section class="card">
      <div class="pager" id="pager"></div>
      <div class="table-scroll"><table>
        <thead><tr><th>Date doc.</th><th>Type</th><th>Nom</th><th>Source</th><th>Ajouté le</th>
          <th>Local</th><th>2ᵉ</th><th>Dépense</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>
    </section>`;

  const drawNotices = (): void => {
    const warnings = [
      STORAGE_WARNINGS[data.secondStorage],
      data.syndicConfigured && !data.syndicPropertyId
        ? "Choisissez le logement du compte du syndic : rien n'est téléchargé pour l'instant." : "",
      data.syndicConfigured && data.lastCheckError ? `Dernière vérification du syndic en échec : ${data.lastCheckError}` : "",
    ].filter(Boolean);
    $(box, "#warnings").innerHTML = warnings.map((w) => `<p class="warning">⚠ ${escapeHtml(w)}</p>`).join("");
    $(box, "#syndic").innerHTML = data.syndicConfigured
      ? `<label class="inline">Compte du syndic
          <select id="syndic-property">
            ${data.syndicPropertyId ? "" : '<option value="" selected disabled>— à choisir —</option>'}
            ${state.properties.map((p) =>
              `<option value="${escapeHtml(p.id)}" ${p.id === data.syndicPropertyId ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
          </select>
        </label>`
      : "";
  };

  /** Types en cours d'application, par document : ces listes restent grisées sur le choix fait, même redessinées. */
  const applying = new Map<string, string>();

  const drawList = (): void => {
    const years = yearsOf(data.documents);
    const year = pickYear(years, wanted, today().slice(0, 4));
    wanted = year;
    const i = years.indexOf(year);
    const label = (y: string | undefined): string => (y === "" ? "Sans date" : y ?? "");
    const button = (y: string | undefined, text: string): string =>
      `<button type="button" class="ghost" ${y === undefined ? "disabled" : `data-year="${y}"`}>${text}</button>`;
    const shown = data.documents.filter((d) => d.docDate.slice(0, 4) === year);
    $(box, "#pager").innerHTML = years.length
      ? `${button(years[i + 1], `← ${label(years[i + 1])}`)}
         <select id="year" aria-label="Année">
           ${years.map((y) => `<option value="${y}" ${y === year ? "selected" : ""}>${label(y)}</option>`).join("")}
         </select>
         ${button(years[i - 1], `${label(years[i - 1])} →`)}
         <span class="muted">${shown.length} document(s)</span>`
      : "";
    $(box, "#rows").innerHTML = shown.length
      ? shown.map((d) => rowHtml(d, data, applying.get(d.id))).join("")
      : `<tr><td colspan="9" class="empty">Aucun document.</td></tr>`;
  };

  const draw = (): void => {
    drawNotices();
    drawList();
  };
  const reload = async (): Promise<void> => {
    data = await api<DocumentList>(url);
    draw();
    setTypeOptions($(box, "#add"), data.types, data.lockedTypes.map((l) => l.name));
  };
  /** La page ouverte vaut « vu » : la pastille du menu et le pied de page se mettent à jour. */
  const markSeen = async (): Promise<void> => {
    // page quittée entre-temps (synchronisation longue) : rien n'a été montré
    if (!box.isConnected) return;
    try {
      await api("/api/documents/seen", "POST");
    } catch {
      // la pastille est facultative
    }
    window.dispatchEvent(new Event("documents-changed"));
  };
  const attempt = async (action: () => Promise<void>): Promise<void> => {
    try {
      await action();
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  draw();
  void markSeen();
  renderAddForm($(box, "#add"), property.id, data, async (docDate, backedUp) => {
    $(box, "#report").innerHTML = `<p>Document ajouté${backedUp ? "." : " — 2ᵉ sauvegarde en attente."}</p>`;
    wanted = docDate.slice(0, 4);
    await reload();
    await drawTypes();
    window.dispatchEvent(new Event("documents-changed"));
  });
  $(box, "#show-add").addEventListener("click", () => { $(box, "#add").hidden = false; });

  const typesBox = $(box, "#types");
  /** Redessine la liste des types (si elle est affichée) dans un élément neuf : elle y attache ses écouteurs. */
  const drawTypes = async (): Promise<void> => {
    if (typesBox.hidden) return;
    // saisie en cours dans la liste (nouveau nom ou modification) : on n'y touche pas
    if (typesBox.querySelector(".edit, .share:focus") || typesBox.querySelector<HTMLInputElement>(".add-form input")?.value) return;
    const child = document.createElement("div");
    typesBox.replaceChildren(child);
    await attempt(() => renderTypes(child, property, async () => {
      await reload();
      window.dispatchEvent(new Event("documents-changed"));
    }));
  };
  $(box, "#show-types").addEventListener("click", handler(async () => {
    typesBox.hidden = !typesBox.hidden;
    await drawTypes();
  }));

  const syncButton = $<HTMLButtonElement>(box, "#sync");
  syncButton.addEventListener("click", handler(async () => {
    syncButton.disabled = true;
    $(box, "#report").innerHTML = "<p>Synchronisation en cours…</p>";
    try {
      const report = await api<SyncReport>("/api/documents/sync", "POST");
      $(box, "#report").innerHTML = reportHtml(report);
      await reload();
      await markSeen();
      await drawTypes();
    } catch (err) {
      $(box, "#report").innerHTML = `<p class="error">${escapeHtml(err instanceof Error ? err.message : String(err))}</p>`;
    } finally {
      syncButton.disabled = false;
    }
  }));

  $(box, "#syndic").addEventListener("change", handler(async (ev) => {
    const propertyId = (ev.target as HTMLSelectElement).value;
    await attempt(async () => {
      await api("/api/documents/syndic-property", "PUT", { propertyId });
      await reload();
    });
    drawNotices(); // en cas d'échec, la liste revient au logement réellement enregistré
  }));

  $(box, "#pager").addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-year]");
    if (!btn) return;
    wanted = btn.dataset.year ?? null;
    drawList();
  });
  $(box, "#pager").addEventListener("change", (ev) => {
    wanted = (ev.target as HTMLSelectElement).value;
    drawList();
  });

  $(box, "#rows").addEventListener("click", handler(async (ev) => {
    const id = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-delete]")?.dataset.delete;
    if (!id || !confirm("Supprimer ce document des deux stockages ?")) return;
    await attempt(async () => {
      await api(`/api/documents/${encodeURIComponent(id)}`, "DELETE");
      await reload();
      await drawTypes();
      window.dispatchEvent(new Event("documents-changed"));
    });
  }));

  $(box, "#rows").addEventListener("change", handler(async (ev) => {
    const select = (ev.target as HTMLElement).closest<HTMLSelectElement>("select[data-type]");
    if (!select) return;
    const id = select.dataset.type ?? "";
    applying.set(id, select.value);
    select.disabled = true;
    await attempt(() => api(`/api/documents/${encodeURIComponent(id)}`, "PUT", { type: select.value }));
    await attempt(reload);
    applying.delete(id);
    drawList(); // en cas d'échec, la ligne revient au type enregistré
    await drawTypes();
    window.dispatchEvent(new Event("documents-changed"));
  }));
}
