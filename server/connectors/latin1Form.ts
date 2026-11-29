// Corps d'un formulaire envoyé à une page en latin-1 (windows-1252), encodé comme le fait un navigateur.
// `URLSearchParams` encoderait en UTF-8 : un mot de passe accentué serait refusé.

const decoder = new TextDecoder("windows-1252");
/** Octet de chaque caractère au-delà de l'ASCII. */
const BYTES = new Map(Array.from({ length: 128 }, (_, i) => [decoder.decode(new Uint8Array([128 + i])), 128 + i]));

const percent = (byte: number): string => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;

function encodeChar(c: string): string {
  if (/[A-Za-z0-9*\-._]/.test(c)) return c;
  if (c === " ") return "+";
  const code = c.codePointAt(0)!;
  const byte = code < 128 ? code : BYTES.get(c);
  // hors de la page de codes : une référence numérique, comme le navigateur
  return byte === undefined ? [...`&#${code};`].map(encodeChar).join("") : percent(byte);
}

const encode = (text: string): string => [...text].map(encodeChar).join("");

export const latin1Form = (fields: Record<string, string>): string =>
  Object.entries(fields).map(([name, value]) => `${encode(name)}=${encode(value)}`).join("&");
