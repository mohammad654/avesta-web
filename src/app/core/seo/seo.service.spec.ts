import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Page } from '../content/content.models';
import { testProviders } from '../../testing/test-providers';
import { SeoService } from './seo.service';

const page: Page = {
  id: 'pricing',
  seo: {
    title: 'Pricing per product, not per developer | Avesta Tech',
    description: 'Plans priced per product.',
    path: '/pricing',
    breadcrumb: 'Pricing',
  },
  sections: [
    {
      kind: 'hero',
      id: 'hero',
      heading: 'Priced per product, not per developer.',
      sub: 's',
      ctas: [],
    },
    { kind: 'faq', id: 'faq', heading: 'FAQ', faqIds: ['P1', 'P2'] },
  ],
};

describe('SeoService (brief 5.2, 5.3)', () => {
  async function head() {
    TestBed.configureTestingModule({ providers: testProviders() });
    await TestBed.inject(SeoService).applyPage(page);
    return TestBed.inject(DOCUMENT).head;
  }

  it('writes title, description, canonical, hreflang, Open Graph and robots', async () => {
    const h = await head();
    expect(TestBed.inject(DOCUMENT).title).toBe(page.seo.title);
    expect(h.querySelector('meta[name=description]')!.getAttribute('content')).toBe(
      'Plans priced per product.',
    );
    expect(h.querySelector('link[rel=canonical]')!.getAttribute('href')).toBe(
      'https://[DOMAIN]/pricing',
    );
    // One hreflang per language plus x-default, each pointing at the twin page.
    expect(
      [...h.querySelectorAll('link[rel=alternate]')].map((l) => [
        l.getAttribute('hreflang'),
        l.getAttribute('href'),
      ]),
    ).toEqual([
      ['en', 'https://[DOMAIN]/pricing'],
      ['x-default', 'https://[DOMAIN]/pricing'],
      ['nl', 'https://[DOMAIN]/nl/pricing'],
      ['ar', 'https://[DOMAIN]/ar/pricing'],
    ]);
    expect(h.querySelector('meta[property="og:title"]')!.getAttribute('content')).toBe(
      'Pricing per product, not per developer',
    );
    expect(h.querySelector('meta[property="og:image"]')!.getAttribute('content')).toBe(
      'https://[DOMAIN]/og/pricing.png',
    );
    expect(h.querySelector('meta[property="og:image:alt"]')!.getAttribute('content')).toBe(
      'Avesta Tech: Priced per product, not per developer.',
    );
    // One og:locale:alternate per other language, and only one after a second page.
    expect(
      [...h.querySelectorAll('meta[property="og:locale:alternate"]')].map((m) =>
        m.getAttribute('content'),
      ),
    ).toEqual(['nl_NL', 'ar_AR']);
    expect(h.querySelector('meta[name=robots]')!.getAttribute('content')).toContain(
      'index, follow',
    );
  });

  it('adds one @graph holding the business, the site, the page and its trail', async () => {
    const blocks = [...(await head()).querySelectorAll('script[type="application/ld+json"]')].map(
      (s) => s.textContent ?? '',
    );
    expect(blocks, 'one JSON-LD block per page').toHaveLength(1);
    expect(blocks[0]).not.toMatch(/\[[A-Z0-9_]+\]/);
    const graph = JSON.parse(blocks[0]!) as { '@graph': { '@type': string; '@id': string }[] };
    expect(graph['@graph'].map((node) => node['@type'])).toEqual([
      'Organization',
      'WebSite',
      // The page shows its questions, so its own node is the FAQPage.
      'FAQPage',
      'BreadcrumbList',
    ]);
    // This fixture leaves [DOMAIN] unfilled, so every @id and every URL built from it is
    // dropped rather than published as a guess. The @ids of a filled site are checked in
    // page-graph.spec.ts and, on the built pages, in tests/e2e/schema.spec.ts.
    expect(graph['@graph'].map((node) => node['@id'])).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('replaces previous JSON-LD and marks noindex pages', async () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const seo = TestBed.inject(SeoService);
    await seo.applyPage(page);
    await seo.applyPage({ ...page, seo: { ...page.seo, noindex: true, path: '/404' } });
    const h = TestBed.inject(DOCUMENT).head;
    expect(h.querySelectorAll('script[data-seo]')).toHaveLength(0);
    expect(h.querySelectorAll('meta[property="og:locale:alternate"]')).toHaveLength(2);
    expect(h.querySelector('meta[name=robots]')!.getAttribute('content')).toBe('noindex, follow');
  });
});
