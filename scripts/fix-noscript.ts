/**
 * Restores the `<noscript>` blocks in the prerendered pages.
 *
 * Angular's prerenderer parses `index.html` and serialises the result with scripting enabled, so
 * everything inside `<noscript>` comes out as *text*: `&lt;style&gt;…` instead of `<style>…`. The
 * fallback styles and the fallback copy then never apply, and a visitor without JavaScript sees
 * the interactive layout with nothing to drive it (go-live finding F41). `index.csr.html` keeps
 * the markup, which is how we know the build is right and only the serialisation is wrong.
 *
 * The content is ours — it comes from `src/index.html` and from component templates — so this
 * only undoes the escaping, and then checks that nothing escaped is left.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { DIST, htmlFiles, pathOf } from './lib/site';

const NOSCRIPT = /<noscript>([\s\S]*?)<\/noscript>/g;

function unescapeMarkup(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

const files = htmlFiles();
if (files.length === 0) throw new Error(`No prerendered pages in ${DIST}`);

let repaired = 0;
const withoutFallback: string[] = [];
for (const file of files) {
  const html = readFileSync(file, 'utf8');
  const blocks = [...html.matchAll(NOSCRIPT)];
  if (blocks.length === 0) {
    withoutFallback.push(pathOf(file));
    continue;
  }
  const fixed = html.replace(
    NOSCRIPT,
    (_, body: string) => `<noscript>${unescapeMarkup(body)}</noscript>`,
  );
  if (fixed === html) continue;
  if (/<noscript>[\s\S]*?&lt;[\s\S]*?<\/noscript>/.test(fixed)) {
    throw new Error(`Escaped markup left inside <noscript> in ${pathOf(file)}`);
  }
  writeFileSync(file, fixed);
  repaired++;
}

if (withoutFallback.length > 0) {
  throw new Error(
    `Pages prerendered without the <noscript> fallback: ${withoutFallback.join(', ')}`,
  );
}
console.log(`<noscript> fallback restored on ${repaired} of ${files.length} prerendered pages.`);
