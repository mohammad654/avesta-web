/**
 * Performance budgets (prompt 12A.4) on the built output. Sizes are gzip, which is what reaches
 * the browser, except images and fonts, which are already compressed. Fails the build when any
 * budget is exceeded. Page weight per route is checked by Lighthouse CI (lighthouserc.json).
 *
 * Fonts are budgeted per page, and a page only ever downloads the faces of its language:
 * English and Dutch pages the Latin files; Arabic pages the Arabic files plus Cinzel and Plex
 * Sans for Latin names and digits (src/styles/rtl.scss). tests/e2e/arabic.spec.ts measures the
 * real downloads against the same number.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { DIST } from './lib/site';

const KB = 1024;
const IMAGE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg']);

const BUDGETS = {
  initialJs: 120 * KB,
  lazyChunk: 40 * KB,
  totalCss: 30 * KB,
  image: 150 * KB,
  fonts: 100 * KB,
};

const gz = (file: string) => gzipSync(readFileSync(file), { level: 9 }).length;
const size = (file: string) => statSync(file).size;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const files = walk(DIST);
const home = readFileSync(join(DIST, 'index.html'), 'utf8');
const initialJs = new Set(
  [...home.matchAll(/(?:href|src)="\/?((?:main|chunk)-[^"]+\.js)"/g)].map((m) => join(DIST, m[1]!)),
);
const rootJs = files.filter((f) => f.endsWith('.js') && !f.includes('/assets/'));
const lazyJs = rootJs.filter((f) => !initialJs.has(f));
const largestLazy = lazyJs.map((f) => ({ f, bytes: gz(f) })).sort((a, b) => b.bytes - a.bytes)[0];
const images = files.filter((f) => IMAGE_TYPES.has(extname(f)));
const largestImage = images
  .map((f) => ({ f, bytes: size(f) }))
  .sort((a, b) => b.bytes - a.bytes)[0];
const sum = (list: string[], measure: (f: string) => number) =>
  list.reduce((total, f) => total + measure(f), 0);

const cssFiles = files.filter((f) => f.endsWith('.css'));
const fontFiles = files.filter((f) => f.endsWith('.woff2'));
const arabic = fontFiles.filter((f) => /sans-arabic/.test(f));
const latin = fontFiles.filter((f) => !arabic.includes(f));
const onArabic = [...arabic, ...latin.filter((f) => /cinzel|ibm-plex-sans-latin/.test(f))];
const lazyLabel = `largest lazy chunk (gzip, ${name(largestLazy?.f)})`;

const rows: [name: string, bytes: number, limit: number][] = [
  ['initial JS (gzip)', sum([...initialJs], gz), BUDGETS.initialJs],
  [lazyLabel, largestLazy?.bytes ?? 0, BUDGETS.lazyChunk],
  ['total CSS (gzip)', sum(cssFiles, gz), BUDGETS.totalCss],
  [`largest image (${name(largestImage?.f)})`, largestImage?.bytes ?? 0, BUDGETS.image],
  ['fonts per English or Dutch page', sum(latin, size), BUDGETS.fonts],
  ['fonts per Arabic page', sum(onArabic, size), BUDGETS.fonts],
];

function name(file: string | undefined): string {
  return file ? relative(DIST, file) : 'none';
}

let failed = false;
for (const [label, bytes, limit] of rows) {
  const ok = bytes <= limit;
  failed ||= !ok;
  console.log(
    `${ok ? 'pass' : 'FAIL'}  ${label}: ${(bytes / KB).toFixed(1)} kB (limit ${limit / KB})`,
  );
}
if (failed) {
  console.error('\nA performance budget is exceeded. See FIXING.md, "Lighthouse budget exceeded".');
  process.exit(1);
}
