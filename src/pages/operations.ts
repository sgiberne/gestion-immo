import { api } from "../api";
import { parseHash } from "../hash";
import { current } from "../state";
import type { Category, Entry } from "../types";
import { $, escapeHtml, handler, today } from "../util";
import { operationRow } from "./operationRow";

export async function renderOperations(box: HTMLElement): Promise<void> {
  const property = current();
  const base = `/api/properties/${property.id}`;
  const [categories, initial] = await Promise.all([
    api<Category[]>(`${base}/categories`),
    api<Entry[]>(`${base}/entries`),
  ]);
  let entries = initial;

  // Arrivée par un lien (page Documents) : on montre l'année de l'opération visée et on la met en évidence.
  const { params } = parseHash(location.hash);
  const focusId = params.get("op");
  const focused = entries.find((e) => e.id === focusId);
  const adding = params.has("ajout"); // arrivée par « Ajouter une opération » depuis une autre page
  // la cible ne vaut que pour cette arrivée : un rechargement ne doit pas y ramener
  if (focusId || adding) history.replaceState(null, "", "#/operations");

  box.innerHTML = `
    <div class="head">
      <h1>Opérations — ${escapeHtml(property.name)}</h1>
      <button type="button" class="wide-only" data-add>Ajouter une opération</button>
    </div>
    <section class="card" id="form-card" hidden>
      <h2 id="form-title">Nouvelle opération</h2>
      ${categories.length ? "" : `<p class="error">Ce logement n'a aucune catégorie. <a href="#/categories">Créez-en une</a> avant de saisir.</p>`}
      <form id="form">
        <label>Type
          <select id="type" required>
            <option value="depense">Dépense</option>
            <option value="recette">Rentrée d'argent</option>
          </select>
        </label>
        <label>Date <input id="date" type="date" required value="${today()}" /></label>
        <label>Catégorie
          <select id="category" required>
            ${categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("")}
          </select>
        </label>
        <label>Libellé (facultatif) <input id="label" type="text" maxlength="80" placeholder="Facultatif — ex : Facture plombier" /></label>
        <label>Montant (€) <input id="amount" type="number" min="0.01" step="0.01" required /></label>
        <div class="actions">
          <button type="submit" id="submit" ${categories.length ? "" : "disabled"}>Ajouter</button>
          <button type="button" class="ghost" id="cancel">Fermer</button>
        </div>
      </form>
    </section>
    <section class="card">
      <h2>Historique</h2>
      ${focusId && !focused ? `<p class="error">Opération introuvable dans ce logement (autre logement sélectionné, ou opération supprimée).</p>` : ""}
      <div class="pager" id="pager"></div>
      <div class="table-scroll stack"><table>
        <thead><tr><th>Date</th><th>Catégorie</th><th>Libellé</th><th class="num">Montant</th><th></th></tr></thead>
        <tbody id="rows"></tbody>
      </table></div>
    </section>
    <button type="button" class="fab" data-add>+ Opération</button>`;

  // Pagination par année : on affiche une année à la fois (par défaut l'année en cours, sinon la plus récente).
  const yearsOf = (): string[] => [...new Set(entries.map((e) => e.date.slice(0, 4)))].sort().reverse();
  let year = focused?.date.slice(0, 4) ?? today().slice(0, 4);
  const fixYear = (): void => {
    const years = yearsOf();
    if (years.length && !years.includes(year)) year = years.find((y) => y < year) ?? years[0];
  };
  fixYear();

  const drawPager = (): void => {
    const years = yearsOf();
    const i = years.indexOf(year);
    $(box, "#pager").innerHTML = years.length
      ? `<button type="button" class="ghost" data-year="${years[i + 1] ?? ""}" ${i < years.length - 1 ? "" : "disabled"}>← ${years[i + 1] ?? ""}</button>
         <select id="year" aria-label="Année">${years.map((y) => `<option value="${y}" ${y === year ? "selected" : ""}>${y}</option>`).join("")}</select>
         <button type="button" class="ghost" data-year="${years[i - 1] ?? ""}" ${i > 0 ? "" : "disabled"}>${years[i - 1] ?? ""} →</button>
         <span class="muted">${entries.filter((e) => e.date.startsWith(year)).length} opération(s)</span>`
      : "";
  };

  const drawRows = (): void => {
    fixYear();
    drawPager();
    const shown = entries.filter((e) => e.date.startsWith(year));
    $(box, "#rows").innerHTML = shown.length
      ? shown.map((e) => operationRow(e, { focused: e.id === focusId })).join("")
      : `<tr><td colspan="5" class="empty">Aucune opération saisie.</td></tr>`;
  };
  drawRows();
  if (focused) box.querySelector("tr.focus")?.scrollIntoView({ block: "center" });

  $(box, "#pager").addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-year]");
    if (!btn?.dataset.year) return;
    year = btn.dataset.year;
    drawRows();
  });
  $(box, "#pager").addEventListener("change", (ev) => {
    if ((ev.target as HTMLElement).id !== "year") return;
    year = (ev.target as HTMLSelectElement).value;
    drawRows();
  });

  let editingId: string | null = null;
  const form = $<HTMLFormElement>(box, "#form");

  const formCard = $(box, "#form-card");
  const showForm = (): void => {
    formCard.hidden = false;
    formCard.scrollIntoView({ behavior: "smooth", block: "start" }); // toujours depuis son titre
  };

  const setEditing = (entry: Entry | null): void => {
    // en quittant une modification, rien de l'opération modifiée ne doit passer dans la suivante
    if (editingId && !entry) $<HTMLFormElement>(box, "#form").reset();
    editingId = entry?.id ?? null;
    $(box, "#form-title").textContent = entry ? "Modifier l'opération" : "Nouvelle opération";
    $(box, "#submit").textContent = entry ? "Enregistrer" : "Ajouter";
    $(box, "#cancel").textContent = entry ? "Annuler" : "Fermer";
    if (entry) {
      $<HTMLSelectElement>(box, "#type").value = entry.kind;
      $<HTMLInputElement>(box, "#date").value = entry.date;
      $<HTMLSelectElement>(box, "#category").value = entry.categoryId;
      $<HTMLInputElement>(box, "#label").value = entry.label;
      $<HTMLInputElement>(box, "#amount").value = (entry.cents / 100).toFixed(2);
      showForm();
    } else {
      $<HTMLInputElement>(box, "#label").value = "";
      $<HTMLInputElement>(box, "#amount").value = "";
    }
  };

  const closeForm = (): void => {
    const focused = formCard.contains(document.activeElement);
    setEditing(null);
    $<HTMLFormElement>(box, "#form").reset(); // le formulaire rouvrira vierge
    formCard.hidden = true;
    // le clavier ne perd pas sa place : le bouton qui rouvre le formulaire (selon la largeur)
    if (focused) {
      // un bouton masqué (display: none) n'a aucune boîte ; offsetParent ne vaut rien pour un bouton fixe
      // après le masquage : le bouton flottant réapparaît. S'il est hors de l'écran (bouton d'en-tête), la page y revient.
      [...box.querySelectorAll<HTMLElement>("[data-add]")].find((b) => b.getClientRects().length)?.focus();
    }
  };
  const startAdding = (): void => {
    if (editingId) setEditing(null);
    showForm();
    $<HTMLSelectElement>(box, "#type").focus({ preventScroll: true });
  };
  box.querySelectorAll("[data-add]").forEach((button) => button.addEventListener("click", startAdding));
  if (adding) startAdding();

  form.addEventListener("submit", handler(async (ev) => {
    ev.preventDefault();
    const cents = Math.round(parseFloat($<HTMLInputElement>(box, "#amount").value) * 100);
    if (!Number.isFinite(cents) || cents <= 0) return;
    const payload = {
      kind: $<HTMLSelectElement>(box, "#type").value,
      date: $<HTMLInputElement>(box, "#date").value,
      categoryId: $<HTMLSelectElement>(box, "#category").value,
      label: $<HTMLInputElement>(box, "#label").value.trim(),
      cents,
    };
    const wasEditing = editingId !== null;
    const focusedInForm = form.contains(document.activeElement);
    try {
      if (editingId) await api(`/api/entries/${encodeURIComponent(editingId)}`, "PUT", payload);
      else await api(`${base}/entries`, "POST", payload);
      entries = await api<Entry[]>(`${base}/entries`);
    } catch (err) {
      alert((err as Error).message);
      return;
    }
    // une modification est finie ; après un ajout on reste là pour saisir le suivant
    if (wasEditing) {
      if (focusedInForm) $<HTMLButtonElement>(box, "#cancel").focus({ preventScroll: true });
      closeForm();
    } else setEditing(null);
    year = payload.date.slice(0, 4);
    drawRows();
  }));

  $(box, "#cancel").addEventListener("click", closeForm);

  $(box, "#rows").addEventListener("click", handler(async (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!btn) return;
    const id = btn.dataset.id ?? "";
    if (btn.dataset.act === "edit") {
      setEditing(entries.find((e) => e.id === id) ?? null);
      return;
    }
    if (!confirm("Supprimer cette opération ?")) return;
    try {
      await api(`/api/entries/${encodeURIComponent(id)}`, "DELETE");
      entries = entries.filter((e) => e.id !== id);
      if (editingId === id) closeForm();
      drawRows();
    } catch (err) {
      alert((err as Error).message);
    }
  }));
}
