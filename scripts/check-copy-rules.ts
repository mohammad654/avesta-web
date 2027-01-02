/**
 * Brief 8.2 copy rules on the rendered HTML, in every language the site publishes:
 *  1. no "certified", "compliant", "guaranteed", "100% secure", "military-grade" and their
 *     Dutch and Arabic equivalents (except FAQ G2 and the legal pages);
 *  2. the founder's closing line exactly once per language, on that language's Home only;
 *  3. pages with CRA dates or amounts carry the "verify with counsel" footnote.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTENT, htmlFiles, pathOf, readJson, visibleText } from './lib/site';

/** The Arabic closing line is read from its Home file, so a rewrite of the copy stays checked. */
const arabicHome = readJson<{ sections: { kind: string; line?: string }[] }>(
  join(CONTENT, 'ar/pages/home.json'),
);
const CLOSING_AR = arabicHome.sections.find((s) => s.kind === 'closingLine')?.line ?? '';
if (!/\p{Script=Arabic}/u.test(CLOSING_AR)) {
  throw new Error('content/ar/pages/home.json has no Arabic closing line');
}
const FOOTNOTE_AR = 'التواريخ والمبالغ: تحقّق منها مع مستشار قانوني.';

interface LanguageRules {
  /** URL prefix of the language ("" for English at the root). */
  prefix: string;
  home: string;
  banned: RegExp;
  closing: string;
  dates: string[];
  footnote: string;
  legalPrefix: string;
}

const RULES: LanguageRules[] = [
  {
    prefix: '',
    home: '/',
    banned: /\b(certified|compliant|guaranteed|military-grade)\b|100% secure/gi,
    closing: "Hi, everyone, it's time to get some fresh air!",
    dates: ['11 September 2026', '11 December 2027', '10 December 2024', 'EUR 15 million'],
    footnote: 'Dates and amounts: verify with counsel.',
    legalPrefix: '/legal/',
  },
  {
    prefix: '/nl',
    home: '/nl',
    banned: /\b(gecertificeerd|certificering van ons|compliant|gegarandeerd)\b|100% veilig/gi,
    closing: 'Hoi allemaal, tijd voor een frisse neus!',
    dates: ['11 september 2026', '11 december 2027', '10 december 2024', 'EUR 15 miljoen'],
    footnote: 'Data en bedragen: laat ze door een jurist controleren.',
    legalPrefix: '/nl/legal/',
  },
  {
    prefix: '/ar',
    home: '/ar',
    // Whole words, with the article and the usual endings; `\b` does not work on Arabic.
    banned: /(?<![\p{L}])(?:ال)?(?:معتمد|متوافق|مضمون)(?:ة|ون|ين|ات)?(?![\p{L}\p{M}])|آمن 100%/gu,
    closing: CLOSING_AR,
    dates: ['11 سبتمبر 2026', '11 ديسمبر 2027', '10 ديسمبر 2024', '15 مليون'],
    footnote: FOOTNOTE_AR,
    legalPrefix: '/ar/legal/',
  },
];

const ALLOWED_FAQ_IDS = ['G2'];
const failures: string[] = [];
/** Pages that carry a closing line, per language. */
const closingPages = new Map<string, string[]>(RULES.map((r) => [r.prefix, []]));

function rulesFor(path: string): LanguageRules {
  // The longest matching prefix wins, so /nl/... is never read as an English page.
  return [...RULES]
    .sort((a, b) => b.prefix.length - a.prefix.length)
    .find((r) => !r.prefix || path === r.prefix || path.startsWith(`${r.prefix}/`))!;
}

for (const file of htmlFiles()) {
  const path = pathOf(file)
    .replace(/\/404\.html$/, '/404')
    .replace(/^\/404\.html$/, '/404');
  const rules = rulesFor(path);
  let html = readFileSync(file, 'utf8');
  for (const id of ALLOWED_FAQ_IDS) {
    html = html.replace(new RegExp(`<details[^>]*id="faq-${id}"[\\s\\S]*?</details>`, 'g'), '');
  }
  const text = visibleText(html);
  if (!path.startsWith(rules.legalPrefix)) {
    const hits = [...new Set((text.match(rules.banned) ?? []).map((w) => w.toLowerCase()))];
    if (hits.length) failures.push(`${path}: banned word(s) ${hits.join(', ')}`);
  }
  const count = text.split(rules.closing).length - 1;
  if (count > 0) closingPages.get(rules.prefix)!.push(`${path} (${count}x)`);
  if (rules.dates.some((d) => text.includes(d)) && !text.includes(rules.footnote)) {
    failures.push(
      `${path}: mentions a CRA date or amount without the footnote "${rules.footnote}"`,
    );
  }
}

for (const rules of RULES) {
  const found = closingPages.get(rules.prefix)!;
  const expected = `${rules.home} (1x)`;
  if (found.length !== 1 || found[0] !== expected) {
    failures.push(
      `the closing line must appear once in ${rules.prefix || '/'}, on ${rules.home} only; ` +
        `found on: ${found.join(', ') || 'no page'}`,
    );
  }
}

if (failures.length) {
  console.error('Copy rules FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log(`Copy rules passed on ${htmlFiles().length} pages in ${RULES.length} languages.`);
