import { describe, expect, it } from "vitest";
import { useTestServer } from "./fixtures/api";
import { entryBody } from "./fixtures/data";

const api = useTestServer();

describe("opérations", () => {
  it("crée une opération (libellé facultatif) et la renvoie dans la liste", async () => {
    const pid = await api.property();
    await api.addEntry(pid, { label: undefined });
    await api.addEntry(pid, { label: "   " });
    const list = await api.entries(pid);
    expect(list).toHaveLength(2);
    expect(list.every((e) => e.label === "" && e.category === "Loyer" && e.recurrenceId === null)).toBe(true);
  });

  it.each([
    ["type inconnu", { kind: "autre" }],
    ["date invalide", { date: "10/05/2024" }],
    ["montant nul", { cents: 0 }],
    ["montant négatif", { cents: -1 }],
    ["montant décimal", { cents: 12.5 }],
    ["libellé trop long", { label: "x".repeat(81) }],
    ["catégorie absente", { categoryId: undefined }],
  ])("refuse : %s (400)", async (_label, over) => {
    const pid = await api.property();
    const r = await api.post(`/api/properties/${pid}/entries`, entryBody(await api.categoryId(pid), over));
    expect(r.status).toBe(400);
    expect(await api.entries(pid)).toEqual([]);
  });

  it("refuse la catégorie d'un autre logement (400) et un logement inconnu (404)", async () => {
    const a = await api.property("A");
    const b = await api.property("B");
    expect((await api.post(`/api/properties/${b}/entries`, entryBody(await api.categoryId(a)))).status).toBe(400);
    expect((await api.post("/api/properties/inconnu/entries", entryBody("x"))).status).toBe(404);
  });

  it("modifie une opération (204) et conserve son logement", async () => {
    const pid = await api.property();
    const id = await api.addEntry(pid);
    const travaux = await api.categoryId(pid, "Travaux");
    const changes = { kind: "recette", cents: 2500, label: "Modifié", date: "2024-06-01" };
    expect((await api.put(`/api/entries/${id}`, entryBody(travaux, changes))).status).toBe(204);
    const [e] = await api.entries(pid);
    expect(e).toMatchObject({ id, ...changes, category: "Travaux" });
  });

  it("refuse une modification invalide (400), inconnue (404), ou vers la catégorie d'un autre logement (400)", async () => {
    const a = await api.property("A");
    const b = await api.property("B");
    const id = await api.addEntry(a);
    expect((await api.put(`/api/entries/${id}`, { kind: "x" })).status).toBe(400);
    expect((await api.put("/api/entries/inconnue", entryBody(await api.categoryId(a)))).status).toBe(404);
    expect((await api.put(`/api/entries/${id}`, entryBody(await api.categoryId(b)))).status).toBe(400);
  });

  it("supprime une opération", async () => {
    const pid = await api.property();
    const id = await api.addEntry(pid);
    expect((await api.del(`/api/entries/${id}`)).status).toBe(204);
    expect(await api.entries(pid)).toEqual([]);
  });

  it("isole les logements : une opération n'apparaît que dans son logement", async () => {
    const a = await api.property("A");
    const b = await api.property("B");
    await api.addEntry(a);
    expect(await api.entries(a)).toHaveLength(1);
    expect(await api.entries(b)).toHaveLength(0);
    expect((await api.get("/api/properties/inconnu/entries")).status).toBe(404);
  });
});
