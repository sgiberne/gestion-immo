// Menu : quelle entrée est active.

/** Pages regroupées sous « Plus » sur téléphone. */
export const MORE_PAGES: readonly string[] = ["recurrentes", "categories", "logements"];

export const isActive = (route: string, page: string): boolean =>
  route === "plus" ? MORE_PAGES.includes(page) : route === page;
