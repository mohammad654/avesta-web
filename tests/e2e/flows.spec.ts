import { readFileSync } from 'node:fs';
import { expect, Page, test } from '@playwright/test';
import { expectedRoutes, htmlFiles, Lang, LANGS, pathIn, pathOf, readContent } from './routes';

/**
 * Phase `flows` of the go-live run: every user journey on the built site, in both languages.
 *
 * Every test watches the browser: an uncaught exception, a console error or warning, a failed
 * request or a 4xx/5xx asset fails the test. The one exception is the Permissions-Policy feature
 * name `browsing-topics`, which this Chrome no longer knows (go-live finding F43, phase `security`
 * owns the response header). It is filtered **by that name**, so any other Permissions-Policy
 * complaint still fails.
 *
 * Tests tagged `@main` are the main flows; `playwright.config.ts` runs those in WebKit and Firefox
 * as well, everything else in Chrome only.
 */
const BROWSING_TOPICS = /Unrecognized feature: ['"]?browsing-topics/;
/**
 * WebKit prints this on every document that does not send `Cross-Origin-Embedder-Policy`. Like
 * `browsing-topics` it is a note about a response header, not about the page, and phase `security`
 * owns the decision (go-live finding F50). Filtered by that header's name only, so any other
 * cross-origin complaint still fails the test.
 */
const COEP_NOTE = /Cross-Origin-Embedder-Policy header is missing/;
/**
 * Firefox says this about a font `<link rel="preload">` on the *second* document of a session,
 * when the font comes from its cache. It is a note about a resource hint, not about the page:
 * on a cold load Firefox requests and loads both preloaded fonts (go-live F52, phase `speed`
 * confirms). Filtered by that wording only, so any other preload complaint still fails.
 */
const CACHED_PRELOAD = /preloaded with link preload was not used/;
/** Chrome's own note that a document came back 404. The 404 flow asks for exactly that. */
const DOCUMENT_404 = /Failed to load resource:.*404/;

interface Watcher {
  readonly problems: string[];
}

function watch(page: Page, alsoAllowed?: RegExp): Watcher {
  const problems: string[] = [];
  const allowed = (text: string) =>
    BROWSING_TOPICS.test(text) ||
    COEP_NOTE.test(text) ||
    CACHED_PRELOAD.test(text) ||
    (alsoAllowed?.test(text) ?? false);
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    if (allowed(message.text())) return;
    problems.push(`${type}: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    // A request the page itself cancelled when we navigated away is not a fault.
    const failure = request.failure()?.errorText ?? '';
    if (/ERR_ABORTED|NS_BINDING_ABORTED|Request was cancelled/i.test(failure)) return;
    problems.push(`requestfailed: ${request.url()} (${failure})`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && response.request().resourceType() !== 'document')
      problems.push(`asset ${response.status()}: ${response.url()}`);
  });
  return { problems };
}

function expectClean(watcher: Watcher, where: string): void {
  expect(watcher.problems, `console, errors and requests on ${where}`).toEqual([]);
}

/** The address the browser is on, as a path. The router drops a trailing slash, so `/nl/` = `/nl`. */
async function expectPath(page: Page, path: string, because?: string): Promise<void> {
  const want = path.replace(/\/+$/, '') || '/';
  await expect
    .poll(() => new URL(page.url()).pathname.replace(/\/+$/, '') || '/', {
      message: because,
      timeout: 15_000,
    })
    .toBe(want);
}

/** Wait until Angular has hydrated a control: event replay removes its `jsaction` marker. */
async function hydrated(page: Page, selector: string): Promise<void> {
  await page.waitForFunction(
    (css) => {
      const element = document.querySelector(css);
      return !!element && !element.hasAttribute('jsaction');
    },
    selector,
    { timeout: 30_000 },
  );
}

/**
 * Scroll the whole page so every `@defer` block loads, then wait for its height to settle and for
 * the prefetches those blocks schedule `on idle` to finish. A chunk still in flight when the next
 * navigation starts makes Angular log NG0750 about the page being replaced (go-live F51), which
 * would hide a real console fault behind noise from a page nobody is looking at any more.
 */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  for (let round = 0; round < 3; round++) {
    const before = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < before + 2000; y += 400) {
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
      await page.waitForTimeout(40);
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    if ((await page.evaluate(() => document.body.scrollHeight)) === before) break;
  }
  // Idle callbacks, and the chunk fetches they start, come after the network has first gone quiet.
  await page.waitForTimeout(1_200);
  await page.waitForLoadState('networkidle');
}

/** Angular's emulated encapsulation prefixes a component's keyframes name. */
function animationName(name: string): string {
  return name.replace(/^_ngcontent-[^_]*_/, '');
}

// ---------------------------------------------------------------------------
// Content the tests compare the pages against: never a string typed in here.
// ---------------------------------------------------------------------------

interface NavItem {
  label: string;
  href: string;
  children?: { label: string; href: string }[];
}
interface Chrome {
  nav: {
    label: string;
    menu: string;
    close: string;
    submenu: string;
    items: NavItem[];
    ctas: { label: string; href: string }[];
  };
  footer: { backToTop: string; languageLabel: string };
  microcopy: Record<string, string>;
  whatsapp: { label: string; newTabHint: string; message: string };
}
interface Section {
  kind: string;
  id?: string;
  heading?: string;
  ctas?: { label: string; href: string }[];
}
interface PageFile {
  seo: { title: string; description: string; path: string };
  sections: Section[];
}

function chrome(lang: Lang): Chrome {
  const site = readContent<Chrome>('site.json');
  if (lang === 'en') return site;
  const other = readContent<Partial<Chrome>>(`${lang}/chrome.json`);
  return { ...site, ...other, microcopy: { ...site.microcopy, ...other.microcopy } } as Chrome;
}

function pageFile(lang: Lang, id: string): PageFile {
  return readContent<PageFile>(lang === 'en' ? `pages/${id}.json` : `${lang}/pages/${id}.json`);
}

function services(lang: Lang): { slug: string; name: string; href?: string }[] {
  return readContent<{ services: { slug: string; name: string; href?: string }[] }>(
    lang === 'en' ? 'services.json' : `${lang}/services.json`,
  ).services.filter((service) => !service.href);
}

/** One route per page type, English; the Dutch twin comes from the route map. */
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
] as const;

// ---------------------------------------------------------------------------
// 1. Home: the hero animation and every call to action.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  const home = pathIn('/', lang);

  test(`@main home: the sunrise plays once and then stays put (${lang})`, async ({ page }) => {
    const watcher = watch(page);
    await page.goto(home);
    const sun = page.locator('.visual__sun');
    await expect(sun).toBeVisible();
    const running = await sun.evaluate((element) =>
      element.getAnimations({ subtree: true }).map((animation) => ({
        name: (animation as CSSAnimation).animationName,
        iterations: animation.effect?.getTiming().iterations ?? 0,
        duration: Number(animation.effect?.getTiming().duration ?? 0),
      })),
    );
    expect(
      running.map((a) => animationName(a.name)).sort(),
      'the hero animates the sun, nothing else',
    ).toEqual(['sun-fade', 'sun-rise']);
    expect(
      running.filter((a) => a.iterations !== 1).map((a) => animationName(a.name)),
      'every hero animation runs exactly once',
    ).toEqual([]);
    // Once the longest one has finished, nothing is animating any more: it does not loop.
    await page.waitForTimeout(Math.max(...running.map((a) => a.duration)) + 500);
    const unfinished = await sun.evaluate((element) =>
      element
        .getAnimations({ subtree: true })
        .filter((animation) => animation.playState !== 'finished')
        .map((animation) => (animation as CSSAnimation).animationName),
    );
    expect(unfinished, 'no hero animation runs a second time').toEqual([]);
    expectClean(watcher, home);
  });

  test(`home: reduced motion means no hero animation at all (${lang})`, async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    const watcher = watch(page);
    await page.goto(home);
    const sun = page.locator('.visual__sun');
    await expect(sun).toBeVisible();
    expect(
      await sun.evaluate((element) =>
        element.getAnimations({ subtree: true }).map((a) => (a as CSSAnimation).animationName),
      ),
      'no animation is created when the visitor asked for reduced motion',
    ).toEqual([]);
    // It still looks finished, not mid-rise: the sun is fully opaque and untransformed.
    expect(
      await sun.evaluate((element) => getComputedStyle(element).opacity),
      'the sun is visible without the fade',
    ).toBe('1');
    expectClean(watcher, `${home} with reduced motion`);
    await context.close();
  });

  test(`@main home: every call to action opens the page it names (${lang})`, async ({
    page,
    request,
  }) => {
    const watcher = watch(page);
    await page.goto(home);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('footer')).toBeVisible();

    await settle(page);
    const hrefs = await page
      .locator('a.btn, main a[href]')
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLAnchorElement).getAttribute('href') ?? ''),
      );
    const internal = [...new Set(hrefs.filter((href) => href.startsWith('/')))];
    expect(internal.length, 'Home has calls to action').toBeGreaterThan(5);
    for (const href of internal) {
      const response = await request.get(href);
      expect(response.status(), `${href} linked from ${home}`).toBe(200);
    }

    // Home itself, read end to end, must be clean. The clicks come after, because leaving a page
    // while a `@defer` chunk is still being fetched makes Angular log NG0750 (go-live F51) about
    // the page being replaced; the pages the clicks land on are console-checked by
    // "every page type opens with its own heading" and by the history tests.
    expectClean(watcher, home);

    // The two hero calls to action, clicked for real.
    for (const cta of pageFile(lang, 'home').sections[0]?.ctas ?? []) {
      await page.goto(home);
      await page.getByRole('link', { name: cta.label, exact: true }).first().click();
      await expectPath(page, cta.href);
      await expect(page.locator('h1'), `${cta.label} lands on a real page`).toHaveCount(1);
    }
  });
}

// ---------------------------------------------------------------------------
// 2. Navigation: mega-menu, mobile sheet, the active page, anchored headings.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  const home = pathIn('/', lang);
  const nav = chrome(lang).nav;
  const parent = nav.items.find((item) => item.children)!;

  test(`@main nav: the mega-menu opens with the mouse and closes again (${lang})`, async ({
    page,
  }) => {
    const watcher = watch(page);
    await page.goto(home);
    const toggle = page.locator(`header [data-toggle="${parent.href}"]`);
    const submenu = page.locator('header .nav__item.is-open .nav__sub');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await hydrated(page, `header [data-toggle="${parent.href}"]`);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // Read the whole open submenu at once: it must hold exactly the children of the content file.
    await expect(submenu.locator('a')).toHaveText(parent.children!.map((child) => child.label));
    for (const child of parent.children!) {
      await expect(submenu.getByRole('link', { name: child.label, exact: true })).toHaveAttribute(
        'href',
        pathIn(child.href, lang),
      );
    }
    // A click outside the menu closes it.
    await page.locator('main').click({ position: { x: 5, y: 5 } });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expectClean(watcher, `mega-menu on ${home}`);
  });

  test(`@main nav: the mega-menu works from the keyboard (${lang})`, async ({ page }) => {
    const watcher = watch(page);
    await page.goto(home);
    const toggle = page.locator(`header [data-toggle="${parent.href}"]`);
    await hydrated(page, `header [data-toggle="${parent.href}"]`);
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const first = page
      .locator('header .nav__item.is-open .nav__sub')
      .getByRole('link', { name: parent.children![0]!.label, exact: true });
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(
      toggle,
      'Escape gives focus back to the button that opened the menu',
    ).toBeFocused();
    // Enter on a submenu link navigates.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expectPath(page, parent.children![0]!.href);
    expectClean(watcher, `mega-menu keyboard on ${home}`);
  });

  test(`@main nav: the mobile menu closes on Escape, Close and a link (${lang})`, async ({
    page,
  }) => {
    test.slow();
    const watcher = watch(page);
    await page.setViewportSize({ width: 375, height: 780 });
    await page.goto(home);
    const button = page.locator('.header__menu-btn');
    const sheet = page.locator('#mobile-menu');
    // The sheet is a deferred chunk fetched on the first interaction, so give it room.
    await hydrated(page, '.header__menu-btn');

    await button.click();
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(button, 'focus returns to the Menu button').toBeFocused();

    // There is no "outside" to click: the sheet is a modal dialog that covers the viewport, so a
    // tap anywhere lands inside it. Its Close button is what stands in for a backdrop (F49).
    await button.click();
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    const box = (await sheet.boundingBox())!;
    const view = page.viewportSize()!;
    expect(
      { x: box.x, y: box.y, width: box.width },
      'the sheet covers the viewport, so nothing of the page is clickable behind it',
    ).toEqual({ x: 0, y: 0, width: view.width });
    expect(box.height, 'and it covers it top to bottom').toBeGreaterThanOrEqual(view.height);
    await sheet.getByRole('button', { name: nav.close, exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(button, 'focus returns to the Menu button').toBeFocused();

    // A link closes it and goes where it says.
    await button.click();
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    const plain = nav.items.find((item) => !item.children)!;
    await sheet.getByRole('link', { name: plain.label, exact: true }).click();
    await expect(sheet).toBeHidden();
    await expectPath(page, plain.href);
    expectClean(watcher, `mobile menu on ${home}`);
  });

  test(`@main nav: the page you are on is marked in the menu (${lang})`, async ({ page }) => {
    const watcher = watch(page);
    const target = nav.items.find((item) => !item.children)!;
    await page.goto(pathIn(target.href, lang));
    const current = page.locator('header .nav__link[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveText(target.label);
    expectClean(watcher, target.href);
  });

  test(`nav: the sticky header never covers an anchored heading (${lang})`, async ({ page }) => {
    const watcher = watch(page);
    const file = pageFile(lang, 'home');
    const anchored = file.sections.find((section) => section.id && section.id !== 'hero')!;
    await page.goto(`${pathIn('/', lang)}#${anchored.id}`);
    const section = page.locator(`#${anchored.id}`);
    await expect(section).toBeVisible();
    const headerBottom = await page
      .locator('header.header')
      .evaluate((element) => element.getBoundingClientRect().bottom);
    const sectionTop = await section.evaluate((element) => element.getBoundingClientRect().top);
    expect(
      sectionTop,
      `#${anchored.id} starts below the sticky header, not under it`,
    ).toBeGreaterThanOrEqual(headerBottom - 1);
    expectClean(watcher, `anchor #${anchored.id}`);
  });
}

// ---------------------------------------------------------------------------
// 3. Services: the overview, every service page, the checker, the short URLs.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  test(`@main services: the overview links to every published service (${lang})`, async ({
    page,
  }) => {
    const watcher = watch(page);
    const overview = pathIn('/services', lang);
    await page.goto(overview);
    for (const service of services(lang)) {
      const name = service.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const link = page
        .locator('main')
        .getByRole('link', { name: new RegExp(name, 'i') })
        .first();
      await expect(link, `${service.name} is on ${overview}`).toHaveAttribute(
        'href',
        pathIn(`/services/${service.slug}`, lang),
      );
    }
    expectClean(watcher, overview);
  });

  for (const service of services(lang)) {
    const route = pathIn(`/services/${service.slug}`, lang);
    test(`services: ${route} opens and offers its next step`, async ({ page }) => {
      const watcher = watch(page);
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('nav[aria-label] a[href]').first()).toBeVisible();
      await expect(page.locator('main a.btn').first()).toBeVisible();
      expectClean(watcher, route);
    });
  }

  test(`@main services: the CRA checker scores what you answer (${lang})`, async ({ page }) => {
    const watcher = watch(page);
    const route = pathIn('/cra-readiness', lang);
    interface Option {
      label: string;
      points: number;
      exit?: boolean;
    }
    const copy = readContent<{
      bands: Record<string, { headline: string }>;
      critical: string;
      next: string;
      seeResult: string;
      exit: { body: string };
      questions: { id: number; options: Option[] }[];
    }>(lang === 'en' ? 'cra-checker.json' : `${lang}/cra-checker.json`);
    const advance = page.getByRole('button', {
      name: new RegExp(`^(${copy.next}|${copy.seeResult})$`),
    });

    const run = async (choose: (options: Option[]) => number, stopAfterFirst = false) => {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      await hydrated(page, '.cra__start');
      await page.locator('.cra__start').click();
      for (const question of copy.questions) {
        await page.getByRole('radio').nth(choose(question.options)).click();
        await advance.click();
        if (stopAfterFirst) return;
      }
    };
    const best = (options: Option[]) =>
      options.indexOf(options.reduce((a, b) => (b.points > a.points ? b : a)));
    const worst = (options: Option[]) => {
      const open = options.filter((option) => !option.exit);
      return options.indexOf(open.reduce((a, b) => (b.points < a.points ? b : a)));
    };

    // Best answer to everything: the strong band, no "needs attention first" note.
    await run(best);
    await expect(page.locator('.cra__panel')).toContainText(copy.bands['strong']!.headline);
    await expect(page.locator('.cra__panel')).not.toContainText(copy.critical);

    // Worst answer to everything (never the exit option): the early band, with that note.
    await run(worst);
    await expect(page.locator('.cra__panel')).toContainText(copy.bands['early']!.headline);
    await expect(page.locator('.cra__panel')).toContainText(copy.critical);

    // The gate question's exit answer ends the check instead of scoring it.
    await run((options) => options.findIndex((option) => option.exit), true);
    await expect(page.locator('.cra__panel')).toContainText(copy.exit.body);
    expectClean(watcher, route);
  });
}

test('services: the short URLs /websites and /ai land on the right page', async ({ request }) => {
  const { aliases } = readContent<{ aliases: { from: string; to: string }[] }>('route-map.json');
  for (const alias of aliases) {
    for (const lang of LANGS) {
      const from = lang === 'en' ? alias.from : `/nl${alias.from}`;
      const response = await request.get(from, { maxRedirects: 0 });
      expect(response.status(), `${from} is a permanent redirect`).toBe(301);
      expect(response.headers()['location'], `${from} points at the page it means`).toContain(
        pathIn(alias.to, lang),
      );
      const followed = await request.get(from);
      expect(followed.status(), `${from} ends on a real page`).toBe(200);
    }
  }
});

// ---------------------------------------------------------------------------
// 4. The other page types, the CV download and security.txt.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  test(`@main pages: every page type opens with its own heading (${lang})`, async ({ page }) => {
    test.slow();
    const watcher = watch(page);
    const seen = new Set<string>();
    for (const type of PAGE_TYPES) {
      const route = pathIn(type, lang);
      const response = await page.goto(route);
      expect(response?.status(), route).toBe(200);
      await expect(page.locator('h1'), route).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      const heading = (await page.locator('h1').innerText()).trim();
      expect(heading, `${route} has a heading`).not.toBe('');
      expect(seen.has(heading), `${route} has a heading of its own`).toBe(false);
      seen.add(heading);
    }
    expectClean(watcher, `the ${PAGE_TYPES.length} page types in ${lang}`);
  });

  test(`pages: the freelance CV link points at a real file (${lang})`, async ({
    page,
    request,
  }) => {
    const watcher = watch(page);
    const route = pathIn('/freelance', lang);
    await page.goto(route);
    const cta = pageFile(lang, 'freelance')
      .sections.flatMap((section) => section.ctas ?? [])
      .find((item) => /cv/i.test(item.href) || /cv/i.test(item.label));
    expect(cta, 'the freelance page offers a CV').toBeTruthy();
    if (cta!.href.startsWith('[')) {
      // The CV file itself is a placeholder the founder still has to supply, so the control must
      // say so rather than link nowhere (go-live F48).
      await expect(
        page.locator('[aria-disabled="true"]').filter({ hasText: cta!.label }),
        'an unfilled CV link is a disabled control, not a dead link',
      ).toHaveCount(1);
      await expect(page.locator(`a[href="${cta!.href}"]`)).toHaveCount(0);
    } else {
      const file = await request.get(cta!.href);
      expect(file.status(), cta!.href).toBe(200);
      expect(file.headers()['content-type'], 'the CV is a PDF').toContain('pdf');
      await expect(page.locator(`a[href="${cta!.href}"]`)).toHaveAttribute('download', '');
    }
    expectClean(watcher, route);
  });
}

test('pages: /.well-known/security.txt is served and points at the disclosure page', async ({
  request,
}) => {
  const response = await request.get('/.well-known/security.txt');
  expect(response.status()).toBe(200);
  const body = await response.text();
  expect(body).toMatch(/^Contact: /m);
  expect(body).toMatch(/^Expires: /m);
  expect(body).toContain('/.well-known/security.txt');
  const expires = /^Expires: (\S+)$/m.exec(body)?.[1];
  expect(new Date(expires!).getTime(), 'security.txt has not expired').toBeGreaterThan(Date.now());
  const policy = /^Policy: (\S+)$/m.exec(body)?.[1];
  expect(policy, 'security.txt names a policy page').toBeTruthy();
  const page = await request.get(new URL(policy!).pathname);
  expect(page.status(), policy).toBe(200);
});

// ---------------------------------------------------------------------------
// 5. Pricing: the billing toggle, and no price while the prices are not set.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  const route = pathIn('/pricing', lang);

  test(`@main pricing: the billing toggle switches and is kept in the URL (${lang})`, async ({
    page,
  }) => {
    const watcher = watch(page);
    await page.goto(route);
    const monthly = page.locator('[data-billing="monthly"]');
    const yearly = page.locator('[data-billing="yearly"]');
    await expect(monthly).toHaveAttribute('aria-checked', 'true');
    await hydrated(page, '[data-billing="monthly"]');
    await yearly.click();
    await expect(yearly).toHaveAttribute('aria-checked', 'true');
    await expect(monthly).toHaveAttribute('aria-checked', 'false');
    await expect(page).toHaveURL(/billing=yearly/);
    // Writing the choice into the URL must not take focus off the control (go-live F47).
    await expect(yearly).toBeFocused();
    // Arrow keys move the choice, as a radio group should.
    await page.keyboard.press('ArrowLeft');
    await expect(monthly).toHaveAttribute('aria-checked', 'true');
    await expect(monthly).toBeFocused();
    // The choice survives a reload, because it is in the URL. The prerendered markup shows the
    // default, so the restore lands with hydration: wait for it rather than for a fixed moment.
    await yearly.click();
    await expect(page, 'the URL carries the choice before we reload it').toHaveURL(
      /billing=yearly/,
    );
    await page.reload();
    await hydrated(page, '[data-billing="yearly"]');
    await expect(page.locator('[data-billing="yearly"]')).toHaveAttribute('aria-checked', 'true', {
      timeout: 20_000,
    });
    expectClean(watcher, route);
  });

  test(`pricing: no amount is shown while the plan prices are unset (${lang})`, async ({
    page,
  }) => {
    const watcher = watch(page);
    await page.goto(route);
    const { plans } = readContent<{ plans: { monthly: number | null; yearly: number | null }[] }>(
      'pricing.json',
    );
    const anySet = plans.some((plan) => plan.monthly !== null || plan.yearly !== null);
    const contactUs = chrome(lang).microcopy['contactUs']!;
    const amounts = page.locator('.plans .plan__amount');
    await expect(amounts).toHaveCount(plans.length);
    const texts = (await amounts.allInnerTexts()).map((text) => text.trim());
    if (anySet) {
      expect(
        texts.some((text) => /\d/.test(text)),
        'a plan with a price shows it',
      ).toBe(true);
    } else {
      expect(
        texts.filter((text) => text !== contactUs),
        'every plan says "contact us" while no price is set',
      ).toEqual([]);
      await expect(page.locator('.plans'), 'no amount reaches the page').not.toHaveText(
        /[€$]\s?\d/,
      );
      // The same must hold for the whole page, calculator and services table included.
      await page.getByRole('tab').last().click();
      await expect(page.locator('main'), 'no amount on the services tab either').not.toHaveText(
        /[€$]\s?\d/,
      );
    }
    expectClean(watcher, route);
  });
}

// ---------------------------------------------------------------------------
// 6. The language switch: every page type, there and back.
// ---------------------------------------------------------------------------

for (const type of PAGE_TYPES) {
  test(`@main language switch: ${type} goes to its twin and back`, async ({ page }) => {
    test.slow(); // two full document loads, each read end to end before the next click
    const watcher = watch(page);
    const english = pathIn(type, 'en');
    const dutch = pathIn(type, 'nl');
    const label = (lang: Lang) => (lang === 'en' ? 'Nederlands' : 'English');

    await page.goto(english);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await settle(page);
    await page
      .locator('header')
      .getByRole('link', { name: label('en') })
      .first()
      .click();
    await expectPath(page, dutch, 'the switch opens the twin, not Home');
    await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
    await settle(page);

    await page
      .locator('footer')
      .getByRole('link', { name: label('nl') })
      .first()
      .click();
    await expectPath(page, english, 'and back again');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expectClean(watcher, `${english} ↔ ${dutch}`);
  });
}

test('language switch: the twin link is right from the first paint, before hydration', async ({
  browser,
}) => {
  // With JavaScript off nothing hydrates, so this is the prerendered answer; with it on the link
  // must not change under the visitor's cursor (go-live F46).
  test.slow();
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const lang of LANGS) {
    const other = lang === 'en' ? 'nl' : 'en';
    for (const route of expectedRoutes(lang)) {
      await page.goto(route);
      const hrefs = await page
        .locator('a.lang-switch__item')
        .evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLAnchorElement).getAttribute('href')),
        );
      expect(hrefs.length, `${route} shows the switch`).toBeGreaterThan(0);
      expect(new Set(hrefs), route).toEqual(new Set([pathIn(route, other)]));
    }
  }
  await context.close();
});

// ---------------------------------------------------------------------------
// 7. 404 in both languages.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  test(`@main 404: an unknown ${lang} URL shows the Avesta page with a way home`, async ({
    page,
  }) => {
    // The one allowed console line is the browser's own note that the document came back 404,
    // which is exactly what this flow asks the host for.
    const watcher = watch(page, DOCUMENT_404);
    const unknown = lang === 'en' ? '/no-such-page-here' : '/nl/geen-pagina-hier';
    const response = await page.goto(unknown);
    expect(response?.status(), 'the host answers 404, not 200').toBe(404);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);

    const hero = pageFile(lang, 'not-found').sections[0]!;
    await expect(page.locator('h1')).toHaveText(hero.heading!);
    const home = hero.ctas!.find((cta) => cta.href === pathIn('/', lang))!;
    await page.getByRole('link', { name: home.label, exact: true }).click();
    await expectPath(page, pathIn('/', lang));
    await expect(page.locator('h1')).toHaveText(pageFile(lang, 'home').sections[0]!.heading!);
    expectClean(watcher, unknown);
  });
}

// ---------------------------------------------------------------------------
// 8. External links and the theme switch.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  test(`external links: a new tab is always opened safely (${lang})`, async ({ page }) => {
    const watcher = watch(page);
    const route = pathIn('/contact', lang);
    await page.goto(route);
    const external = await page
      .locator('a[href^="http"]:not([href*="avestatech.nl"]), a[href^="mailto:"], a[href^="tel:"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const anchor = node as HTMLAnchorElement;
          return {
            href: anchor.getAttribute('href') ?? '',
            target: anchor.getAttribute('target'),
            rel: anchor.getAttribute('rel') ?? '',
          };
        }),
      );
    expect(external.length, 'the contact page links out').toBeGreaterThan(0);
    for (const link of external) {
      if (link.target !== '_blank') continue;
      expect(link.rel.split(/\s+/), `${link.href} opens a new tab`).toEqual(
        expect.arrayContaining(['noopener', 'noreferrer']),
      );
    }
    // The WhatsApp button is the one new tab the site opens: it must carry the real number and
    // the message of the page's own language.
    const { whatsapp } = chrome(lang);
    const button = page.locator('a.whatsapp');
    await expect(button).toHaveAttribute('target', '_blank');
    await expect(button).toHaveAttribute('rel', /noopener/);
    await expect(button).toHaveAttribute('rel', /noreferrer/);
    const href = new URL((await button.getAttribute('href'))!);
    expect(href.host).toBe('wa.me');
    expect(
      href.pathname.replace(/\D/g, '').length,
      'a real number, not a placeholder',
    ).toBeGreaterThan(8);
    expect(href.searchParams.get('text')).toBe(whatsapp.message);
    await expect(button).toHaveAccessibleName(`${whatsapp.label} ${whatsapp.newTabHint}`);
    expectClean(watcher, route);
  });
}

test('every new tab the published site opens carries rel="noopener noreferrer"', () => {
  const unsafe = htmlFiles().flatMap((file) => {
    const html = readFileSync(file, 'utf8');
    return [...html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => {
        const rel = /rel="([^"]*)"/.exec(tag)?.[1] ?? '';
        return !rel.includes('noopener') || !rel.includes('noreferrer');
      })
      .map((tag) => `${pathOf(file)}: ${tag}`);
  });
  expect(unsafe).toEqual([]);
});

test('every link that leaves our origin says where it goes', async ({ page }) => {
  // The one external address the site publishes is the WhatsApp link; it has to be the real
  // number from the content file, and the number must not be split across the two languages.
  const watcher = watch(page);
  const numbers = new Set<string>();
  for (const lang of LANGS) {
    await page.goto(pathIn('/', lang));
    const href = new URL((await page.locator('a.whatsapp').getAttribute('href'))!);
    expect(href.host, `${lang} WhatsApp link`).toBe('wa.me');
    expect(href.searchParams.get('text'), `${lang} WhatsApp message`).toBe(
      chrome(lang).whatsapp.message,
    );
    numbers.add(href.pathname);
  }
  expect([...numbers], 'the same number in both languages').toHaveLength(1);
  // The sample report links out to the scanner documentation; those open in the same tab.
  await page.goto('/product/sample-report');
  const refs = await page
    .locator('main a[href^="http"]:not([href*="avestatech.nl"])')
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        href: (node as HTMLAnchorElement).href,
        target: (node as HTMLAnchorElement).getAttribute('target'),
        rel: (node as HTMLAnchorElement).getAttribute('rel') ?? '',
      })),
    );
  for (const ref of refs) {
    if (ref.target === '_blank')
      expect(ref.rel.split(/\s+/), ref.href).toEqual(
        expect.arrayContaining(['noopener', 'noreferrer']),
      );
  }
  expectClean(watcher, 'the external links of the site');
});

test('the site has no theme switch, so no theme has to be remembered', async ({ page }) => {
  // Brief v1 has one palette (navy / cream). This test is the record that the flows phase looked:
  // add a switch and it fails, and the "choice kept after reload, no flash" flow has to be written.
  const watcher = watch(page);
  await page.goto('/');
  await expect(
    page.locator(
      '[data-theme-toggle], button[aria-label*="theme" i], button[aria-label*="dark" i], ' +
        'button[aria-label*="thema" i], input[name*="theme" i]',
    ),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.getAttribute('data-theme')),
    'no theme is written on <html>',
  ).toBeNull();
  expect(
    await page.evaluate(() => ({ ...localStorage })),
    'nothing is kept in the browser for a theme',
  ).toEqual({});
  expectClean(watcher, '/');
});

// ---------------------------------------------------------------------------
// 9. Every page type: deep link, refresh, back and forward, and a slow network.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  const home = pathIn('/', lang);
  for (const route of expectedRoutes(lang)) {
    test(`history: deep link, refresh, back and forward on ${route}`, async ({ page }) => {
      const watcher = watch(page);
      // Deep link straight into the page, with no visit to Home first.
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const heading = (await page.locator('h1').innerText()).trim();
      await page.reload();
      await expect(page.locator('h1'), `${route} after a refresh`).toHaveText(heading);

      if (route !== home) {
        // In-app navigation away and back through the browser's own buttons.
        await page.waitForLoadState('networkidle');
        await page.locator('header .header__logo').click();
        await expectPath(page, home, 'the logo opens Home');
        await page.goBack();
        await expectPath(page, route, 'Back returns to the page we deep-linked into');
        await expect(page.locator('h1'), `${route} after Back`).toHaveText(heading);
        await page.goForward();
        await expectPath(page, home, 'Forward goes to Home again');
        await page.goBack();
        await expect(page.locator('h1'), `${route} after Forward and Back`).toHaveText(heading);
      }
      expectClean(watcher, route);
    });
  }

  test(`@main slow 3G: every published page still arrives and reads (${lang})`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'network throttling needs the Chrome DevTools Protocol');
    test.slow();
    const watcher = watch(page);
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    // "Slow 3G" as DevTools defines it: 400 kbps, 400 ms round trip.
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 400,
      downloadThroughput: (400 * 1024) / 8,
      uploadThroughput: (400 * 1024) / 8,
    });
    for (const route of expectedRoutes(lang)) {
      const response = await page.goto(route, { waitUntil: 'commit', timeout: 120_000 });
      expect(response?.status(), route).toBe(200);
      // The prerendered text is readable before any script has run.
      await expect(page.locator('h1'), route).not.toBeEmpty();
      await expect(page.locator('main#main'), route).toBeVisible();
    }
    await session.detach();
    expectClean(watcher, `slow 3G in ${lang}`);
  });
}

// ---------------------------------------------------------------------------
// 10. Visual regression: Home and one service page, two widths, both languages.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  for (const type of ['/', '/services/cra-readiness-scan'] as const) {
    for (const width of [375, 1280] as const) {
      const route = pathIn(type, lang);
      const name = `${type === '/' ? 'home' : 'service'}-${lang}-${width}.png`;
      test(`visual: ${route} at ${width}px`, async ({ page }) => {
        test.slow();
        await page.setViewportSize({ width, height: width === 375 ? 780 : 900 });
        await page.goto(route);
        // Hydrate every deferred section and wait for the page height to stop changing, so the
        // baseline is the finished page and not one frame of its arrival.
        await settle(page);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator('footer')).toBeVisible();
        await expect(page.locator('.section-placeholder')).toHaveCount(0);
        await expect(page).toHaveScreenshot(name, {
          fullPage: true,
          animations: 'disabled',
          caret: 'hide',
          maxDiffPixelRatio: 0.01,
          timeout: 30_000,
        });
      });
    }
  }
}
