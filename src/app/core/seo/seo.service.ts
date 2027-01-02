import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { CONTENT_PROVIDER } from '../content/content-provider.token';
import { APP_LANGUAGE, DEFAULT_LOCALE, LANGUAGES } from '../i18n/locale';
import { alternates, pathIn } from '../i18n/route-map';
import { Page, Seo, Service } from '../content/content.models';
import { toPlainText } from '../content/inline-markup';
import { JsonLd, absoluteUrl, origin } from './json-ld.ids';
import type { GraphContext, PageCommon } from './page-graph';
import { Crumb, breadcrumbTrail } from './breadcrumb-trail';

/** Every title ends in the brand (go-live phase seo); the social card drops it. */
const SUFFIX = /\s*\|\s*Avesta Tech\s*$/;

/** Writes all head tags (brief 5.2) and JSON-LD (5.3). Runs in the route resolver, so prerender captures it. */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly content = inject(CONTENT_PROVIDER);
  private readonly language = inject(APP_LANGUAGE);
  private readonly trailState = signal<readonly Crumb[]>([]);
  /** The current page's breadcrumb trail, set with the head tags (empty on Home and 404). */
  readonly trail = this.trailState.asReadonly();
  private graphRequest = 0;

  applyPage(page: Page): Promise<void> {
    const faqIds = page.sections.flatMap((s) => (s.kind === 'faq' ? s.faqIds : []));
    const hero = page.sections.find((s) => s.kind === 'hero');
    const h1 = hero?.kind === 'hero' ? hero.heading : page.seo.title;
    const common = this.common(page.seo, faqIds);
    this.apply(page.seo, h1);
    return this.setJsonLd(page.seo, (g) => g.graphForPage(this.graphContext(), page, common));
  }

  applyService(item: Service): Promise<void> {
    const common = this.common(item.seo, item.faqIds);
    this.apply(item.seo, item.name);
    return this.setJsonLd(item.seo, (g) => g.graphForService(this.graphContext(), item, common));
  }

  /** The breadcrumb trail and the FAQ items, which every page's node needs. */
  private common(seo: Seo, faqIds: readonly string[]): PageCommon {
    const trail = breadcrumbTrail(
      seo,
      this.content.chrome().microcopy.breadcrumbHome,
      ogTitle(seo),
      pathIn('/', this.language.code),
    );
    this.trailState.set(trail);
    return {
      name: ogTitle(seo),
      trail,
      faq: faqIds.length ? this.content.faq(faqIds) : [],
    };
  }

  private graphContext(): GraphContext {
    const locale = this.language.code;
    return {
      site: this.content.site(),
      copy: this.content.chrome().schema,
      locale,
      homePath: pathIn('/', locale),
      contactPath: pathIn('/contact', locale),
    };
  }

  private apply(seo: Seo, h1: string): void {
    const site = this.content.site();
    const url = absoluteUrl(site, seo.path);
    const slug = ogSlug(seo.path);
    const image = seo.ogImage ?? `${origin(site)}/og/${slug}.png`;
    const description = toPlainText(seo.description);

    this.title.setTitle(seo.title);
    this.setName('description', description);
    this.setName(
      'robots',
      seo.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    );
    this.setProperty('og:title', ogTitle(seo));
    this.setProperty('og:description', description);
    this.setProperty('og:url', url);
    this.setProperty('og:image', image);
    this.setProperty('og:image:alt', seo.ogImageAlt ?? `Avesta Tech: ${toPlainText(h1)}`);
    this.setProperty('og:locale', this.language.ogLocale);
    this.setAlternateLocales();
    this.setLink('canonical', url);
    // One hreflang per language, pointing at the twin page from content/route-map.json, plus
    // x-default on the English page: the reciprocal set Google asks for.
    for (const { language, path } of alternates(seo.path)) {
      this.setLink('alternate', absoluteUrl(site, path), language.code);
      if (language.code === DEFAULT_LOCALE) {
        this.setLink('alternate', absoluteUrl(site, path), 'x-default');
      }
    }
  }

  private setName(name: string, content: string): void {
    this.meta.updateTag({ name, content }, `name="${name}"`);
  }

  /** One `og:locale:alternate` per other language, replaced (not appended) on every page. */
  private setAlternateLocales(): void {
    this.doc.head
      .querySelectorAll('meta[property="og:locale:alternate"]')
      .forEach((node) => node.remove());
    for (const other of LANGUAGES.filter((l) => l.code !== this.language.code)) {
      const tag = this.doc.createElement('meta');
      tag.setAttribute('property', 'og:locale:alternate');
      tag.setAttribute('content', other.ogLocale);
      this.doc.head.appendChild(tag);
    }
  }

  private setProperty(property: string, content: string): void {
    this.meta.updateTag({ property, content }, `property="${property}"`);
  }

  private setLink(rel: string, href: string, hreflang?: string): void {
    const selector = hreflang ? `link[rel="${rel}"][hreflang="${hreflang}"]` : `link[rel="${rel}"]`;
    let link = this.doc.head.querySelector<HTMLLinkElement>(selector);
    if (!link) {
      link = this.doc.createElement('link');
      link.setAttribute('rel', rel);
      if (hreflang) link.setAttribute('hreflang', hreflang);
      this.doc.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }

  /**
   * One block per page, holding one `@graph`; a noindex page gets none. The builders are not in
   * the first download (initial JS budget): the prerender waits for them, and so does the route.
   */
  private async setJsonLd(seo: Seo, build: (graphs: Graphs) => JsonLd): Promise<void> {
    this.doc.head.querySelectorAll('script[data-seo]').forEach((node) => node.remove());
    const request = ++this.graphRequest;
    if (seo.noindex) return;
    const [graphs, { sanitizeJsonLd }] = await Promise.all([
      import('./page-graph'),
      import('./json-ld.sanitize'),
    ]);
    // A later page may have been applied while the builders were on their way.
    if (request !== this.graphRequest) return;
    const clean = sanitizeJsonLd(build(graphs));
    if (!clean) return;
    const script = this.doc.createElement('script');
    script.setAttribute('type', 'application/ld+json');
    script.setAttribute('data-seo', '');
    script.textContent = JSON.stringify(clean).replace(/</g, '\\u003c');
    this.doc.head.appendChild(script);
  }
}

type Graphs = typeof import('./page-graph');

/** `/` → "home", `/nl/` → "nl", `/product/sample-report` → "product-sample-report". */
function ogSlug(path: string): string {
  const clean = path.replace(/\/+$/, '');
  return clean ? clean.slice(1).replace(/\//g, '-') : 'home';
}

function ogTitle(seo: Seo): string {
  return seo.ogTitle ?? seo.title.replace(SUFFIX, '');
}
