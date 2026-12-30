/**
 * sitemap.xml and robots.txt from the route list (brief 5.4). STAGING=1 → Disallow: /.
 * Every URL carries an `xhtml:link` for each language, read from `content/route-map.json`, so
 * the sitemap, the hreflang links in the HTML and the language switch all say the same thing.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIST, LANGS, domain, gitDate, pathIn, routes } from './lib/site';

const origin = `https://${domain()}`;
const loc = (path: string) => `${origin}${path === '/' ? '/' : path}`;

const urls = routes()
  .filter((r) => !r.noindex)
  .map((r) => {
    const alternates = LANGS.map(
      (lang) =>
        `    <xhtml:link rel="alternate" hreflang="${lang.code}" href="${loc(pathIn(r.path, lang.code))}"/>`,
    );
    alternates.push(
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${loc(pathIn(r.path, 'en'))}"/>`,
    );
    return (
      `  <url>\n    <loc>${loc(r.path)}</loc>\n    <lastmod>${gitDate(r.source)}</lastmod>\n` +
      `    <priority>${r.priority.toFixed(1)}</priority>\n${alternates.join('\n')}\n  </url>`
    );
  });

writeFileSync(
  join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`,
);

const staging = process.env['STAGING'] === '1';
const robots = staging
  ? 'User-agent: *\nDisallow: /\n'
  : `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${origin}/sitemap.xml\n`;
writeFileSync(join(DIST, 'robots.txt'), robots);
console.log(
  `sitemap.xml: ${urls.length} URLs in ${LANGS.length} languages; robots.txt (${staging ? 'staging, noindex' : 'production'})`,
);
