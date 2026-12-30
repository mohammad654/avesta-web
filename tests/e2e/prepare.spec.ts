import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { allExpectedRoutes, distFileFor } from './routes';

/**
 * Proves the test setup of the go-live run (phase `prepare`): the production build prerenders
 * every route to an HTML file, and the preview server serves the site in both languages.
 */

test('the build prerenders every expected route to an HTML file', () => {
  const missing = allExpectedRoutes()
    .filter(({ path }) => !existsSync(distFileFor(path)))
    .map(({ lang, path }) => `${path} (${lang})`);
  expect(missing, 'routes without prerendered HTML').toEqual([]);
});

for (const [lang, path] of [
  ['en', '/'],
  ['nl', '/nl/'],
] as const) {
  test(`the preview server serves ${path} in ${lang}`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('main#main h1')).toHaveCount(1);
  });
}
