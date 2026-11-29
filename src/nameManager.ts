import { escapeHtml, $ } from "./util";

export interface Item {
  id: string;
  name: string;
  info: string;
  blocked?: string; // raison pour laquelle la suppression est impossible
  locked?: string; // raison pour laquelle ni modification ni suppression ne sont possibles
}

export interface ManagerOptions {
  title: string; // HTML
  intro: string;
  placeholder: string;
  addLabel: string;
  confirmDelete: string;
  footer?(): string; // texte sous le tableau, relu à chaque affichage
  /** Colonne supplémentaire saisissable (champs `input.share` portant `data-share` = id). */
  /** `save` renvoie la valeur enregistrée, telle qu'à réafficher ; `confirmation` est le message qui l'annonce. */
  column?: {
    title: string; cell(id: string): string; save(id: string, value: string): Promise<string>;
    confirmation(saved: string): string;
  };
  load(): Promise<Item[]>;
  add(name: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  afterChange?(): Promise<void>;
}

/** Attend la fin d'un clic en cours : une alerte ouverte pendant que le bouton est enfoncé le ferait perdre. */
const clickDone = (): Promise<void> =>
  new Promise((resolve) => {
    if (!document.querySelector(":active")) return resolve();
    // un appui ne finit pas toujours par un relâchement : défilement tactile, glissement, menu contextuel…
    // « change » : le menu natif d'une liste déroulante peut garder le relâchement pour lui
    const ends = ["pointerup", "pointercancel", "keyup", "change", "dragend", "contextmenu", "blur"];
    const done = (ev: Event): void => {
      // en capture, « blur » arrive aussi pour chaque champ quitté : seul celui de la fenêtre compte
      if (ev.type === "blur" && ev.target !== window) return;
      for (const end of ends) window.removeEventListener(end, done, true);
      setTimeout(resolve); // le « click » suit le relâchement
    };
    for (const end of ends) window.addEventListener(end, done, true);
  });

/** Page de gestion « liste de noms » : ajout, modification, suppression. */
export async function renderNameManager(box: HTMLElement, o: ManagerOptions): Promise<void> {
  let items = await o.load();
  let editing: string | null = null;

  const disabled = (reason?: string): string => (reason ? `disabled title="${escapeHtml(reason)}"` : "");

  const extra = (id: string): string =>
    (o.column ? `<td data-label="${escapeHtml(o.column.title)}">${o.column.cell(id)}</td>` : "");

  const rowHtml = (it: Item): string =>
    editing === it.id
      ? `<tr>
          <td data-label="Nom"><input class="edit" aria-label="Nom" maxlength="80" value="${escapeHtml(it.name)}" /></td>
          <td data-label="Utilisation">${escapeHtml(it.info)}</td>
          ${extra(it.id)}
          <td class="num"><button data-act="save" data-id="${it.id}">Enregistrer</button>
            <button class="ghost" data-act="cancel">Annuler</button></td>
        </tr>`
      : `<tr>
          <td data-label="Nom">${escapeHtml(it.name)}</td>
          <td data-label="Utilisation">${escapeHtml(it.info)}</td>
          ${extra(it.id)}
          <td class="num">
            <button class="ghost" data-act="edit" data-id="${it.id}" ${disabled(it.locked)}>Modifier</button>
            <button class="ghost danger" data-act="delete" data-id="${it.id}" ${disabled(it.locked ?? it.blocked)}>Supprimer</button>
          </td>
        </tr>`;

  const draw = (): void => {
    box.innerHTML = `
      <h1>${o.title}</h1>
      <p class="muted">${o.intro}</p>
      <section class="card">
        <form class="add-form">
          <input name="name" required maxlength="80" placeholder="${escapeHtml(o.placeholder)}" />
          <button type="submit">${escapeHtml(o.addLabel)}</button>
        </form>
      </section>
      <section class="card">
        <div class="table-scroll stack"><table>
          <thead><tr><th>Nom</th><th>Utilisation</th>${o.column ? `<th>${escapeHtml(o.column.title)}</th>` : ""}<th></th></tr></thead>
          <tbody>${items.map(rowHtml).join("")}</tbody>
        </table></div>
        ${o.footer ? `<p class="muted">${escapeHtml(o.footer())}</p>` : ""}
      </section>`;
    if (editing) $<HTMLInputElement>(box, ".edit").focus();
  };

  const apply = async (fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
      editing = null;
      items = await o.load();
      draw();
      await o.afterChange?.();
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const save = (id: string): Promise<void> => apply(() => o.rename(id, $<HTMLInputElement>(box, ".edit").value));

  // La colonne s'enregistre sans redessiner : la saisie en cours ailleurs (autre champ, nom) est conservée.
  const saveColumn = async (id: string, input: HTMLInputElement): Promise<void> => {
    const typed = input.value;
    let saved = input.defaultValue;
    let message: string;
    try {
      saved = await o.column!.save(id, typed);
      message = o.column!.confirmation(saved);
    } catch (err) {
      message = (err as Error).message;
    }
    // le tableau a pu être redessiné entre-temps ; une nouvelle frappe dans ce champ est laissée telle quelle
    const current = box.querySelector<HTMLInputElement>(`input.share[data-share="${CSS.escape(id)}"]`);
    if (current) {
      const untouched = current !== input || current.value === typed;
      current.defaultValue = saved;
      if (untouched) current.value = saved;
    }
    // après la mise à jour du champ : l'alerte bloque l'affichage
    await clickDone();
    alert(message);
  };

  box.addEventListener("change", (ev) => {
    const input = ev.target as HTMLInputElement;
    const id = input.dataset.share;
    if (o.column && id !== undefined) void saveColumn(id, input);
  });

  box.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const input = $<HTMLInputElement>(box, ".add-form input");
    void apply(() => o.add(input.value));
  });

  box.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!btn) return;
    const id = btn.dataset.id ?? "";
    switch (btn.dataset.act) {
      case "edit": editing = id; draw(); break;
      case "cancel": editing = null; draw(); break;
      case "save": void save(id); break;
      case "delete":
        if (confirm(o.confirmDelete)) void apply(() => o.remove(id));
        break;
    }
  });

  box.addEventListener("keydown", (ev) => {
    if (!(ev.target as HTMLElement).matches(".edit")) return;
    if (ev.key === "Enter" && editing) void save(editing);
    if (ev.key === "Escape") { editing = null; draw(); }
  });

  draw();
}
