import { DEFAULT_LOCALE, Locale } from '../i18n/locale';
import { ContentKey, PageId } from './content-keys';

type Loader = () => Promise<{ default: unknown }>;

/**
 * Static import map: one lazy chunk per content file, per language. The bundler needs literal
 * paths, so a new page means one new line per language here and one JSON file in
 * `content/pages/` (English) and `content/<locale>/pages/` (every other language).
 */
const PAGE_LOADERS: Record<Locale, Record<PageId, Loader>> = {
  en: {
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
  },
  nl: {
    home: () => import('../../../../content/nl/pages/home.json'),
    product: () => import('../../../../content/nl/pages/product.json'),
    'sample-report': () => import('../../../../content/nl/pages/sample-report.json'),
    services: () => import('../../../../content/nl/pages/services.json'),
    pricing: () => import('../../../../content/nl/pages/pricing.json'),
    'how-it-works': () => import('../../../../content/nl/pages/how-it-works.json'),
    'cra-readiness': () => import('../../../../content/nl/pages/cra-readiness.json'),
    trust: () => import('../../../../content/nl/pages/trust.json'),
    about: () => import('../../../../content/nl/pages/about.json'),
    contact: () => import('../../../../content/nl/pages/contact.json'),
    global: () => import('../../../../content/nl/pages/global.json'),
    'sample-report-latest': () => import('../../../../content/nl/pages/sample-report-latest.json'),
    'compare-sonarqube': () => import('../../../../content/nl/pages/compare-sonarqube.json'),
    'compare-aikido': () => import('../../../../content/nl/pages/compare-aikido.json'),
    'compare-onekey': () => import('../../../../content/nl/pages/compare-onekey.json'),
    'not-found': () => import('../../../../content/nl/pages/not-found.json'),
    'legal-privacy': () => import('../../../../content/nl/pages/legal-privacy.json'),
    'legal-terms': () => import('../../../../content/nl/pages/legal-terms.json'),
    'legal-cookies': () => import('../../../../content/nl/pages/legal-cookies.json'),
    'legal-imprint': () => import('../../../../content/nl/pages/legal-imprint.json'),
    'legal-disclosure': () => import('../../../../content/nl/pages/legal-disclosure.json'),
    'legal-accessibility': () => import('../../../../content/nl/pages/legal-accessibility.json'),
  },
};

type DataKeys = Exclude<ContentKey, `page:${string}`>;

/**
 * Translated data files. `standards`, `sampleReport` and `snippets` are not here: they are the
 * product's own evidence data, synced from the Avesta Proof repository (`npm run sync:proof`)
 * and never hand-edited, so every language shows the same report. The components that render
 * them mark the region `lang="en"`, which is what a screen reader needs anyway.
 */
const DATA_LOADERS: Record<Locale, Partial<Record<DataKeys, Loader>>> = {
  en: {},
  nl: {
    services: () => import('../../../../content/nl/services.json'),
    pricing: () => import('../../../../content/nl/pricing.json'),
    faq: () => import('../../../../content/nl/faq.json'),
    cra: () => import('../../../../content/nl/cra-checker.json'),
    'copy:standards': () => import('../../../../content/nl/features/standards-explorer.json'),
    'copy:sampleReport': () => import('../../../../content/nl/features/sample-report.json'),
    'copy:pipeline': () => import('../../../../content/nl/features/pipeline.json'),
    'copy:contactForm': () => import('../../../../content/nl/features/contact-form.json'),
  },
};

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
  if (key.startsWith('page:')) return PAGE_LOADERS[locale][key.slice(5) as PageId];
  const data = key as DataKeys;
  return DATA_LOADERS[locale][data] ?? SHARED_DATA_LOADERS[data];
}
