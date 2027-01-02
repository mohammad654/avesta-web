import { statSync } from 'node:fs';
import { join } from 'node:path';
import { Page, expect, test } from '@playwright/test';
import { DIST, LANGS, langOf, pathIn, publishedRoutes } from './routes';

/**
 * The Arabic site (AVESTA-KNOWLEDGE-SEO.md, track arabic-core): right to left, its own font
 * loaded only on /ar/, no letter-spacing or capitals, tall lines, isolated Latin runs, and no
 * sideways scrolling on a phone.
 */
const FONT_BUDGET = 100 * 1024;

/** Every font file the page asked for, after each section has been brought into view. */
async function fontsOf(page: Page, path: string): Promise<string[]> {
  const fonts = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('.woff2')) fonts.add(url.pathname);
  });
  await page.goto(path, { waitUntil: 'networkidle' });
  for (let y = 0; y < (await page.evaluate(() => document.body.scrollHeight)); y += 500) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
  }
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  return [...fonts];
}

for (const path of publishedRoutes()) {
  const lang = langOf(path);
  test(`fonts ${path}`, async ({ page }) => {
    const fonts = await fontsOf(page, path);
    const bytes = fonts.reduce((sum, font) => sum + statSync(join(DIST, font)).size, 0);
    expect(bytes, fonts.join(', ')).toBeLessThan(FONT_BUDGET);
    const arabic = fonts.filter((font) => font.includes('sans-arabic'));
    if (lang === 'ar') expect(arabic.length, 'the Arabic face').toBeGreaterThan(0);
    else expect(arabic, `${path} downloads the Arabic face`).toEqual([]);
  });

  if (lang !== 'ar') continue;

  test(`no sideways scrolling at 320 px ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(path, { waitUntil: 'networkidle' });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test(`Arabic type rules ${path}`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    const faults = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter((el) => !el.closest('[lang="en"], svg'))
        .filter((el) => {
          const style = getComputedStyle(el);
          return !['normal', '0px'].includes(style.letterSpacing) || style.textTransform !== 'none';
        })
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(faults, 'letter-spacing or capitals').toEqual([]);
    const ratio = await page.evaluate(() => {
      const style = getComputedStyle(document.body);
      return parseFloat(style.lineHeight) / parseFloat(style.fontSize);
    });
    expect(ratio).toBeCloseTo(1.8, 1);
  });
}

test('the switch reads English · Nederlands · العربية and goes to the twin page', async ({
  page,
}) => {
  await page.goto('/ar/pricing');
  const footer = page.locator('footer app-language-switch li');
  await expect(footer).toHaveText(['English', 'Nederlands', 'العربية']);
  for (const lang of LANGS.filter((l) => l !== 'ar')) {
    await expect(page.locator(`footer a[hreflang="${lang}"]`)).toHaveAttribute(
      'href',
      pathIn('/ar/pricing', lang),
    );
  }
});

test('Latin names, addresses and the wordmark are isolated on an Arabic page', async ({ page }) => {
  await page.goto('/ar/contact');
  await expect(page.locator('app-utility-bar a[href^="mailto:"] bdi')).toHaveCount(1);
  await expect(page.locator('app-wordmark').first()).toHaveAttribute('dir', 'ltr');
});

test('the shapes that point somewhere are mirrored', async ({ page }) => {
  const direction = () =>
    page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--dir').trim(),
    );
  await page.goto('/ar/pricing');
  expect(await direction()).toBe('-1');
  await page.goto('/pricing');
  expect(await direction()).toBe('1');
});

/**
 * Runs that the bidi algorithm breaks in right-to-left text: a price loses its symbol to the other
 * side, `C++` and paths lose their leading or trailing signs. Each is measured on the screen: the
 * first character has to paint left of the last one.
 */
function reorderedRuns(): string[] {
  const inArabic = /€ ?\d[\d.,]*\d|\+\d[\d ]+\d|C\/C\+\+|C\+\+|(?<![\w.])\/[\w.-]+(?:\/[\w.-]+)+/g;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const faults: string[] = [];
  const left = (node: Node, at: number): number | null => {
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    const rect = range.getClientRects()[0];
    return rect && rect.width > 0 ? rect.left + rect.top * 1e4 : null;
  };
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    const parent = node.parentElement;
    if (!parent || getComputedStyle(parent).direction !== 'rtl') continue;
    // Latin only: the whole node is one left-to-right run. With Arabic: only the fragile shapes.
    const runs = /\p{Script=Arabic}/u.test(text)
      ? [...text.matchAll(inArabic)]
      : /[A-Za-z0-9]/.test(text)
        ? [...text.matchAll(/\S(?:.*\S)?/g)]
        : [];
    for (const run of runs) {
      const first = left(node, run.index);
      const last = left(node, run.index + run[0].length - 1);
      if (first !== null && last !== null && first > last) faults.push(run[0]);
    }
  }
  return [...new Set(faults)];
}

for (const path of publishedRoutes().filter((p) => langOf(p) === 'ar')) {
  test(`Latin names, prices and paths read left to right ${path}`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    // Deferred sections hydrate as they come into view.
    for (let y = 0; y < (await page.evaluate(() => document.body.scrollHeight)); y += 500) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
    }
    await page.waitForLoadState('networkidle');
    await page.evaluate(() =>
      document.querySelectorAll('details').forEach((item) => (item.open = true)),
    );
    expect(await page.evaluate(reorderedRuns)).toEqual([]);
  });
}
