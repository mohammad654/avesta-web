import { expect, test } from '@playwright/test';
import { Lang, langOf, publishedRoutes, readContent } from './routes';

/** The main menu's accessible name, in the language of the page (one source: the content). */
function navLabel(lang: Lang): string {
  const file = lang === 'en' ? 'site.json' : `${lang}/chrome.json`;
  return readContent<{ nav: { label: string } }>(file).nav.label;
}

function notFoundHeading(lang: 'nl' | 'ar'): string {
  const page = readContent<{ sections: { kind: string; heading?: string }[] }>(
    `${lang}/pages/not-found.json`,
  );
  return page.sections.find((s) => s.kind === 'hero')!.heading!;
}

for (const path of publishedRoutes()) {
  test(`smoke ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const response = await page.goto(path, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator(`header nav[aria-label="${navLabel(langOf(path))}"]`)).toHaveCount(1);
    await expect(page.locator('main#main')).toHaveCount(1);
    await expect(page.locator('footer')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test('unknown URLs answer HTTP 404 with the friendly page', async ({ page }) => {
  const response = await page.goto('/this-does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('This page does not exist.');
});

test('an unknown Dutch URL answers 404 with the Dutch page', async ({ page }) => {
  const response = await page.goto('/nl/deze-bestaat-niet');
  expect(response?.status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
  await expect(page.locator('h1')).toHaveText(notFoundHeading('nl'));
});

test('an unknown Arabic URL answers 404 with the Arabic page, right to left', async ({ page }) => {
  const response = await page.goto('/ar/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('h1')).toHaveText(notFoundHeading('ar'));
});
