// Casse d'un dossier après un déplacement. À part de documentMove.ts, sans dépendance à la configuration.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const sameName = (a: string, b: string): boolean => a.normalize("NFC") === b.normalize("NFC");

/**
 * Sur un disque qui ignore la casse (Mac, clé), le dossier du type peut exister sous une autre casse que celle
 * enregistrée : on le renomme, en deux temps, pour que la base dise vrai aussi sur un disque qui la distingue.
 */
export function matchFolderCase(folder: string): void {
  const parent = path.dirname(folder);
  const wanted = path.basename(folder);
  try {
    const entries = fs.readdirSync(parent);
    if (entries.some((e) => sameName(e, wanted))) return;
    const other = entries.find((e) => sameName(e.toLowerCase(), wanted.toLowerCase()));
    if (!other) return;
    // seulement si les deux noms désignent le même dossier : sur un disque qui distingue la casse
    // (carte SD du Raspberry), « other » est un autre dossier, avec ses propres documents
    const [asWanted, asOther] = [folder, path.join(parent, other)].map((f) => fs.statSync(f, { throwIfNoEntry: false }));
    if (!asWanted || !asOther || asWanted.ino !== asOther.ino || asWanted.dev !== asOther.dev) return;
    const middle = path.join(parent, `.move-${randomUUID().slice(0, 8)}`);
    fs.renameSync(path.join(parent, other), middle);
    try {
      fs.renameSync(middle, folder);
    } catch (err) {
      // ne jamais laisser les documents sous le nom temporaire
      fs.renameSync(middle, path.join(parent, other));
      throw err;
    }
  } catch (err) {
    console.warn("Casse du dossier non corrigée :", folder, err instanceof Error ? err.message : err);
  }
}
