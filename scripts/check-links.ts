/**
 * Every internal link in the rendered HTML must point at something the build published: a page,
 * a file, or `#anchor` on the page itself. Catches a link left behind after a page or a service
 * was switched off (`enabled: false`, brief 4), and any typo in a content href.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIST, htmlFiles, pathOf } from './lib/site';

const pages = new Set(htmlFiles().map(pathOf));
const broken = new Map<string, Set<string>>();

for (const file of htmlFiles()) {
  const html = readFileSync(file, 'utf8');
  for (const match of html.matchAll(/href="(\/[^"]*)"/g)) {
    const href = match[1]!;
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
console.log(`Link check passed: every internal link on ${pages.size} pages resolves.`);
