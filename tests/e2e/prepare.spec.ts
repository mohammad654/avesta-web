import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectedRoutes } from './routes';

/**
 * Proves the test setup of the go-live run (phase `prepare`): the production build prerenders
 * every route to an HTML file, and the preview server serves the site in both languages.
 */

const DIST = join(__dirname, '../../dist/avesta-web/browser');

test('the build prerenders every expected route to an HTML file', () => {
  const missing = expectedRoutes().filter(
    (path) => !existsSync(join(DIST, path === '/' ? 'index.html' : `${path.slice(1)}/index.html`)),
  );
  expect(missing, 'routes without prerendered HTML').toEqual([]);
});

for (const [lang, path] of [
  ['en', '/'],
  ['nl', '/nl/'],
] as const) {
  test(`the preview server serves ${path} in ${lang}`, async ({ page }) => {
    // The Dutch site does not exist yet; phase `i18n` adds it and then this expectation holds.
    test.fail(lang === 'nl', 'no /nl/ routes yet (go-live phase i18n)');
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('main#main h1')).toHaveCount(1);
  });
}
