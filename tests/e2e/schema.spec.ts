/**
 * Phase `schema`: one parameterized check of the JSON-LD of every prerendered page in `dist/`.
 *
 * It reads the built HTML, so it tests exactly what the host will serve. Schema.org validity of
 * one page per type is proved at compile time in `src/app/core/seo/page-graph.spec.ts` with
 * `schema-dts`; this file proves the properties that only the whole built site can show:
 * one `@graph` per page, `@id`s that resolve, `inLanguage` that matches `<html lang>`, and
 * nothing in the markup that the page does not show.
 *
 * Google's Rich Results Test runs on the live site and belongs to phase `release`.
 */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  LANGS,
  Lang,
  htmlFiles,
  jsonLdBlocks,
  langOf,
  pathOf,
  publishedRoutes,
  visibleText,
} from './routes';

const ORIGIN = 'https://avestatech.nl';

type Node = Record<string, unknown> & { '@type': string };

interface PageGraph {
  readonly path: string;
  readonly lang: Lang;
  readonly htmlLang: string;
  readonly noindex: boolean;
  readonly blocks: number;
  readonly nodes: readonly Node[];
  /** Everything a reader can see, entities decoded. */
  readonly text: string;
}

function readPages(): PageGraph[] {
  return htmlFiles().map((file) => {
    const html = readFileSync(file, 'utf8');
    const blocks = jsonLdBlocks(html);
    const graphs = blocks.map(
      (block) => JSON.parse(block.replace(/\\u003c/g, '<')) as { '@graph'?: Node[] },
    );
    return {
      path: pathOf(file),
      lang: langOf(pathOf(file)),
      htmlLang: /<html[^>]*\blang="([^"]+)"/.exec(html)?.[1] ?? '',
      noindex: /<meta name="robots" content="noindex/.test(html),
      blocks: blocks.length,
      nodes: graphs.flatMap((graph) => graph['@graph'] ?? []),
      text: visibleText(html.slice(html.indexOf('<body'))),
    };
  });
}

const homeOf = (lang: Lang) => (lang === 'en' ? `${ORIGIN}/` : `${ORIGIN}/${lang}/`);
const isHome = (path: string) => LANGS.some((l) => path === (l === 'en' ? '/' : `/${l}`));

const PAGES = readPages();
const INDEXABLE = PAGES.filter((page) => !page.noindex);

/** The page's own node: `WebPage`, or `FAQPage` where the questions are visible. */
function pageNode(page: PageGraph): Node | undefined {
  return page.nodes.find((n) => n['@type'] === 'WebPage' || n['@type'] === 'FAQPage');
}

function nodeOf(page: PageGraph, type: string): Node | undefined {
  return page.nodes.find((n) => n['@type'] === type);
}

/** The business is one entity with one `@id`; Home and Contact use its more specific type. */
function business(page: PageGraph): Node | undefined {
  return page.nodes.find(
    (n) => n['@type'] === 'Organization' || n['@type'] === 'ProfessionalService',
  );
}

const REQUIRED: Record<string, readonly string[]> = {
  Organization: ['@id', 'name', 'url', 'logo', 'description', 'founder', 'address', 'identifier'],
  ProfessionalService: [
    '@id',
    'name',
    'url',
    'logo',
    'description',
    'founder',
    'address',
    'identifier',
    'contactPoint',
    'areaServed',
    'knowsLanguage',
  ],
  WebSite: ['@id', 'url', 'name', 'publisher', 'inLanguage'],
  WebPage: ['@id', 'url', 'name', 'description', 'isPartOf', 'inLanguage'],
  FAQPage: ['@id', 'url', 'name', 'description', 'isPartOf', 'inLanguage', 'mainEntity'],
  BreadcrumbList: ['@id', 'itemListElement'],
  Person: ['@id', 'name', 'jobTitle', 'worksFor', 'knowsLanguage', 'knowsAbout', 'hasCredential'],
  SoftwareApplication: [
    '@id',
    'name',
    'applicationCategory',
    'description',
    'publisher',
    'featureList',
    'url',
  ],
  Service: ['@id', 'name', 'serviceType', 'description', 'provider', 'areaServed', 'url'],
};

/** Every `{"@id": …}` that points somewhere, anywhere in a node, however deeply nested. */
function references(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) references(item, into);
  } else if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value);
    const id = entries.find(([k]) => k === '@id')?.[1];
    if (typeof id === 'string' && entries.length === 1) into.add(id);
    for (const [, v] of entries) references(v, into);
  }
  return into;
}

test('the site built the pages this check reads', () => {
  // The 404 route is written twice per language: as `/404/index.html` for a client-side hop and
  // as `404.html` for the host's own error page. Neither is indexable.
  const routes = publishedRoutes().length;
  expect(INDEXABLE.length, 'indexable pages').toBe(routes);
  expect(PAGES.length, 'prerendered pages').toBe(routes + 2 * LANGS.length);
});

test('every indexable page carries exactly one JSON-LD block, holding one @graph', () => {
  const faults = INDEXABLE.filter((page) => page.blocks !== 1 || page.nodes.length < 3).map(
    (page) => `${page.path}: ${page.blocks} block(s), ${page.nodes.length} node(s)`,
  );
  expect(faults).toEqual([]);
  // A page that tells search engines not to index it makes no claims about itself either.
  expect(PAGES.filter((page) => page.noindex && page.blocks > 0).map((page) => page.path)).toEqual(
    [],
  );
});

test('every node has a known @type and a stable @id on our own origin', () => {
  const faults: string[] = [];
  for (const page of INDEXABLE) {
    const seen = new Set<string>();
    for (const node of page.nodes) {
      const id = node['@id'];
      if (!REQUIRED[node['@type']]) faults.push(`${page.path}: unexpected @type ${node['@type']}`);
      if (typeof id !== 'string' || !id.startsWith(`${ORIGIN}/`) || !id.includes('#')) {
        faults.push(`${page.path}: ${node['@type']} has no stable @id (${String(id)})`);
        continue;
      }
      if (seen.has(id)) faults.push(`${page.path}: two nodes share @id ${id}`);
      seen.add(id);
    }
  }
  expect(faults).toEqual([]);
});

test('every @id a page points at is a node defined somewhere on the site', () => {
  const defined = new Set(
    PAGES.flatMap((page) => page.nodes.map((node) => String(node['@id']))).filter(Boolean),
  );
  const faults: string[] = [];
  for (const page of INDEXABLE) {
    const own = new Set(page.nodes.map((node) => String(node['@id'])));
    for (const id of references(page.nodes)) {
      if (!defined.has(id)) faults.push(`${page.path}: @id ${id} is defined nowhere`);
      // A page's own nodes must be in its own graph; only the site-wide entities may be
      // described on another page (the founder lives on /about, not on all 52 pages).
      else if (!own.has(id) && !id.startsWith(`${ORIGIN}/#`)) {
        faults.push(`${page.path}: @id ${id} is outside this page's graph`);
      }
    }
  }
  expect(faults).toEqual([]);
});

test('inLanguage says the language the page is actually written in', () => {
  const faults: string[] = [];
  for (const page of INDEXABLE) {
    expect(page.htmlLang, `${page.path} <html lang>`).toBe(page.lang);
    for (const node of page.nodes) {
      const language = node['inLanguage'];
      if (language !== undefined && language !== page.htmlLang) {
        faults.push(`${page.path}: ${node['@type']} says inLanguage ${String(language)}`);
      }
    }
    for (const type of ['WebSite'] as const) {
      expect(nodeOf(page, type)?.['inLanguage'], `${page.path} ${type}`).toBe(page.lang);
    }
    expect(pageNode(page)?.['inLanguage'], `${page.path} page node`).toBe(page.lang);
  }
  expect(faults).toEqual([]);
});

test('every page describes the business, its language site and itself', () => {
  const faults: string[] = [];
  for (const page of INDEXABLE) {
    if (!business(page)) faults.push(`${page.path}: no Organization`);
    const site = nodeOf(page, 'WebSite');
    const self = pageNode(page);
    if (!site) faults.push(`${page.path}: no WebSite`);
    if (!self) faults.push(`${page.path}: no WebPage`);
    if (!site || !self) continue;
    const home = homeOf(page.lang);
    expect(site['@id'], `${page.path} WebSite`).toBe(`${home}#website`);
    expect(self['isPartOf'], `${page.path} isPartOf`).toEqual({ '@id': `${home}#website` });
    expect(self['url'], `${page.path} url`).toBe(
      isHome(page.path) ? home : `${ORIGIN}${page.path}`,
    );
    expect(String(self['@id']), `${page.path} @id`).toBe(`${String(self['url'])}#webpage`);
  }
  expect(faults).toEqual([]);
});

test('every page below its language home carries a breadcrumb that reads like the visible one', () => {
  const faults: string[] = [];
  for (const page of INDEXABLE) {
    const home = isHome(page.path);
    const crumbs = nodeOf(page, 'BreadcrumbList');
    if (home) {
      if (crumbs) faults.push(`${page.path}: a home page needs no BreadcrumbList`);
      expect(pageNode(page)?.['breadcrumb'], `${page.path} breadcrumb link`).toBeUndefined();
      continue;
    }
    if (!crumbs) {
      faults.push(`${page.path}: no BreadcrumbList`);
      continue;
    }
    expect(pageNode(page)?.['breadcrumb'], `${page.path} breadcrumb link`).toEqual({
      '@id': crumbs['@id'],
    });
    const items = crumbs['itemListElement'] as { position: number; name: string; item: string }[];
    expect(
      items.map((i) => i.position),
      `${page.path} positions`,
    ).toEqual(items.map((_, index) => index + 1));
    expect(items[0]!.item, `${page.path} first crumb`).toBe(homeOf(page.lang));
    expect(items[items.length - 1]!.item, `${page.path} last crumb`).toBe(`${ORIGIN}${page.path}`);
    for (const crumb of items) {
      if (!page.text.includes(crumb.name)) {
        faults.push(`${page.path}: crumb "${crumb.name}" is not on the page`);
      }
    }
  }
  expect(faults).toEqual([]);
});

test('every node carries the properties its type needs', () => {
  const faults: string[] = [];
  for (const page of INDEXABLE) {
    for (const node of page.nodes) {
      for (const key of REQUIRED[node['@type']] ?? []) {
        if (node[key] === undefined || node[key] === '' || (node[key] as unknown[])?.length === 0) {
          faults.push(`${page.path}: ${node['@type']} has no ${key}`);
        }
      }
    }
  }
  expect(faults).toEqual([]);
});

test('each extra type sits on the page that shows it, and nowhere else', () => {
  const where = (type: string) =>
    INDEXABLE.filter((page) => nodeOf(page, type))
      .map((page) => page.path)
      .sort();
  expect(where('ProfessionalService'), 'the business listing').toEqual([
    '/',
    '/ar',
    '/ar/contact',
    '/contact',
    '/nl',
    '/nl/contact',
  ]);
  expect(where('WebSite').length, 'the site, on every page').toBe(INDEXABLE.length);
  expect(where('Person'), 'the founder').toEqual(['/about', '/ar/about', '/nl/about']);
  expect(where('SoftwareApplication'), 'Avesta Proof').toEqual([
    '/ar/product',
    '/nl/product',
    '/product',
  ]);
  const services = where('Service');
  expect(services.length, 'one Service per service page per language').toBe(4 * LANGS.length);
  expect(
    services.every((path) => /^(\/nl|\/ar)?\/services\/[a-z-]+$/.test(path)),
    `Service markup outside a service page: ${services.join(', ')}`,
  ).toBe(true);
});

/** How a reader of each language sees a number: Arabic pages keep Latin digits. */
const NUMBER_LOCALE: Record<Lang, string> = { en: 'en-GB', nl: 'nl-NL', ar: 'ar-u-nu-latn' };

/**
 * Whether the page prints this amount as its own number. schema.org wants `1950`; the page shows
 * it grouped the way its language writes it. The amount must stand alone, so a `950` inside
 * `1,950` does not count.
 */
function prints(page: PageGraph, price: string): boolean {
  const amount = new Intl.NumberFormat(NUMBER_LOCALE[page.lang]).format(Number(price));
  return [price, amount].some((written) =>
    new RegExp(`(?<!\\d[.,]?)${written.replace('.', '\\.')}(?![.,]?\\d)`).test(page.text),
  );
}

test('no rating, no review, and no price or claim the page does not show', () => {
  const faults: string[] = [];
  for (const page of INDEXABLE) {
    const json = JSON.stringify(page.nodes);
    for (const banned of ['aggregateRating', 'ratingValue', 'reviewCount', '"review"', 'Review']) {
      if (json.includes(banned))
        faults.push(`${page.path}: ${banned} without a review on the page`);
    }
    for (const node of page.nodes) {
      const offer = node['offers'] as { price?: string } | undefined;
      if (offer?.price && !prints(page, offer.price)) {
        faults.push(`${page.path}: offers ${offer.price}, which the page never prints`);
      }
      // A street address is only published once the founder fills one in (F15).
      const address = node['address'] as { streetAddress?: string } | undefined;
      if (address?.streetAddress && !page.text.includes(address.streetAddress)) {
        faults.push(`${page.path}: a street address the page does not show`);
      }
    }
  }
  expect(faults).toEqual([]);
});

test('what Avesta Proof, the services and the questions claim is on the page', () => {
  const faults: string[] = [];
  for (const page of INDEXABLE) {
    const app = nodeOf(page, 'SoftwareApplication');
    for (const feature of (app?.['featureList'] as string[]) ?? []) {
      if (!page.text.includes(feature)) faults.push(`${page.path}: feature "${feature}" is hidden`);
    }
    if (app && !page.text.includes(String(app['description']))) {
      faults.push(`${page.path}: the Avesta Proof description is not on the page`);
    }
    // "Seven outputs from one run": the heading and the list say the same number.
    const outputs = (app?.['featureList'] as string[] | undefined)?.length;
    if (app && outputs !== 7) faults.push(`${page.path}: ${outputs} outputs, the page promises 7`);
    const service = nodeOf(page, 'Service');
    if (service && !page.text.includes(String(service['name']))) {
      faults.push(`${page.path}: the Service name is not on the page`);
    }
    const questions = (pageNode(page)?.['mainEntity'] as { name?: string }[] | undefined) ?? [];
    for (const question of Array.isArray(questions) ? questions : []) {
      if (question.name && !page.text.includes(question.name)) {
        faults.push(`${page.path}: question "${question.name}" is not visible`);
      }
    }
  }
  expect(faults).toEqual([]);
});

test('a Dutch page speaks Dutch in its JSON-LD too', () => {
  const english = new Map(
    INDEXABLE.filter((page) => page.lang === 'en').map((page) => [page.path, page]),
  );
  const home = english.get('/')!;
  const englishOrg = String(business(home)!['description']);
  const englishJob = String(nodeOf(english.get('/about')!, 'Person')!['jobTitle']);
  const faults: string[] = [];
  for (const page of INDEXABLE.filter((p) => p.lang === 'nl')) {
    if (String(business(page)!['description']) === englishOrg) {
      faults.push(`${page.path}: the Organization description is still English`);
    }
    const person = nodeOf(page, 'Person');
    if (person && String(person['jobTitle']) === englishJob) {
      faults.push(`${page.path}: the founder's job title is still English`);
    }
    // The page's own node repeats the page's own Dutch title and description.
    const self = pageNode(page)!;
    const html = readFileSync(`dist/avesta-web/browser${page.path}/index.html`, 'utf8');
    const title = /<title>([^<]*)<\/title>/.exec(html)![1]!.replace(/\s*\|\s*Avesta Tech\s*$/, '');
    if (decode(String(self['name'])) !== decode(title)) {
      faults.push(`${page.path}: WebPage name "${String(self['name'])}" is not the page title`);
    }
  }
  expect(faults).toEqual([]);
});

function decode(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, '\u00a0');
}
