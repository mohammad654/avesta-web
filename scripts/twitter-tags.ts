/**
 * Writes the `twitter:*` card tags of each prerendered page from its own `og:*` tags. Done here,
 * not in `SeoService`: a crawler reads the static HTML, and the initial JavaScript has no room.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { htmlFiles } from './lib/site';

for (const file of htmlFiles()) {
  const html = readFileSync(file, 'utf8');
  const tags = [
    ...html.matchAll(/<meta property="og:(title|description|image|image:alt)" content="([^"]*)">/g),
  ]
    .map((m) => `<meta name="twitter:${m[1]}" content="${m[2]}">`)
    .join('');
  writeFileSync(
    file,
    html.replace('</head>', () => `${tags}</head>`),
  );
}
console.log('twitter:* card tags written from the og:* tags.');
