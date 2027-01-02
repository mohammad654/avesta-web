import { DEFAULT_LOCALE, Locale } from '../i18n/locale';
import { ContentKey, PageId } from './content-keys';

type Loader = () => Promise<{ default: unknown }>;

/** What a translated language provides; its file is only downloaded on its own pages. */
export interface Translation {
  readonly chrome: Loader;
  readonly pages: Record<PageId, Loader>;
  readonly data: Partial<Record<DataKeys, Loader>>;
}

type Translated = Exclude<Locale, 'en'>;

/**
 * Translated data files. `standards`, `sampleReport` and `snippets` have no translation: they are
 * the product's own evidence data, synced from the Avesta Proof repository (`npm run sync:proof`)
 * and never hand-edited, so every language shows the same report. The components that render
 * them mark the region `lang="en"`, which is what a screen reader needs anyway.
 */
const TRANSLATIONS: Record<Translated, () => Promise<Translation>> = {
  nl: () => import('./content-loaders.nl').then((m) => m.translation),
  ar: () => import('./content-loaders.ar').then((m) => m.translation),
};

/**
 * Static import map: one lazy chunk per content file, per language. The bundler needs literal
 * paths, so a new page means one line here and one in each `content-loaders.<locale>.ts`, and
 * one JSON file in `content/pages/` and `content/<locale>/pages/`. Only the English list is in
 * the first download.
 */
const PAGE_LOADERS: Record<PageId, Loader> = {
  home: () => import('../../../../content/pages/home.json'),
  product: () => import('../../../../content/pages/product.json'),
  'sample-report': () => import('../../../../content/pages/sample-report.json'),
  services: () => import('../../../../content/pages/services.json'),
  pricing: () => import('../../../../content/pages/pricing.json'),
  'how-it-works': () => import('../../../../content/pages/how-it-works.json'),
  'cra-readiness': () => import('../../../../content/pages/cra-readiness.json'),
  trust: () => import('../../../../content/pages/trust.json'),
  about: () => import('../../../../content/pages/about.json'),
  contact: () => import('../../../../content/pages/contact.json'),
  global: () => import('../../../../content/pages/global.json'),
  'sample-report-latest': () => import('../../../../content/pages/sample-report-latest.json'),
  'compare-sonarqube': () => import('../../../../content/pages/compare-sonarqube.json'),
  'compare-aikido': () => import('../../../../content/pages/compare-aikido.json'),
  'compare-onekey': () => import('../../../../content/pages/compare-onekey.json'),
  'not-found': () => import('../../../../content/pages/not-found.json'),
  'legal-privacy': () => import('../../../../content/pages/legal-privacy.json'),
  'legal-terms': () => import('../../../../content/pages/legal-terms.json'),
  'legal-cookies': () => import('../../../../content/pages/legal-cookies.json'),
  'legal-imprint': () => import('../../../../content/pages/legal-imprint.json'),
  'legal-disclosure': () => import('../../../../content/pages/legal-disclosure.json'),
  'legal-accessibility': () => import('../../../../content/pages/legal-accessibility.json'),
};

type DataKeys = Exclude<ContentKey, `page:${string}`>;

/** English files, which also serve any data key a language does not translate. */
const SHARED_DATA_LOADERS: Record<DataKeys, Loader> = {
  services: () => import('../../../../content/services.json'),
  pricing: () => import('../../../../content/pricing.json'),
  faq: () => import('../../../../content/faq.json'),
  cra: () => import('../../../../content/cra-checker.json'),
  standards: () => import('../../../../content/standards.json'),
  sampleReport: () => import('../../../../content/sample-report.json'),
  sampleReportSummary: () => import('../../../../content/sample-report.summary.json'),
  'copy:standards': () => import('../../../../content/features/standards-explorer.json'),
  'copy:sampleReport': () => import('../../../../content/features/sample-report.json'),
  'copy:pipeline': () => import('../../../../content/features/pipeline.json'),
  'copy:contactForm': () => import('../../../../content/features/contact-form.json'),
  snippets: () =>
    import('../../../../content/snippets/github-action.yml').then((m) => ({
      default: { githubAction: m.default },
    })),
};

export function loaderFor(key: ContentKey, locale: Locale = DEFAULT_LOCALE): Loader {
  const pageId = key.startsWith('page:') ? (key.slice(5) as PageId) : undefined;
  const english = pageId ? PAGE_LOADERS[pageId] : SHARED_DATA_LOADERS[key as DataKeys];
  if (locale === 'en') return english;
  return () =>
    TRANSLATIONS[locale]().then((own) =>
      (pageId ? own.pages[pageId] : (own.data[key as DataKeys] ?? english))(),
    );
}

/** The menu, footer and microcopy of a translated language; `undefined` for English. */
export function chromeLoaderFor(locale: Locale): Loader | undefined {
  if (locale === 'en') return undefined;
  return () => TRANSLATIONS[locale]().then((own) => own.chrome());
}
