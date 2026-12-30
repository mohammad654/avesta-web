/**
 * Every internal reference in the rendered HTML must point at something the build published: a
 * page, a file, or `#anchor` on the page itself. Links (`href`), images (`<img src>`) and the
 * social cards (`og:image`, absolute on our own origin) all count. Catches a link left behind
 * after a page or a service was switched off (`enabled: false`, brief 4), a card whose image was
 * never rendered, and any typo in a content href.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIST, domain, htmlFiles, pathOf } from './lib/site';

const pages = new Set(htmlFiles().map(pathOf));
const broken = new Map<string, Set<string>>();
const own = `https://${domain()}`;

/** Every internal path a page points at: links, image sources and the Open Graph card. */
function references(html: string): string[] {
  const hrefs = [...html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]!);
  const images = [...html.matchAll(/<img\b[^>]*\bsrc="(\/[^"]*)"/g)].map((m) => m[1]!);
  const cards = [...html.matchAll(/<meta property="og:image" content="([^"]*)"/g)]
    .map((m) => m[1]!)
    .filter((url) => url.startsWith(`${own}/`))
    .map((url) => url.slice(own.length));
  return [...hrefs, ...images, ...cards];
}

for (const file of htmlFiles()) {
  for (const href of references(readFileSync(file, 'utf8'))) {
    const target = href.split('#')[0]!.split('?')[0]!.replace(/\/$/, '') || '/';
    if (pages.has(target) || existsSync(join(DIST, target))) continue;
    if (!broken.has(target)) broken.set(target, new Set());
    broken.get(target)!.add(pathOf(file));
  }
}

if (broken.size) {
  const lines = [...broken].map(
    ([target, from]) =>
      `${target}  (linked from ${[...from].slice(0, 4).join(', ')}${from.size > 4 ? `, +${from.size - 4} more` : ''})`,
  );
  console.error(
    `Link check FAILED. ${broken.size} internal link target(s) missing:\n  ${lines.join('\n  ')}`,
  );
  process.exit(1);
}
console.log(
  `Link check passed: every link, image and social card on ${pages.size} pages resolves.`,
);
