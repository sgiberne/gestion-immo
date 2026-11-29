import { describe, expect, it } from "vitest";
import { useTestServer, rentalWithPastRule } from "./fixtures/api";
import { dates, futureRuleBody, NEXT_YEAR, PAST_RULE_DATES, ruleBody } from "./fixtures/data";

const api = useTestServer();

describe("règles récurrentes — validation", () => {
  it.each([
    ["fréquence inconnue", { frequency: "weekly" }],
    ["annuelle sans mois", { frequency: "yearly" }],
    ["annuelle avec mois 13", { frequency: "yearly", month: 13 }],
    ["jour 0", { day: 0 }],
    ["jour 32", { day: 32 }],
    ["fin avant le début", { endDate: "2023-12-31" }],
    ["date de fin invalide", { endDate: "30/06/2024" }],
    ["montant nul", { cents: 0 }],
  ])("refuse : %s (400)", async (_label, over) => {
    const pid = await api.property();
    expect((await api.post(`/api/properties/${pid}/recurrences`, ruleBody(await api.categoryId(pid), over))).status).toBe(400);
    expect(await api.rules(pid)).toEqual([]);
  });

  it("refuse la catégorie d'un autre logement (400), un logement inconnu (404), une règle inconnue (404)", async () => {
    const a = await api.property("A");
    const b = await api.property("B");
    expect((await api.post(`/api/properties/${b}/recurrences`, ruleBody(await api.categoryId(a)))).status).toBe(400);
    expect((await api.post("/api/properties/inconnu/recurrences", ruleBody("x"))).status).toBe(404);
    expect((await api.put("/api/recurrences/inconnue", ruleBody(await api.categoryId(a)))).status).toBe(404);
    expect((await api.post("/api/recurrences/inconnue/apply")).status).toBe(404);
  });

  it("refuse de modifier une règle vers la catégorie d'un autre logement (400)", async () => {
    const a = await api.property("A");
    const b = await api.property("B");
    const rid = await api.addRule(a);
    expect((await api.put(`/api/recurrences/${rid}`, ruleBody(await api.categoryId(b)))).status).toBe(400);
  });
});

describe("règles récurrentes — génération des opérations", () => {
  it("crée les échéances jusqu'à la date de fin, liées à la règle", async () => {
    const { pid, ruleId } = await rentalWithPastRule(api);
    const list = await api.entries(pid);
    expect(dates(list)).toEqual(PAST_RULE_DATES);
    for (const e of list) {
      expect(e).toMatchObject({ kind: "depense", cents: 65000, label: "Loyer", category: "Loyer", recurrenceId: ruleId });
    }
  });

  it("génère des rentrées et des échéances trimestrielles et annuelles", async () => {
    const pid = await api.property();
    await api.addRule(pid, { kind: "recette", label: "Trim", frequency: "quarterly", day: 1, startDate: "2024-01-01", endDate: "2024-12-31" });
    await api.addRule(pid, { label: "Taxe", frequency: "yearly", day: 15, month: 10, startDate: "2023-01-01", endDate: "2024-12-31" });
    const list = await api.entries(pid);
    expect(dates(list.filter((e) => e.label === "Trim"))).toEqual(["2024-01-01", "2024-04-01", "2024-07-01", "2024-10-01"]);
    expect(list.filter((e) => e.label === "Trim").every((e) => e.kind === "recette")).toBe(true);
    expect(dates(list.filter((e) => e.label === "Taxe"))).toEqual(["2023-10-15", "2024-10-15"]);
  });

  it("ne crée pas d'échéance dans le futur", async () => {
    const pid = await api.property();
    await api.post(`/api/properties/${pid}/recurrences`, futureRuleBody(await api.categoryId(pid)));
    expect(await api.entries(pid)).toEqual([]);
  });

  it("n'ajoute pas de doublon pour une opération identique saisie à la main, mais crée si le montant diffère", async () => {
    const pid = await api.property();
    await api.addEntry(pid, { date: "2024-02-29", cents: 65000, label: "manuel" });
    await api.addEntry(pid, { date: "2024-03-31", cents: 60000, label: "autre montant" });
    await api.addRule(pid, { endDate: "2024-03-31" });
    const list = await api.entries(pid);
    expect(list.filter((e) => e.date === "2024-02-29")).toHaveLength(1);
    expect(list.find((e) => e.date === "2024-02-29").recurrenceId).toBeNull();
    expect(list.filter((e) => e.date === "2024-03-31")).toHaveLength(2);
    expect(list.filter((e) => e.date === "2024-01-31")).toHaveLength(1);
  });

  it("ne recrée pas une occurrence supprimée lors des requêtes suivantes", async () => {
    const { pid } = await rentalWithPastRule(api);
    await api.del(`/api/entries/${(await api.entryOn(pid, "2024-03-31")).id}`);
    await api.get("/api/properties"); // chaque requête /api relance la génération
    expect(dates(await api.entries(pid))).not.toContain("2024-03-31");
    expect(await api.entries(pid)).toHaveLength(5);
  });

  it("« Appliquer » recrée les échéances manquantes et reste idempotent", async () => {
    const { pid, ruleId } = await rentalWithPastRule(api);
    expect((await api.post(`/api/recurrences/${ruleId}/apply`)).body).toEqual({ created: 0 });

    await api.del(`/api/entries/${(await api.entryOn(pid, "2024-03-31")).id}`);
    expect((await api.post(`/api/recurrences/${ruleId}/apply`)).body).toEqual({ created: 1 });
    expect(dates(await api.entries(pid))).toContain("2024-03-31");
    expect((await api.post(`/api/recurrences/${ruleId}/apply`)).body).toEqual({ created: 0 });
    expect(await api.entries(pid)).toHaveLength(6);
  });

  it("« Appliquer » ignore une opération identique saisie à la main", async () => {
    const { pid, ruleId } = await rentalWithPastRule(api);
    await api.del(`/api/entries/${(await api.entryOn(pid, "2024-04-30")).id}`);
    await api.addEntry(pid, { date: "2024-04-30", cents: 65000, label: "saisi à la main" });
    expect((await api.post(`/api/recurrences/${ruleId}/apply`)).body).toEqual({ created: 0 });
  });

  it("modifier une règle n'affecte pas les opérations déjà créées et fige la date de début", async () => {
    const { pid, cat, ruleId } = await rentalWithPastRule(api);
    const r = await api.put(`/api/recurrences/${ruleId}`, ruleBody(cat, { cents: 70000, startDate: "2020-01-01" }));
    expect(r.status).toBe(204);

    const [rule] = await api.rules(pid);
    expect(rule).toMatchObject({ cents: 70000, startDate: "2024-01-31" });
    const list = await api.entries(pid);
    expect(list).toHaveLength(6);
    expect(list.every((e) => e.cents === 65000)).toBe(true);
    expect((await api.post(`/api/recurrences/${ruleId}/apply`)).body).toEqual({ created: 0 });
  });

  it("supprimer une règle conserve les opérations créées, détachées de la règle", async () => {
    const { pid, ruleId } = await rentalWithPastRule(api);
    expect((await api.del(`/api/recurrences/${ruleId}`)).status).toBe(204);
    expect(await api.rules(pid)).toEqual([]);
    const list = await api.entries(pid);
    expect(list).toHaveLength(6);
    expect(list.every((e) => e.recurrenceId === null)).toBe(true);
  });
});

describe("aperçu (forecast)", () => {
  const forecast = async (pid: string, year: number | string = NEXT_YEAR) =>
    (await api.get(`/api/properties/${pid}/forecast?year=${year}`)).body;

  it("liste les échéances de l'année demandée sans rien créer en base", async () => {
    const pid = await api.property();
    await api.addRule(pid, { label: "Mensuelle", day: 1, startDate: "2020-01-01", endDate: null });
    await api.addRule(pid, { label: "Annuelle", frequency: "yearly", day: 15, month: 10, startDate: "2020-01-01", endDate: null });
    const before = (await api.entries(pid)).length;

    const result = await forecast(pid);
    expect(result.filter((e: any) => e.label === "Mensuelle")).toHaveLength(12);
    expect(dates(result.filter((e: any) => e.label === "Annuelle"))).toEqual([`${NEXT_YEAR}-10-15`]);
    expect(result.every((e: any) => e.date.startsWith(String(NEXT_YEAR)) && e.recurrenceId && e.category === "Loyer")).toBe(true);
    expect(result.every((e: any) => String(e.id).startsWith("forecast:"))).toBe(true);

    expect((await api.entries(pid)).length).toBe(before); // rien n'a été écrit
    expect((await api.entries(pid)).some((e) => e.date.startsWith(String(NEXT_YEAR)))).toBe(false);
  });

  it("respecte la date de fin et ignore une règle terminée avant l'année", async () => {
    const pid = await api.property();
    await api.addRule(pid, { label: "Coupée", day: 1, startDate: "2020-01-01", endDate: `${NEXT_YEAR}-03-15` });
    await api.addRule(pid, { label: "Finie" }); // fin en 2024
    const result = await forecast(pid);
    expect(dates(result.filter((e: any) => e.label === "Coupée"))).toEqual([`${NEXT_YEAR}-01-01`, `${NEXT_YEAR}-02-01`, `${NEXT_YEAR}-03-01`]);
    expect(result.filter((e: any) => e.label === "Finie")).toEqual([]);
  });

  it("inclut une règle qui ne démarre que l'année demandée", async () => {
    const pid = await api.property();
    await api.post(`/api/properties/${pid}/recurrences`, futureRuleBody(await api.categoryId(pid)));
    expect(await forecast(pid)).toHaveLength(12);
  });

  it("n'inclut pas une échéance déjà couverte par une opération identique", async () => {
    const pid = await api.property();
    await api.post(`/api/properties/${pid}/recurrences`, futureRuleBody(await api.categoryId(pid), { endDate: `${NEXT_YEAR}-03-31` }));
    await api.addEntry(pid, { date: `${NEXT_YEAR}-02-01`, cents: 65000 });
    expect(dates(await forecast(pid))).toEqual([`${NEXT_YEAR}-01-01`, `${NEXT_YEAR}-03-01`]);
  });

  it("valide l'année (400) et le logement (404)", async () => {
    const pid = await api.property();
    expect((await api.get(`/api/properties/${pid}/forecast?year=abc`)).status).toBe(400);
    expect((await api.get(`/api/properties/${pid}/forecast`)).status).toBe(400);
    expect((await api.get(`/api/properties/inconnu/forecast?year=${NEXT_YEAR}`)).status).toBe(404);
  });
});
