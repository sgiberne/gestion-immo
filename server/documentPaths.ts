// Noms et chemins des fichiers de documents : fonctions pures. Les noms doivent convenir à une clé
// en FAT32/exFAT (caractères interdits, ni point ni espace final, casse ignorée).

const MAX_CHARS = 80;
/** ext4 refuse un nom de plus de 255 octets : on garde de la place pour « (n).pdf ». */
const MAX_BYTES = 240;

/** Types d'origine, créés une fois dans la liste : les noms des classeurs du syndic. */
export const DOCUMENT_TYPES: readonly string[] = [
  "Assemblées Générales", "Règlement de copropriété", "Relevés des charges et produits",
];

/** Un élément de chemin sûr (ni séparateur, ni « .. », ni point ou espace final), 80 caractères et 240 octets au plus. */
export function safeSegment(s: string): string {
  const replaced = [...s.normalize("NFC")].map((c) => (c < " " || '\\/:*?"<>|'.includes(c) ? "-" : c));
  let name = "";
  for (const c of replaced.slice(0, MAX_CHARS)) {
    if (Buffer.byteLength(name + c) > MAX_BYTES) break;
    name += c;
  }
  // Ni point en tête (fichier caché) ni point final (FAT32). \s couvre aussi les espaces insécables.
  return name.replace(/^[.\s]+|[.\s]+$/g, "") || "document";
}

/** Deux noms de même clé désignent le même dossier (casse ignorée sur la clé et sur Mac). */
export const folderKey = (name: string): string => safeSegment(name).toLowerCase();

/** `{logement}/{année}/{type}/{nom}.pdf`, numéroté si un des chemins de `taken` porte déjà ce nom. */
export function documentRelPath(property: string, docDate: string, type: string, name: string, taken: string[]): string {
  const year = docDate ? docDate.slice(0, 4) : "sans-date";
  const base = [safeSegment(property), year, safeSegment(type), safeSegment(name.replace(/\.pdf\s*$/i, ""))].join("/");
  const key = (p: string): string => p.normalize("NFC").toLowerCase();
  const used = new Set(taken.map(key));
  let path = `${base}.pdf`;
  for (let n = 2; used.has(key(path)); n++) path = `${base} (${n}).pdf`;
  return path;
}

/** Nom sous lequel mettre de côté le fichier `fileName`, raccourci pour rester sous les 255 octets d'ext4. */
export function asideName(fileName: string, tag: string): string {
  const suffix = ` (ancien ${tag}).pdf`;
  let stem = "";
  for (const c of fileName.replace(/\.pdf$/i, "")) {
    if (Buffer.byteLength(stem + c + suffix) > 255) break;
    stem += c;
  }
  return stem + suffix;
}
