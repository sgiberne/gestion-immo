// Point d'entrée : prépare les données, puis démarre le serveur. L'ordre est important.
import fs from "node:fs";
import { createApp } from "./app";
import { backupDir, dbFile, port } from "./config";
import { backupDatabase, startDailyBackups } from "./dailyBackup";
import { openDb } from "./db";
import { startDocumentSync } from "./documentSync";
import { startExternalWatch } from "./externalWatch";
import { generateRecurrences } from "./recurrenceService";
import { migrate } from "./schema";

fs.mkdirSync(backupDir, { recursive: true });
backupDatabase(dbFile, backupDir); // avant l'ouverture : on copie la base telle qu'elle était
openDb(dbFile);
migrate();
generateRecurrences();
startExternalWatch();
startDocumentSync();
startDailyBackups(dbFile, backupDir);

createApp().listen(port, () => console.log(`Gestion immo : http://localhost:${port}  (base : ${dbFile})`));
