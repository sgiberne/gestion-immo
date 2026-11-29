// Formulaire d'ajout manuel d'un document (PDF envoyé tel quel).
import type { DocumentList } from "../types";
import { $, escapeHtml, handler, today } from "../util";

const MAX_BYTES = 30 * 1024 * 1024;

/** Envoie le PDF ; renvoie vrai si la 2ᵉ copie est faite. */
async function send(propertyId: string, file: File, fields: Record<string, string>): Promise<boolean> {
  const res = await fetch(`/api/properties/${propertyId}/documents?${new URLSearchParams(fields)}`, {
    method: "POST", headers: { "Content-Type": "application/pdf" }, body: file,
  });
  if (res.ok) return ((await res.json()) as { backup: boolean }).backup;
  const msg = await res.json().then((j: { error?: string }) => j.error).catch(() => undefined);
  throw new Error(msg ?? `Erreur serveur (${res.status})`);
}

export const typeOptions = (types: string[], selected: string): string =>
  types.map((t) => `<option value="${escapeHtml(t)}" ${t === selected ? "selected" : ""}>${escapeHtml(t)}</option>`).join("");

/** Type présélectionné : jamais un type verrouillé, qui ne pourrait plus être changé ensuite. */
const defaultType = (types: string[], locked: string[]): string => types.find((t) => !locked.includes(t)) ?? "";

/** Si le type choisi (`previous`) n'existe plus, on le redemande : ne jamais en prendre un autre en silence. */
export function addFormOptions(types: string[], previous: string | null, locked: string[] = []): string {
  // null : premier remplissage. "" : la liste est déjà sur « à choisir ».
  const gone = previous !== null && !types.includes(previous);
  // sans autre type que les verrouillés, le choix vide est le défaut auquel le formulaire revient
  const noDefault = !defaultType(types, locked);
  const selected = gone || (previous === null && noDefault);
  const empty = gone || noDefault ? `<option value="" ${selected ? "selected " : ""}disabled>— à choisir —</option>` : "";
  return empty + typeOptions(types, previous ?? defaultType(types, locked));
}

/** Met à jour la liste des types du formulaire sans effacer la saisie en cours. */
export function setTypeOptions(box: HTMLElement, types: string[], locked: string[]): void {
  const select = $<HTMLSelectElement>(box, "#add-type");
  select.innerHTML = addFormOptions(types, select.options.length ? select.value : null, locked);
  // « Annuler » et l'envoi réinitialisent le formulaire : il doit revenir au défaut, pas au type verrouillé
  const value = select.value;
  const fallback = defaultType(types, locked);
  for (const option of select.options) option.defaultSelected = option.value === fallback;
  select.value = value;
}

/** `box` ne doit être rempli qu'une fois par page ; `onAdded` reçoit la date du document et l'état de la 2ᵉ copie. */
export function renderAddForm(
  box: HTMLElement, propertyId: string, { types, lockedTypes }: DocumentList, onAdded: (docDate: string, backedUp: boolean) => Promise<void>,
): void {
  box.innerHTML = `
    <h2>Ajouter un document</h2>
    <form id="add-form">
      <label>Fichier PDF <input id="add-file" type="file" accept="application/pdf,.pdf" required /></label>
      <label>Nom <input id="add-name" type="text" maxlength="80" required /></label>
      <label>Type
        <select id="add-type" required></select>
      </label>
      <label>Date du document <input id="add-date" type="date" required value="${today()}" /></label>
      <div class="actions">
        <button type="submit" id="add-submit">Enregistrer</button>
        <button type="button" class="ghost" id="add-cancel">Annuler</button>
      </div>
    </form>`;
  setTypeOptions(box, types, lockedTypes.map((l) => l.name));
  const form = $<HTMLFormElement>(box, "#add-form");
  const fileInput = $<HTMLInputElement>(box, "#add-file");
  const nameInput = $<HTMLInputElement>(box, "#add-name");
  const submit = $<HTMLButtonElement>(box, "#add-submit");

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) nameInput.value = file.name.replace(/\.pdf$/i, "").slice(0, 80);
  });
  $(box, "#add-cancel").addEventListener("click", () => {
    form.reset();
    box.hidden = true;
  });
  form.addEventListener("submit", handler(async (ev) => {
    ev.preventDefault();
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > MAX_BYTES) {
      alert("Ce fichier dépasse 30 Mo.");
      return;
    }
    const date = $<HTMLInputElement>(box, "#add-date").value;
    submit.disabled = true;
    let backedUp: boolean;
    try {
      backedUp = await send(propertyId, file, { name: nameInput.value, type: $<HTMLSelectElement>(box, "#add-type").value, date });
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
      return;
    } finally {
      submit.disabled = false;
    }
    form.reset();
    box.hidden = true;
    try {
      await onAdded(date, backedUp);
    } catch {
      alert("Document ajouté, mais la liste n'a pas pu être rechargée.");
    }
  }));
}
