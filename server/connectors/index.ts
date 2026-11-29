// Le connecteur de chaque type de site.
import type { SiteType, Syndic } from "../syndics";
import { connectCrypto } from "./crypto";
import { connectOrchestra } from "./orchestra";
import type { SiteAccess, SiteSession } from "./types";

const CONNECTORS: Record<SiteType, (access: SiteAccess) => Promise<SiteSession>> = {
  crypto: connectCrypto,
  orchestra: connectOrchestra,
};

/** Se connecte au site du syndic. */
export const openSite = (syndic: Syndic): Promise<SiteSession> => CONNECTORS[syndic.type](syndic);

/** Téléchargements simultanés ; le site `orchestra` est ancien, on le ménage. */
export const PARALLEL_DOWNLOADS: Record<SiteType, number> = { crypto: 4, orchestra: 2 };
