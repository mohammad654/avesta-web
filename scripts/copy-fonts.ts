/**
 * Builds the self-hosted WOFF2 files in public/assets/fonts and copies their licences.
 *
 * Two things were wrong with shipping @fontsource's files as they come: the @font-face rules in
 * src/styles/fonts.scss declare a narrow `unicode-range`, but the files carry the whole Latin
 * block, and one static file per weight meant seven downloads (126 kB, against a 100 kB budget).
 * So each family is taken from its variable release, the weight axis is cut down to the weights
 * the design uses, and the glyphs are subset to exactly what `unicode-range` allows: 84 kB.
 *
 * IBM Plex Sans Arabic (400, 500, 700) is subset to the Arabic range only and loaded only by the
 * Arabic pages (src/styles/rtl.scss), so no English or Dutch visitor downloads it.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import subsetFont from 'subset-font';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'public/assets/fonts');

type Axes = Record<string, number | { min: number; max: number }>;

interface Font {
  pkg: string;
  source: string;
  file: string;
  axes?: Axes;
  /** Characters to keep; the Latin set when absent. */
  text?: string;
}

const span = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)).join('');

/**
 * Arabic punctuation, letters and vowel marks, digits, the Persian and Kurdish letters a name
 * may carry, and the joiners. Kept in step with the `unicode-range` in src/styles/rtl.scss.
 */
const ARABIC = [
  span(0x060c, 0x060c),
  span(0x061b, 0x061f),
  span(0x0621, 0x0655),
  span(0x0660, 0x0671),
  'پچژڕڤکگڵۆیێە',
  span(0x200c, 0x200f),
].join('');

const ARABIC_FONTS: Font[] = [400, 500, 700].map((weight) => ({
  pkg: '@fontsource/ibm-plex-sans-arabic',
  source: `ibm-plex-sans-arabic-arabic-${weight}-normal.woff2`,
  file: `ibm-plex-sans-arabic-arabic-${weight}-normal.woff2`,
  text: ARABIC,
}));

/** Weight ranges follow src/styles/fonts.scss; Space Grotesk is used at 500 only. */
const FONTS: Font[] = [
  {
    pkg: '@fontsource-variable/cinzel',
    source: 'cinzel-latin-wght-normal.woff2',
    file: 'cinzel-latin-wght-normal.woff2',
    axes: { wght: { min: 500, max: 700 } },
  },
  {
    pkg: '@fontsource-variable/ibm-plex-sans',
    source: 'ibm-plex-sans-latin-wght-normal.woff2',
    file: 'ibm-plex-sans-latin-wght-normal.woff2',
    axes: { wght: { min: 400, max: 600 } },
  },
  {
    pkg: '@fontsource-variable/space-grotesk',
    source: 'space-grotesk-latin-wght-normal.woff2',
    file: 'space-grotesk-latin-500-normal.woff2',
    axes: { wght: 500 },
  },
  {
    pkg: '@fontsource/ibm-plex-mono',
    source: 'ibm-plex-mono-latin-400-normal.woff2',
    file: 'ibm-plex-mono-latin-400-normal.woff2',
  },
  ...ARABIC_FONTS,
];

/** Kept in step with the `unicode-range` in src/styles/fonts.scss. */
const RANGES: [start: number, end: number][] = [
  [0x0000, 0x00ff],
  [0x0131, 0x0131],
  [0x0152, 0x0153],
  [0x02bb, 0x02bc],
  [0x02c6, 0x02c6],
  [0x02da, 0x02da],
  [0x02dc, 0x02dc],
  [0x0304, 0x0304],
  [0x0308, 0x0308],
  [0x0329, 0x0329],
  [0x2000, 0x206f],
  [0x20ac, 0x20ac],
  [0x2122, 0x2122],
  [0x2191, 0x2191],
  [0x2193, 0x2193],
  [0x2212, 0x2212],
  [0x2215, 0x2215],
  [0xfeff, 0xfeff],
  [0xfffd, 0xfffd],
];

const wanted = RANGES.flatMap(([from, to]) =>
  Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)),
).join('');

mkdirSync(out, { recursive: true });
let total = 0;
for (const { pkg, source, file, axes, text } of FONTS) {
  const dir = join(root, 'node_modules', pkg);
  const bytes = readFileSync(join(dir, 'files', source));
  const subset = await subsetFont(bytes, text ?? wanted, {
    targetFormat: 'woff2',
    variationAxes: axes,
    noHinting: text !== undefined,
  });
  writeFileSync(join(out, file), subset);
  total += subset.length;
  const kb = (n: number) => `${(n / 1024).toFixed(1)} kB`;
  console.log(`${file}: ${kb(bytes.length)} -> ${kb(subset.length)}`);

  const family = pkg.split('/')[1];
  const licence = ['LICENSE', 'LICENSE.md', 'OFL.txt'].map((f) => join(dir, f)).find(existsSync);
  if (licence) copyFileSync(licence, join(out, `${family}-LICENSE.txt`));
}
console.log(`fonts written to ${out}; ${(total / 1024).toFixed(1)} kB (budget: 100 kB per page)`);
