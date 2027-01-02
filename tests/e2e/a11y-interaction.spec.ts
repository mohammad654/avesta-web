/**
 * Phase `a11y`, the half a sweep cannot prove: driving the site with the keyboard only, zooming
 * it to 200% and 400%, overriding text spacing, asking for less motion, and running axe again on
 * the states a visitor opens (menus, dialogs, tabs, answered forms) — states that no static
 * crawl ever sees.
 *
 * No form is ever posted to the real service: `refuseEverything` refuses anything that is not a
 * GET of this origin, and the submits driven here are invalid on purpose, so nothing is sent.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, Page, test } from '@playwright/test';
import { AXE_TAGS, MUST_BE_NAMED, openFully, reviewLines } from './a11y';
import { copyFor, craCopyFor, fill, ready, refuseEverything } from './contact';
import { LANGS, pathIn } from './routes';

/** The page types that carry every interaction the site has. */
const DRIVEN = ['/', '/pricing', '/contact', '/cra-readiness', '/product/sample-report', '/about'];

/** The keyboard walk also covers the other page types, and Dutch and right-to-left Arabic. */
const WALKED = LANGS.flatMap((lang) =>
  [...DRIVEN, '/services', '/services/quality-scan', '/how-it-works', '/product'].map((path) =>
    pathIn(path, lang),
  ),
);

let refused: string[] = [];
test.beforeEach(async ({ page }) => {
  refused = [];
  await refuseEverything(page, refused);
});
test.afterEach(() => {
  expect(refused, 'nothing left this origin').toEqual([]);
});

/** What the keyboard can reach, in tab order, as the browser sees it. */
async function focusables(page: Page): Promise<number> {
  return page.evaluate(() => {
    const candidates = document.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]',
    );
    // `content-visibility: auto` is deliberately not treated as hidden: the browser renders such
    // a subtree as soon as focus enters it, so its controls are in the tab order all the same.
    return [...candidates].filter(
      (el) =>
        el.tabIndex >= 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    ).length;
  });
}

interface Stop {
  id: string;
  /** False when something painted over the focused element hides every part of it (2.4.11). */
  visible: boolean;
  /** Width of a focus outline, in px: 0 means nothing marks where the keyboard is. */
  outline: number;
}

/** Press Tab (or Shift+Tab) once and describe where focus landed. */
async function step(
  page: Page,
  key: 'Tab' | 'Shift+Tab',
): Promise<(Stop & { same: boolean; isFirst: boolean }) | null> {
  await page.keyboard.press(key);
  return page.evaluate(() => {
    interface Marked extends HTMLElement {
      __a11yFirst?: boolean;
    }
    const state = window as unknown as { __a11yLast?: Element | null };
    const el = document.activeElement as Marked | null;
    if (!el || el === document.body || el === document.documentElement) return null;
    const same = state.__a11yLast === el;
    state.__a11yLast = el;
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    /**
     * 2.4.11, asked of the painted page rather than of the geometry: sample points inside the
     * focused element and see what the browser says is on top there. Stacking order counts — the
     * skip link overlaps the sticky header and wins — and so does any other overlay, not just
     * the header.
     */
    const onTop = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
    };
    const visible =
      box.bottom > 0 &&
      box.top < window.innerHeight &&
      [0.5, 0.25, 0.75].some((f) => onTop(box.left + box.width * f, box.top + box.height * f));
    // The ring may be drawn around the card a link fills, or on the one child that reads as the
    // control (the pipeline's numbered node).
    const ring = Math.max(
      ...[el, el.closest('.card'), ...el.querySelectorAll('*')].map((node) => {
        if (!node) return 0;
        const own = getComputedStyle(node);
        return own.outlineStyle !== 'none' && own.outlineColor !== 'transparent'
          ? parseFloat(own.outlineWidth) || 0
          : 0;
      }),
    );
    const shadow = style.boxShadow !== 'none' ? 2 : 0;
    const isFirst = el.__a11yFirst === true;
    el.__a11yFirst = true;
    return {
      id: `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${el.className}|${(el.textContent ?? '').trim().slice(0, 24)}`,
      visible,
      outline: Math.max(ring, shadow),
      same,
      isFirst,
    };
  });
}

for (const path of WALKED) {
  /**
   * 2.1.1, 2.1.2, 2.4.7 and 2.4.11 in one walk each way: round the whole page once with Tab and
   * once with Shift+Tab (backwards is where a sticky header covers focus), and at every stop
   * check that focus is marked, not hidden, and that the walk comes back round.
   */
  for (const key of ['Tab', 'Shift+Tab'] as const) {
    test(`keyboard walks ${path} with ${key}, no trap, focus always visible`, async ({ page }) => {
      await openFully(page, path);
      await page.evaluate(() => window.scrollTo(0, 0));
      // It fades out over 200 ms back at the top; until then it still counts as a stop.
      await expect(page.locator('.back-to-top')).toBeHidden();
      const stops = await focusables(page);
      expect(stops, 'the page has something to tab to').toBeGreaterThan(5);

      const faults: string[] = [];
      let visited = 0;
      let wrapped = false;
      for (let i = 0; i < stops + 8; i++) {
        const stop = await step(page, key);
        if (!stop) continue; // focus left the document for the browser's own UI: no trap
        if (stop.same) faults.push(`focus stuck on ${stop.id}`);
        if (!stop.visible) faults.push(`nothing of it is visible where focus landed: ${stop.id}`);
        if (stop.outline < 2) faults.push(`no focus indicator: ${stop.id}`);
        visited++;
        if (stop.isFirst) {
          wrapped = true;
          break;
        }
      }
      expect(faults).toEqual([]);
      expect(wrapped, 'tab order came back round rather than ending in a trap').toBe(true);
      expect(visited, 'every control was reached').toBeGreaterThanOrEqual(Math.min(stops, 10));
    });
  }
}

/**
 * 2.4.1, on a page that is not Home: a fragment-only `href` resolves against `<base href="/">`,
 * so the one mechanism for skipping the menu used to leave the page altogether (F87).
 */
for (const path of ['/', '/pricing', '/nl/services/quality-scan']) {
  test(`the skip link is the first stop and opens the main region of ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.keyboard.press('Tab');
    const skip = page.locator(':focus');
    await expect(skip).toHaveAttribute('href', `${path}#main`);
    // 2.4.11: the link is useless if the sticky header is painted over it.
    const box = (await skip.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    // Asked until it settles, not once: while the page is still hydrating, hit-testing that point
    // can answer `html` on any of these paths — the geometry is already right, the renderer is not
    // done. Reading it once made which path failed a coin toss (F113). The predicate is unchanged,
    // so a link that really is covered never settles and the check still fails.
    await expect
      .poll(
        () =>
          skip.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return !!hit && (hit === el || el.contains(hit));
          }),
        { message: 'the focused skip link is the topmost thing where it sits' },
      )
      .toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${path}#main$`));
    await expect(page.locator('#main')).toBeFocused();
    await expect(page.locator('main h1'), 'it landed on this page, not on Home').toBeVisible();
  });
}

test('the header submenu opens, is walkable and gives focus back on Escape', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openFully(page, '/');
  const toggle = page.locator('.nav__toggle').first();
  await toggle.focus();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const submenu = page.locator(`#${await toggle.getAttribute('aria-controls')}`);
  await expect(submenu.locator('a').first()).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(submenu.locator('a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('the mobile menu traps focus, closes on Escape and gives focus back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFully(page, '/');
  const button = page.getByRole('button', { name: 'Menu' });
  await button.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Menu' });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
});

for (const lang of LANGS) {
  /** One tab stop per radio group, so the arrows are the only way to its other options. */
  test(`the standards type filter is driven by the arrow keys (${lang})`, async ({ page }) => {
    await openFully(page, pathIn('/product/sample-report', lang));
    const options = page.locator('.explorer [role=radiogroup] [role=radio]');
    // Arabic reads right to left: the next option is to the left.
    const [forward, back] =
      lang === 'ar' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
    // The explorer hydrates when it comes into view: press again until it has.
    await expect(async () => {
      await options.first().click();
      await page.keyboard.press(forward!);
      await expect(options.nth(1)).toHaveAttribute('aria-checked', 'true', { timeout: 500 });
    }).toPass();
    await expect(options.nth(1)).toBeFocused();
    await page.keyboard.press(back!);
    await expect(options.first()).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press(back!);
    await expect(options.nth(2), 'wraps round').toBeFocused();
  });

  test(`the tabs follow the reading direction (${lang})`, async ({ page }) => {
    await openFully(page, pathIn('/pricing', lang));
    const tabs = page.getByRole('tab');
    await tabs.first().focus();
    await page.keyboard.press(lang === 'ar' ? 'ArrowLeft' : 'ArrowRight');
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.nth(1)).toBeFocused();
  });

  test(`the WhatsApp checklist is a dialog the keyboard can leave (${lang})`, async ({ page }) => {
    await openFully(page, pathIn('/', lang));
    const button = page.locator('a.whatsapp');
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = page.locator('dialog.prechat');
    await expect(dialog).toBeVisible();
    const results = await new AxeBuilder({ page }).include('dialog').withTags(AXE_TAGS).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    for (let i = 0; i < 20; i++) await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
  });
}

test('the pricing billing toggle is a radio group the arrow keys drive', async ({ page }) => {
  await openFully(page, '/pricing');
  const group = page.getByRole('radiogroup');
  const options = group.getByRole('radio');
  await expect(options).toHaveCount(2);
  await options.first().focus();
  await expect(options.first()).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(options.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(options.nth(1), 'the arrow key takes focus with it').toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(options.first()).toHaveAttribute('aria-checked', 'true');
});

test('an FAQ answer opens from the keyboard and says whether it is open', async ({ page }) => {
  await openFully(page, '/pricing');
  const faq = page.locator('details.disclosure').first();
  const summary = faq.locator('> summary');
  await summary.focus();
  await expect(summary).toBeFocused();
  // Native `details`/`summary`: the browser reports the state and hides the answer itself, so
  // there is no `aria-expanded` in the markup to drift out of step with the element.
  const answer = faq.locator('.faq__answer');
  await expect(answer).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(faq).toHaveAttribute('open', '');
  await expect(answer).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(faq).not.toHaveAttribute('open', '');
  await expect(answer).toBeHidden();
  await expect(summary, 'focus stayed on the control that opened it').toBeFocused();
});

test('the CRA checker can be answered with the keyboard alone', async ({ page }) => {
  const copy = craCopyFor('en');
  await openFully(page, '/cra-readiness');
  await page.locator('.cra__start').focus();
  await page.keyboard.press('Enter');
  for (let question = 1; question <= 8; question++) {
    await expect(page.locator('#cra-progress-label')).toContainText(String(question));
    const radios = page.locator('.question input[type=radio]');
    await radios.first().focus();
    await page.keyboard.press('Space');
    await expect(radios.first()).toBeChecked();
    await page.getByRole('button', { name: question === 8 ? copy.seeResult : copy.next }).focus();
    await page.keyboard.press('Enter');
  }
  const score = page.getByRole('img', { name: /%/ });
  await expect(score, 'the score is a labelled image, not a bare number').toBeVisible();
  const open = page.getByRole('button', { name: craCopyFor('en').email['legend']! });
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#cra-email-input')).toBeVisible();
});

for (const lang of LANGS) {
  /** 3.3.1 and 3.3.2: every field labelled, every error announced and reachable. */
  test(`the contact form announces its errors (${lang})`, async ({ page }) => {
    const copy = copyFor(lang);
    await openFully(page, pathIn('/contact', lang));
    await ready(page);
    const unlabelled = await page.locator('form.contact__form').evaluate((form) =>
      [...form.querySelectorAll<HTMLElement>('input, select, textarea')]
        .filter((el) => el.getAttribute('type') !== 'hidden')
        .filter((el) => {
          const id = el.id;
          const label = id ? form.querySelector(`label[for="${id}"]`) : null;
          return !label && !el.closest('label') && !el.getAttribute('aria-label');
        })
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(unlabelled, 'every control has a label').toEqual([]);

    await page.locator('form.contact__form button[type=submit]').click();
    await expect(page.locator('#contact-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#contact-name')).toHaveAttribute(
      'aria-describedby',
      'contact-name-error',
    );
    await expect(page.locator('#contact-name-error')).toHaveText(copy.errors['name']!);
    // There is no summary band: focus lands on the first field in error, so a screen reader
    // reads its label and its message together and the keyboard is already where the fix is.
    await expect(
      page.locator('#contact-name'),
      'focus goes to the first field in error',
    ).toBeFocused();

    await fill(page);
    await expect(page.locator('#contact-name')).not.toHaveAttribute('aria-invalid', 'true');
  });

  test(`the language switch says which language it goes to (${lang})`, async ({ page }) => {
    await openFully(page, pathIn('/pricing', lang));
    const other = lang === 'en' ? 'nl' : lang === 'nl' ? 'ar' : 'en';
    const link = page.locator(`a.lang-switch__item[hreflang="${other}"]`).first();
    await expect(link).toHaveAccessibleName(
      { en: 'English', nl: 'Nederlands', ar: 'العربية' }[other],
    );
    await expect(link).toHaveAttribute('lang', other);
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${pathIn('/pricing', other)}$`));
    await expect(page.locator('html')).toHaveAttribute('lang', other);
  });
}

/**
 * axe on the states a crawl never reaches. Each one is opened with the keyboard or a click and
 * then checked, so a dialog, an open menu, a second tab or a form in error is held to the same
 * standard as the page behind it.
 */
const STATES: { name: string; path: string; open: (page: Page) => Promise<void> }[] = [
  {
    name: 'the mobile menu, open',
    path: '/',
    open: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: 'Menu' }).click();
      await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
    },
  },
  {
    name: 'a header submenu, open',
    path: '/',
    open: async (page) => {
      await page.locator('.nav__toggle').first().click();
      await expect(page.locator('.nav__toggle').first()).toHaveAttribute('aria-expanded', 'true');
    },
  },
  {
    name: 'the yearly prices and the services tab',
    path: '/pricing',
    open: async (page) => {
      await page.getByRole('radio').nth(1).click();
      await page.getByRole('tab').nth(1).click();
      await expect(page.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
    },
  },
  {
    name: 'every FAQ answer, open',
    path: '/pricing',
    open: async (page) => {
      await page
        .locator('details.disclosure')
        .evaluateAll((all) => all.forEach((d) => d.setAttribute('open', '')));
    },
  },
  {
    name: 'the CRA result and its e-mail form',
    path: '/cra-readiness',
    open: async (page) => {
      const copy = craCopyFor('en');
      await page.locator('.cra__start').click();
      for (let q = 1; q <= 8; q++) {
        await expect(page.locator('#cra-progress-label')).toContainText(String(q));
        await page.locator('input[type=radio]').first().check();
        await page.getByRole('button', { name: q === 8 ? copy.seeResult : copy.next }).click();
      }
      await page.getByRole('button', { name: copy.email['legend']! }).click();
      await expect(page.locator('#cra-email-input')).toBeVisible();
    },
  },
  {
    name: 'the contact form in error',
    path: '/contact',
    open: async (page) => {
      await ready(page);
      await page.locator('form.contact__form button[type=submit]').click();
      // No summary band (bb9c389): the fields carry their own messages.
      await expect(page.locator('#contact-name-error')).toBeVisible();
    },
  },
];

for (const state of STATES) {
  test(`axe and names: ${state.name}`, async ({ page }) => {
    await openFully(page, state.path);
    await state.open(page);
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(
      results.violations.map(
        (v) =>
          `${v.id}: ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(', ')}`,
      ),
    ).toEqual([]);
    expect(await reviewLines(page, results.incomplete), 'needs review').toEqual([]);
    const tree = await page.locator('body').ariaSnapshot();
    expect(
      tree.split('\n').filter((l) => MUST_BE_NAMED.test(l)),
      'nameless controls',
    ).toEqual([]);
  });
}

/**
 * Every piece of visible text in a region, one entry per text node, normalized and de-duplicated.
 * A set of nodes rather than one long string: reflowing a page reorders and re-spaces it, so only
 * a node that disappeared altogether is text that was really lost. `content-visibility: auto` is
 * deliberately not treated as hidden — it is a painting optimization, and the text is there.
 */
async function visibleTexts(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((root) => {
    const el = document.querySelector(root);
    if (!el) return [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const parts = new Set<string>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
        continue;
      }
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (text.length >= 2) parts.add(text);
    }
    return [...parts];
  }, selector);
}

/** Anything that clips its own text, or a page that has to be scrolled sideways. */
async function clipped(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) {
      out.push(`the page scrolls sideways: ${doc.scrollWidth} > ${doc.clientWidth}`);
    }
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      const text = [...el.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join('')
        .trim();
      if (!text) continue;
      if (!el.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true })) continue;
      const box = el.getBoundingClientRect();
      // Visually-hidden text is a 1x1 clipped box on purpose: it is for screen readers only.
      if (box.width <= 1 || box.height <= 1) continue;
      const style = getComputedStyle(el);
      const hides = (axis: string) => axis === 'hidden' || axis === 'clip';
      if (hides(style.overflowY) && el.scrollHeight > el.clientHeight + 2) {
        out.push(
          `clipped vertically: ${el.tagName.toLowerCase()}.${el.className} "${text.slice(0, 30)}"`,
        );
      }
      if (
        hides(style.overflowX) &&
        el.scrollWidth > el.clientWidth + 2 &&
        style.textOverflow !== 'ellipsis'
      ) {
        out.push(
          `clipped sideways: ${el.tagName.toLowerCase()}.${el.className} "${text.slice(0, 30)}"`,
        );
      }
    }
    return [...new Set(out)];
  });
}

/**
 * 1.4.4 and 1.4.10. Browser zoom of 200% and 400% on a 1280 x 1024 window is the same thing as a
 * 640 x 512 and a 320 x 256 window of CSS pixels, which is how Playwright can measure it. At 400%
 * the page must reflow into one column: no sideways scrolling, nothing clipped, and every
 * sentence the wide page shows still on it.
 */
for (const path of [...DRIVEN, ...DRIVEN.map((p) => pathIn(p, 'ar'))]) {
  test(`zoom to 200% and 400% loses nothing on ${path}`, async ({ page }) => {
    test.slow(); // three full loads of the same page, one per zoom level
    await page.setViewportSize({ width: 1280, height: 1024 });
    await openFully(page, path);
    const wide = await visibleTexts(page, 'main');
    expect(wide.length, 'the page has text to compare').toBeGreaterThan(5);

    for (const [zoom, size] of [
      ['200%', { width: 640, height: 512 }],
      ['400%', { width: 320, height: 256 }],
    ] as const) {
      await page.setViewportSize(size);
      await openFully(page, path);
      const narrow = new Set(await visibleTexts(page, 'main'));
      expect(
        wide.filter((text) => !narrow.has(text)),
        `text lost at ${zoom}`,
      ).toEqual([]);
      expect(await clipped(page), `clipped or scrolling sideways at ${zoom}`).toEqual([]);
    }
  });

  /**
   * 1.4.12 text spacing: the WCAG override (line height 1.5, letters 0.12em, words 0.16em,
   * paragraphs 2em) applied on top of the site's own styles. Nothing may be cut off.
   */
  test(`the text-spacing override loses nothing on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1024 });
    await openFully(page, path);
    const before = await visibleTexts(page, 'main');
    await page.addStyleTag({
      content: `*, *::before, *::after {
        line-height: 1.5 !important;
        letter-spacing: 0.12em !important;
        word-spacing: 0.16em !important;
      }
      p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption {
        margin-block-end: 2em !important;
      }`,
    });
    await page.waitForTimeout(200);
    const after = new Set(await visibleTexts(page, 'main'));
    expect(
      before.filter((text) => !after.has(text)),
      'text lost to the spacing override',
    ).toEqual([]);
    expect(await clipped(page), 'clipped by the spacing override').toEqual([]);
  });
}

test.describe('asked for less motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the hero sunrise, the page transitions and smooth scrolling all stop', async ({ page }) => {
    await openFully(page, '/');
    const sun = page.locator('.visual__sun');
    await expect(sun).toHaveCount(1);
    expect(await sun.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    expect(
      await sun.evaluate((el) => getComputedStyle(el.querySelector('svg')!).animationName),
    ).toBe('none');
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior),
    ).toBe('auto');

    // Back to top jumps rather than glides: the scroll is finished before a glide would start.
    await page.evaluate(() => window.scrollTo(0, 4000));
    await page.getByRole('button', { name: /top/i }).click();
    await page.waitForTimeout(60);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('no element animates or transitions for longer than an instant', async ({ page }) => {
    for (const path of ['/', '/pricing', '/product/sample-report']) {
      await openFully(page, path);
      const moving = await page.evaluate(() =>
        [...document.body.querySelectorAll<HTMLElement>('*')]
          .filter((el) => el.checkVisibility({ contentVisibilityAuto: true }))
          .map((el) => ({ el, style: getComputedStyle(el) }))
          .filter(
            ({ style }) =>
              (style.animationName !== 'none' && parseFloat(style.animationDuration) > 0.001) ||
              parseFloat(style.transitionDuration) > 0.001,
          )
          .map(
            ({ el, style }) =>
              `${el.tagName.toLowerCase()}.${el.className}: ${style.animationName} ${style.animationDuration}/${style.transitionDuration}`,
          ),
      );
      expect(moving, `still moving on ${path}`).toEqual([]);
    }
  });
});
