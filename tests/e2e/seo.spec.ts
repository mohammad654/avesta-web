import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  DIST,
  Lang,
  LANGS,
  arabicIsWritten,
  distFileFor,
  htmlFiles,
  langOf,
  pathIn,
  pathOf,
  publishedRoutes,
  readContent,
} from './routes';

/**
 * Phase `seo`. One parameterized check over every indexable row of go-live/COVERAGE.md, in every
 * language, reading the prerendered HTML in `dist/` — what a crawler reads before any JavaScript
 * runs. The route list comes from the built sitemap, so the test covers exactly what is published.
 */

const ORIGIN = 'https://avestatech.nl';
const BRAND = ' | Avesta Tech';
/** og:locale per language. `en_GB`: the site writes British English (go-live STATE.md). */
const OG_LOCALE: Record<Lang, string> = { en: 'en_GB', nl: 'nl_NL', ar: 'ar_AR' };
const TITLE_MIN = 30;
const TITLE_MAX = 60;
const DESCRIPTION_MIN = 70;
const DESCRIPTION_MAX = 155;
/** "The main keyword of that page near the start": inside the first 40 characters of the title. */
const KEYWORD_WITHIN = 40;

interface Keywords {
  pages: Record<string, Record<Lang, string>>;
}

const keywords = readContent<Keywords>('keywords.json').pages;
const routes = publishedRoutes();

function decode(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function head(path: string): string {
  const html = readFileSync(distFileFor(path), 'utf8');
  const end = html.indexOf('</head>');
  expect(end, `${path} has no </head>`).toBeGreaterThan(0);
  return html.slice(0, end);
}

function meta(source: string, attribute: 'name' | 'property', key: string): string | undefined {
  const match = new RegExp(`<meta ${attribute}="${key}" content="([^"]*)"`).exec(source);
  return match ? decode(match[1]!) : undefined;
}

function links(source: string, rel: string): { href: string; hreflang?: string }[] {
  return [...source.matchAll(new RegExp(`<link rel="${rel}"([^>]*)>`, 'g'))].map((m) => ({
    href: /href="([^"]*)"/.exec(m[1]!)?.[1] ?? '',
    hreflang: /hreflang="([^"]*)"/.exec(m[1]!)?.[1],
  }));
}

/** The absolute URL the site publishes a path under: one host, and only a language home ends in `/`. */
function absolute(path: string): string {
  const clean = path.replace(/\/+$/, '');
  if (!clean) return `${ORIGIN}/`;
  const languageHome = LANGS.some((lang) => lang !== 'en' && clean === `/${lang}`);
  return `${ORIGIN}${clean}${languageHome ? '/' : ''}`;
}

/** Case, hyphens, non-breaking spaces and repeated spaces do not make a different word. */
function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u00a0\u2011-\u2015-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const seenTitles = new Map<string, string>();
const seenDescriptions = new Map<string, string>();
const seenKeywords = new Map<string, string>();

for (const route of routes) {
  const lang = langOf(route);
  const english = pathIn(route, 'en');

  test(`head tags ${route}`, () => {
    const source = head(route);
    const title = decode(/<title>([^<]*)<\/title>/.exec(source)?.[1] ?? '');
    const description = meta(source, 'name', 'description') ?? '';

    // Title and description: unique site-wide, in range, brand last.
    expect(title.length, `title ${title.length} chars: "${title}"`).toBeGreaterThanOrEqual(
      TITLE_MIN,
    );
    expect(title.length, `title ${title.length} chars: "${title}"`).toBeLessThanOrEqual(TITLE_MAX);
    expect(title.endsWith(BRAND), `title must end in "${BRAND}": "${title}"`).toBe(true);
    expect(
      description.length,
      `description ${description.length} chars: "${description}"`,
    ).toBeGreaterThanOrEqual(DESCRIPTION_MIN);
    expect(
      description.length,
      `description ${description.length} chars: "${description}"`,
    ).toBeLessThanOrEqual(DESCRIPTION_MAX);
    // While the Arabic copy is the English draft it can only be unique among Arabic pages.
    const scope = lang === 'ar' && !arabicIsWritten() ? 'ar:' : '';
    const sameTitle = seenTitles.get(scope + title);
    expect(sameTitle ?? route, `title also used by ${sameTitle}`).toBe(route);
    const sameDescription = seenDescriptions.get(scope + description);
    expect(sameDescription ?? route, `description also used by ${sameDescription}`).toBe(route);
    seenTitles.set(scope + title, route);
    seenDescriptions.set(scope + description, route);

    // Arabic keywords come with the Arabic copy.
    if (lang !== 'ar' || arabicIsWritten()) {
      // The page's one keyword, near the start of the title, and chased by no other page.
      const keyword = keywords[english]?.[lang];
      expect(keyword, `no keyword for ${english} (${lang}) in content/keywords.json`).toBeTruthy();
      const at = title.toLowerCase().indexOf(keyword!.toLowerCase());
      expect(at, `keyword "${keyword}" is not in the title "${title}"`).toBeGreaterThanOrEqual(0);
      expect(at, `keyword "${keyword}" starts at ${at} in "${title}"`).toBeLessThan(KEYWORD_WITHIN);
      const key = `${lang}:${keyword!.toLowerCase()}`;
      expect(seenKeywords.get(key) ?? route, `keyword also used by ${seenKeywords.get(key)}`).toBe(
        route,
      );
      seenKeywords.set(key, route);
      // The description names it too. Legal pages get one plain sentence and chase no keyword.
      if (!english.startsWith('/legal/')) {
        for (const word of normalise(keyword!).split(' ')) {
          expect(normalise(description), `description lacks "${word}"`).toContain(word);
        }
      }
    }

    // No placeholder may reach a head tag.
    expect(`${title} ${description}`).not.toMatch(/\[[A-Z0-9_]+\]/);

    // Language, canonical and robots.
    expect(readFileSync(distFileFor(route), 'utf8')).toContain(`<html lang="${lang}"`);
    const canonical = links(source, 'canonical');
    expect(canonical).toHaveLength(1);
    expect(canonical[0]!.href, 'canonical must be this page, in this language').toBe(
      absolute(route),
    );
    expect(meta(source, 'name', 'robots')).toBe('index, follow, max-image-preview:large');

    // hreflang: one per language plus x-default, all absolute, the page itself included.
    const alternates = links(source, 'alternate');
    expect(alternates.map((a) => a.hreflang).sort()).toEqual(['ar', 'en', 'nl', 'x-default']);
    for (const lang of LANGS) {
      const entry = alternates.find((a) => a.hreflang === lang)!;
      expect(entry.href, `hreflang="${lang}" must be absolute and canonical`).toBe(
        absolute(pathIn(route, lang)),
      );
    }
    expect(alternates.find((a) => a.hreflang === 'x-default')!.href, 'x-default is English').toBe(
      absolute(pathIn(route, 'en')),
    );

    // Social card.
    expect(meta(source, 'property', 'og:title')).toBe(title.slice(0, -BRAND.length));
    expect(meta(source, 'property', 'og:description')).toBe(description);
    expect(meta(source, 'property', 'og:url')).toBe(absolute(route));
    expect(meta(source, 'property', 'og:type')).toBe('website');
    expect(meta(source, 'property', 'og:site_name')).toBe('Avesta Tech');
    expect(meta(source, 'property', 'og:locale')).toBe(OG_LOCALE[lang]);
    expect(
      [...source.matchAll(/<meta property="og:locale:alternate" content="([^"]*)"/g)].map(
        (m) => m[1],
      ),
    ).toEqual(LANGS.filter((other) => other !== lang).map((other) => OG_LOCALE[other]));
    expect(meta(source, 'property', 'og:image:alt')?.length).toBeGreaterThan(10);
    expect(meta(source, 'name', 'twitter:card')).toBe('summary_large_image');
    for (const name of ['title', 'description', 'image', 'image:alt']) {
      expect(meta(source, 'name', `twitter:${name}`), `twitter:${name}`).toBe(
        meta(source, 'property', `og:${name}`),
      );
    }
    const image = meta(source, 'property', 'og:image') ?? '';
    expect(image.startsWith(`${ORIGIN}/og/`), `og:image must be absolute: ${image}`).toBe(true);
    const file = join(DIST, image.slice(ORIGIN.length));
    expect(existsSync(file), `${image} is not in the build`).toBe(true);
    expect(statSync(file).size, `${image} is over 300 KB`).toBeLessThan(300 * 1024);
    const png = readFileSync(file);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], `${image} is not 1200x630`).toEqual([
      1200, 630,
    ]);

    // Favicon, touch icon and manifest on every page.
    expect(source).toContain('<link rel="icon" href="/favicon.svg"');
    expect(source).toMatch(/<link rel="icon"[^>]*sizes="32x32"/);
    expect(source).toContain('rel="apple-touch-icon"');
    expect(source).toContain('rel="manifest"');
  });

  // Every twin a page names must be a real page, canonical to itself, and name this page back.
  test(`hreflang returns ${route}`, () => {
    for (const alternate of links(head(route), 'alternate')) {
      expect(alternate.href, 'hreflang must be absolute, on the one host').toMatch(
        new RegExp(`^${ORIGIN}/`),
      );
      const target = alternate.href.slice(ORIGIN.length);
      expect(existsSync(distFileFor(target)), `${alternate.href} is not a built page`).toBe(true);
      const theirs = head(target);
      expect(links(theirs, 'canonical')[0]?.href, `${alternate.href} is not canonical`).toBe(
        alternate.href,
      );
      expect(
        links(theirs, 'alternate').map((a) => a.href),
        `${alternate.href} does not link back to ${route}`,
      ).toContain(absolute(route));
    }
  });

  test(`headings ${route}`, async ({ page }) => {
    await page.goto(route);
    const levels = await page.$$eval('main h1, main h2, main h3, main h4, main h5, main h6', (hs) =>
      hs.map((h) => Number(h.tagName[1])),
    );
    expect(
      levels.filter((l) => l === 1),
      'exactly one h1',
    ).toHaveLength(1);
    expect(levels[0], 'the h1 comes first').toBe(1);
    levels.forEach((level, i) => {
      if (i > 0)
        expect(level - levels[i - 1]!, `skipped level at heading ${i}`).toBeLessThanOrEqual(1);
    });
    const h1 = (await page.locator('main h1').first().innerText()).trim();
    expect(h1.length, `h1 says too little: "${h1}"`).toBeGreaterThan(8);
    const keyword = keywords[english]?.[lang] ?? '';
    const heading = normalise(h1);
    if (lang === 'ar' && !arabicIsWritten()) return;
    for (const word of normalise(keyword).split(' ')) {
      expect(heading, `h1 "${h1}" lacks "${word}" of the keyword "${keyword}"`).toContain(word);
    }
  });

  // The language switch is the only way out of a language: every other link stays in it.
  test(`links ${route}`, () => {
    const html = readFileSync(distFileFor(route), 'utf8');
    const strays = [...html.matchAll(/<a\b[^>]*>/g)]
      .map((m) => m[0])
      .filter((a) => !/\s(hreflang|lang)=/.test(a))
      .map((a) => /\shref="(\/[^"#?]*)/.exec(a)?.[1])
      // A file (a download) has no language.
      .filter((href): href is string => !!href && !/\.[a-z0-9]+$/i.test(href))
      .filter((href) => langOf(href) !== lang);
    expect(strays, `${lang} page links into another language`).toEqual([]);
  });

  test(`images ${route}`, () => {
    const html = readFileSync(distFileFor(route), 'utf8');
    for (const tag of html.matchAll(/<img\b[^>]*>/g)) {
      const img = tag[0];
      expect(/\balt="/.test(img), `<img> without alt on ${route}: ${img}`).toBe(true);
      const src = /\bsrc="([^"]*)"/.exec(img)?.[1] ?? '';
      expect(src, `<img> without src on ${route}`).toBeTruthy();
      if (src.startsWith('/')) {
        expect(existsSync(join(DIST, src)), `${src} is not in the build`).toBe(true);
        expect(src, 'image file names are words, not IMG_1234').not.toMatch(/\bimg[_-]?\d+/i);
      }
    }
  });
}

test('every published URL is lowercase, hyphenated and free of query strings', () => {
  for (const route of routes) {
    expect(route, `${route} is not lowercase`).toBe(route.toLowerCase());
    expect(route, `${route} has an underscore or a query string`).not.toMatch(/[_?#]/);
  }
});

test('the sitemap lists every indexable URL in every language and nothing else', () => {
  const xml = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
  const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]!);
  const pages = htmlFiles()
    .map(pathOf)
    .filter((p) => !p.endsWith('.html'));
  const indexable = pages.filter(
    (p) => !readFileSync(distFileFor(p), 'utf8').includes('content="noindex'),
  );
  expect(locs.sort()).toEqual(indexable.map(absolute).sort());
  expect(new Set(locs).size, 'no duplicate <loc>').toBe(locs.length);
  for (const loc of locs) {
    const path = loc.slice(ORIGIN.length);
    for (const lang of [...LANGS, 'x-default'] as const) {
      const href = absolute(pathIn(path, lang === 'x-default' ? 'en' : lang));
      expect(xml, `sitemap entry ${loc} has no hreflang="${lang}"`).toContain(
        `<xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`,
      );
    }
  }
  for (const date of xml.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)) {
    expect(date[1]!, 'lastmod is a real date').toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(date[1]!).getTime()).toBeLessThanOrEqual(Date.now());
  }
});

test('robots.txt names the sitemap and blocks nothing a page needs', () => {
  const robots = readFileSync(join(DIST, 'robots.txt'), 'utf8');
  expect(robots).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  expect(robots).toMatch(/^User-agent: \*$/m);
  expect(robots).toMatch(/^Allow: \/$/m);
  for (const blocked of robots.matchAll(/^Disallow: (.+)$/gm)) {
    expect(blocked[1]!, 'robots.txt must not block a rendering resource').not.toMatch(
      /^\/(assets|og|[^/]*\.(css|js|woff2|svg|png))/,
    );
  }
});

test('noindex is only on the 404 pages, and they are out of the sitemap', () => {
  const noindex = htmlFiles()
    .filter((f) => readFileSync(f, 'utf8').includes('content="noindex'))
    .map(pathOf)
    .sort();
  expect(noindex).toEqual([
    '/404',
    '/404.html',
    '/ar/404',
    '/ar/404.html',
    '/nl/404',
    '/nl/404.html',
  ]);
  const xml = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
  expect(xml).not.toContain('/404');
});

for (const lang of LANGS) {
  test(`an unknown ${lang} URL returns a real 404 in its own language`, async ({ request }) => {
    const prefix = lang === 'en' ? '' : `/${lang}`;
    const response = await request.get(`${prefix}/this-page-does-not-exist`);
    expect(response.status()).toBe(404);
    const html = await response.text();
    expect(html).toContain(`<html lang="${lang}"`);
    expect(html).toContain('content="noindex, follow"');
  });
}

test('the /websites and /ai aliases are 301 host rules in every language', async ({ request }) => {
  const rules = readFileSync(join(DIST, '_redirects'), 'utf8');
  for (const alias of ['/websites', '/ai', '/nl/websites', '/nl/ai', '/ar/websites', '/ar/ai']) {
    const rule = rules.split('\n').find((line) => line.startsWith(`${alias} `));
    expect(rule, `no _redirects rule for ${alias}`).toBeTruthy();
    const [, target, code] = rule!.split(/\s+/);
    // `301`, never Netlify's forced `301!`: Cloudflare Pages reads the status as a number and
    // ignores any line it cannot parse, so the `!` would drop the rule without a word.
    expect(code, `${alias} must be a 301, not a client-side hop`).toBe('301');
    expect(
      existsSync(distFileFor(target!)),
      `${alias} points at ${target}, which is not built`,
    ).toBe(true);
    // The rule as the host applies it: a real 301 before any JavaScript runs.
    const response = await request.get(alias, { maxRedirects: 0 });
    expect(response.status(), `${alias} must answer 301`).toBe(301);
    expect(response.headers()['location']).toBe(target);
  }
  // `www` → apex is a Cloudflare Redirect Rule on the zone, not a `_redirects` rule: the source of
  // a Pages rule is a path, and domain-level redirects are documented as unsupported. A rule
  // written here would be dead weight that reads as if the hosts were already one.
  expect(rules, 'no dead domain-level rule').not.toContain('https://www.');
  // Nor a 404 rewrite: Pages does not support a rewrite to another status, and walks up the
  // directory tree for the nearest 404.html by itself.
  expect(rules, 'no unsupported 404 rewrite').not.toMatch(/ 404$/m);
});

test('every canonical URL is answered by the host, not redirected', async ({ request }) => {
  const rules = readFileSync(join(DIST, '_redirects'), 'utf8');
  for (const path of publishedRoutes()) {
    if (path.endsWith('/')) continue; // the language homes are already the slash form
    const rule = rules.split('\n').find((line) => line.startsWith(`${path} `));
    expect(rule, `no _redirects rule answers the canonical URL ${path}`).toBeTruthy();
    expect(rule!.split(/\s+/)[2], `${path} must be served, not redirected`).toBe('200');
    // A target ending in index.html brings the 308 back: Pages sends that path to its folder.
    expect(rule!.split(/\s+/)[1], `${path} must be served from its folder`).toBe(`${path}/`);
    // Cloudflare Pages serves `${path}/index.html` at `${path}/` and 308s `${path}` to it, so
    // without this rule every canonical, hreflang, og:url and sitemap entry names a URL that
    // redirects. The preview server emulates the same normalisation, so this check is real.
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), `${path} must answer 200, not a redirect`).toBe(200);
  }
});

test('name, place and contact details read the same everywhere', () => {
  const site = readContent<{
    settings: Record<string, string>;
    placeholders: Record<string, string>;
  }>('site.json');
  const phone = site.placeholders['PHONE']!;
  for (const path of LANGS.flatMap((l) => [pathIn('/legal/imprint', l), pathIn('/contact', l)])) {
    const html = readFileSync(distFileFor(path), 'utf8');
    expect(html, `${path} must name the company the same way`).toContain('Avesta Tech');
    expect(html, `${path} must say Utrecht`).toContain('Utrecht');
    expect(html, `${path} must carry the one phone number`).toContain(phone);
  }
  const graph = JSON.parse(
    /<script type="application\/ld\+json"[^>]*>(\{"@context":"https:\/\/schema\.org","@graph"[\s\S]*?)<\/script>/.exec(
      readFileSync(distFileFor('/'), 'utf8'),
    )![1]!,
  );
  // Home describes the business with its more specific type; phase `schema` owns the rest.
  const org = graph['@graph'].find(
    (n: { '@type': string }) => n['@type'] === 'ProfessionalService',
  );
  expect(org.name).toBe('Avesta Tech');
  expect(org.address.addressLocality).toBe('Utrecht');
  expect(org.address.addressCountry).toBe('NL');
  expect(org.identifier.value).toBe(site.placeholders['KVK_NUMBER']);
});

test('security.txt is published', async ({ request }) => {
  expect(await (await request.get('/.well-known/security.txt')).text()).toMatch(
    /Contact: .*\nExpires: /,
  );
});
