import { Routes } from '@angular/router';
import { LANGUAGES } from './core/i18n/locale';
import { pageResolver, serviceResolver } from './core/seo/seo.resolver';

const contentPage = () =>
  import('./features/content-page/content-page.component').then((m) => m.ContentPageComponent);

/** Every page is lazy (brief 6.1). Content pages share one component; services share another. */
function page(path: string, pageId: string) {
  return { path, loadComponent: contentPage, data: { pageId }, resolve: { page: pageResolver } };
}

/** Pages picked by a URL segment: legal documents and the optional pages of content/slots.json. */
function document(path: string, idPrefix: string) {
  return { path, loadComponent: contentPage, data: { idPrefix }, resolve: { page: pageResolver } };
}

/**
 * One tree per language. English is served from the root, every other language from its prefix
 * (`/nl/…`), with the same slugs — `content/route-map.json` is the one table that says which URL
 * is which. The page content comes from the language's own folder under `content/`.
 */
function pageTree(): Routes {
  return [
    page('', 'home'),
    page('product', 'product'),
    page('product/sample-report', 'sample-report'),
    document('product/sample-report/:doc', 'sample-report-'),
    document('product/compare/:doc', 'compare-'),
    page('services', 'services'),
    {
      path: 'services/:slug',
      loadComponent: () =>
        import('./features/service-detail/service-detail.component').then(
          (m) => m.ServiceDetailComponent,
        ),
      resolve: { service: serviceResolver },
    },
    page('pricing', 'pricing'),
    page('how-it-works', 'how-it-works'),
    page('cra-readiness', 'cra-readiness'),
    page('trust', 'trust'),
    page('about', 'about'),
    page('contact', 'contact'),
    page('global', 'global'),
    document('legal/:doc', 'legal-'),
    page('404', 'not-found'),
  ];
}

const translated: Routes = LANGUAGES.filter((l) => l.prefix).map((l) => ({
  path: l.prefix.slice(1),
  children: [...pageTree(), page('**', 'not-found')],
}));

export const routes: Routes = [
  ...translated,
  ...pageTree(),
  ...(DEV_ROUTES
    ? [
        {
          path: 'dev/ui',
          loadComponent: () =>
            import('./features/dev-ui/dev-ui.component').then((m) => m.DevUiComponent),
        },
      ]
    : []),
  page('**', 'not-found'),
];
