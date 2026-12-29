import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Page, expect, test } from '@playwright/test';
import {
  CONTENT,
  Lang,
  LANGS,
  distFileFor,
  htmlFiles,
  langOf,
  pathIn,
  pathOf,
  publishedRoutes,
  readContent,
} from './routes';

/**
 * Phase `rendering`. Every page must be complete, correct HTML before any JavaScript runs, and
 * hydrate without a single mismatch afterwards. One parameterized check per subject, looping over
 * the routes of go-live/COVERAGE.md in both languages.
 */

const ORIGIN = 'https://avestatech.nl';
/** Angular's hydration and deferred-block errors (NG0500-NG0507): the ones this phase forbids. */
const HYDRATION_CODES = /NG05(0[0-7])\b/;
const routes = publishedRoutes();
/**
 * Chrome complains about one name in the Permissions-Policy response header, not about the page
 * (go-live finding F43, phase `security` owns the header). Nothing else may reach the console.
 */
const IGNORED_BY_BROWSER = /Permissions-Policy header/;

/** One route per page type, in English; the Dutch twin comes from the route map. */
const PAGE_TYPES = [
  '/',
  '/product',
  '/product/sample-report',
  '/product/standards',
  '/services',
  '/services/cra-readiness-scan',
  '/pricing',
  '/how-it-works',
  '/cra-readiness',
  '/trust',
  '/about',
  '/freelance',
  '/contact',
  '/legal/privacy',
  '/404',
] as const;

function decode(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function distTitle(path: string): string {
  const html = readFileSync(distFileFor(path), 'utf8');
  return decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '');
}

/** Every `seo` block the content files declare, keyed by the path it belongs to. */
function contentSeo(): Map<string, { title: string; description: string; file: string }> {
  const map = new Map<string, { title: string; description: string; file: string }>();
  const add = (seo: { title: string; description: string; path: string }, file: string) =>
    map.set(seo.path.replace(/\/+$/, '') || '/', { ...seo, file });
  for (const lang of LANGS) {
    const dir = lang === 'en' ? 'pages' : `${lang}/pages`;
    for (const name of readdirSync(join(CONTENT, dir))) {
      const page = readContent<{ seo: { title: string; description: string; path: string } }>(
        `${dir}/${name}`,
      );
      add(page.seo, `${dir}/${name}`);
    }
    const file = lang === 'en' ? 'services.json' : `${lang}/services.json`;
    for (const service of readContent<{
      services: {
        seo: { title: string; description: string; path: string };
        enabled?: boolean;
        href?: string;
      }[];
    }>(file).services) {
      // A service with `href` points at a page of its own (/freelance): that page's content file
      // owns the head tags, not the services entry.
      if (service.enabled !== false && !service.href) add(service.seo, file);
    }
  }
  return map;
}

const seoByPath = contentSeo();

/** Loads a page and scrolls it end to end, so every `@defer (hydrate on viewport)` block hydrates. */
async function hydrateWholePage(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height + 2000; y += 400) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(40);
  }
  await page.waitForLoadState('networkidle');
}

// ---------------------------------------------------------------------------
// 1. Prerendering: the pages exist and carry their own head tags, from content.
// ---------------------------------------------------------------------------

test('every prerendered page is a whole document, not a client-side shell', () => {
  const thin = htmlFiles()
    .map((file) => ({ file, html: readFileSync(file, 'utf8') }))
    .filter(({ html }) => !/<main[^>]*id="main"/.test(html) || !/<\/footer>/.test(html))
    .map(({ file }) => pathOf(file));
  expect(thin, 'pages prerendered without a main landmark or a footer').toEqual([]);
});

for (const route of [...routes, '/404', pathIn('/404', 'nl')]) {
  test(`the <title> in dist matches the content file: ${route}`, () => {
    const expected = seoByPath.get(route.replace(/\/+$/, '') || '/');
    expect(expected, `no content file declares seo.path "${route}"`).toBeTruthy();
    expect(distTitle(route), `prerendered from ${expected!.file}`).toBe(expected!.title);
    const html = readFileSync(distFileFor(route), 'utf8');
    const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(decode(description)).toBe(expected!.description);
  });
}

// ---------------------------------------------------------------------------
// 2. With JavaScript off, every page type is still a finished page.
// ---------------------------------------------------------------------------

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  for (const type of PAGE_TYPES) {
    for (const lang of LANGS) {
      const route = pathIn(type, lang);
      test(`${route} is readable without JavaScript`, async ({ page }) => {
        const noindex = type === '/404';
        const response = await page.goto(route);
        // The 404 page has a URL of its own and answers 200 there; an unknown URL gets the real
        // 404 status (tests/e2e/seo.spec.ts).
        expect(response?.status()).toBe(200);

        // Head: everything a crawler and a share card need, written at prerender time.
        await expect(page).toHaveTitle(distTitle(route));
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        const description =
          (await page.locator('meta[name="description"]').getAttribute('content')) ?? '';
        expect(description.length, `description on ${route}`).toBeGreaterThan(60);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
          'href',
          new RegExp(`^${ORIGIN}`),
        );
        expect(await page.locator('link[rel="alternate"][hreflang]').count()).toBe(3);
        expect(await page.locator('script[type="application/ld+json"]').count()).toBe(
          noindex ? 0 : 1,
        );

        // Body: one heading, real prose, the menu, the footer.
        await expect(page.locator('h1')).toHaveCount(1);
        await expect(page.locator('h1')).not.toBeEmpty();
        const text = (await page.locator('main#main').innerText()).replace(/\s+/g, ' ');
        expect(text.length, `main text on ${route}`).toBeGreaterThan(noindex ? 80 : 400);
        const navLinks = page.locator('header nav.nav a[href]');
        expect(await navLinks.count(), 'header navigation links').toBeGreaterThan(3);
        await expect(navLinks.first()).toBeVisible();
        expect(await page.locator('footer a[href]').count(), 'footer links').toBeGreaterThan(5);
      });
    }
  }

  test('a phone-sized page without JavaScript can still reach every main page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    // The header menu needs JavaScript; the footer is the fallback and is always in the HTML.
    await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
    const hrefs = await page
      .locator('footer a[href^="/"]')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
    for (const must of ['/services', '/pricing', '/contact', '/about', '/product']) {
      expect(hrefs, `the footer must link to ${must} when the menu cannot open`).toContain(must);
    }
  });

  test('the contact form says how to reach Avesta when it cannot send', async ({ page }) => {
    await page.goto('/contact');
    await expect(page.locator('form.contact__form')).toBeVisible();
    const fallback = page.locator('.contact__no-js');
    await expect(fallback, 'a visible note that the form needs JavaScript').toBeVisible();
    await expect(fallback.locator('a[href^="mailto:"]')).toHaveCount(1);
    await expect(fallback.locator('a[href^="https://wa.me"]')).toHaveCount(1);
  });

  test('the pipeline shows the text of every step without JavaScript', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/how-it-works');
    const bodies = page.locator('.pipeline__body');
    const count = await bodies.count();
    expect(count).toBeGreaterThan(3);
    for (let i = 0; i < count; i++) {
      await expect(bodies.nth(i), `step ${i + 1} is unreadable without JavaScript`).toBeVisible();
    }
  });
});

test('the contact form hides its no-JavaScript note when it can send', async ({ page }) => {
  await page.goto('/contact');
  await page.locator('form.contact__form').scrollIntoViewIfNeeded();
  await expect(page.locator('.contact__no-js')).toBeHidden();
  await expect(page.getByRole('button', { name: /Send message|Verstuur/ })).toBeEnabled();
});

// ---------------------------------------------------------------------------
// 3. Hydration: no mismatch, on any page, after every deferred block has loaded.
// ---------------------------------------------------------------------------

for (const route of [...routes, '/404']) {
  test(`hydration ${route}`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
    });
    await page.goto(route);
    await hydrateWholePage(page);
    expect(
      problems.filter((p) => HYDRATION_CODES.test(p)),
      'hydration errors',
    ).toEqual([]);
    expect(
      problems.filter((p) => !IGNORED_BY_BROWSER.test(p)),
      'console output',
    ).toEqual([]);
  });
}

test('every deferred section is prerendered, never left as a placeholder', () => {
  const unrendered = htmlFiles()
    .map((file) => ({ path: pathOf(file), html: readFileSync(file, 'utf8') }))
    // The placeholder's class name is in the inlined CSS of every page; a rendered placeholder
    // would be an element. Finding one means a section shipped empty to a crawler.
    .filter(({ html }) => /<div[^>]+class="section-placeholder"/.test(html))
    .map(({ path }) => path);
  expect(unrendered, 'sections prerendered as an empty placeholder').toEqual([]);

  // Incremental hydration: the state carries one entry per deferred block, so the block hydrates
  // where it stands instead of the page booting as a whole.
  const noDeferState = htmlFiles()
    .map((file) => ({ path: pathOf(file), html: readFileSync(file, 'utf8') }))
    .filter(({ path, html }) => !/404/.test(path) && !html.includes('__nghDeferData__'))
    .map(({ path }) => path);
  expect(noDeferState, 'pages whose sections are not incrementally hydrated').toEqual([]);
});

test('a section below the fold is readable first and hydrates when it is reached', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/pricing');
  await page.waitForLoadState('networkidle');
  const billing = page.getByRole('radio', { name: 'Monthly' });
  // Prerendered: the control is in the HTML and readable before its code has loaded.
  await expect(billing).toHaveCount(1);
  await billing.scrollIntoViewIfNeeded();
  await billing.click();
  // Hydrated in place: the click works and the feature writes its state to the URL.
  await expect(page.getByRole('radio', { name: /Yearly/ })).toHaveAttribute(
    'aria-checked',
    'false',
  );
});

// ---------------------------------------------------------------------------
// 4. No flash of the wrong language, the wrong theme or unstyled content.
// ---------------------------------------------------------------------------

test('the language and the direction are in the HTML, not applied by script', () => {
  const wrong = htmlFiles()
    .map((file) => ({ path: pathOf(file), html: readFileSync(file, 'utf8') }))
    .filter(({ path, html }) => {
      const lang = langOf(path === '/404.html' ? '/404' : path);
      return !html.startsWith(`<!DOCTYPE html><html lang="${lang}" dir="ltr">`);
    })
    .map(({ path }) => path);
  expect(wrong, 'pages whose <html> does not open with its own lang and dir').toEqual([]);
});

test('the stylesheet is a render-blocking link in the head of every page', () => {
  const offenders = htmlFiles()
    .map((file) => ({ path: pathOf(file), head: readFileSync(file, 'utf8').split('</head>')[0]! }))
    .filter(
      ({ head }) =>
        !/<link rel="stylesheet" href="styles-[^"]+\.css">/.test(head) ||
        /rel="stylesheet"[^>]*media="print"/.test(head) ||
        /rel="preload"[^>]*as="style"[^>]*onload=/.test(head),
    )
    .map(({ path }) => path);
  expect(offenders, 'pages that load their CSS late, so the first paint is unstyled').toEqual([]);
});

test('no script decides the theme, so there is nothing to flash', () => {
  const sources = htmlFiles().map((file) => readFileSync(file, 'utf8'));
  for (const html of sources) {
    expect(html).not.toMatch(/localStorage|sessionStorage|matchMedia\('\(prefers-color-scheme/);
  }
  // One theme, declared in the HTML itself.
  expect(sources[0]).toContain('<meta name="theme-color" content="#0E1A33">');
});

test('the no-JavaScript fallback styles survive prerendering', () => {
  const broken = htmlFiles()
    .map((file) => ({ path: pathOf(file), html: readFileSync(file, 'utf8') }))
    .filter(({ html }) => {
      const block = /<noscript>([\s\S]*?)<\/noscript>/.exec(html)?.[1] ?? '';
      return !/<style>/.test(block) || /&lt;/.test(block);
    })
    .map(({ path }) => path);
  expect(broken, 'pages whose <noscript> styles were escaped into text').toEqual([]);
});

// ---------------------------------------------------------------------------
// 5. Navigating inside the app rewrites the head and moves focus.
// ---------------------------------------------------------------------------

async function headState(page: Page) {
  return page.evaluate(() => ({
    title: document.title,
    description: document.querySelector('meta[name="description"]')?.getAttribute('content'),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    hreflang: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map(
      (l) => `${l.getAttribute('hreflang')}=${l.getAttribute('href')}`,
    ),
    lang: document.documentElement.lang,
    jsonLd: document.querySelector('script[data-seo]')?.textContent ?? '',
  }));
}

for (const lang of LANGS) {
  test(`in-app navigation rewrites the head and moves focus (${lang})`, async ({ page }) => {
    const from = pathIn('/', lang);
    const to = pathIn('/services', lang);
    await page.goto(from);
    await page.waitForLoadState('networkidle');
    const before = await headState(page);

    // A marker that only survives if the document is never reloaded.
    await page.evaluate(() => ((window as unknown as { kept?: true }).kept = true));
    await page.locator(`header nav.nav a[href="${to}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${to.replace(/\//g, '\\/')}$`));
    await expect(page.locator('h1')).toHaveText(/\S/);

    const after = await headState(page);
    expect(after.title, 'the title must follow the route').not.toBe(before.title);
    expect(after.title).toBe(distTitle(to));
    expect(after.description).not.toBe(before.description);
    expect(after.canonical).toBe(`${ORIGIN}${to}`);
    expect(after.hreflang.sort()).toEqual(
      LANGS.map((l) => `${l}=${ORIGIN}${pathIn(to, l)}`)
        .concat(`x-default=${ORIGIN}${pathIn(to, 'en')}`)
        .sort(),
    );
    expect(after.lang, '<html lang> stays the language of the tree').toBe(lang);
    expect(after.jsonLd, 'the JSON-LD must describe the new page').not.toBe(before.jsonLd);
    expect(JSON.parse(after.jsonLd)['@graph']).toEqual(
      expect.arrayContaining([expect.objectContaining({ url: `${ORIGIN}${to}` })]),
    );

    // Focus starts at the heading of the page just opened, not back at the top of the document.
    const heading = page.locator('main#main h1');
    await expect(heading).toBeFocused();
    expect(
      await page.evaluate(() => (window as unknown as { kept?: true }).kept),
      'this must be a client-side hop, not a document load',
    ).toBe(true);
  });

  test(`the language switch loads a fresh document in ${lang}`, async ({ page }) => {
    const start = pathIn('/product', lang);
    const other: Lang = lang === 'en' ? 'nl' : 'en';
    await page.goto(start);
    await page.waitForLoadState('networkidle');
    await page.locator(`header a.lang-switch__item[hreflang="${other}"]`).click();
    await page.waitForLoadState('networkidle');
    const state = await headState(page);
    expect(state.lang).toBe(other);
    expect(state.title).toBe(distTitle(pathIn(start, other)));
    expect(state.canonical).toBe(`${ORIGIN}${pathIn(start, other)}`);
  });
}
