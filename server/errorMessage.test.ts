import { describe, expect, it, vi } from "vitest";
import { userMessage } from "./errorMessage";
import { HttpError } from "./validation";

describe("userMessage", () => {
  it("garde les messages de l'application et traduit les autres", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(userMessage(new HttpError(502, "Le site externe ne répond pas."))).toBe("Le site externe ne répond pas.");
    const fsError = Object.assign(new Error("EACCES: permission denied, mkdir '/x'"), { code: "EACCES" });
    expect(userMessage(fsError)).toBe("Lecture ou écriture impossible (EACCES).");
    expect(userMessage(new SyntaxError("Unexpected token '<'"))).toBe("Erreur inattendue (détail dans le journal du serveur).");
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
