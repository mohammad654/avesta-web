import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/** All indexable routes, read from the built sitemap (so e2e covers exactly what is published). */
export function publishedRoutes(): string[] {
  const xml = readFileSync(join(__dirname, '../../dist/avesta-web/browser/sitemap.xml'), 'utf8');
  return [...xml.matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!);
}

/**
 * Every route the site is meant to publish, built from the route table and the content files
 * rather than from the build output, so a route that failed to prerender is caught. The rows of
 * go-live/COVERAGE.md are these paths in each language.
 */
export function expectedRoutes(): string[] {
  const content = join(__dirname, '../../content');
  const pages = [
    '/',
    '/product',
    '/product/sample-report',
    '/product/standards',
    '/services',
    '/pricing',
    '/how-it-works',
    '/cra-readiness',
    '/trust',
    '/about',
    '/freelance',
    '/contact',
  ];
  const services: { services: { slug: string; href?: string }[] } = JSON.parse(
    readFileSync(join(content, 'services.json'), 'utf8'),
  );
  const legal = readdirSync(join(content, 'pages'))
    .filter((f) => f.startsWith('legal-'))
    .map((f) => `/legal/${f.slice('legal-'.length, -'.json'.length)}`);
  return [
    ...pages,
    ...services.services.filter((s) => !s.href).map((s) => `/services/${s.slug}`),
    ...legal.sort(),
    '/404',
  ];
}

/**
 * The built site as the host serves it. These helpers mirror `scripts/lib/site.ts`, which
 * Playwright cannot import: the build scripts are ES modules and the tests run as CommonJS.
 */
export const DIST = join(__dirname, '../../dist/avesta-web/browser');
export const CONTENT = join(__dirname, '../../content');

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

/** dist/.../product/index.html → /product */
export function pathOf(file: string): string {
  const rel = relative(DIST, file).replace(/\\/g, '/');
  if (rel === 'index.html') return '/';
  if (rel === '404.html') return '/404.html';
  return '/' + rel.replace(/\/index\.html$/, '');
}

/** Visible text of a rendered page: scripts, styles and tags removed, entities decoded. */
export function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

export function jsonLdBlocks(html: string): string[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => m[1] ?? '',
  );
}
