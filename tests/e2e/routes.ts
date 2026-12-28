import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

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
