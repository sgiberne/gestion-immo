import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["server/**/*.test.ts", "src/**/*.test.ts"],
    environment: "node",
    // les tests ne lisent jamais le vrai .env : ses identifiants ouvriraient les vrais sites
    env: { NO_ENV_FILE: "1" },
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
