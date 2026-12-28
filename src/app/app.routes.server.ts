import { RenderMode, ServerRoute } from '@angular/ssr';
import servicesJson from '../../content/services.json';
import { LEGAL_DOCS } from './core/content/content-keys';
import { LANGUAGES } from './core/i18n/locale';

const serviceSlugs = async () =>
  servicesJson.services
    .filter((s) => !('href' in s) && !('enabled' in s && s.enabled === false))
    .map((s) => ({ slug: s.slug }));

const legalDocs = async () => LEGAL_DOCS.map((doc) => ({ doc }));

/** The parameterized routes of every language; `**` prerenders all the fixed paths. */
const parameterized: ServerRoute[] = LANGUAGES.flatMap((lang) => [
  {
    path: `${lang.prefix.slice(1)}${lang.prefix ? '/' : ''}services/:slug`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: serviceSlugs,
  },
  {
    path: `${lang.prefix.slice(1)}${lang.prefix ? '/' : ''}legal/:doc`,
    renderMode: RenderMode.Prerender,
    getPrerenderParams: legalDocs,
  },
]);

/** Every route is prerendered (brief 6.1). Unknown URLs are served by the host's 404.html. */
export const serverRoutes: ServerRoute[] = [
  ...parameterized,
  { path: '**', renderMode: RenderMode.Prerender },
];
