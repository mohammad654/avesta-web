import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/** All indexable routes, read from the built sitemap (so e2e covers exactly what is published). */
export function publishedRoutes(): string[] {
  const xml = readFileSync(join(__dirname, '../../dist/avesta-web/browser/sitemap.xml'), 'utf8');
  return [...xml.matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!);
}

/** The languages the site publishes, in the order the switch shows them. */
export const LANGS = ['en', 'nl', 'ar'] as const;
export type Lang = (typeof LANGS)[number];

/** One URL per language. */
type Urls = Record<Lang, string>;

interface RouteMap {
  pages: Urls[];
  patterns: (Urls & { slugs: Partial<Record<Lang, Record<string, string>>> })[];
}

/** `content/route-map.json`: the one table the app, the sitemap and these tests all read. */
function routeMap(): RouteMap {
  return readContent<RouteMap>('route-map.json');
}

/** The same page in another language, straight from the mapping table. */
export function pathIn(path: string, lang: Lang): string {
  const map = routeMap();
  const bare = path.replace(/\/+$/, '') || '/';
  const row = map.pages.find((p) => LANGS.some((side) => tidy(p[side]) === bare));
  if (row) return row[lang];
  for (const pattern of map.patterns) {
    for (const side of LANGS) {
      const base = tidy(pattern[side]);
      if (!bare.startsWith(`${base}/`)) continue;
      const slug = bare.slice(base.length + 1);
      const own = pattern.slugs[side] ?? {};
      const en = Object.entries(own).find(([, translated]) => translated === slug)?.[0] ?? slug;
      return `${tidy(pattern[lang])}/${pattern.slugs[lang]?.[en] ?? en}`;
    }
  }
  return lang === 'en' ? bare : `/${lang}${bare === '/' ? '/' : bare}`;
}

function tidy(path: string): string {
  return path.replace(/\/+$/, '') || '/';
}

/**
 * Every route the site is meant to publish, in every language, built from the route table and
 * the content files rather than from the build output, so a route that failed to prerender is
 * caught. The rows of go-live/COVERAGE.md are these paths.
 */
export function expectedRoutes(lang: Lang = 'en'): string[] {
  const pages = routeMap()
    .pages.map((p) => p[lang])
    .filter((p) => p !== pathIn('/404', lang));
  const services: { services: { slug: string; href?: string }[] } = readContent(
    lang === 'en' ? 'services.json' : `${lang}/services.json`,
  );
  return [
    ...pages,
    ...services.services
      .filter((s) => !s.href)
      .map((s) => pathIn(`/services/${s.slug}`, lang))
      .sort(),
    pathIn('/404', lang),
  ];
}

/** Every route of every language, for a test that loops over the whole site. */
export function allExpectedRoutes(): { lang: Lang; path: string }[] {
  return LANGS.flatMap((lang) => expectedRoutes(lang).map((path) => ({ lang, path })));
}

/**
 * The built site as the host serves it. These helpers mirror `scripts/lib/site.ts`, which
 * Playwright cannot import: the build scripts are ES modules and the tests run as CommonJS.
 */
export const DIST = join(__dirname, '../../dist/avesta-web/browser');
export const CONTENT = join(__dirname, '../../content');

/**
 * The Arabic copy is still the English draft until the Arabic copy job rewrites it. Checks that
 * only make sense on Arabic text ask this first, and switch themselves on with the first title.
 */
export function arabicIsWritten(): boolean {
  const title = readContent<{ seo: { title: string } }>('ar/pages/pricing.json').seo.title;
  return /\p{Script=Arabic}/u.test(title);
}

export function readContent<T>(file: string): T {
  return JSON.parse(readFileSync(join(CONTENT, file), 'utf8')) as T;
}

/** Rendered pages (downloads under /assets are not pages). */
export function htmlFiles(dir = DIST): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'assets' ? [] : htmlFiles(full);
    return entry.name.endsWith('.html') && entry.name !== 'index.csr.html' ? [full] : [];
  });
}

/** Every text file the host serves: pages, bundles, sitemap, robots, headers, security.txt. */
export function publishedFiles(dir = DIST): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return publishedFiles(full);
    return /\.(html|js|css|xml|txt|json|map)$|^_(headers|redirects)$/.test(entry.name)
      ? [full]
      : [];
  });
}

/** /product → dist/.../product/index.html; / → index.html; /nl/ → nl/index.html */
export function distFileFor(path: string): string {
  const clean = (path.replace(/\/+$/, '') || '/').slice(1);
  return join(DIST, clean ? `${clean}/index.html` : 'index.html');
}

/** The language a published URL belongs to. */
export function langOf(path: string): Lang {
  return LANGS.find((l) => l !== 'en' && (path === `/${l}` || path.startsWith(`/${l}/`))) ?? 'en';
}

/** dist/.../product/index.html → /product */
export function pathOf(file: string): string {
  const rel = relative(DIST, file).replace(/\\/g, '/');
  if (rel === 'index.html') return '/';
  if (rel === '404.html') return '/404.html';
  return '/' + rel.replace(/\/index\.html$/, '');
}

/** Visible text of a rendered page: scripts, styles and tags removed, entities decoded. */
export function visibleText(html: string): string {
  return (
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      // <bdi> wraps Latin runs on Arabic pages, inside a word's own spacing: drop, do not space.
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\/?bdi[^>]*>/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&#x27;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
  );
}

export function jsonLdBlocks(html: string): string[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => m[1] ?? '',
  );
}
