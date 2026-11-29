// Adresses de l'application : « #/page?paramètres ».

export function parseHash(hash: string): { page: string; params: URLSearchParams } {
  const [page, query = ""] = hash.replace(/^#\/?/, "").split("?");
  return { page, params: new URLSearchParams(query) };
}

/** Lien vers la page Opérations, sur l'opération donnée. */
export const operationLink = (entryId: string): string => `#/operations?${new URLSearchParams({ op: entryId })}`;

/** Lien vers la page Opérations, formulaire d'ajout ouvert. */
export const addOperationLink = "#/operations?ajout=1";
