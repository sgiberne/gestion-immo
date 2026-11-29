import fs from "node:fs";
import path from "node:path";

/** Sauvegarde automatique : une copie de la base par jour (30 dernières conservées).
 *  À appeler AVANT d'ouvrir la base, pour ne pas copier un fichier fraîchement créé et vide. */
export function backupDatabase(dbFile: string, backupDir: string): void {
  if (!fs.existsSync(dbFile)) return;
  const dest = path.join(backupDir, `immo-${new Date().toISOString().slice(0, 10)}.db`);
  if (!fs.existsSync(dest)) fs.copyFileSync(dbFile, dest);
  const old = fs.readdirSync(backupDir).filter((f) => f.endsWith(".db")).sort().slice(0, -30);
  for (const f of old) fs.unlinkSync(path.join(backupDir, f));
}

/** Pour un serveur qui reste allumé : vérifie toutes les heures qu'une copie du jour existe.
 *  Les accès à la base étant synchrones, la copie ne peut pas tomber au milieu d'une écriture. */
export function startDailyBackups(dbFile: string, backupDir: string): void {
  setInterval(() => {
    try {
      backupDatabase(dbFile, backupDir);
    } catch (err) {
      console.warn("Sauvegarde quotidienne impossible :", err instanceof Error ? err.message : err);
    }
  }, 3_600_000).unref();
}
