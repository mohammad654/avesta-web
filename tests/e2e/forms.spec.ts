import { expect, Page, Request, test } from '@playwright/test';
import { Lang, LANGS, pathIn, readContent } from './routes';
import { expectClean, watch } from './watch';

/**
 * Phase `forms` of the go-live run, on the site as it is published: `[FORM_ENDPOINT]` is still an
 * unfilled placeholder, so this build must never post anywhere. These tests drive both forms in
 * both languages and prove exactly that, plus the validation, the spam traps, the consent gate
 * and the privacy of what a visitor types.
 *
 * **Nothing may leave the page.** Every test runs through `guard()`, which routes *all* traffic:
 * anything that is not a GET from this origin fails the test. The real form service is therefore
 * unreachable by construction, not by convention. The send path itself — body, success, 400, 429,
 * 500, timeout and no network — is driven in `forms-endpoint.spec.ts`, against a build that has
 * an endpoint, and in the unit tests of the gateway and the two components.
 */
interface ContactCopy {
  fields: Record<string, string>;
  needs: { value: string; label: string }[];
  submit: string;
  success: string;
  errorSummary: string;
  noScript: { text: string; linkLabel: string };
  offline: { text: string; linkLabel: string };
  errors: Record<string, string>;
}

const site = readContent<{ placeholders: Record<string, string> }>('site.json');
const EMAIL = site.placeholders['EMAIL']!;

function copyFor(lang: Lang): ContactCopy {
  return readContent<ContactCopy>(
    lang === 'en' ? 'features/contact-form.json' : `${lang}/features/contact-form.json`,
  );
}

/** Content writes `[EMAIL]`; the page shows what the founder filled in. */
function resolved(text: string): string {
  return text.replace(/\[([A-Z0-9_]+)\]/g, (token, key: string) => site.placeholders[key] || token);
}

interface Guard {
  readonly sent: Request[];
  readonly problems: string[];
}

/**
 * Mocks the form endpoint — and everything else. A request of this origin is served from the
 * built site; any other request, and any request that is not a GET, is refused and recorded, so
 * a form that posted anywhere at all fails the test it runs in.
 */
async function guard(page: Page, lang: Lang): Promise<Guard> {
  const watcher = watch(page);
  const sent: Request[] = [];
  await page.route('**/*', async (route, request) => {
    const sameOrigin = new URL(request.url()).origin === new URL(page.url() || 'http://x').origin;
    if (
      request.method() === 'GET' &&
      (sameOrigin || request.url().startsWith('http://localhost'))
    ) {
      await route.continue();
      return;
    }
    sent.push(request);
    await route.abort('blockedbyclient');
  });
  await page.goto(pathIn('/contact', lang));
  await expect(page.locator('form.contact__form')).toBeVisible();
  return { sent, problems: watcher.problems };
}

async function fill(page: Page, values: Partial<Record<string, string>> = {}): Promise<void> {
  const filled = {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    company: 'Analytical Engines',
    message: 'We ship a connected controller and need CRA evidence.',
    ...values,
  };
  await page.locator('#contact-name').fill(filled.name!);
  await page.locator('#contact-email').fill(filled.email!);
  await page.locator('#contact-company').fill(filled.company!);
  await page.locator('#contact-message').fill(filled.message!);
  await page.locator('#contact-need').selectOption(values['need'] ?? 'demo');
  if (values['consent'] !== 'skip') await page.locator('#contact-consent').check();
}

/** Hydration has to have happened, or Send is still the browser's own submit. */
async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const form = document.querySelector('form.contact__form');
    return !!form && !form.hasAttribute('jsaction');
  });
}

/**
 * The form drops a submission made within `MIN_FILL_MS` of rendering (its time check against
 * bots), so a test that wants the real send path has to wait that out first.
 */
async function pastFillTime(page: Page): Promise<void> {
  await page.waitForTimeout(3100);
}

function submit(page: Page): Promise<void> {
  return page.locator('form.contact__form button[type=submit]').click();
}

for (const lang of LANGS) {
  const at = (path: string) => pathIn(path, lang);

  test.describe(`contact form (${lang})`, () => {
    test(`says up front that it cannot send, and gives a way that works`, async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      const note = page.locator('app-contact-note:not(:has(.contact__no-js)) .contact__note');
      await expect(note, 'a visible note that the form cannot send').toBeVisible();
      await expect(note).toContainText(copy.offline.text);
      await expect(note.locator(`a[href="mailto:${EMAIL}"]`)).toHaveText(EMAIL);
      await expect(note.locator('a[href^="https://wa.me/"]')).toHaveText(copy.offline.linkLabel);
      expect(g.sent, 'nothing is posted by opening the page').toEqual([]);
      expectClean(g, at('/contact'));
    });

    test('an empty submit names every missing field, beside it and in this language', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await ready(page);
      await submit(page);
      const summary = page.locator('#contact-errors');
      await expect(summary).toHaveAttribute('role', 'alert');
      await expect(summary).toContainText(copy.errorSummary);
      await expect(summary.locator('li')).toHaveCount(5);
      await expect(summary, 'focus moves to the summary').toBeFocused();
      for (const field of ['name', 'email', 'need', 'message', 'consent']) {
        const input = page.locator(`#contact-${field}`);
        await expect(input).toHaveAttribute('aria-invalid', 'true');
        await expect(input).toHaveAttribute('aria-describedby', `contact-${field}-error`);
        const error = page.locator(`#contact-${field}-error`);
        await expect(error, `the error for ${field} is on the page`).toBeVisible();
        await expect(error).toHaveText(copy.errors[field]!);
      }
      expect(g.sent, 'an invalid form posts nothing').toEqual([]);
      expectClean(g, at('/contact'));
    });

    test('refuses an address that is not one, and accepts it once it is', async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await ready(page);
      await fill(page, { email: 'ada@@example' });
      await submit(page);
      await expect(page.locator('#contact-email-error')).toHaveText(copy.errors['email']!);
      await expect(page.locator('#contact-errors li')).toHaveCount(1);
      await page.locator('#contact-email').fill('ada@example.com');
      await expect(page.locator('#contact-email-error')).toHaveCount(0);
      expect(g.sent).toEqual([]);
      expectClean(g, at('/contact'));
    });

    test('refuses a message longer than the field allows', async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await ready(page);
      await fill(page, { message: 'a'.repeat(5001) });
      await submit(page);
      await expect(page.locator('#contact-message-error')).toHaveText(copy.errors['message']!);
      expect(g.sent).toEqual([]);
      expectClean(g, at('/contact'));
    });

    /**
     * Emoji, Arabic and Kurdish have to pass validation untouched — Arabic is prepared for a later
     * launch and Kurdish is the founder's own language. HTML and a script tag must survive as the
     * characters they are: never parsed, never executed, never reflected into the page as markup.
     */
    test.describe('difficult input', () => {
      const cases: [string, string][] = [
        ['emoji', 'Shipping 🚀 by Q2 — thanks! 🙏'],
        ['Arabic', 'نحتاج إلى دليل جاهز للتدقيق لمنتجنا المتصل بالإنترنت.'],
        ['Kurdish', 'پێویستمان بە بەڵگەی ئامادە بۆ پشکنین هەیە بۆ بەرهەمەکەمان.'],
        ['HTML and script', '<img src=x onerror="alert(1)"><script>alert(2)</script></p>'],
      ];
      for (const [what, value] of cases) {
        test(`keeps ${what} as text, in the field and on the page`, async ({ page }) => {
          const g = await guard(page, lang);
          await ready(page);
          await fill(page, { name: value, message: value });
          await pastFillTime(page);
          await submit(page);
          // Accepted: no field error on either control, and the form is still standing.
          await expect(page.locator('#contact-name-error')).toHaveCount(0);
          await expect(page.locator('#contact-message-error')).toHaveCount(0);
          await expect(page.locator('#contact-name')).toHaveValue(value);
          await expect(page.locator('#contact-message')).toHaveValue(value);
          // Never markup: the page holds no element the text asked for, and no handler.
          const form = page.locator('form.contact__form');
          expect(await form.locator('img, script').count()).toBe(0);
          expect(await form.evaluate((node) => node.innerHTML)).not.toContain('onerror');
          expect(g.sent, 'and nothing is posted').toEqual([]);
          expectClean(g, at('/contact'));
        });
      }
    });

    test('the consent box links to the privacy page of this language and gates Send', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await ready(page);
      const link = page.locator('#contact-consent').locator('xpath=../..').locator('a');
      await expect(link).toHaveAttribute('href', at('/legal/privacy'));
      expect((await page.request.get(at('/legal/privacy'))).status()).toBe(200);
      await fill(page, { consent: 'skip' });
      await submit(page);
      await expect(page.locator('#contact-consent-error')).toHaveText(copy.errors['consent']!);
      await expect(page.locator('#contact-errors li')).toHaveCount(1);
      expect(g.sent, 'without consent nothing is posted').toEqual([]);
      await page.locator('#contact-consent').check();
      await expect(page.locator('#contact-consent-error')).toHaveCount(0);
      expectClean(g, at('/contact'));
    });

    test('a filled honeypot is dropped without a word, and posts nothing', async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await ready(page);
      await fill(page);
      await page.locator('#contact-website').fill('https://spam.example', { force: true });
      await pastFillTime(page); // so only the trap can be the reason it is dropped
      await submit(page);
      await expect(page.locator('#contact-status')).toHaveText(copy.success);
      expect(g.sent, 'a bot is told nothing and sends nothing').toEqual([]);
      expectClean(g, at('/contact'));
    });

    test('a submission inside the minimum fill time posts nothing', async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await ready(page);
      await fill(page);
      await submit(page); // well inside MIN_FILL_MS of the form rendering
      await expect(page.locator('#contact-status')).toHaveText(copy.success);
      await expect(page.locator('#contact-status'), 'focus moves to the answer').toBeFocused();
      expect(g.sent).toEqual([]);
      expectClean(g, at('/contact'));
    });

    test('a valid message is answered honestly and never quietly dropped', async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await ready(page);
      await fill(page);
      await pastFillTime(page);
      await submit(page);
      const status = page.locator('#contact-status');
      await expect(status).toHaveAttribute('role', 'alert');
      await expect(status).toContainText(copy.offline.text);
      await expect(status.locator(`a[href="mailto:${EMAIL}"]`)).toBeVisible();
      await expect(status, 'focus moves to the answer').toBeFocused();
      await expect(page.locator('#contact-message'), 'and the text is still here').toHaveValue(
        'We ship a connected controller and need CRA evidence.',
      );
      expect(g.sent, 'no message is posted to a fake endpoint').toEqual([]);
      expectClean(g, at('/contact'));
    });

    test('Send twice sends once', async ({ page }) => {
      const g = await guard(page, lang);
      await ready(page);
      await fill(page);
      await pastFillTime(page);
      await page.locator('form.contact__form button[type=submit]').dblclick();
      await expect(page.locator('#contact-status')).toBeVisible();
      expect(g.sent).toEqual([]);
      expectClean(g, at('/contact'));
    });

    test('nothing typed reaches the URL, the console or the browser store', async ({ page }) => {
      const g = await guard(page, lang);
      await ready(page);
      await fill(page);
      await pastFillTime(page);
      await submit(page);
      await expect(page.locator('#contact-status')).toBeVisible();
      const url = new URL(page.url());
      expect(url.search, 'no field is mirrored into the query string').toBe('');
      expect(url.hash).toBe('');
      const stored = await page.evaluate(() => ({
        local: { ...localStorage },
        session: { ...sessionStorage },
      }));
      expect(JSON.stringify(stored)).not.toContain('ada@example.com');
      expect(JSON.stringify(stored)).not.toContain('Ada Lovelace');
      expect(g.sent, 'and no analytics or form request carries it').toEqual([]);
      expectClean(g, at('/contact'));
    });

    /** `?topic=` is what this site's own links write, `?service=` what the build prompt writes. */
    test.describe('the need is preset from the link that led here', () => {
      const presets: [string, string][] = [
        ['topic=demo', 'demo'],
        ['service=demo', 'demo'],
        ['service=cra-readiness-scan', 'cra-scan'],
        ['service=freelance-engineering', 'freelance'],
        ['topic=call', 'other'],
        ['topic=nonsense', ''],
      ];
      for (const [query, expected] of presets) {
        test(`?${query} selects "${expected || 'nothing'}"`, async ({ page }) => {
          const watcher = watch(page);
          await page.goto(`${at('/contact')}?${query}`);
          await expect(page.locator('#contact-need')).toHaveValue(expected);
          expectClean(watcher, `${at('/contact')}?${query}`);
        });
      }
    });

    test('the side panel offers an address that works', async ({ page }) => {
      const g = await guard(page, lang);
      const side = page.locator('app-contact-side');
      await expect(side.locator(`a[href="mailto:${EMAIL}"]`)).toBeVisible();
      await expect(side).toContainText(EMAIL);
      expectClean(g, at('/contact'));
    });
  });

  test.describe(`"email me this result" (${lang})`, () => {
    test('validates, says it cannot send, and posts nothing', async ({ page }) => {
      const file = readContent<{ email: Record<string, string>; next: string; seeResult: string }>(
        lang === 'en' ? 'cra-checker.json' : `${lang}/cra-checker.json`,
      );
      const cra = file.email;
      const watcher = watch(page);
      const sent: Request[] = [];
      await page.route('**/*', async (route, request) => {
        if (request.method() === 'GET') return route.continue();
        sent.push(request);
        await route.abort('blockedbyclient');
      });
      await page.goto(at('/cra-readiness'), { waitUntil: 'networkidle' });
      await page.locator('.cra__start').click();
      for (let q = 1; q <= 8; q++) {
        await expect(page.locator('#cra-progress-label')).toContainText(String(q));
        await page.locator('input[type=radio]').first().check();
        await page.getByRole('button', { name: q === 8 ? file.seeResult : file.next }).click();
      }
      await page.getByRole('button', { name: cra['legend'] }).click();
      await page.getByRole('button', { name: cra['submit'] }).click();
      await expect(page.locator('#cra-email-error')).toHaveText(cra['emailError']!);
      await expect(page.locator('#cra-email-input')).toHaveAttribute(
        'aria-describedby',
        'cra-email-error',
      );
      await expect(page.locator('#cra-consent-error')).toHaveText(cra['consentError']!);
      const consent = page.locator('app-cra-email-form input[type=checkbox]');
      await expect(consent.locator('xpath=../..').locator('a')).toHaveAttribute(
        'href',
        at('/legal/privacy'),
      );
      await page.locator('#cra-email-input').fill('cto@example.com');
      await consent.check();
      await page.getByRole('button', { name: cra['submit'] }).click();
      const status = page.locator('app-cra-email-form [role=status]');
      await expect(status).toHaveText(resolved(cra['offline']!));
      await expect(page.locator('#cra-email-input'), 'the address is kept').toHaveValue(
        'cto@example.com',
      );
      expect(sent, 'no result is posted to a fake endpoint').toEqual([]);
      expectClean(watcher, at('/cra-readiness'));
    });
  });
}
