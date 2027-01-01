import { FaqItem, Seo, Service, SiteSettings } from '../content/content.models';
import { toPlainText } from '../content/inline-markup';
import { hasPlaceholder } from '../content/placeholders';
import { LANGUAGES, Locale } from '../i18n/locale';
import { Crumb } from './breadcrumb-trail';
import {
  JsonLd,
  absoluteUrl,
  breadcrumbId,
  founderId,
  organizationId,
  origin,
  ref,
  serviceId,
  softwareId,
  webPageId,
  websiteId,
} from './json-ld.ids';

/** Brief 5.3. Pure builders; `sanitizeJsonLd` drops any property still holding a placeholder. */
const CONTEXT = 'https://schema.org';

/** Where the site offers work: home market, the EU, the Gulf (/global) and remote work anywhere. */
const AREA_SERVED: readonly string[] = [
  'Netherlands',
  'European Union',
  'Gulf states',
  'Worldwide',
];

/** The languages the business works in — exactly the languages the site is published in. */
const KNOWS_LANGUAGE: readonly string[] = LANGUAGES.map((language) => language.code);
/**
 * `availableLanguage` on a ContactPoint names the languages someone may write to us in. Google's
 * own examples spell those out in English, so this is the one place names are used instead of
 * codes — and the only place a language is named in English rather than in its own language. One
 * entry per published language; `json-ld.builders.spec.ts` fails if the two fall out of step.
 */
export const CONTACT_LANGUAGE: readonly string[] = ['English', 'Dutch'];

/** The language-dependent JSON-LD strings; `content/nl/chrome.json` holds the Dutch ones. */
export interface SchemaCopy {
  readonly organizationDescription: string;
  readonly founderJobTitle: string;
  readonly founderLocation: string;
}

/**
 * The one business entity. `ProfessionalService` is a subtype of `Organization`, so Home and
 * Contact — the pages that show the contact details and the service area — describe the same
 * node with the more specific type; every other page keeps `Organization`. One entity, one
 * `@id`, never two competing records of the same company. Opening hours are deliberately
 * absent: the site publishes none.
 */
export function organization(
  site: SiteSettings,
  copy: SchemaCopy,
  asProfessionalService: boolean,
): JsonLd {
  const base = origin(site);
  return {
    '@type': asProfessionalService ? 'ProfessionalService' : 'Organization',
    '@id': organizationId(site),
    name: site.company,
    url: `${base}/`,
    logo: `${base}/assets/brand/avesta-logo-512.png`,
    description: copy.organizationDescription,
    foundingDate: site.foundingDate,
    founder: ref(founderId(site)),
    address: {
      '@type': 'PostalAddress',
      streetAddress: site.address,
      addressLocality: 'Utrecht',
      addressCountry: 'NL',
    },
    email: site.email,
    telephone: site.phone,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      telephone: site.phone,
      email: site.email,
      areaServed: [...AREA_SERVED],
      availableLanguage: [...CONTACT_LANGUAGE],
    },
    identifier: { '@type': 'PropertyValue', propertyID: 'KvK', value: site.kvk },
    vatID: site.btw,
    sameAs: [site.social.linkedin, site.social.github],
    knowsAbout: [
      'Software testing',
      'Test automation',
      'EU Cyber Resilience Act',
      'ISO/IEC 27001',
      'IEC 62443',
      'Software bill of materials',
    ],
    ...(asProfessionalService
      ? { areaServed: [...AREA_SERVED], knowsLanguage: [...KNOWS_LANGUAGE] }
      : {}),
  };
}

export function website(site: SiteSettings, locale: Locale, homePath: string): JsonLd {
  return {
    '@type': 'WebSite',
    '@id': websiteId(site, homePath),
    url: absoluteUrl(site, homePath),
    name: site.company,
    publisher: ref(organizationId(site)),
    inLanguage: locale,
  };
}

/** Everything a page's own node needs; the values come from that page's content file. */
export interface PageNodeInput {
  readonly seo: Seo;
  /** The page title without the brand suffix — the same string the social card uses. */
  readonly name: string;
  readonly locale: Locale;
  /** Home page of the language being rendered (`/` or `/nl/`), for `isPartOf`. */
  readonly homePath: string;
  readonly hasBreadcrumb: boolean;
  /** The FAQ items the page actually shows. */
  readonly faq: readonly FaqItem[];
  /** `@id` of the page's main subject, when the page has one. */
  readonly about?: string;
}

/**
 * The page itself. `FAQPage` — a subtype of `WebPage` — only where the questions are visible,
 * so the markup never promises questions a reader cannot see.
 */
export function webPage(site: SiteSettings, input: PageNodeInput): JsonLd {
  const questions = input.faq.map((item) => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: { '@type': 'Answer', text: toPlainText(item.answer) },
  }));
  const subject = input.about ? { about: ref(input.about) } : {};
  const main = questions.length
    ? { mainEntity: questions }
    : input.about
      ? { mainEntity: ref(input.about) }
      : {};
  return {
    '@type': questions.length ? 'FAQPage' : 'WebPage',
    '@id': webPageId(site, input.seo.path),
    url: absoluteUrl(site, input.seo.path),
    name: input.name,
    description: toPlainText(input.seo.description),
    isPartOf: ref(websiteId(site, input.homePath)),
    inLanguage: input.locale,
    ...(input.hasBreadcrumb ? { breadcrumb: ref(breadcrumbId(site, input.seo.path)) } : {}),
    ...subject,
    ...main,
  };
}

export function person(site: SiteSettings, copy: SchemaCopy): JsonLd {
  return {
    '@type': 'Person',
    '@id': founderId(site),
    name: 'Mohammad Ali Shikhi',
    jobTitle: copy.founderJobTitle,
    worksFor: ref(organizationId(site)),
    homeLocation: { '@type': 'Place', name: copy.founderLocation },
    image: hasPlaceholder(site.founderPhoto)
      ? site.founderPhoto
      : `${origin(site)}${site.founderPhoto}`,
    knowsLanguage: ['ar', 'ku', 'nl', 'en', 'tr'],
    knowsAbout: ['Test automation', 'Python', 'pytest', 'Robot Framework', 'Selenium', 'CI/CD'],
    // The one credential the About page actually names.
    hasCredential: {
      '@type': 'EducationalOccupationalCredential',
      name: 'Professional Scrum Master I (PSM I)',
    },
    sameAs: [site.social.founderLinkedin],
  };
}

/** The product page's own description and output list, in the page's own language. */
export interface SoftwareInput {
  readonly description: string;
  readonly featureList: readonly string[];
}

/**
 * Avesta Proof. No rating and no price: the site shows neither — every plan reads "Contact us" —
 * and no platform claim either, because no page makes one (phase schema).
 */
export function softwareApplication(site: SiteSettings, input: SoftwareInput): JsonLd {
  return {
    '@type': 'SoftwareApplication',
    '@id': softwareId(site),
    name: 'Avesta Proof',
    applicationCategory: 'SecurityApplication',
    description: input.description,
    softwareVersion: site.currentVersion,
    url: `${origin(site)}/product`,
    publisher: ref(organizationId(site)),
    featureList: [...input.featureList],
  };
}

export function service(site: SiteSettings, item: Service): JsonLd {
  const offers =
    item.price.amount === null
      ? undefined
      : { '@type': 'Offer', price: String(item.price.amount), priceCurrency: 'EUR' };
  return {
    '@type': 'Service',
    '@id': serviceId(site, item.seo.path),
    name: item.name,
    serviceType: item.serviceType,
    description: toPlainText(item.card),
    provider: ref(organizationId(site)),
    areaServed: [...AREA_SERVED],
    url: absoluteUrl(site, item.seo.path),
    ...(offers ? { offers } : {}),
  };
}

export function breadcrumbList(site: SiteSettings, trail: readonly Crumb[]): JsonLd {
  return {
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId(site, trail[trail.length - 1]!.path),
    itemListElement: trail.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(site, crumb.path),
    })),
  };
}

/** One `@graph` per page: every node the page describes, in one block. */
export function pageGraph(nodes: readonly JsonLd[]): JsonLd {
  return { '@context': CONTEXT, '@graph': [...nodes] };
}
