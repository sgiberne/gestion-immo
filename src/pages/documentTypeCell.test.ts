import { describe, expect, it } from "vitest";
import { typeCell } from "./documentTypeCell";

const locked = { name: "Avis de taxes foncières", reason: "parce que" };
const home = { name: "Assurance habitation", reason: "autre raison" };
const both = [locked, home];
const types = ["Assemblées Générales", locked.name, home.name];

describe("type d'un document dans la liste", () => {
  it("type verrouillé : un texte, avec la raison au survol", () => {
    const fixed = typeCell({ id: "d", type: locked.name, source: "manuel" as const }, types, both);
    expect(fixed).not.toContain("<select");
    expect(fixed).toContain('title="parce que"');
  });

  it("chaque type verrouillé donne sa raison", () => {
    expect(typeCell({ id: "d", type: home.name, source: "manuel" }, types, both)).toContain('title="autre raison"');
  });

  it("document du syndic : toujours une liste, avec tous les types", () => {
    expect(typeCell({ id: "d", type: locked.name, source: "syndic" }, types, both))
      .toContain(`value="${locked.name}" selected`);
    expect(typeCell({ id: "d", type: types[0], source: "syndic" }, types, both)).toContain(locked.name);
  });

  it("autre type : une liste, sans le type verrouillé", () => {
    const free = typeCell({ id: "d", type: types[0], source: "manuel" as const }, types, both);
    expect(free).toContain('data-type="d"');
    expect(free).not.toContain(locked.name);
    expect(free).not.toContain(home.name);
    expect(typeCell({ id: "d", type: types[0], source: "manuel" as const }, types, both, types[0])).toContain("disabled");
  });
});
