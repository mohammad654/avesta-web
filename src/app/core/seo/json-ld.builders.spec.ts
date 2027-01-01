import siteJson from '../../../../content/site.json';
import { Service, SiteContent, SiteSettings } from '../content/content.models';
import { LANGUAGES } from '../i18n/locale';
import {
  CONTACT_LANGUAGE,
  SchemaCopy,
  breadcrumbList,
  organization,
  person,
  service,
  softwareApplication,
  webPage,
  website,
} from './json-ld.builders';
import { absoluteUrl, organizationId, webPageId } from './json-ld.ids';
import { sanitizeJsonLd } from './json-ld.sanitize';

const placeholderSite = (siteJson as SiteContent).settings;
export const FILLED: SiteSettings = {
  ...placeholderSite,
  domain: 'avesta.example',
  kvk: '12345678',
  btw: 'NL001',
  address: 'Street 1',
  email: 'hi@avesta.example',
  phone: '+31 6 00000000',
  social: {
    linkedin: 'https://linkedin.example/a',
    github: 'https://github.example/a',
    founderLinkedin: 'https://linkedin.example/m',
  },
  currentVersion: '0.5.0',
  founderPhoto: '/assets/img/founder.webp',
};

export const COPY: SchemaCopy = {
  organizationDescription: 'Quality and security from Utrecht.',
  founderJobTitle: 'Founder',
  founderLocation: 'Utrecht, Netherlands',
};

export const SERVICE: Service = {
  slug: 's',
  name: 'Quality Scan',
  serviceType: 'Software quality assessment',
  card: 'A `fixed` audit.',
  promise: '',
  whoFor: [],
  deliverables: [],
  steps: [],
  needs: [],
  faqIds: [],
  price: { amount: 1500, unit: 'fixed' },
  seo: { title: 't', description: 'd', path: '/services/s' },
};

describe('JSON-LD builders (brief 5.3)', () => {
  it('builds absolute URLs without trailing slash except a language home', () => {
    expect(absoluteUrl(FILLED, '/')).toBe('https://avesta.example/');
    expect(absoluteUrl(FILLED, '/nl/')).toBe('https://avesta.example/nl/');
    expect(absoluteUrl(FILLED, '/product/')).toBe('https://avesta.example/product');
  });

  it('gives every entity a stable @id built from one function', () => {
    expect(organization(FILLED, COPY, false)['@id']).toBe('https://avesta.example/#organization');
    expect(person(FILLED, COPY)['@id']).toBe('https://avesta.example/#founder');
    expect(website(FILLED, 'nl', '/nl/')['@id']).toBe('https://avesta.example/nl/#website');
    expect(webPageId(FILLED, '/about')).toBe('https://avesta.example/about#webpage');
    expect(organizationId(FILLED)).toBe(organization(FILLED, COPY, true)['@id']);
  });

  it('names the business a ProfessionalService only where it is asked to', () => {
    expect(organization(FILLED, COPY, false)['@type']).toBe('Organization');
    const business = organization(FILLED, COPY, true);
    expect(business['@type']).toBe('ProfessionalService');
    expect(business['areaServed']).toEqual([
      'Netherlands',
      'European Union',
      'Gulf states',
      'Worldwide',
    ]);
    expect(business['knowsLanguage']).toEqual(['en', 'nl']);
    expect(
      CONTACT_LANGUAGE,
      'one name per published language, or the contact point claims one we do not read',
    ).toHaveLength(LANGUAGES.length);
    expect(business['contactPoint']).toMatchObject({ telephone: '+31 6 00000000' });
    expect(business['openingHours']).toBeUndefined();
  });

  it('omits every property that is still a placeholder', () => {
    const json = JSON.stringify(sanitizeJsonLd(organization(placeholderSite, COPY, true)));
    expect(json).not.toMatch(/\[[A-Z0-9_]+\]/);
    expect(json).toContain('"name":"Avesta Tech"');
    // The phone and the KvK number are filled, the address and the VAT id are not.
    expect(json).not.toContain('streetAddress');
    expect(json).not.toContain('vatID');
    expect(JSON.stringify(sanitizeJsonLd(person(placeholderSite, COPY)))).not.toMatch(
      /\[[A-Z0-9_]+\]/,
    );
    expect(sanitizeJsonLd({ '@type': 'X', a: '[B]' })).toBeUndefined();
    // A node that is only a reference survives: its `@id` is the whole point of it.
    expect(sanitizeJsonLd({ '@id': 'y' })).toEqual({ '@id': 'y' });
  });

  it('marks a page FAQPage only when it carries visible questions', () => {
    const input = {
      seo: SERVICE.seo,
      name: 'Quality Scan',
      locale: 'en' as const,
      homePath: '/',
      hasBreadcrumb: true,
      faq: [],
    };
    expect(webPage(FILLED, input)['@type']).toBe('WebPage');
    expect(webPage(FILLED, input)['mainEntity']).toBeUndefined();
    const withFaq = webPage(FILLED, {
      ...input,
      faq: [{ id: 'G3', question: 'Q?', answer: 'Run `x`.' }],
    });
    expect(withFaq['@type']).toBe('FAQPage');
    expect(withFaq['mainEntity']).toEqual([
      { '@type': 'Question', name: 'Q?', acceptedAnswer: { '@type': 'Answer', text: 'Run x.' } },
    ]);
  });

  it('claims no price and no rating for Avesta Proof', () => {
    const app = softwareApplication(FILLED, { description: 'd', featureList: ['SARIF output'] });
    expect(app).toMatchObject({ softwareVersion: '0.5.0', featureList: ['SARIF output'] });
    for (const banned of ['offers', 'aggregateRating', 'review', 'operatingSystem']) {
      expect(app[banned], banned).toBeUndefined();
    }
  });

  it('prices a Service only when the page shows a price', () => {
    expect(service(FILLED, SERVICE)).toMatchObject({
      '@id': 'https://avesta.example/services/s#service',
      serviceType: 'Software quality assessment',
      description: 'A fixed audit.',
      areaServed: ['Netherlands', 'European Union', 'Gulf states', 'Worldwide'],
      offers: { price: '1500' },
    });
    expect(
      service(FILLED, { ...SERVICE, price: { amount: null, unit: 'fixed' } })['offers'],
    ).toBeUndefined();
  });

  it('ends the breadcrumb at the page it belongs to', () => {
    expect(
      breadcrumbList(FILLED, [
        { name: 'Home', path: '/' },
        { name: 'Pricing', path: '/pricing' },
      ]),
    ).toMatchObject({
      '@id': 'https://avesta.example/pricing#breadcrumb',
      itemListElement: [
        { position: 1, item: 'https://avesta.example/' },
        { position: 2, name: 'Pricing' },
      ],
    });
  });
});
