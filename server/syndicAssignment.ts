// Le syndic de chaque logement : colonne `properties.syndic`, le nom tel qu'écrit dans le .env.
import { row, rows, run } from "./db";
import { findSyndic, readSyndics, type Syndic } from "./syndics";
import { HttpError } from "./validation";

interface Assigned { id: string; name: string; syndic: string }

const assignments = (): Assigned[] =>
  rows<Assigned>("SELECT id, name, syndic FROM properties WHERE syndic IS NOT NULL ORDER BY name COLLATE NOCASE");

export const assignedSyndic = (propertyId: string): string | null =>
  row<{ syndic: string | null }>("SELECT syndic FROM properties WHERE id = ?", propertyId)?.syndic ?? null;

/** Le logement a-t-il toujours ce syndic (celui du .env), à la casse de son nom près ? */
export function stillAssigned(propertyId: string, syndic: Syndic): boolean {
  const name = assignedSyndic(propertyId);
  return name !== null && findSyndic(name)?.name === syndic.name;
}

/**
 * Efface le relevé du jour et la dernière erreur du logement : ils concernaient peut-être un autre compte,
 * y compris du même site.
 */
function forgetDailyState(propertyId: string): void {
  run("DELETE FROM external_state WHERE instr(key, ?) = 1 OR instr(key, ?) = 1",
    `syndic_checked|${propertyId}|`, `syndic_error|${propertyId}|`);
}

/** Les logements dont le syndic figure dans le .env. */
export function syndicTargets(): { propertyId: string; syndic: Syndic }[] {
  const config = readSyndics();
  return assignments().flatMap((p) => {
    const syndic = findSyndic(p.syndic, config);
    return syndic ? [{ propertyId: p.id, syndic }] : [];
  });
}

/** Donne ce syndic au logement, ou le retire (null). Un compte ne sert qu'à un logement. */
export function assignSyndic(propertyId: string, name: string | null): void {
  if (name === null) {
    run("UPDATE properties SET syndic = NULL WHERE id = ?", propertyId);
    return forgetDailyState(propertyId);
  }
  const config = readSyndics();
  const syndic = findSyndic(name, config);
  if (!syndic) throw new HttpError(400, "Syndic inconnu.");
  const other = assignments().find((p) => p.id !== propertyId && findSyndic(p.syndic, config)?.name === syndic.name);
  if (other) throw new HttpError(409, `Ce syndic est déjà attribué au logement « ${other.name} ».`);
  const changed = assignedSyndic(propertyId)?.toLocaleLowerCase("fr") !== syndic.name.toLocaleLowerCase("fr");
  run("UPDATE properties SET syndic = ? WHERE id = ?", syndic.name, propertyId);
  if (changed) forgetDailyState(propertyId);
}
