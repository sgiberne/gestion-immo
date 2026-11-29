import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "./repository";
import { useTestServer, withTestServer } from "./fixtures/api";
import { futureRuleBody } from "./fixtures/data";

const api = useTestServer();

describe("logements", () => {
  it("crée un logement vide avec les catégories par défaut", async () => {
    const pid = await api.property("Studio");
    const cats = (await api.get(`/api/properties/${pid}/categories`)).body.map((c: any) => c.name);
    expect(cats).toEqual(expect.arrayContaining(DEFAULT_CATEGORIES));
    expect(await api.entries(pid)).toEqual([]);
  });

  it.each([[""], ["   "], [123], ["x".repeat(81)], [undefined]])("refuse le nom %j (400)", async (name) => {
    expect((await api.post("/api/properties", { name })).status).toBe(400);
  });

  it("renomme un logement ; 404 si inconnu ; 400 si nom invalide", async () => {
    const pid = await api.property("A renommer");
    expect((await api.put(`/api/properties/${pid}`, { name: "Nouveau nom" })).status).toBe(204);
    const names = (await api.get("/api/properties")).body.map((p: any) => p.name);
    expect(names).toContain("Nouveau nom");
    expect((await api.put(`/api/properties/${pid}`, { name: "" })).status).toBe(400);
    expect((await api.put("/api/properties/inconnu", { name: "x" })).status).toBe(404);
  });

  it("refuse de supprimer un logement qui contient des opérations (409), accepte s'il est vide", async () => {
    const pid = await api.property("Avec opérations");
    await api.addEntry(pid);
    expect((await api.del(`/api/properties/${pid}`)).status).toBe(409);

    const empty = await api.property("Vide");
    expect((await api.del(`/api/properties/${empty}`)).status).toBe(204);
    expect((await api.get(`/api/properties/${empty}/entries`)).status).toBe(404);
  });

  it("supprime aussi les règles et catégories d'un logement vide", async () => {
    const pid = await api.property("Avec règle future");
    const r = await api.post(`/api/properties/${pid}/recurrences`, futureRuleBody(await api.categoryId(pid)));
    expect(r.status).toBe(201);
    expect(await api.entries(pid)).toEqual([]); // rien n'est créé : la règle commence dans le futur
    expect((await api.del(`/api/properties/${pid}`)).status).toBe(204);
  });

  it("le nombre d'opérations est renvoyé par logement", async () => {
    const pid = await api.property("Compteur");
    await api.addEntry(pid);
    await api.addEntry(pid);
    const found = (await api.get("/api/properties")).body.find((p: any) => p.id === pid);
    expect(found.entryCount).toBe(2);
  });
});

describe("dernier logement (base neuve)", () => {
  it("refuse de supprimer le seul logement (409)", () =>
    withTestServer(async (solo) => {
      const list = (await solo.get("/api/properties")).body;
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe("Mon logement");
      expect((await solo.del(`/api/properties/${list[0].id}`)).status).toBe(409);
    }));
});

describe("catégories", () => {
  it("refuse un doublon sans tenir compte de la casse (409), à la création et au renommage", async () => {
    const pid = await api.property();
    expect((await api.post(`/api/properties/${pid}/categories`, { name: "loyer" })).status).toBe(409);
    const created = await api.post(`/api/properties/${pid}/categories`, { name: "Jardin" });
    expect(created.status).toBe(201);
    expect((await api.put(`/api/categories/${created.body.id}`, { name: "ASSURANCE" })).status).toBe(409);
    expect((await api.put(`/api/categories/${created.body.id}`, { name: "Piscine" })).status).toBe(204);
  });

  it("autorise le même nom dans deux logements différents", async () => {
    const a = await api.property("A");
    const b = await api.property("B");
    expect((await api.post(`/api/properties/${a}/categories`, { name: "Spécifique" })).status).toBe(201);
    expect((await api.post(`/api/properties/${b}/categories`, { name: "Spécifique" })).status).toBe(201);
  });

  it("valide le nom et le logement", async () => {
    const pid = await api.property();
    expect((await api.post(`/api/properties/${pid}/categories`, { name: " " })).status).toBe(400);
    expect((await api.post("/api/properties/inconnu/categories", { name: "X" })).status).toBe(404);
    expect((await api.put("/api/categories/inconnue", { name: "X" })).status).toBe(404);
  });

  it("refuse de supprimer une catégorie utilisée par une opération (409), accepte sinon", async () => {
    const pid = await api.property();
    await api.addEntry(pid);
    expect((await api.del(`/api/categories/${await api.categoryId(pid, "Loyer")}`)).status).toBe(409);
    expect((await api.del(`/api/categories/${await api.categoryId(pid, "Autre")}`)).status).toBe(204);
  });

  it("refuse de supprimer une catégorie utilisée seulement par une règle (409)", async () => {
    const pid = await api.property();
    const cat = await api.categoryId(pid, "Charges");
    await api.post(`/api/properties/${pid}/recurrences`, futureRuleBody(cat));
    expect((await api.del(`/api/categories/${cat}`)).status).toBe(409);
  });

  it("indique l'utilisation (opérations + règles) de chaque catégorie", async () => {
    const pid = await api.property();
    await api.addEntry(pid);
    await api.post(`/api/properties/${pid}/recurrences`, futureRuleBody(await api.categoryId(pid)));
    const loyer = (await api.get(`/api/properties/${pid}/categories`)).body.find((c: any) => c.name === "Loyer");
    expect(loyer.used).toBe(2);
  });
});
