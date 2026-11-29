// Syndics décrits dans le .env, un bloc SYNDIC_<n>_{NAME,TYPE,URL,USER,PASSWORD} par syndic. Les noms n'existent
// que là : le code ne connaît que des types de site. Fonctions pures (`env` fourni par l'appelant).

const SITE_TYPES = ["crypto", "orchestra"] as const;
export type SiteType = (typeof SITE_TYPES)[number];
export interface Syndic { name: string; type: SiteType; url: string; user: string; password: string }
/** `syndics` : les blocs utilisables, par numéro ; `problems` : ce qu'il faut corriger dans le .env. */
export interface SyndicConfig { syndics: Syndic[]; problems: string[] }

type Env = Record<string, string | undefined>;
const FIELDS = ["NAME", "TYPE", "URL", "USER", "PASSWORD"] as const;
type Field = (typeof FIELDS)[number];

const nameKey = (name: string): string => name.trim().toLocaleLowerCase("fr");
const isSiteType = (value: string): value is SiteType => (SITE_TYPES as readonly string[]).includes(value);

/**
 * Forme unique d'une adresse (l'origine des documents en dépend), ou null si ce n'en est pas une. Celle collée
 * depuis le navigateur finit souvent par la page d'accueil.
 */
function baseUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const path = url.pathname.replace(/\/+$/, "").replace(/\/index\.php$/i, "").replace(/\/+$/, "");
  return /\.php$/i.test(path) ? null : url.origin + path;
}

/** Les valeurs d'un bloc ; le mot de passe est gardé tel quel. */
function blockValues(env: Env, n: number): Record<Field, string> {
  return Object.fromEntries(FIELDS.map((field) => {
    const value = env[`SYNDIC_${n}_${field}`] ?? "";
    return [field, field === "PASSWORD" ? value : value.trim()];
  })) as Record<Field, string>;
}

/** Le syndic d'un bloc, ou ce qui ne va pas ; null pour un bloc entièrement vide. */
function readBlock(env: Env, n: number): Syndic | string | null {
  const v = blockValues(env, n);
  const missing = FIELDS.filter((field) => !v[field]);
  if (missing.length === FIELDS.length) return null;
  if (missing.length) return `Bloc SYNDIC_${n} incomplet : renseignez ${missing.map((f) => `SYNDIC_${n}_${f}`).join(", ")}.`;
  const type = v.TYPE.toLowerCase();
  if (!isSiteType(type)) return `SYNDIC_${n}_TYPE inconnu : valeurs possibles ${SITE_TYPES.join(", ")}.`;
  const url = baseUrl(v.URL);
  if (!url) return `SYNDIC_${n}_URL : attendue, l'adresse du site (https://…), sans nom de page.`;
  return { name: v.NAME, type, url, user: v.USER, password: v.PASSWORD };
}

/** Variables SYNDIC… que personne ne lira (numéro 0, préfixe ou champ mal écrit). Les anciennes sont signalées à part. */
const unreadKeys = (env: Env): string[] => Object.keys(env).filter(
  (key) => env[key] && /^syndic/i.test(key) && !/^SYNDIC_(?:SITE|[1-9]\d*)_(?:NAME|TYPE|URL|USER|PASSWORD)$/.test(key),
);

export function readSyndics(env: Env = process.env): SyndicConfig {
  const numbers = [...new Set(Object.keys(env).flatMap((key) => {
    const match = /^SYNDIC_([1-9]\d*)_(?:NAME|TYPE|URL|USER|PASSWORD)$/.exec(key);
    return match ? [Number(match[1])] : [];
  }))].sort((a, b) => a - b);

  const read: Syndic[] = [];
  const problems = unreadKeys(env).map(
    (key) => `${key} n'est pas lue : attendu SYNDIC_<numéro à partir de 1>_NAME, _TYPE, _URL, _USER ou _PASSWORD.`,
  );
  // tous les noms écrits, même d'un bloc inutilisable : un logement qui retient ce nom ne doit pas changer de compte
  const written: string[] = [];
  for (const n of numbers) {
    const block = readBlock(env, n);
    if (block !== null) written.push(blockValues(env, n).NAME);
    if (typeof block === "string") problems.push(block);
    else if (block) read.push(block);
  }
  const count = (name: string): number => written.filter((w) => nameKey(w) === nameKey(name)).length;
  const repeated = new Map(written.filter((w) => w && count(w) > 1).reverse().map((w) => [nameKey(w), w]));
  for (const name of repeated.values())
    problems.push(`Plusieurs blocs SYNDIC portent le nom « ${name} » : donnez-leur des noms différents.`);

  const oldNames = ["URL", "USER", "PASSWORD"].some((f) => env[`SYNDIC_SITE_${f}`]);
  if (oldNames && !read.length && !problems.length)
    problems.push("Les variables SYNDIC_SITE_* ne sont plus lues : renommez-les en SYNDIC_1_NAME, SYNDIC_1_TYPE, "
      + "SYNDIC_1_URL, SYNDIC_1_USER et SYNDIC_1_PASSWORD dans le fichier .env, puis relancez le serveur.");
  return { syndics: read.filter((s) => !repeated.has(nameKey(s.name))), problems };
}

/** Ce qui identifie le site d'où vient un document : renommer un bloc du .env n'y change rien. */
export const originOf = (s: Pick<Syndic, "type" | "url">): string => `${s.type} ${s.url}`;

/** Type de site d'une origine ; sans origine (document d'avant les origines), le seul type d'alors. */
export const typeOfOrigin = (origin: string): SiteType => {
  const type = origin.split(" ")[0];
  return isSiteType(type) ? type : "crypto";
};

export const findSyndic = (name: string, config: SyndicConfig = readSyndics()): Syndic | undefined =>
  config.syndics.find((s) => nameKey(s.name) === nameKey(name));

/**
 * Nom du syndic d'une origine, null s'il n'est plus dans le .env. Deux comptes d'un même site ont la même origine :
 * `preferred` (le syndic du logement) l'emporte alors.
 */
export function nameOfOrigin(origin: string, config: SyndicConfig = readSyndics(), preferred: string | null = null): string | null {
  const same = config.syndics.filter((s) => originOf(s) === origin);
  return (same.find((s) => preferred !== null && nameKey(s.name) === nameKey(preferred)) ?? same[0])?.name ?? null;
}
