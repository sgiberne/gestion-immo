import { describe, expect, it } from "vitest";
import { useTestServer, withTestServer, rentalWithPastRule } from "./fixtures/api";
import { fileWithForeignCategory, fileWithInvalidEntry, importedRentalFile, LEGACY_DB_ROWS, legacyImportList, seedLegacyDb } from "./fixtures/data";

const api = useTestServer();

describe("export / import", () => {
  it("l'export contient logements, catégories, règles et opérations (version 2)", async () => {
    const { pid } = await rentalWithPastRule(api, "Export");
    const exported = (await api.get("/api/export")).body;
    expect(exported.version).toBe(2);
    expect(exported.properties.some((p: any) => p.id === pid)).toBe(true);
    expect(exported.categories.some((c: any) => c.propertyId === pid)).toBe(true);
    expect(exported.recurrences.some((r: any) => r.propertyId === pid && r.generatedUntil)).toBe(true);
    expect(exported.entries.filter((e: any) => e.propertyId === pid)).toHaveLength(6);
  });

  it("réimporter son propre export ne crée aucun doublon et garde les liens avec les règles", async () => {
    const { pid } = await rentalWithPastRule(api, "Aller-retour");
    const exported = (await api.get("/api/export")).body;
    const r = await api.post("/api/import", exported);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(exported.entries.length);

    const after = (await api.get("/api/export")).body;
    expect(after.entries).toHaveLength(exported.entries.length);
    expect(after.categories).toHaveLength(exported.categories.length);
    expect(after.recurrences).toHaveLength(exported.recurrences.length);
    expect((await api.entries(pid)).every((e) => e.recurrenceId !== null)).toBe(true);
  });

  it("restaure une règle et ses opérations dans un logement ajouté par l'import", async () => {
    expect((await api.post("/api/import", importedRentalFile())).body).toEqual({ imported: 1 });
    const [e] = await api.entries("p-import");
    expect(e).toMatchObject({ id: "e-import", category: "Loyer", recurrenceId: "r-import" });
    // generated_until est restauré : l'échéance du 01/02 (non présente dans le fichier) n'est pas recréée
    expect(await api.entries("p-import")).toHaveLength(1);
  });

  it("refuse un format invalide (400)", async () => {
    expect((await api.post("/api/import", { foo: "bar" })).status).toBe(400);
    expect((await api.post("/api/import", { version: 2, properties: "x" })).status).toBe(400);
  });

  it.each([["texte"], [42], [null], [true]])("répond 400 (et non 500) à un corps JSON qui n'est ni un objet ni une liste : %j", async (body) => {
    const r = await api.post("/api/import", body);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/JSON attendu/);
  });

  it.each([["{bad"], ['{"name": "x"'], ["pas du json"]])("répond 400 à un JSON mal formé : %s", async (raw) => {
    const r = await api.raw("POST", "/api/properties", raw);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/JSON attendu/);
  });

  it("répond 413 à un corps trop volumineux (> 10 Mo)", async () => {
    const huge = JSON.stringify({ entries: [], padding: "x".repeat(11 * 1024 * 1024) });
    const r = await api.raw("POST", "/api/import", huge);
    expect(r.status).toBe(413);
    expect(r.body.error).toMatch(/volumineuse/);
  });

  it("est atomique : une ligne invalide n'importe rien", async () => {
    expect((await api.post("/api/import", fileWithInvalidEntry())).status).toBe(400);
    const names = (await api.get("/api/properties")).body.map((p: any) => p.name);
    expect(names).not.toContain("Ne doit pas exister");
  });

  it("refuse une opération dont la catégorie n'appartient pas au logement indiqué (400)", async () => {
    expect((await api.post("/api/import", fileWithForeignCategory())).status).toBe(400);
  });

  it("accepte l'ancien format (liste avec catégorie en texte) dans le logement indiqué", async () => {
    const pid = await api.property("Ancien format");
    const r = await api.post(`/api/import?property=${pid}`, legacyImportList);
    expect(r.body).toEqual({ imported: 2 });
    const list = await api.entries(pid);
    expect(list.map((e) => e.category).sort()).toEqual(["Loyer", "Nouvelle catégorie"]);
    expect((await api.get(`/api/properties/${pid}/categories`)).body.some((c: any) => c.name === "Nouvelle catégorie")).toBe(true);
  });

  it("refuse une ligne invalide de l'ancien format (400)", async () => {
    const pid = await api.property("Ancien invalide");
    const r = await api.post(`/api/import?property=${pid}`, [{ id: "x", kind: "depense", date: "2024-05-05", category: "", cents: 1 }]);
    expect(r.status).toBe(400);
    expect(await api.entries(pid)).toEqual([]);
  });
});

describe("migration d'une ancienne base (sans logements)", () => {
  it("rattache les anciennes opérations à « Mon logement » et recrée leurs catégories", () =>
    withTestServer(async (legacy) => {
      const props = (await legacy.get("/api/properties")).body;
      expect(props).toHaveLength(1);
      expect(props[0]).toMatchObject({ name: "Mon logement", entryCount: LEGACY_DB_ROWS.length });

      const entries = await legacy.entries(props[0].id);
      const expected = LEGACY_DB_ROWS.map((r) => [r[0], r[3], r[5]]).sort();
      expect(entries.map((e: any) => [e.id, e.category, e.cents]).sort()).toEqual(expected);

      const cats = (await legacy.get(`/api/properties/${props[0].id}/categories`)).body;
      expect(cats.map((c: any) => c.name).sort()).toEqual([...new Set(LEGACY_DB_ROWS.map((r) => r[3]))].sort());
    }, seedLegacyDb));
});
