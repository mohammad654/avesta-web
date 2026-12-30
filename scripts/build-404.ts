/**
 * Static hosts serve /404.html with HTTP 404 for unknown URLs (brief 5.1: 404 status).
 * One per language: /nl/404.html is what `_redirects` sends a wrong /nl/… URL to, so a Dutch
 * visitor never lands on an English error page.
 */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DIST, LANGS, pathIn } from './lib/site';

for (const lang of LANGS) {
  const route = pathIn('/404', lang.code);
  const source = join(DIST, `${route.slice(1)}/index.html`);
  if (!existsSync(source)) throw new Error(`Prerendered ${route} page missing`);
  const target = join(DIST, `${lang.prefix ? `${lang.prefix.slice(1)}/` : ''}404.html`);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  console.log(`${target.slice(DIST.length)} written`);
}
