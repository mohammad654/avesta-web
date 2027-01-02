import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  CONTENT,
  DIST,
  LANGS,
  Lang,
  allExpectedRoutes,
  arabicIsWritten,
  distFileFor,
  expectedRoutes,
  langOf,
  pathIn,
  publishedRoutes,
  readContent,
  visibleText,
} from './routes';
/**
 * Go-live phase `i18n`: the Dutch and Arabic sites are full sites, not a translated copy of a few
 * pages. One parameterized test per rule, looping over every route in both languages, instead
 * of a test per page.
 */
const SRC = join(__dirname, '../../src');

interface Services {
  services: { slug: string; enabled?: boolean; href?: string }[];
}
function html(path: string): string {
  return readFileSync(distFileFor(path), 'utf8');
}
/**
 * The visible text of a page in its own language: `<head>`, scripts and styles dropped, and
 * every element that carries its own `lang` (the language switch, the synced English report
 * data, the Kurdish word in the logo story) removed with it. That marking is what a screen
 * reader needs anyway, so the test and the page agree on what counts as foreign text.
 */
function ownLanguageText(source: string): string {
  const body = source.slice(source.indexOf('<body'));
  const withoutForeign = body.replace(
    /<([a-z]+)\b[^>]*\blang="[a-z]{2}"[^>]*>[\s\S]*?<\/\1>/g,
    ' ',
  );
  // An unfilled [PLACEHOLDER] is a deliberate English token in both languages (brief 8.2).
  const spoken = [...withoutForeign.matchAll(/ (?:alt|aria-label|placeholder)="([^"]*)"/g)].map(
    (m) => m[1],
  );

  return `${visibleText(withoutForeign)} ${spoken.join(' ')}`
    .replace(/\[[A-Z0-9_]+\]/g, ' ')
    .toLowerCase();
}
/**
 * English words with no Dutch homograph. A hit on a Dutch page means copy was left untranslated.
 * Deliberately excludes words that are also Dutch (`open`, `start`, `help`, `was`, `had`,
 * `even`, `best`, `long`, `want`, `door`, `over`, `been`, `in`, `is`, `we`, `me`, `of`).
 */
const ENGLISH_STOP_WORDS = [
  'the',
  'and',
  'your',
  'you',
  'our',
  'with',
  'they',
  'their',
  'this',
  'these',
  'those',
  'what',
  'how',
  'why',
  'where',
  'when',
  'which',
  'because',
  'about',
  'from',
  'before',
  'after',
  'between',
  'through',
  'without',
  'within',
  'every',
  'each',
  'other',
  'another',
  'something',
  'nothing',
  'everything',
  'anything',
  'people',
  'also',
  'only',
  'just',
  'than',
  'then',
  'while',
  'since',
  'until',
  'both',
  'either',
  'neither',
  'such',
  'very',
  'much',
  'many',
  'few',
  'little',
  'short',
  'high',
  'low',
  'new',
  'good',
  'free',
  'full',
  'whole',
  'real',
  'true',
  'false',
  'sure',
  'clear',
  'easy',
  'ready',
  'done',
  'close',
  'make',
  'take',
  'give',
  'find',
  'know',
  'think',
  'say',
  'see',
  'get',
  'come',
  'need',
  'must',
  'should',
  'would',
  'could',
  'might',
  'cannot',
  'will',
  'have',
  'has',
  'being',
  'are',
  'were',
  'services',
  'pricing',
  'contact us',
  'read more',
  'learn more',
  'sign up',
  'get started',
];
/**
 * Dutch words with no English homograph. A hit on an English page means Dutch leaked in.
 * `en` is left out: it is also the language code in "EN, NL, AR, KU, TR" on the About page.
 */
const DUTCH_STOP_WORDS = [
  'de',
  'het',
  'een',
  'van',
  'voor',
  'niet',
  'wordt',
  'worden',
  'jouw',
  'jullie',
  'naar',
  'maar',
  'ook',
  'deze',
  'dit',
  'zijn',
  'hebben',
  'heeft',
  'waarom',
  'binnen',
  'zonder',
  'tussen',
  'elke',
  'iedere',
  'alles',
  'niets',
  'minder',
  'samen',
  'bedrijf',
  'diensten',
  'tarieven',
  'prijzen',
  'vragen',
  'geen',
  'nog',
  'omdat',
  'terwijl',
  'zodat',
  'kunnen',
  'moeten',
  'zullen',
  'mogen',
  'altijd',
  'nooit',
  'misschien',
  'bijvoorbeeld',
  'daarna',
  'daarom',
  'hierboven',
];
function hits(text: string, words: readonly string[]): string[] {
  return words.filter((word) => new RegExp(`(^|[^\\p{L}])${word}([^\\p{L}]|$)`, 'u').test(text));
}
/**
 * Pages whose H1 is a product name: "Keep-it-green" is the name of the service, so translating
 * it would rename the product. The title and the description must still be Dutch.
 */
const H1_IS_A_PRODUCT_NAME = new Set(['/services/keep-it-green']);

// Arabic parity: the twin exists, answers, and says something of its own once it is written.
for (const path of expectedRoutes('en')) {
  const twin = pathIn(path, 'ar');
  test(`parity ${path} ↔ ${twin}`, async ({ request }) => {
    const response = await request.get(twin);
    expect(response.status(), `${twin} does not answer 200`).toBe(200);
    const source = await response.text();
    expect(source).toContain('<html lang="ar" dir="rtl"');
    if (arabicIsWritten()) {
      expect(/<title>([^<]*)<\/title>/.exec(source)?.[1]).toMatch(/\p{Script=Arabic}/u);
    }
  });
}
// 1. Parity: every English page has a Dutch twin, with its own title, description and H1.
for (const path of expectedRoutes('en')) {
  const twin = pathIn(path, 'nl');
  test(`parity ${path} ↔ ${twin}`, async ({ request }) => {
    expect(existsSync(distFileFor(twin)), `${twin} is not prerendered`).toBe(true);
    const response = await request.get(twin);
    expect(response.status(), `${twin} does not answer 200`).toBe(200);
    const [en, nl] = [html(path), await response.text()];
    const title = (source: string) => /<title>([^<]*)<\/title>/.exec(source)?.[1] ?? '';
    const description = (source: string) =>
      /<meta name="description" content="([^"]*)"/.exec(source)?.[1] ?? '';
    const h1 = (source: string) => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(source)?.[1] ?? '';
    expect(title(nl), 'Dutch title is a copy of the English one').not.toBe(title(en));
    expect(description(nl).length, 'Dutch description too short').toBeGreaterThan(50);
    expect(description(nl), 'Dutch description is a copy').not.toBe(description(en));
    if (!H1_IS_A_PRODUCT_NAME.has(path)) {
      expect(visibleText(h1(nl)).trim(), 'Dutch H1 is a copy').not.toBe(visibleText(h1(en)).trim());
    }
  });
}
// 2. The prerendered HTML already carries the page's language and direction.
test('every prerendered page declares its own lang and dir', () => {
  const wrong = allExpectedRoutes()
    .map(({ lang, path }) => ({ path, tag: /<html[^>]*>/.exec(html(path))?.[0] ?? '', lang }))
    .filter(
      ({ tag, lang }) =>
        !tag.includes(`lang="${lang}"`) || !tag.includes(`dir="${lang === 'ar' ? 'rtl' : 'ltr'}"`),
    );
  expect(wrong, 'pages whose <html> tag is wrong').toEqual([]);
});
// 3. hreflang: one link per language plus x-default, reciprocal, on every indexable page.
for (const path of publishedRoutes()) {
  test(`hreflang ${path}`, async ({ request }) => {
    const source = await (await request.get(path)).text();
    const links = [...source.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)];
    const byLang = new Map(links.map((m) => [m[1]!, m[2]!]));
    for (const lang of LANGS) {
      expect(byLang.get(lang), `hreflang=${lang} missing`).toContain(pathIn(path, lang));
    }
    expect(byLang.get('x-default'), 'x-default must point at the English page').toBe(
      byLang.get('en'),
    );
    const canonical = /<link rel="canonical" href="([^"]+)">/.exec(source)?.[1] ?? '';
    expect(canonical, 'canonical must be this page').toContain(path === '/' ? '/' : path);
  });
}
// 4. No English left on Dutch pages, and no Dutch on English pages.
test('no English copy on Dutch or Arabic pages and no Dutch copy on English or Arabic', () => {
  const failures: string[] = [];
  for (const { lang, path } of allExpectedRoutes()) {
    const text = ownLanguageText(html(path));
    const found = [
      ...(lang === 'en' ? [] : hits(text, ENGLISH_STOP_WORDS)),
      ...(lang === 'nl' ? [] : hits(text, DUTCH_STOP_WORDS)),
    ];
    if (found.length) failures.push(`${path} (${lang}): ${found.join(', ')}`);
  }
  expect(failures, 'pages with words from the other language').toEqual([]);
});
// 5. Internal links on a translated page stay in that language (the switch is the exception).
for (const lang of ['nl', 'ar'] as const) {
  test(`every internal link on a ${lang} page stays in ${lang}`, () => {
    const failures: string[] = [];
    for (const path of expectedRoutes(lang)) {
      const page = html(path);
      // Links only: <base href="/"> in the head is not a link, and the language switch has to
      // point at the other languages.
      const source = page
        .slice(page.indexOf('<body'))
        .replace(/<a[^>]*class="lang-switch__item"[^>]*>[\s\S]*?<\/a>/g, ' ');
      const stray = [
        ...new Set([...source.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]!)),
      ].filter(
        (href) =>
          !href.startsWith(`/${lang}`) &&
          !/^\/(assets|\.well-known|favicon|apple-touch-icon|site\.webmanifest)/.test(href),
      );
      if (stray.length) failures.push(`${path}: ${stray.join(', ')}`);
    }
    expect(failures, `${lang} pages linking to another language`).toEqual([]);
  });
}
// 6. The language switch: in the header and the footer, a real <a href> to the twin page.
for (const { lang, path } of allExpectedRoutes()) {
  const others = LANGS.filter((l) => l !== lang);
  test(`language switch ${path}`, () => {
    const source = html(path);
    const links = [
      ...source.matchAll(/<a[^>]*class="lang-switch__item"[^>]*href="([^"]*)"[^>]*>/g),
    ].map((m) => m[1]!);
    // Three places: the utility bar, the header and the footer.
    expect(links.length, 'language switch links in the delivered HTML').toBeGreaterThanOrEqual(2);
    expect(new Set(links), 'the switch must go to the same page, not Home').toEqual(
      new Set(others.map((other) => pathIn(path, other))),
    );
    expect(source, 'the current language is marked, not linked').toContain('aria-current="true"');
  });
}
// 7. No automatic redirect by browser language.
test('a Dutch browser opening an English URL stays on the English page', async ({ request }) => {
  const response = await request.get('/', {
    headers: { 'Accept-Language': 'nl-NL,nl;q=0.9,en;q=0.8' },
    maxRedirects: 0,
  });
  expect(response.status(), 'no redirect for a Dutch browser').toBe(200);
  expect(await response.text()).toContain('<html lang="en"');
});
test('the host rules hold no language redirect', () => {
  const redirects = join(DIST, '_redirects');
  const rules = existsSync(redirects) ? readFileSync(redirects, 'utf8') : '';
  for (const line of rules.split('\n').filter(Boolean)) {
    const [from, to] = line.trim().split(/\s+/);
    // The www -> apex rule keeps the path, so it cannot change language.
    if (from!.startsWith('https://www.')) continue;
    // Every other rule must land in the language it started in: no rule may move a visitor
    // between languages, which is what a redirect by browser language or IP would do.
    expect(langOf(to!), `${line} would move a visitor out of their language`).toBe(langOf(from!));
  }
});
// 8. Dutch number and date formatting on Dutch pages, English on English pages.
test('numbers and dates follow the language of the page', () => {
  // Prices are still placeholders, so the amounts are proved by the unit test on formatAmount;
  // what renders today is the scan date of the sample report.
  const nlReport = visibleText(html('/nl/product/sample-report'));
  const enReport = visibleText(html('/product/sample-report'));
  expect(nlReport, 'Dutch month name').toContain('13 november 2026');
  expect(enReport, 'English month name').toContain('13 November 2026');
  for (const { lang, path } of allExpectedRoutes()) {
    const text = ownLanguageText(html(path));
    if (lang === 'nl')
      expect(text, `${path}: English thousands separator`).not.toMatch(/€\d+,\d{3}/);
    else expect(text, `${path}: Dutch thousands separator`).not.toMatch(/€ \d+\.\d{3}/);
  }
});
// 9. The content files themselves: one Dutch twin per English file, marked for review.
test('every English content file has a Dutch twin marked [NL_REVIEW]', () => {
  const pages = readdirSync(join(CONTENT, 'pages')).filter((f) => f.endsWith('.json'));
  const files = [
    ...pages.map((f) => `pages/${f}`),
    'services.json',
    'faq.json',
    'pricing.json',
    'cra-checker.json',
    'features/contact-form.json',
    'features/pipeline.json',
    'features/sample-report.json',
    'features/standards-explorer.json',
  ];
  const missing = files.filter((f) => !existsSync(join(CONTENT, 'nl', f)));
  expect(missing, 'English content files without a Dutch twin').toEqual([]);
  const unmarked = [...files, 'chrome.json'].filter(
    (f) => !readFileSync(join(CONTENT, 'nl', f), 'utf8').includes('[NL_REVIEW]'),
  );
  expect(unmarked, 'Dutch files not marked for the founder to review').toEqual([]);
});
test('every English content file has an Arabic twin', () => {
  const pages = readdirSync(join(CONTENT, 'pages')).filter((f) => f.endsWith('.json'));
  const files = [
    ...pages.map((f) => `pages/${f}`),
    ...readdirSync(join(CONTENT, 'features')).map((f) => `features/${f}`),
    'services.json',
    'faq.json',
    'pricing.json',
    'cra-checker.json',
  ];
  expect(files.filter((f) => !existsSync(join(CONTENT, 'ar', f)))).toEqual([]);
});
test('the translated services keep the English slugs and the same on/off switches', () => {
  const en = readContent<Services>('services.json').services;
  for (const lang of ['nl', 'ar'] as const) {
    const own = readContent<Services>(`${lang}/services.json`).services;
    expect(own.map((s) => s.slug)).toEqual(en.map((s) => s.slug));
    expect(own.map((s) => s.enabled ?? true)).toEqual(en.map((s) => s.enabled ?? true));
    expect(own.map((s) => Boolean(s.href))).toEqual(en.map((s) => Boolean(s.href)));
  }
});
// 10. Arabic reads right to left: the layout uses logical CSS, so `dir` turns it around.
test('the stylesheets use logical properties, so an RTL language only needs dir', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(scss|ts|html)$/.test(entry.name) && !entry.name.endsWith('.spec.ts'))
        files.push(full);
    }
  };
  walk(SRC);
  const physical =
    /\b(margin|padding|border)-(left|right)\s*:|(^|[^-\w])(left|right)\s*:|(text-align|float|transform-origin):\s*(left|right)\b/;
  /** A four-value shorthand whose left and right differ stays put when the page turns around. */
  const lopsided = (source: string) =>
    [...source.matchAll(/\b(?:margin|padding|inset|border-width):([^;{}]+);/g)].some((match) => {
      const sides = match[1]!.trim().split(/\s+(?![^()]*\))/);
      return sides.length === 4 && sides[1] !== sides[3];
    });
  const offenders = files.filter((file) => {
    const source = readFileSync(file, 'utf8');
    return physical.test(source) || lopsided(source);
  });
  expect(
    offenders.map((f) => f.slice(SRC.length)),
    'files with physical CSS sides',
  ).toEqual([]);
});
// 11. The sitemap carries the same alternates as the pages.
test('sitemap.xml lists every language for every URL', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
  const locs = [...xml.matchAll(/<loc>https:\/\/[^/]*(\/[^<]*)<\/loc>/g)].map((m) => m[1]!);
  for (const lang of LANGS) {
    expect(locs.filter((p) => langOf(p) === lang).length, `${lang} URLs in the sitemap`).toBe(
      locs.length / LANGS.length,
    );
  }
  for (const lang of [...LANGS, 'x-default'] as const) {
    expect(xml, `hreflang=${lang} in the sitemap`).toContain(`hreflang="${lang}"`);
  }
});
test('the route map is the only place a URL is translated', () => {
  const map = readContent<{ pages: Record<Lang, string>[] }>('route-map.json');
  const expected = new Set(expectedRoutes('en'));
  const listed = new Set(map.pages.map((p) => p.en));
  const pattern = /^\/services\//;
  for (const path of expected) {
    if (!pattern.test(path))
      expect(listed.has(path), `${path} is not in route-map.json`).toBe(true);
  }
  for (const lang of LANGS) {
    const seen = new Set<string>();
    for (const row of map.pages) {
      expect(seen.has(row[lang]), `duplicate ${lang} URL ${row[lang]}`).toBe(false);
      seen.add(row[lang]);
    }
  }
});
