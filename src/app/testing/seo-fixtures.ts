import siteJson from '../../../content/site.json';
import { Service, SiteContent, SiteSettings } from '../core/content/content.models';
import { SchemaCopy } from '../core/seo/json-ld.builders';

/** Filled-in values the JSON-LD specs share: a spec must not import another spec. */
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
  founderPhoto: '/assets/img/founder-portrait.webp',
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
