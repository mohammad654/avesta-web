/**
 * Phase `a11y`: WCAG 2.2 AA over the whole published site. One parameterized test per sweep,
 * looping over every route in both languages. Keyboard, zoom and motion live in
 * `a11y-interaction.spec.ts`.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  A11Y_ROUTES,
  AXE_TAGS,
  MUST_BE_NAMED,
  ariaTree,
  axeLines,
  contrastFailures,
  openFully,
  reviewLines,
} from './a11y';
import { langOf, pathIn } from './routes';

for (const path of A11Y_ROUTES) {
  /**
   * axe twice on one page load: as the site is painted, and with the operating system asking for
   * dark. The site declares `color-scheme: light` and has one palette (there is no theme switch),
   * so the dark run must find exactly the same page — it proves the declaration holds and that no
   * form control, scrollbar or autofill is repainted dark on cream.
   */
  test(`axe ${path}`, async ({ page }) => {
    await openFully(page, path);
    const light = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(axeLines(light.violations), 'violations (light)').toEqual([]);
    expect(await reviewLines(page, light.incomplete), 'needs review (light)').toEqual([]);

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(100);
    const dark = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(axeLines(dark.violations), 'violations (dark OS preference)').toEqual([]);
    expect(await reviewLines(page, dark.incomplete), 'needs review (dark OS preference)').toEqual(
      [],
    );
  });

  /**
   * Contrast of every visible text element, computed from what the browser actually paints,
   * including the elements axe cannot judge: text over a gradient or an image, and text inside
   * `aria-hidden` (still visible, so 1.4.3 still applies). **Check first** for this site: gold
   * `#c9a461` and gold-ink `#a8843f` as small text on cream, and muted text on navy.
   *
   * Measured twice on one load, as the page is painted and with the operating system asking for
   * dark. The site has one palette and declares `color-scheme: light`, so the second pass has to
   * read exactly the same numbers: it is what proves the declaration, not the hope, is holding.
   */
  test(`contrast ${path}`, async ({ page }) => {
    await openFully(page, path);
    const light = await contrastFailures(page);
    expect(light, 'contrast (light)').toEqual([]);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(100);
    expect(await contrastFailures(page), 'contrast (dark OS preference)').toEqual([]);
  });

  /**
   * Names and landmarks from the real accessibility tree: nothing that a screen reader lands on
   * may be nameless, there is one `banner`, `main` and `contentinfo`, and every menu carries its
   * own label.
   */
  test(`names and landmarks ${path}`, async ({ page }) => {
    await openFully(page, path);
    const tree = await ariaTree(page);
    const lines = tree.split('\n');

    expect(
      lines.filter((l) => MUST_BE_NAMED.test(l)),
      'nameless controls',
    ).toEqual([]);
    expect(
      lines.filter((l) => /^\s*- banner\b/.test(l)),
      'one banner',
    ).toHaveLength(1);
    expect(
      lines.filter((l) => /^\s*- main\b/.test(l)),
      'one main',
    ).toHaveLength(1);
    expect(
      lines.filter((l) => /^\s*- contentinfo\b/.test(l)),
      'one contentinfo',
    ).toHaveLength(1);

    const menus = lines
      .filter((l) => /^\s*- navigation\b/.test(l))
      .map((l) => l.match(/"([^"]*)"/)?.[1] ?? '');
    expect(menus.length, 'at least the main menu').toBeGreaterThan(0);
    expect(new Set(menus).size, `one label per menu, got ${menus.join(' | ')}`).toBe(menus.length);

    // Icons are decoration: the sprite must never reach the tree as an unnamed image.
    const svgs = await page.locator('svg').evaluateAll((nodes) =>
      nodes
        .filter(
          (n) => !n.closest('[aria-hidden="true"]') && n.getAttribute('aria-hidden') !== 'true',
        )
        .filter((n) => !n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby'))
        .map((n) => n.outerHTML.slice(0, 80)),
    );
    expect(svgs, 'every icon is hidden from assistive technology or named').toEqual([]);
  });

  /**
   * 3.1.1 and 3.1.2: the page's own language, and a phrase in another language carrying its own.
   * Checked on the painted page; `tests/e2e/i18n.spec.ts` checks the prerendered HTML.
   */
  test(`language ${path}`, async ({ page }) => {
    await openFully(page, path);
    expect(await page.locator('html').getAttribute('lang')).toBe(langOf(path));
    const tags = await page
      .locator('[lang]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('lang') ?? ''));
    for (const tag of tags)
      expect(tag, 'a well-formed language tag').toMatch(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/);
  });
}

/** The Kurdish word on About is Sorani in Arabic script: `ckb`, not the `ku` macrolanguage. */
for (const lang of ['en', 'nl'] as const) {
  test(`a foreign phrase names its own language (${lang} about)`, async ({ page }) => {
    await openFully(page, pathIn('/about', lang));
    const kurdish = page.locator('[lang="ckb"]');
    await expect(kurdish).toHaveCount(1);
    await expect(kurdish).toHaveAttribute('dir', 'rtl');
    await expect(kurdish).toHaveText('فەرنجی');
  });
}

/**
 * 1.4.11 non-text contrast for the focus ring itself, read from the live custom properties, so a
 * future change to a colour token fails here rather than silently dimming every focus outline.
 */
test('the focus ring clears 3:1 on both backgrounds', async ({ page }) => {
  await page.goto('/');
  const ratios = await page.evaluate(() => {
    const lum = (value: string) => {
      const n = (value.match(/[\d.]+/g) ?? []).map(Number);
      const f = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(n[0] ?? 0) + 0.7152 * f(n[1] ?? 0) + 0.0722 * f(n[2] ?? 0);
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    };
    const root = getComputedStyle(document.documentElement);
    const hexToRgb = (h: string) => {
      const v = h.trim().replace('#', '');
      return `rgb(${[0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)).join(',')})`;
    };
    const token = (name: string) => hexToRgb(root.getPropertyValue(name));
    return {
      onLight: ratio(token('--color-gold-ink'), token('--color-cream')),
      onDark: ratio(token('--color-cream'), token('--color-navy')),
      goldOnCream: ratio(token('--color-gold'), token('--color-cream')),
      goldTextOnCream: ratio(token('--color-gold-text'), token('--color-cream')),
    };
  });
  expect(ratios.onLight, 'gold ink focus ring on cream').toBeGreaterThanOrEqual(3);
  expect(ratios.onDark, 'cream focus ring on navy').toBeGreaterThanOrEqual(3);
  // The brief's rule, as a number: plain gold cannot carry text on cream, gold-text can.
  expect(ratios.goldOnCream, 'gold is never text on cream').toBeLessThan(4.5);
  expect(
    ratios.goldTextOnCream,
    'gold-text is the gold that may carry text',
  ).toBeGreaterThanOrEqual(4.5);
});

/**
 * 2.5.8 target size, on the narrow viewport where targets sit closest. Phase `layout` recorded
 * 2405 targets between 24 and 44 px (F77) and read them as cleared by the 24 x 24 rule; this is
 * the proof. Every target is measured, and the ones under 44 px are measured again against the
 * criterion's own spacing test: a 24 px circle centred on the target may not touch another
 * target's circle. A link inside a sentence is exempt by the criterion itself ("inline").
 */
test('every target clears 24 x 24 CSS px, and the small ones clear it with spacing', async ({
  page,
}) => {
  // 52 page loads in one test, on purpose: one browser, one pass, one list of every fault.
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const tooSmall: string[] = [];
  const tooClose: string[] = [];
  for (const path of A11Y_ROUTES) {
    await openFully(page, path);
    const found = await page.evaluate(() => {
      /**
       * The criterion's own "inline" exemption: a link that sits inside a sentence, whose height
       * the line box decides rather than the author. Asked of the rendered box and of the text
       * around it, not of the parent tag, because the copy renderer wraps a link in its own
       * element: the link is exempt while it is laid out inline *and* the block it sits in says
       * more than the link does.
       */
      const inlineInProse = (el: HTMLElement): boolean => {
        if (getComputedStyle(el).display !== 'inline') return false;
        const block = el.closest(
          'p, li, td, th, dd, dt, label, figcaption, blockquote, h1, h2, h3, h4, h5, h6',
        );
        const around = (block?.textContent ?? '').trim().length;
        return around > (el.textContent ?? '').trim().length;
      };
      const targets = [
        ...document.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select, textarea, summary, [role="radio"], [role="tab"], [role="button"]',
        ),
      ]
        .filter((el) => el.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true }))
        .filter((el) => !(el.tagName === 'A' && inlineInProse(el)))
        .map((el) => ({
          what: `${el.tagName.toLowerCase()}.${el.className}|${(el.textContent ?? '').trim().slice(0, 20)}`,
          box: el.getBoundingClientRect(),
        }))
        .filter((t) => t.box.width > 0 && t.box.height > 0);

      const small: string[] = [];
      const close: string[] = [];
      for (const [i, t] of targets.entries()) {
        if (Math.min(t.box.width, t.box.height) < 24) {
          small.push(`${Math.round(t.box.width)}x${Math.round(t.box.height)} ${t.what}`);
          continue;
        }
        if (Math.min(t.box.width, t.box.height) >= 44) continue;
        const centre = { x: t.box.left + t.box.width / 2, y: t.box.top + t.box.height / 2 };
        for (const [j, other] of targets.entries()) {
          if (i === j) continue;
          const o = {
            x: other.box.left + other.box.width / 2,
            y: other.box.top + other.box.height / 2,
          };
          // Two 24 px circles are clear of each other while their centres are 24 px apart.
          if (Math.hypot(centre.x - o.x, centre.y - o.y) < 24) {
            close.push(
              `${t.what} is ${Math.round(Math.hypot(centre.x - o.x, centre.y - o.y))} px from ${other.what}`,
            );
          }
        }
      }
      return { small: [...new Set(small)], close: [...new Set(close)] };
    });
    tooSmall.push(...found.small.map((s) => `${path}: ${s}`));
    tooClose.push(...found.close.map((s) => `${path}: ${s}`));
  }
  expect(tooSmall, 'targets under 24 x 24 CSS px').toEqual([]);
  expect(tooClose, 'targets between 24 and 44 px whose 24 px circles overlap').toEqual([]);
});
