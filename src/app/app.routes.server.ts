import { RenderMode, ServerRoute } from '@angular/ssr';
import servicesEn from '../../content/services.json';
import servicesNl from '../../content/nl/services.json';
import servicesAr from '../../content/ar/services.json';
import { LEGAL_DOCS } from './core/content/content-keys';
import { publishedSlugs } from './core/content/slots';
import { LANGUAGES, Locale } from './core/i18n/locale';

interface ServiceEntry {
  slug: string;
  href?: string;
  enabled?: boolean;
}

/**
 * The service list of each language, so the prerender list of `/nl/services/:slug` comes from the
 * Dutch content and not from the English. The files agree today; disabling a service in one
 * language only, or adding one, would otherwise prerender a page its content cannot fill.
 */
const SERVICES: Record<Locale, readonly ServiceEntry[]> = {
  en: servicesEn.services,
  nl: servicesNl.services,
  ar: servicesAr.services,
};

const serviceSlugs = (lang: Locale) => async () =>
  SERVICES[lang].filter((s) => !s.href && s.enabled !== false).map((s) => ({ slug: s.slug }));

const legalDocs = async () => LEGAL_DOCS.map((doc) => ({ doc }));
const slot = (prefix: string) => async () => publishedSlugs(prefix);

/** The parameterized routes of every language; `**` prerenders all the fixed paths. */
const parameterized: ServerRoute[] = LANGUAGES.flatMap((lang) => [
  {
    path: `${lang.prefix.slice(1)}${lang.prefix ? '/' : ''}services/:slug`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: serviceSlugs(lang.code),
  },
  {
    path: `${lang.prefix.slice(1)}${lang.prefix ? '/' : ''}legal/:doc`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: legalDocs,
  },
  {
    path: `${lang.prefix.slice(1)}${lang.prefix ? '/' : ''}product/sample-report/:doc`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: slot('sample-report-'),
  },
  {
    path: `${lang.prefix.slice(1)}${lang.prefix ? '/' : ''}product/compare/:doc`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: slot('compare-'),
  },
]);

/** Every route is prerendered (brief 6.1). Unknown URLs are served by the host's 404.html. */
export const serverRoutes: ServerRoute[] = [
  ...parameterized,
  { path: '**', renderMode: RenderMode.Prerender },
];
