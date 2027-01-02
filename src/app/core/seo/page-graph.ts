import { FaqItem, Page, Seo, Service, SiteSettings } from '../content/content.models';
import { toPlainText } from '../content/inline-markup';
import { Locale } from '../i18n/locale';
import { Crumb } from './breadcrumb-trail';
import {
  SchemaCopy,
  breadcrumbList,
  organization,
  pageGraph,
  person,
  service,
  softwareApplication,
  webPage,
  website,
} from './json-ld.builders';
import { JsonLd, founderId, serviceId, softwareId } from './json-ld.ids';

/**
 * One `@graph` per page (phase schema): `Organization`, the language's `WebSite`, the page's own
 * `WebPage` and, below Home, its `BreadcrumbList`, plus whatever the page is about. Pure: the
 * caller passes everything, so the whole graph is testable without a DOM.
 */
export interface GraphContext {
  readonly site: SiteSettings;
  readonly copy: SchemaCopy;
  readonly locale: Locale;
  /** Home page of the language being rendered (`/` or `/nl/`). */
  readonly homePath: string;
  /** Contact page of the language being rendered. */
  readonly contactPath: string;
}

/** What every page contributes to its own node, whatever kind of page it is. */
export interface PageCommon {
  /** The page title without the brand suffix. */
  readonly name: string;
  readonly trail: readonly Crumb[];
  /** The FAQ items the page actually shows. */
  readonly faq: readonly FaqItem[];
}

/** Home and Contact show the contact details and the service area; see `organization`. */
function isBusinessPage(ctx: GraphContext, path: string): boolean {
  return path === ctx.homePath || path === ctx.contactPath;
}

function shell(ctx: GraphContext, seo: Seo, common: PageCommon, about?: string): JsonLd[] {
  const nodes: JsonLd[] = [
    organization(ctx.site, ctx.copy, isBusinessPage(ctx, seo.path)),
    website(ctx.site, ctx.locale, ctx.homePath),
    webPage(ctx.site, {
      seo,
      name: common.name,
      locale: ctx.locale,
      homePath: ctx.homePath,
      hasBreadcrumb: common.trail.length > 0,
      faq: common.faq,
      about,
    }),
  ];
  if (common.trail.length) nodes.push(breadcrumbList(ctx.site, common.trail));
  return nodes;
}

export function graphForPage(ctx: GraphContext, page: Page, common: PageCommon): JsonLd {
  const kinds = page.seo.schema ?? [];
  const about = kinds.includes('person')
    ? founderId(ctx.site)
    : kinds.includes('softwareApplication') || kinds.includes('aboutSoftware')
      ? softwareId(ctx.site)
      : undefined;
  const nodes = shell(ctx, page.seo, common, about);
  if (kinds.includes('person')) nodes.push(person(ctx.site, ctx.copy));
  if (kinds.includes('softwareApplication')) {
    nodes.push(
      softwareApplication(ctx.site, { description: heroSub(page), featureList: outputsOf(page) }),
    );
  }
  return pageGraph(nodes);
}

export function graphForService(ctx: GraphContext, item: Service, common: PageCommon): JsonLd {
  const nodes = shell(ctx, item.seo, common, serviceId(ctx.site, item.seo.path));
  nodes.push(service(ctx.site, item));
  return pageGraph(nodes);
}

/** The product page's own hero paragraph: the description a reader sees, in their language. */
function heroSub(page: Page): string {
  const hero = page.sections.find((s) => s.kind === 'hero');
  return hero?.kind === 'hero' ? toPlainText(hero.sub) : '';
}

/**
 * The visible "Seven outputs from one run" line of the product page, one feature per item, so
 * the `featureList` is the list the page itself prints — in the page's own language, and unable
 * to drift from it. An item stops at its first full stop: "… CRA technical-file draft. PDF on
 * request." is one output followed by an aside, not two outputs.
 */
function outputsOf(page: Page): string[] {
  const section = page.sections.find((s) => s.kind === 'richText' && s.id === 'outputs');
  if (section?.kind !== 'richText') return [];
  return toPlainText(section.paragraphs.join(' '))
    .split('·')
    .map((part) => part.split('. ')[0]!.trim().replace(/\.$/, ''))
    .filter((part) => part.length > 0);
}
