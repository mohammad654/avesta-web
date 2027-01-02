import { readFileSync } from 'node:fs';
import { expect, Page, test } from '@playwright/test';
import { copyFor } from './contact';
import {
  allExpectedRoutes,
  htmlFiles,
  Lang,
  LANGS,
  pathIn,
  pathOf,
  publishedRoutes,
  readContent,
} from './routes';
import { expectClean, watch } from './watch';

/**
 * Go-live track `pages`: only what the other specs do not already drive. Forms are in
 * `forms.spec.ts`, layout in `layout.spec.ts`, no-JavaScript and hydration in `rendering.spec.ts`,
 * menus and the 404 flow in `flows.spec.ts`.
 */
const ORIGIN = /^https:\/\/avestatech\.nl/;

const switchName: Record<Lang, string> = { en: 'English', nl: 'Nederlands', ar: 'العربية' };

// Every published page: 200, one H1, and no console error, failed request or 4xx asset.
for (const lang of LANGS) {
  test(`every ${lang} page loads clean`, async ({ page }) => {
    test.slow();
    const watcher = watch(page);
    for (const { path } of allExpectedRoutes().filter((route) => route.lang === lang)) {
      const response = await page.goto(path, { waitUntil: 'networkidle' });
      expect(response?.status(), path).toBe(200);
      await expect(page.locator('h1'), path).toHaveCount(1);
    }
    expectClean(watcher, `the ${lang} pages`);
  });
}

// Crawler: every internal link of every built page answers, and every #fragment exists.
test('every link on every page opens a real page and anchor', async ({ request }) => {
  const targets = new Map<string, string>();
  for (const file of htmlFiles()) {
    const from = pathOf(file);
    const html = readFileSync(file, 'utf8');
    for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
      const url = new URL(href!.replace(/&amp;/g, '&'), `https://avestatech.nl${from}`);
      if (ORIGIN.test(url.href)) targets.set(url.pathname + url.hash, from);
    }
  }
  const bodies = new Map<string, { status: number; body: string }>();
  const broken: string[] = [];
  for (const [target, from] of targets) {
    const [path, hash] = target.split('#') as [string, string?];
    if (!bodies.has(path)) {
      const response = await request.get(path);
      bodies.set(path, { status: response.status(), body: await response.text() });
    }
    const { status, body } = bodies.get(path)!;
    if (status !== 200) broken.push(`${from} -> ${target}: ${status}`);
    else if (hash && !body.includes(`id="${decodeURIComponent(hash)}"`))
      broken.push(`${from} -> ${target}: no such anchor`);
  }
  expect(targets.size).toBeGreaterThan(50);
  expect(broken).toEqual([]);
});

// The language switch, one page per type, through all three languages and back.
const TYPES = [
  '/',
  '/services/quality-scan',
  '/product',
  '/services',
  '/contact',
  '/legal/privacy',
];

for (const type of TYPES) {
  test(`language switch: ${type} en, ar, nl and back, with dir`, async ({ page }) => {
    test.slow();
    expect(publishedRoutes()).toContain(type);
    const watcher = watch(page);
    await page.goto(type, { waitUntil: 'networkidle' });
    for (const lang of ['ar', 'nl', 'ar', 'en'] as const) {
      await page.locator('header').getByRole('link', { name: switchName[lang] }).first().click();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      expect(new URL(page.url()).pathname.replace(/\/$/, '')).toBe(
        pathIn(type, lang).replace(/\/$/, ''),
      );
      await page.waitForLoadState('networkidle');
    }
    expectClean(watcher, `the switch on ${type}`);
  });
}

// Addresses are read left to right on an Arabic page.
test('the e-mail field and the contact details stay left to right in Arabic', async ({ page }) => {
  await page.goto(pathIn('/contact', 'ar'));
  await expect(page.locator('#contact-email')).toHaveCSS('direction', 'ltr');
  for (const scheme of ['mailto:', 'tel:']) {
    const link = page.locator(`main a[href^="${scheme}"]`).first();
    expect(
      await link.evaluate((a) => getComputedStyle(a.querySelector('bdi') ?? a).unicodeBidi),
      scheme,
    ).toMatch(/isolate/);
  }
});

// A grid card reads from the start edge, even in a section that centres its heading.
test('card text is not centred under a start-aligned title', async ({ page }) => {
  for (const lang of LANGS) {
    await page.goto(pathIn('/', lang));
    const cards = page.locator('#who-we-help li');
    expect(await cards.count()).toBeGreaterThan(0);
    await expect(cards.first()).toHaveCSS('text-align', 'start');
  }
});

// On a phone both sides of the comparison are on screen, not one of them behind a sideways swipe.
test('the product comparison shows both columns on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const lang of LANGS) {
    await page.goto(pathIn('/product', lang));
    const wrap = page.locator('app-comparison-section .table-wrap');
    await wrap.scrollIntoViewIfNeeded();
    const hidden = await wrap.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(hidden, `${lang}: pixels behind the edge`).toBeLessThanOrEqual(0);
  }
});

// The five main flows once on an iPhone (project `iphone`, WebKit).
const menuLabel = (lang: Lang) =>
  readContent<{ nav: { menu: string } }>(lang === 'en' ? 'site.json' : `${lang}/chrome.json`).nav
    .menu;

/** Angular's event replay marker is gone once the control is live. */
async function live(page: Page, selector: string): Promise<void> {
  await page.waitForFunction(
    (css) => document.querySelector(css)?.hasAttribute('jsaction') === false,
    selector,
    { timeout: 30_000 },
  );
}

test.describe('@iphone main flows', () => {
  test('menu opens and a link in it opens the page', async ({ page }) => {
    const watcher = watch(page);
    await page.goto('/');
    await live(page, '.header__menu-btn');
    await page.getByRole('button', { name: menuLabel('en'), exact: true }).click();
    const sheet = page.locator('#mobile-menu');
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    await sheet.locator('a[href="/pricing"]').click();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(sheet).toBeHidden();
    expectClean(watcher, 'menu');
  });

  test('the language switch reaches the Arabic twin', async ({ page }) => {
    const watcher = watch(page);
    await page.goto('/services', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: switchName.ar }).first().click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('h1')).toHaveCount(1);
    expectClean(watcher, 'switch');
  });

  test('a service is reached from the overview', async ({ page }) => {
    const watcher = watch(page);
    await page.goto('/services', { waitUntil: 'networkidle' });
    await page.locator('main a[href="/services/quality-scan"]').first().click();
    await expect(page).toHaveURL(/quality-scan$/);
    await expect(page.locator('h1')).toHaveCount(1);
    await page.waitForLoadState('networkidle');
    expectClean(watcher, 'service');
  });

  test('the billing toggle switches', async ({ page }) => {
    const watcher = watch(page);
    await page.goto('/pricing', { waitUntil: 'networkidle' });
    const radios = page.getByRole('radio');
    await radios.nth(1).scrollIntoViewIfNeeded();
    await expect(async () => {
      await radios.nth(1).click();
      await expect(radios.nth(1)).toBeChecked({ timeout: 2_000 });
    }).toPass();
    expectClean(watcher, 'pricing');
  });

  test('the contact form sends, with the service mocked', async ({ page }) => {
    // WebKit sends a CORS preflight that `page.route` answers together with the POST.
    const posts: string[] = [];
    await page.route('https://api.web3forms.com/**', async (route) => {
      if (route.request().method() === 'POST') posts.push(route.request().postData() ?? '');
      await route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        contentType: 'application/json',
        body: '{"success":true}',
      });
    });
    const watcher = watch(page);
    await page.goto('/contact', { waitUntil: 'networkidle' });
    await live(page, 'form.contact__form');
    await page.locator('#contact-name').fill('Ada Lovelace');
    await page.locator('#contact-email').fill('ada@example.com');
    await page.locator('#contact-need').selectOption('other');
    await page.locator('#contact-message').fill('A short test message.');
    await page.locator('#contact-consent').check();
    // The form treats a Send within a few seconds of opening as a bot.
    await page.waitForTimeout(4_000);
    await page.getByRole('button', { name: copyFor('en').submit }).click();
    await expect(page.locator('#contact-status')).toHaveText(copyFor('en').success);
    expect(posts).toHaveLength(1);
    expectClean(watcher, 'contact');
  });
});
