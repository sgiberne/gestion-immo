import { describe, expect, it } from "vitest";
import { pdfBody, readBody } from "./http";

/** Une réponse dont la connexion est coupée pendant l'envoi du corps. */
const cut = (): Response => new Response(new ReadableStream({ start: (c) => c.error(new Error("coupure")) }));
const silent = { status: 502, message: "Le site externe ne répond pas." };

describe("lecture des réponses d'un site", () => {
  it("un corps interrompu est une panne du site, pas une erreur inattendue", async () => {
    await expect(pdfBody(cut())).rejects.toMatchObject(silent);
    await expect(readBody(cut().json())).rejects.toMatchObject(silent);
  });
});
