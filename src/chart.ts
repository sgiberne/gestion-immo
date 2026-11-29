import { escapeHtml, fmt } from "./util";

const SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const euros = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

export interface Series {
  name: string;
  values: number[]; // 12 valeurs en centimes (janvier -> décembre)
  colorVar: string; // ex. "--expense"
}

/** Histogramme mensuel groupé (une barre par série et par mois), avec infobulle et tableau de données.
 *  En HTML : le texte garde sa taille quand le graphique rétrécit. */
export function groupedBarChart(title: string, year: string, series: Series[]): string {
  const maxEuros = Math.max(...series.flatMap((s) => s.values)) / 100;
  const step = niceStep((maxEuros || 1) / 4);
  const top = step * 4;
  const height = (cents: number): number => Math.round((cents / 100 / top) * 10000) / 100;

  const axis = [4, 3, 2, 1, 0].map((i) => `<span>${euros.format(i * step)} €</span>`).join("");
  const columns = LONG.map((long, i) => {
    const tip = [`${long} ${year}`, ...series.map((s) => `${s.name} : ${fmt(s.values[i])}`)].join(" · ");
    const bars = series
      .map((s) => (s.values[i] > 0 ? `<i class="bar" style="height:${height(s.values[i])}%;background:var(${s.colorVar})"></i>` : "<i></i>"))
      .join("");
    return `<div class="col" data-tip="${escapeHtml(tip)}">
        <div class="bars">${bars}</div>
        <span class="month"><span class="month-long">${SHORT[i]}</span><span class="month-initial">${long[0].toUpperCase()}</span></span>
      </div>`;
  }).join("");
  const plot = `<div class="plot" role="img" aria-label="${escapeHtml(title)} ${year} : ${series.map((s) => s.name).join(" et ")} par mois">
      <div class="axis">${axis}</div>
      <div class="cols">${columns}</div>
    </div>`;

  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const legend = series
    .map((s) => `<span class="legend-item"><i class="swatch" style="background:var(${s.colorVar})"></i>${escapeHtml(s.name)} <strong>${fmt(sum(s.values))}</strong></span>`)
    .join("");
  const table =
    `<thead><tr><th>Mois</th>${series.map((s) => `<th class="num">${escapeHtml(s.name)}</th>`).join("")}</tr></thead><tbody>` +
    LONG.map((l, i) => `<tr><td>${l}</td>${series.map((s) => `<td class="num">${fmt(s.values[i])}</td>`).join("")}</tr>`).join("") +
    "</tbody>";

  return `
    <div class="chart">
      <div class="head"><h2>${escapeHtml(title)} ${year}</h2><div class="legend">${legend}</div></div>
      ${plot}
      <details><summary>Voir le tableau</summary><table>${table}</table></details>
    </div>`;
}

// Couleurs des catégories : une couleur par catégorie (ordre alphabétique), identique d'un graphique à l'autre.
// Au-delà de 8 catégories utilisées, les suivantes sont regroupées dans « Autres » (gris neutre).
const PALETTE = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
const OTHER_COLOR = "#9ca3af";

export interface Slice { name: string; cents: number; color: string }

/** Répartit des montants par catégorie en parts colorées (les plus grosses d'abord). */
export function categorySlices(allCategories: string[], amounts: Map<string, number>): Slice[] {
  const sorted = [...allCategories].sort((a, b) => a.localeCompare(b, "fr"));
  const slices: Slice[] = [];
  let other = 0;
  for (const [name, cents] of amounts) {
    if (cents <= 0) continue;
    const i = sorted.indexOf(name);
    if (i >= 0 && i < PALETTE.length) slices.push({ name, cents, color: PALETTE[i] });
    else other += cents;
  }
  slices.sort((a, b) => b.cents - a.cents);
  if (other > 0) slices.push({ name: "Autres", cents: other, color: OTHER_COLOR });
  return slices;
}

const percent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** Camembert + légende (montant et pourcentage de chaque catégorie), avec infobulle. */
export function pieChart(title: string, year: string, slices: Slice[], emptyText: string): string {
  const total = slices.reduce((a, s) => a + s.cents, 0);
  const heading = `<h2>${escapeHtml(title)} ${year}</h2>`;
  if (!total) return `${heading}<p class="empty">${escapeHtml(emptyText)}</p>`;

  const cx = 100, cy = 100, r = 96;
  let angle = -Math.PI / 2;
  let svg = "";
  for (const s of slices) {
    const frac = s.cents / total;
    const tip = escapeHtml(`${s.name} : ${fmt(s.cents)} (${percent.format(frac * 100)} %)`);
    if (slices.length === 1) {
      svg += `<circle class="slice" cx="${cx}" cy="${cy}" r="${r}" fill="${s.color}" data-tip="${tip}"/>`;
      break;
    }
    const next = angle + frac * 2 * Math.PI;
    const [x0, y0] = [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
    const [x1, y1] = [cx + r * Math.cos(next), cy + r * Math.sin(next)];
    svg += `<path class="slice" fill="${s.color}" data-tip="${tip}" d="M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${x1},${y1} Z"/>`;
    angle = next;
  }
  const legend = slices
    .map((s) => `<li><i class="swatch" style="background:${s.color}"></i><span>${escapeHtml(s.name)}</span><span class="legend-val">${fmt(s.cents)} · ${percent.format((s.cents / total) * 100)} %</span></li>`)
    .join("");
  return `${heading}
    <div class="pie">
      <svg class="pie-svg" viewBox="0 0 200 200" role="img" aria-label="${escapeHtml(title)} ${year} par catégorie">${svg}</svg>
      <ul class="pie-legend">${legend}</ul>
    </div>`;
}

/** Abscisse de l'infobulle : à droite du pointeur, ramenée dans le cadre. */
export const tooltipLeft = (x: number, tipWidth: number, containerWidth: number): number =>
  Math.max(0, Math.min(x + 12, containerWidth - tipWidth));

/** Infobulle au survol, ou au toucher, des éléments portant data-tip. */
export function attachTooltip(container: HTMLElement): void {
  const tip = document.createElement("div");
  tip.className = "tooltip";
  tip.hidden = true;
  container.append(tip);
  const show = (ev: MouseEvent): void => {
    const el = (ev.target as Element).closest<HTMLElement | SVGElement>("[data-tip]");
    if (!el) { tip.hidden = true; return; }
    const box = container.getBoundingClientRect();
    tip.textContent = el.dataset.tip ?? "";
    tip.hidden = false;
    tip.style.left = "0px"; // mesurée sans être comprimée par le bord droit
    tip.style.left = `${tooltipLeft(ev.clientX - box.left, tip.offsetWidth, box.width)}px`;
    tip.style.top = `${ev.clientY - box.top + 12}px`;
  };
  container.addEventListener("mousemove", show);
  container.addEventListener("click", show);
  container.addEventListener("mouseleave", () => { tip.hidden = true; });
}
