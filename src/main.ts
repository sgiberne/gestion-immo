import { api } from "./api";
import { dbStatusText, type DbBackupStatus } from "./dbStatus";
import { parseHash } from "./hash";
import { loadProperties, setCurrent, state } from "./state";
import { renderCategories, renderDocuments, renderHome, renderOperations, renderProperties, renderRecurrences } from "./pages";
import { $, escapeHtml } from "./util";

const view = $<HTMLElement>(document, "#view");
const select = $<HTMLSelectElement>(document, "#property");

function renderMenu(): void {
  select.innerHTML = state.properties
    .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`)
    .join("");
  select.value = state.currentId;
}

/**
 * Pastille du menu Documents (documents du syndic pas encore vus, rien si 0) et pied de page (sauvegarde de
 * la base sur la clé).
 */
let statusSeq = 0;
async function refreshDocsStatus(): Promise<void> {
  const badge = $(document, "#docs-badge");
  const footer = $(document, "#db-status");
  const mine = ++statusSeq;
  try {
    const { newCount, database } = await api<{ newCount: number; database: DbBackupStatus }>("/api/documents/status");
    if (mine !== statusSeq) return; // une réponse plus récente est déjà arrivée
    badge.textContent = String(newCount);
    badge.hidden = newCount === 0;
    badge.title = `${newCount} nouveau(x) document(s)`;
    footer.textContent = dbStatusText(database);
    footer.className = database.ok ? "ok" : "alert";
    footer.hidden = false;
  } catch {
    if (mine !== statusSeq) return;
    badge.hidden = true; // facultatifs : une erreur ne doit rien bloquer
    footer.hidden = true;
  }
}
// Pas à chaque navigation : au chargement, quand la page Documents change l'état, et au retour sur l'onglet.
window.addEventListener("documents-changed", () => void refreshDocsStatus());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refreshDocsStatus();
});

const routes: Record<string, (box: HTMLElement) => Promise<void>> = {
  "": renderHome,
  operations: renderOperations,
  recurrentes: renderRecurrences,
  categories: renderCategories,
  documents: renderDocuments,
  logements: (box) => renderProperties(box, renderMenu),
};

let seq = 0;
async function route(): Promise<void> {
  const mine = ++seq;
  const { page: hash } = parseHash(location.hash);
  const page = hash in routes ? hash : "";
  document.querySelectorAll<HTMLAnchorElement>("#nav a").forEach((a) => {
    a.classList.toggle("active", a.dataset.route === page);
  });
  const box = document.createElement("div");
  view.replaceChildren(box);
  try {
    await routes[page](box);
  } catch (err) {
    if (mine === seq) box.innerHTML = `<p class="error">${escapeHtml((err as Error).message)}</p>`;
  }
}

select.addEventListener("change", () => {
  setCurrent(select.value);
  void route();
});
window.addEventListener("hashchange", () => void route());

loadProperties()
  .then(() => {
    renderMenu();
    void refreshDocsStatus();
    return route();
  })
  .catch((err: Error) => {
    view.innerHTML = `<p class="error">Impossible de joindre le serveur : ${escapeHtml(err.message)}</p>`;
  });
