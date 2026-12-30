import { SiteSettings } from '../content/content.models';
import { LANGUAGES } from '../i18n/locale';

/** Brief 5.3. One JSON-LD node. */
export type JsonLd = Record<string, unknown>;

/** A link to another node of the graph, by its `@id`. */
export interface Ref {
  '@id': string;
}

export function origin(site: SiteSettings): string {
  return `https://${site.domain}`;
}

/**
 * A language's home page keeps its trailing slash (`/nl/`), so the canonical URL, the hreflang
 * links and the sitemap all spell it the way `content/route-map.json` does. Every other path
 * loses a trailing slash.
 */
export function absoluteUrl(site: SiteSettings, path: string): string {
  const clean = path.replace(/\/+$/, '');
  if (!clean) return `${origin(site)}/`;
  const languageHome = LANGUAGES.some((language) => language.prefix === clean);
  return `${origin(site)}${clean}${languageHome ? '/' : ''}`;
}

/*
 * Stable `@id`s (phase schema). An entity that exists once for the whole site hangs off the
 * apex, so every page's graph points at the same node; a per-page node hangs off that page's
 * canonical URL. Every `@id` in the graph comes from one of these functions, so a reference can
 * never be spelled differently from the node it points at.
 */

export function organizationId(site: SiteSettings): string {
  return `${origin(site)}/#organization`;
}

export function founderId(site: SiteSettings): string {
  return `${origin(site)}/#founder`;
}

export function softwareId(site: SiteSettings): string {
  return `${origin(site)}/#avesta-proof`;
}

/** One WebSite per language, so `inLanguage` is a fact about the node, not about the page. */
export function websiteId(site: SiteSettings, homePath: string): string {
  return `${absoluteUrl(site, homePath)}#website`;
}

export function webPageId(site: SiteSettings, path: string): string {
  return `${absoluteUrl(site, path)}#webpage`;
}

export function breadcrumbId(site: SiteSettings, path: string): string {
  return `${absoluteUrl(site, path)}#breadcrumb`;
}

export function serviceId(site: SiteSettings, path: string): string {
  return `${absoluteUrl(site, path)}#service`;
}

export function ref(id: string): Ref {
  return { '@id': id };
}
