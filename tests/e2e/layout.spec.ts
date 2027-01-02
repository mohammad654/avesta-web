import { Page, expect, test } from '@playwright/test';
import { LANGS, Lang, langOf, pathIn, publishedRoutes } from './routes';

/**
 * Phase `layout`. The page must hold together at every width the Avesta breakpoints cross, in
 * both languages — and Dutch is the longer of the two. One parameterized check per subject:
 * a sweep of every published route at nine widths, then the rules of build prompt 11.4
 * (spacing, buttons, cards, form fields, corners, section padding), the card hover, the print
 * sheet and the edge cases.
 *
 * The sweep is the fault finder: it reports sideways scrolling, text its own box clips, overlap,
 * a broken image and a touch target under 24 x 24 px, with the element and the width named, so a
 * failure says where to look instead of only that something moved.
 */

/** The six widths the phase asks for, plus 480, 960 and 1200, where the Avesta breakpoints change. */
const WIDTHS = [320, 375, 480, 768, 960, 1024, 1200, 1280, 1440] as const;
/** The 404 pages are published files but carry no sitemap entry. */
const ROUTES = [...publishedRoutes(), '/404', '/nl/404', '/ar/404'];
/** Phone widths: where Dutch runs out of room first. */
const PHONE = [320, 375] as const;

interface Fault {
  kind: string;
  detail: string;
}

/** Lays the whole page out: fonts loaded, every deferred section scrolled into view and back. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight) {
      window.scrollTo(0, y);
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    }
    window.scrollTo(0, 0);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  });
}

/**
 * Every layout fault the browser can see on the page as it stands. Only what is really rendered
 * counts: a shut `<details>`, a live region and anything visually hidden are not on the page.
 */
async function faultsOnPage(page: Page): Promise<Fault[]> {
  return page.evaluate(() => {
    const faults: { kind: string; detail: string }[] = [];
    const viewport = document.documentElement.clientWidth;
    const options = {
      contentVisibilityAuto: true,
      opacityProperty: true,
      visibilityProperty: true,
    };
    const shown = (el: Element) =>
      (el as HTMLElement).checkVisibility(options) &&
      !el.closest('.visually-hidden, .cdk-visually-hidden');
    const name = (el: Element) => {
      const id = el.id ? `#${el.id}` : '';
      const classes =
        typeof el.className === 'string' && el.className
          ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}`
          : '';
      const text = (el.textContent ?? '').trim().slice(0, 40).replace(/\s+/g, ' ');
      return `${el.tagName.toLowerCase()}${id}${classes}${text ? ` "${text}"` : ''}`;
    };

    // 1. Sideways scrolling, with the elements that stick out named.
    if (document.documentElement.scrollWidth > viewport + 1) {
      const over: string[] = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        if (box.right <= viewport + 1) continue;
        if (!shown(el)) continue;
        if (getComputedStyle(el).position === 'fixed') continue;
        let clipped = false;
        for (let parent = el.parentElement; parent; parent = parent.parentElement) {
          if (/hidden|clip|auto|scroll/.test(getComputedStyle(parent).overflowX)) {
            clipped = true;
            break;
          }
        }
        if (clipped) continue;
        over.push(`${name(el)} [${Math.round(box.left)}..${Math.round(box.right)}]`);
      }
      faults.push({
        kind: 'sideways scrolling',
        detail: `scrollWidth ${document.documentElement.scrollWidth} > ${viewport}; ${
          over.slice(0, 4).join(' | ') || 'no unclipped element'
        }`,
      });
    }

    // 2. Text its own box cuts off.
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const ownText = Array.from(el.childNodes).some(
        (node) => node.nodeType === 3 && (node.textContent ?? '').trim().length > 0,
      );
      if (!ownText || !shown(el)) continue;
      const style = getComputedStyle(el);
      if (
        el.scrollWidth > el.clientWidth + 1 &&
        /hidden|clip/.test(style.overflowX) &&
        style.textOverflow !== 'ellipsis'
      )
        faults.push({
          kind: 'clipped text',
          detail: `${name(el)} scrollWidth ${el.scrollWidth} > ${el.clientWidth}`,
        });
      if (el.scrollHeight > el.clientHeight + 1 && /hidden|clip/.test(style.overflowY))
        faults.push({
          kind: 'clipped text',
          detail: `${name(el)} scrollHeight ${el.scrollHeight} > ${el.clientHeight}`,
        });
    }

    // 3. A picture that did not arrive.
    for (const image of Array.from(document.images))
      if (image.complete && image.naturalWidth === 0)
        faults.push({ kind: 'broken image', detail: image.currentSrc || image.src || name(image) });

    // 4. Touch targets. WCAG 2.2 exempts a link inside a sentence, whose size follows its text.
    const INTERACTIVE =
      'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [tabindex]:not([tabindex="-1"])';
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(INTERACTIVE))) {
      if (!shown(el)) continue;
      if (
        el.matches('a[href]') &&
        el.closest('p, label, dd, td, figcaption, .micro, .footnote, h1, h2, h3, h4')
      )
        continue;
      const box = el.getBoundingClientRect();
      const width = Math.round(box.width);
      const height = Math.round(box.height);
      if (width === 0 && height === 0) continue;
      if (width >= 24 && height >= 24) continue;
      faults.push({ kind: 'touch target under 24px', detail: `${name(el)} ${width}x${height}` });
    }

    // 5. Two pieces of text sitting on top of each other.
    const blocks = Array.from(
      document.querySelectorAll<HTMLElement>(
        'main h1, main h2, main h3, main h4, main p, main li, main .btn, main td, main th',
      ),
    ).filter((el) => (el.textContent ?? '').trim() && shown(el));
    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i]!;
        const b = blocks[j]!;
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        if (ra.width === 0 || rb.width === 0) continue;
        const overlapX = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const overlapY = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (overlapX > 4 && overlapY > 4)
          faults.push({
            kind: 'overlap',
            detail: `${name(a)} over ${name(b)} (${Math.round(overlapX)}x${Math.round(overlapY)})`,
          });
      }
    }

    return faults;
  });
}

// ---------------------------------------------------------------------------
// 1. The sweep: every published route, nine widths, both languages.
// ---------------------------------------------------------------------------

for (const width of WIDTHS) {
  // One test per language: every route in three languages is too much for one test's clock.
  for (const lang of LANGS) {
    test(`every ${lang} page holds together at ${width}px`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height: 900 });
      const found: string[] = [];
      for (const route of ROUTES.filter((r) => langOf(r) === lang)) {
        await page.goto(route);
        await settle(page);
        for (const fault of await faultsOnPage(page))
          found.push(`${route} @${width}: ${fault.kind} — ${fault.detail}`);
      }
      expect(found.join('\n')).toBe('');
    });
  }
}

// ---------------------------------------------------------------------------
// 2. Dutch is longer than English.
// ---------------------------------------------------------------------------

/**
 * The compounds that do not fit a phone: `testautomatisering(sengineer)`,
 * `procesautomatisering`, `toegankelijkheidsverklaring`, `privacyverklaring`.
 */
test('long Dutch words wrap instead of pushing the page sideways', async ({ page }) => {
  test.slow();
  const dutchPages = ROUTES.filter((route) => route.startsWith('/nl/'));
  const problems: string[] = [];
  for (const width of PHONE) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of dutchPages) {
      await page.goto(route);
      await settle(page);
      const wide = await page.evaluate(() => {
        const limit = document.documentElement.clientWidth;
        const out: string[] = [];
        const selector = 'h1, h2, h3, h4, .btn, .nav__link, .sheet__link, summary, dt, th, li';
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
          if (!el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }))
            continue;
          const box = el.getBoundingClientRect();
          if (box.width <= limit) continue;
          out.push(
            `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 40)}" ${Math.round(box.width)}px`,
          );
        }
        return out;
      });
      for (const item of wide) problems.push(`${route} @${width}: ${item}`);
    }
  }
  expect(problems.join('\n')).toBe('');
});

test('a Dutch page hyphenates its headings and an English one does not', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/nl/about');
  const dutch = await page.evaluate(() => {
    const h1 = document.querySelector('h1')!;
    return {
      hyphens: getComputedStyle(h1).hyphens,
      width: Math.round(h1.getBoundingClientRect().width),
    };
  });
  expect(dutch.hyphens, 'Dutch headings hyphenate').toBe('auto');
  expect(dutch.width, 'the heading stays inside a 320px screen').toBeLessThanOrEqual(320);
  await page.goto('/about');
  expect(
    await page.evaluate(() => getComputedStyle(document.querySelector('h1')!).hyphens),
    'English keeps its own word breaks',
  ).toBe('manual');
});

// ---------------------------------------------------------------------------
// 3. The component rules of build prompt 11.4.
// ---------------------------------------------------------------------------

test('buttons, cards, form fields and corners are the same everywhere', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const measurements: string[] = [];
  for (const route of ['/', '/pricing', '/contact', '/services', '/nl/contact']) {
    await page.goto(route);
    await settle(page);
    const wrong = await page.evaluate(() => {
      const out: string[] = [];
      const round = (value: string) => Math.round(parseFloat(value));
      for (const button of Array.from(
        document.querySelectorAll<HTMLElement>('.btn:not(.btn--small):not(.btn--link)'),
      )) {
        if (!button.checkVisibility({ contentVisibilityAuto: true })) continue;
        const style = getComputedStyle(button);
        if (round(style.minHeight) !== 48)
          out.push(
            `button "${button.textContent?.trim().slice(0, 20)}" min-height ${style.minHeight}`,
          );
        if (round(style.borderRadius) !== 6)
          out.push(
            `button "${button.textContent?.trim().slice(0, 20)}" radius ${style.borderRadius}`,
          );
      }
      for (const card of Array.from(document.querySelectorAll<HTMLElement>('.card'))) {
        if (!card.checkVisibility({ contentVisibilityAuto: true })) continue;
        const style = getComputedStyle(card);
        if (round(style.borderRadius) !== 12) out.push(`card radius ${style.borderRadius}`);
        if (round(style.paddingTop) !== 24) out.push(`card padding ${style.paddingTop}`);
      }
      for (const field of Array.from(document.querySelectorAll<HTMLElement>('.input'))) {
        if (!field.checkVisibility({ contentVisibilityAuto: true })) continue;
        const style = getComputedStyle(field);
        if (round(style.minHeight) < 48) out.push(`field min-height ${style.minHeight}`);
        if (round(style.borderRadius) !== 6) out.push(`field radius ${style.borderRadius}`);
      }
      return out;
    });
    for (const item of wrong) measurements.push(`${route}: ${item}`);
  }
  expect(measurements.join('\n')).toBe('');
});

test('section padding is 96px on a desktop and 64px on a phone', async ({ page }) => {
  for (const [width, expected] of [
    [1280, 96],
    [375, 64],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await settle(page);
    const padding = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.section:not(.section--compact)'))
        .filter((el) => el.checkVisibility({ contentVisibilityAuto: true }))
        .map((el) => Math.round(parseFloat(getComputedStyle(el).paddingBottom))),
    );
    expect(new Set(padding), `section padding at ${width}px`).toEqual(new Set([expected]));
  }
});

test('a card hover turns the border gold and lifts it 2px, and nothing else moves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/services');
  await settle(page);
  const card = page.locator('.card--interactive').first();
  await expect(card).toBeVisible();
  // Bring it into view before the measurement: a hover scrolls, and a scroll moves every box.
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const boxes = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('main .card')).map((el) => {
        const box = el.getBoundingClientRect();
        return `${Math.round(box.left)},${Math.round(box.top + window.scrollY)},${Math.round(box.width)},${Math.round(box.height)}`;
      }),
    );
  const before = await boxes();
  const quiet = await card.evaluate((el) => {
    const style = getComputedStyle(el);
    return { border: style.borderTopColor, shadow: style.boxShadow, transform: style.transform };
  });
  await card.hover();
  await page.waitForTimeout(250);
  const active = await card.evaluate((el) => {
    const style = getComputedStyle(el);
    return { border: style.borderTopColor, shadow: style.boxShadow, transform: style.transform };
  });
  // #C9A461.
  expect(active.border, 'the border turns gold').toBe('rgb(201, 164, 97)');
  expect(quiet.border).not.toBe(active.border);
  expect(active.transform, 'it lifts 2px and does not scale').toBe('matrix(1, 0, 0, 1, 0, -2)');
  expect(active.shadow, 'almost no shadows (brief 11.4)').toBe(quiet.shadow);
  const after = await boxes();
  const moved = after.filter((box, index) => box !== before[index]);
  expect(moved, 'only the hovered card moves, and only by 2px').toHaveLength(1);
});

// ---------------------------------------------------------------------------
// 4. One palette, declared. There is no theme switch (go-live F78).
// ---------------------------------------------------------------------------

test('a dark operating system does not repaint the page', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/contact');
  const painted = await page.evaluate(() => ({
    scheme: getComputedStyle(document.documentElement).colorScheme,
    body: getComputedStyle(document.body).backgroundColor,
    input: getComputedStyle(document.querySelector('.input')!).backgroundColor,
    text: getComputedStyle(document.body).color,
  }));
  expect(painted.scheme, 'the site declares one scheme, so the browser keeps to it').toBe('light');
  expect(painted.body, 'cream #FAF7F0').toBe('rgb(250, 247, 240)');
  expect(painted.input, 'white fields, not the dark ones a dark OS would paint').toBe(
    'rgb(255, 255, 255)',
  );
  expect(painted.text, 'navy #0E1A33').toBe('rgb(14, 26, 51)');
  await context.close();
});

// ---------------------------------------------------------------------------
// 5. Print: the CV-like pages and the legal pages on A4.
// ---------------------------------------------------------------------------

for (const route of ['/about', '/legal/privacy', '/nl/about', '/nl/legal/terms']) {
  test(`${route} prints without the menu and fits A4`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(route);
    await settle(page);
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => {
      const hidden = (selector: string) => {
        const el = document.querySelector(selector);
        return !el || !(el as HTMLElement).checkVisibility({ contentVisibilityAuto: true });
      };
      const navy = document.querySelector<HTMLElement>('.section--navy');
      return {
        chromeGone: [
          'app-header',
          'app-utility-bar',
          'app-footer',
          'app-breadcrumb',
          '.floating-actions',
        ].filter((selector) => !hidden(selector)),
        navyBackground: navy ? getComputedStyle(navy).backgroundImage : 'none',
        navyColour: navy ? getComputedStyle(navy).backgroundColor : 'rgb(255, 255, 255)',
        skipped: Array.from(document.querySelectorAll<HTMLElement>('.section')).filter(
          (el) => getComputedStyle(el).contentVisibility !== 'visible',
        ).length,
        bodyColour: getComputedStyle(document.body).color,
      };
    });
    expect(printed.chromeGone, 'no menu, no footer, no floating buttons on paper').toEqual([]);
    expect(printed.navyBackground, 'no Farenji texture to print').toBe('none');
    expect(printed.navyColour, 'the navy band prints white').toBe('rgb(255, 255, 255)');
    expect(printed.skipped, 'every section is laid out, not skipped as off-screen').toBe(0);
    expect(printed.bodyColour, 'black ink').toBe('rgb(0, 0, 0)');
    // A4 at 96dpi is 794px wide; 16mm margins leave 673px of column.
    await page.setViewportSize({ width: 673, height: 900 });
    await settle(page);
    const over = await page.evaluate(() => {
      const limit = document.documentElement.clientWidth;
      return Array.from(document.querySelectorAll<HTMLElement>('main *'))
        .filter(
          (el) =>
            el.checkVisibility({ contentVisibilityAuto: true }) &&
            el.getBoundingClientRect().right > limit + 1,
        )
        .map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 60));
    });
    expect(over, 'nothing runs off the printed column').toEqual([]);
    await page.emulateMedia({ media: null });
  });
}

// ---------------------------------------------------------------------------
// 6. Edge cases: a long title, an empty list, a page of many cards.
// ---------------------------------------------------------------------------

for (const lang of LANGS) {
  test(`the longest ${lang} title fits a 320px screen`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 320, height: 900 });
    const widths: string[] = [];
    for (const route of ROUTES.filter((r) => langOf(r) === lang)) {
      await page.goto(route);
      const h1 = page.locator('main h1').first();
      if ((await h1.count()) === 0) continue;
      const box = await h1.boundingBox();
      if (box && box.width > 320) widths.push(`${route}: h1 ${Math.round(box.width)}px`);
    }
    expect(widths.join('\n')).toBe('');
  });
}

for (const lang of LANGS) {
  test(`the standards explorer shows a finished empty state in ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(pathIn('/product/sample-report', lang as Lang));
    await settle(page);
    // Narrow the list to nothing: type a term no control carries.
    const search = page.locator('#explorer-search');
    await expect(search).toBeVisible();
    // The explorer hydrates when it comes into view, and what is typed before its listener is
    // attached is lost: type again until the filter answers.
    await expect(async () => {
      await search.fill('zzzzzzzz');
      await expect(page.locator('.explorer__empty')).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    expect(await faultsOnPage(page), 'the empty state is laid out like the list').toEqual([]);
  });
}

test('a page of many cards stacks cleanly on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  for (const route of ['/services', '/nl/services', '/product/sample-report']) {
    await page.goto(route);
    await settle(page);
    const cards = await page.evaluate(() => {
      const list = Array.from(
        document.querySelectorAll<HTMLElement>('main .card, main .control'),
      ).filter((el) => el.checkVisibility());
      return {
        count: list.length,
        lefts: [...new Set(list.map((el) => Math.round(el.getBoundingClientRect().left)))],
        widest: Math.max(...list.map((el) => Math.round(el.getBoundingClientRect().width))),
      };
    });
    expect(cards.count, `${route} has cards`).toBeGreaterThan(3);
    expect(cards.lefts, `${route}: one column, one left edge`).toHaveLength(1);
    expect(cards.widest, `${route}: a card fits the screen`).toBeLessThanOrEqual(320);
  }
});
