// Démarre le vrai serveur (server/index.ts) dans un processus séparé, avec une base temporaire,
// pour les tests d'intégration de l'API.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

export interface TestServer {
  base: string;
  dir: string;
  stop(): Promise<void>;
}

/**
 * `seed` permet de préparer le dossier de données (ex. une ancienne base) avant le démarrage ;
 * `env` ajoute des variables d'environnement. Le fichier .env n'est pas lu : aucun site externe par défaut,
 * et les stockages de documents sont ceux par défaut, dans le dossier temporaire.
 */
export async function startTestServer(seed?: (dir: string) => void, env: Record<string, string> = {}): Promise<TestServer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "immo-test-"));
  seed?.(dir);
  const port = await freePort();
  let output = "";
  let exited = false;
  // rien du shell ne doit désigner un vrai site
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("SYNDIC_")));
  const proc = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
    cwd: root,
    env: {
      ...inherited,
      NO_ENV_FILE: "1",
      DOCUMENTS_DIR: "",
      SECOND_STORAGE_DIR: "",
      ...env,
      PORT: String(port),
      DATA_DIR: dir,
    },
  });
  proc.stdout.on("data", (d) => (output += d));
  proc.stderr.on("data", (d) => (output += d));
  proc.once("exit", () => (exited = true));

  const base = `http://localhost:${port}`;
  const deadline = Date.now() + 20_000;
  for (;;) {
    if (exited) throw new Error(`Le serveur s'est arrêté au démarrage :\n${output}`);
    try {
      // une requête reste parfois sans réponse alors que le serveur écoute : on l'abandonne et on réessaie
      if ((await fetch(`${base}/api/properties`, { signal: AbortSignal.timeout(5_000) })).ok) break;
    } catch {
      /* pas encore prêt */
    }
    if (Date.now() > deadline) {
      proc.kill();
      throw new Error(`Le serveur n'a pas démarré à temps :\n${output}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  return {
    base,
    dir,
    async stop() {
      proc.kill();
      await new Promise<void>((resolve) => (exited ? resolve() : proc.once("exit", () => resolve())));
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
