import type {
  BreadcrumbList,
  FAQPage,
  Graph,
  Organization,
  Person,
  ProfessionalService,
  Service as SchemaService,
  SoftwareApplication,
  WebPage,
  WebSite,
} from 'schema-dts';
import { Page } from '../content/content.models';
import { sanitizeJsonLd } from './json-ld.sanitize';
import { GraphContext, graphForPage, graphForService } from './page-graph';
import { COPY, FILLED, SERVICE } from '../../testing/seo-fixtures';

/**
 * Phase schema's proof that the graph obeys Schema.org and not just our own idea of it: every
 * expected node below is declared with a `schema-dts` type, so a property that Schema.org does
 * not define on that type, or a `@type` that does not exist, fails `npm run check:types` — and
 * the whole graph is then compared with what the builders produce. One page per type:
 * Home (ProfessionalService, WebSite, FAQPage), About in Dutch (Organization, WebPage,
 * BreadcrumbList, Person), Avesta Proof (SoftwareApplication) and a service page (Service).
 */

const EN: GraphContext = {
  site: FILLED,
  copy: COPY,
  locale: 'en',
  homePath: '/',
  contactPath: '/contact',
};
const NL: GraphContext = { ...EN, locale: 'nl', homePath: '/nl/', contactPath: '/nl/contact' };

const BASE = 'https://avesta.example';

/** Everything the business node says, whichever of its two types the page uses. */
const BUSINESS_FACTS = {
  '@id': `${BASE}/#organization`,
  name: 'Avesta Tech',
  url: `${BASE}/`,
  logo: `${BASE}/assets/brand/avesta-logo-512.png`,
  description: 'Quality and security from Utrecht.',
  foundingDate: '2026-10',
  founder: { '@id': `${BASE}/#founder` },
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Street 1',
    addressLocality: 'Utrecht',
    addressCountry: 'NL',
  },
  email: 'hi@avesta.example',
  telephone: '+31 6 00000000',
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    telephone: '+31 6 00000000',
    email: 'hi@avesta.example',
    areaServed: ['Netherlands', 'European Union', 'Gulf states', 'Worldwide'],
    availableLanguage: ['en', 'nl', 'ar'],
  },
  identifier: { '@type': 'PropertyValue', propertyID: 'KvK', value: '12345678' },
  vatID: 'NL001',
  sameAs: ['https://linkedin.example/a', 'https://github.example/a'],
  knowsAbout: [
    'Software testing',
    'Test automation',
    'EU Cyber Resilience Act',
    'ISO/IEC 27001',
    'IEC 62443',
    'Software bill of materials',
  ],
} as const;

const ORGANIZATION: Organization = { '@type': 'Organization', ...BUSINESS_FACTS };

const BUSINESS: ProfessionalService = {
  '@type': 'ProfessionalService',
  ...BUSINESS_FACTS,
  areaServed: ['Netherlands', 'European Union', 'Gulf states', 'Worldwide'],
  knowsLanguage: ['en', 'nl', 'ar'],
};

const WEBSITE_EN: WebSite = {
  '@type': 'WebSite',
  '@id': `${BASE}/#website`,
  url: `${BASE}/`,
  name: 'Avesta Tech',
  publisher: { '@id': `${BASE}/#organization` },
  inLanguage: 'en',
};

const WEBSITE_NL: WebSite = {
  ...WEBSITE_EN,
  '@id': `${BASE}/nl/#website`,
  url: `${BASE}/nl/`,
  inLanguage: 'nl',
};

const hero = (sub: string) => ({
  kind: 'hero' as const,
  id: 'hero',
  heading: 'H',
  sub,
  ctas: [],
});

describe('the page graph (phase schema)', () => {
  it('describes Home as the business, with its visible questions', () => {
    const page: Page = {
      id: 'home',
      seo: { title: 'Home | Avesta Tech', description: 'What Avesta Tech does.', path: '/' },
      sections: [hero('s'), { kind: 'faq', id: 'faq', heading: 'FAQ', faqIds: ['G1'] }],
    };
    const home: FAQPage = {
      '@type': 'FAQPage',
      '@id': `${BASE}/#webpage`,
      url: `${BASE}/`,
      name: 'Home',
      description: 'What Avesta Tech does.',
      isPartOf: { '@id': `${BASE}/#website` },
      inLanguage: 'en',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'What does Avesta Tech do?',
          acceptedAnswer: { '@type': 'Answer', text: 'This.' },
        },
      ],
    };
    const expected: Graph = {
      '@context': 'https://schema.org',
      '@graph': [BUSINESS, WEBSITE_EN, home],
    };
    const graph = graphForPage(EN, page, {
      name: 'Home',
      trail: [],
      faq: [{ id: 'G1', question: 'What does Avesta Tech do?', answer: 'This.' }],
    });
    expect(sanitizeJsonLd(graph)).toEqual(expected);
  });

  it('describes the Dutch About page, its trail and the founder', () => {
    const page: Page = {
      id: 'about',
      seo: {
        title: 'Over Avesta Tech | Avesta Tech',
        description: 'Wie wij zijn.',
        path: '/nl/about',
        breadcrumb: 'Over ons',
        schema: ['person'],
      },
      sections: [hero('s')],
    };
    const trail = [
      { name: 'Home', path: '/nl/' },
      { name: 'Over ons', path: '/nl/about' },
    ];
    const about: WebPage = {
      '@type': 'WebPage',
      '@id': `${BASE}/nl/about#webpage`,
      url: `${BASE}/nl/about`,
      name: 'Over Avesta Tech',
      description: 'Wie wij zijn.',
      isPartOf: { '@id': `${BASE}/nl/#website` },
      inLanguage: 'nl',
      breadcrumb: { '@id': `${BASE}/nl/about#breadcrumb` },
      about: { '@id': `${BASE}/#founder` },
      mainEntity: { '@id': `${BASE}/#founder` },
    };
    const crumbs: BreadcrumbList = {
      '@type': 'BreadcrumbList',
      '@id': `${BASE}/nl/about#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE}/nl/` },
        { '@type': 'ListItem', position: 2, name: 'Over ons', item: `${BASE}/nl/about` },
      ],
    };
    const founder: Person = {
      '@type': 'Person',
      '@id': `${BASE}/#founder`,
      name: 'Mohammad Ali Shikhi',
      jobTitle: 'Founder',
      worksFor: { '@id': `${BASE}/#organization` },
      homeLocation: { '@type': 'Place', name: 'Utrecht, Netherlands' },
      image: `${BASE}/assets/img/founder-portrait.webp`,
      knowsLanguage: ['ar', 'ku', 'nl', 'en', 'tr'],
      knowsAbout: ['Test automation', 'Python', 'pytest', 'Robot Framework', 'Selenium', 'CI/CD'],
      hasCredential: {
        '@type': 'EducationalOccupationalCredential',
        name: 'Professional Scrum Master I (PSM I)',
      },
      sameAs: ['https://linkedin.example/m'],
    };
    const expected: Graph = {
      '@context': 'https://schema.org',
      '@graph': [ORGANIZATION, WEBSITE_NL, about, crumbs, founder],
    };
    expect(
      sanitizeJsonLd(graphForPage(NL, page, { name: 'Over Avesta Tech', trail, faq: [] })),
    ).toEqual(expected);
  });

  it('points a report page at Avesta Proof without describing it a second time', () => {
    const page: Page = {
      id: 'sample-report-latest',
      seo: {
        title: 'Latest report | Avesta Tech',
        description: 'The newest report.',
        path: '/product/sample-report/latest',
        schema: ['aboutSoftware'],
      },
      sections: [hero('s')],
    };
    const graph = JSON.stringify(
      graphForPage(EN, page, { name: 'Latest report', trail: [], faq: [] }),
    );
    expect(graph).toContain(`"about":{"@id":"${BASE}/#avesta-proof"}`);
    expect(graph).not.toContain('SoftwareApplication');
  });

  it('takes the product description and the feature list from the product page itself', () => {
    const page: Page = {
      id: 'product',
      seo: {
        title: 'Avesta Proof | Avesta Tech',
        description: 'Evidence from scans.',
        path: '/product',
        schema: ['softwareApplication'],
      },
      sections: [
        hero('Avesta Proof scans a repository and signs the report.'),
        {
          kind: 'richText',
          id: 'outputs',
          paragraphs: ['HTML report · signed JSON · SARIF. PDF on request.'],
        },
      ],
    };
    const app: SoftwareApplication = {
      '@type': 'SoftwareApplication',
      '@id': `${BASE}/#avesta-proof`,
      name: 'Avesta Proof',
      applicationCategory: 'SecurityApplication',
      description: 'Avesta Proof scans a repository and signs the report.',
      softwareVersion: '0.5.0',
      url: `${BASE}/product`,
      publisher: { '@id': `${BASE}/#organization` },
      featureList: ['HTML report', 'signed JSON', 'SARIF'],
    };
    const graph = graphForPage(EN, page, {
      name: 'Avesta Proof',
      trail: [
        { name: 'Home', path: '/' },
        { name: 'Avesta Proof', path: '/product' },
      ],
      faq: [],
    }) as { '@graph': unknown[] };
    expect(graph['@graph'][4]).toEqual(app);
    expect((graph['@graph'][2] as WebPage)['about']).toEqual({ '@id': `${BASE}/#avesta-proof` });
  });

  it('describes a service page as the Service it sells', () => {
    const expected: SchemaService = {
      '@type': 'Service',
      '@id': `${BASE}/services/s#service`,
      name: 'Quality Scan',
      serviceType: 'Software quality assessment',
      description: 'A fixed audit.',
      provider: { '@id': `${BASE}/#organization` },
      areaServed: ['Netherlands', 'European Union', 'Gulf states', 'Worldwide'],
      url: `${BASE}/services/s`,
      offers: { '@type': 'Offer', price: '1500', priceCurrency: 'EUR' },
    };
    const graph = graphForService(EN, SERVICE, {
      name: 'Quality Scan',
      trail: [
        { name: 'Home', path: '/' },
        { name: 'Quality Scan', path: '/services/s' },
      ],
      faq: [],
    }) as { '@graph': unknown[] };
    expect(graph['@graph'][4]).toEqual(expected);
    expect((graph['@graph'][2] as WebPage)['about']).toEqual({
      '@id': `${BASE}/services/s#service`,
    });
  });
});
