/**
 * Gives every Arabic page its own font preloads. `src/index.html` is one file for all languages
 * and preloads the Latin faces; an Arabic page does not use Space Grotesk (a preload would
 * download it for nothing) and does need the Arabic body and heading weights early.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { htmlFiles, pathOf } from './lib/site';

const preload = (file: string) =>
  `<link rel="preload" href="/assets/fonts/${file}" as="font" type="font/woff2" crossorigin="">`;
const ARABIC = [400, 700]
  .map((weight) => preload(`ibm-plex-sans-arabic-arabic-${weight}-normal.woff2`))
  .join('');
const UNUSED = /<link[^>]+href="\/assets\/fonts\/space-grotesk[^"]*"[^>]*>/;

let count = 0;
for (const file of htmlFiles()) {
  if (!/^\/ar(\/|$)/.test(pathOf(file))) continue;
  const html = readFileSync(file, 'utf8');
  if (!UNUSED.test(html)) throw new Error(`${file}: the Space Grotesk preload is gone or renamed`);
  writeFileSync(file, html.replace(UNUSED, ARABIC));
  count += 1;
}
console.log(`Arabic font preloads written on ${count} pages.`);
