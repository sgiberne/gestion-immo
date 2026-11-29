import { describe, expect, it } from "vitest";
import { findSyndic, nameOfOrigin, originOf, readSyndics, typeOfOrigin } from "./syndics";

const block = (n: number, over: Record<string, string> = {}): Record<string, string> => {
  const values = {
    NAME: `Syndic ${n}`, TYPE: "crypto", URL: `https://syndic-${n}.example`, USER: "copro", PASSWORD: "tres-secret", ...over,
  };
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [`SYNDIC_${n}_${key}`, value]));
};
const names = (env: Record<string, string>): string[] => readSyndics(env).syndics.map((s) => s.name);

describe("blocs SYNDIC_n du .env", () => {
  it("lit les blocs par numéro croissant, trous permis", () => {
    const config = readSyndics({ ...block(7), ...block(2, { TYPE: "orchestra" }) });
    expect(config.problems).toEqual([]);
    expect(config.syndics).toEqual([
      { name: "Syndic 2", type: "orchestra", url: "https://syndic-2.example", user: "copro", password: "tres-secret" },
      { name: "Syndic 7", type: "crypto", url: "https://syndic-7.example", user: "copro", password: "tres-secret" },
    ]);
    expect(names({ ...block(10), ...block(9) })).toEqual(["Syndic 9", "Syndic 10"]);
  });

  it("normalise l'adresse", () => {
    for (const url of ["https://x.example/index.php", "https://x.example///", " https://x.example/ "])
      expect(readSyndics(block(1, { URL: url })).syndics[0].url).toBe("https://x.example");
  });

  it("écarte un bloc incomplet en le nommant, sans montrer de mot de passe", () => {
    const { syndics, problems } = readSyndics({ ...block(1, { PASSWORD: "" }), ...block(2, { USER: "" }), ...block(3) });
    expect(syndics.map((s) => s.name)).toEqual(["Syndic 3"]);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain("SYNDIC_1_PASSWORD");
    expect(problems.join(" ")).not.toContain("tres-secret");
  });

  it("ignore un bloc entièrement vide (modèle non rempli)", () => {
    const empty = block(1, { NAME: "", TYPE: "", URL: "", USER: "", PASSWORD: "" });
    expect(readSyndics(empty)).toEqual({ syndics: [], problems: [] });
  });

  it("écarte un type inconnu", () => {
    const { syndics, problems } = readSyndics({ ...block(1, { TYPE: "autre" }), ...block(2) });
    expect(syndics.map((s) => s.name)).toEqual(["Syndic 2"]);
    expect(problems[0]).toContain("SYNDIC_1_TYPE");
  });

  it("écarte les deux blocs de même nom, casse ignorée", () => {
    const env = { ...block(1, { NAME: "Syndic A" }), ...block(2, { NAME: "syndic a" }), ...block(3) };
    expect(names(env)).toEqual(["Syndic 3"]);
    expect(readSyndics(env).problems[0]).toMatch(/Syndic A/i);
  });

  it("signale les anciennes variables sans bloc numéroté", () => {
    const { problems } = readSyndics({ SYNDIC_SITE_URL: "https://x.example" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("SYNDIC_SITE_");
    expect(problems[0]).toContain("SYNDIC_1_NAME");
    expect(readSyndics({ SYNDIC_SITE_URL: "https://x.example", ...block(1) }).problems).toEqual([]);
    expect(readSyndics({ SYNDIC_SITE_URL: "" }).problems).toEqual([]);
  });

  it("retrouve un syndic par son nom, casse et espaces ignorés", () => {
    const config = readSyndics(block(1, { NAME: "Syndic A" }));
    expect(findSyndic("  syndic a ", config)?.name).toBe("Syndic A");
    expect(findSyndic("Syndic B", config)).toBeUndefined();
  });

  it("une même adresse écrite autrement donne la même adresse", () => {
    for (const url of ["https://X.Example", "HTTPS://x.example:443/", "https://x.example/index.php?a=1#b"])
      expect(readSyndics(block(1, { URL: url })).syndics[0].url).toBe("https://x.example");
    expect(readSyndics(block(1, { URL: "http://localhost:81/Extranet/" })).syndics[0].url).toBe("http://localhost:81/Extranet");
  });

  it("écarte une adresse qui n'en est pas une", () => {
    for (const url of ["x.example", "ftp://x.example"]) {
      const { syndics, problems } = readSyndics(block(1, { URL: url }));
      expect(syndics).toEqual([]);
      expect(problems[0]).toContain("SYNDIC_1_URL");
    }
  });

  it("signale un numéro ou un nom de variable qui ne sera pas lu", () => {
    for (const key of ["SYNDIC_0_NAME", "SYNDIC_01_NAME", "SYNDIC_1_PASWORD"])
      expect(readSyndics({ [key]: "x" }).problems.join(" ")).toContain(key);
  });

  it("écarte l'adresse d'une page autre que l'accueil", () => {
    const { syndics, problems } = readSyndics(block(1, { URL: "https://x.example/admin/login-2.php" }));
    expect(syndics).toEqual([]);
    expect(problems[0]).toContain("SYNDIC_1_URL");
  });

  it("signale un préfixe mal écrit", () => {
    for (const key of ["SYNDIC1_NAME", "SYNDIC_1PASSWORD", "Syndic_1_NAME", "SYNDIC_A_NAME"])
      expect(readSyndics({ [key]: "x" }).problems.join(" ")).toContain(key);
  });

  it("un bloc incomplet de même nom écarte aussi l'autre", () => {
    const env = { ...block(1, { NAME: "Syndic A", PASSWORD: "" }), ...block(2, { NAME: "Syndic A" }) };
    expect(names(env)).toEqual([]);
    expect(readSyndics(env).problems).toHaveLength(2);
  });

  it("deux comptes sur le même site : le nom préféré l'emporte s'il a cette origine", () => {
    const url = "https://x.example";
    const config = readSyndics({ ...block(1, { NAME: "A", URL: url }), ...block(2, { NAME: "B", URL: url }), ...block(3) });
    const origin = `crypto ${url}`;
    expect(nameOfOrigin(origin, config, "b")).toBe("B");
    expect(nameOfOrigin(origin, config, "Syndic 3")).toBe("A");
    expect(nameOfOrigin(origin, config, null)).toBe("A");
  });

  it("l'origine d'un document est le type et l'adresse du site", () => {
    const config = readSyndics(block(1, { NAME: "Syndic A", TYPE: "orchestra" }));
    const origin = originOf(config.syndics[0]);
    expect(origin).toBe("orchestra https://syndic-1.example");
    expect(nameOfOrigin(origin, config)).toBe("Syndic A");
    expect(nameOfOrigin("crypto https://autre.example", config)).toBeNull();
    expect(typeOfOrigin(origin)).toBe("orchestra");
    expect(typeOfOrigin("")).toBe("crypto");
  });
});
