import { expect, Page, Route, test } from '@playwright/test';
import {
  copyFor,
  craCopyFor,
  EMAIL,
  expectReads,
  fill,
  MESSAGE,
  pastFillTime,
  ready,
  refuseEverything,
  resolved,
  submit,
  toCraEmailForm,
} from './contact';
import { Lang, LANGS, pathIn, readContent } from './routes';
import { expectClean, watch, Watcher } from './watch';

/**
 * Phase `forms` of the go-live run: both forms, in both languages, on the site as it is
 * published. There is no backend — a post goes to Web3Forms, which turns it into an e-mail to
 * info@avestatech.nl — so the post itself is the most fragile thing on the site, and every part
 * of it is driven here: the body, the success, 400, 429, 500, a timeout, no network, the spam
 * traps, the consent gate and the privacy of what a visitor types.
 *
 * **No test ever reaches the real service.** `test.beforeEach` routes *all* traffic and refuses
 * anything that is not a GET of this origin, before a test can add a mock of its own; a test that
 * wants the send path then answers `https://api.web3forms.com/**` itself. A forgotten mock shows
 * up as a refused request and fails its test, instead of e-mailing the founder.
 *
 * The other half is `forms-no-key.spec.ts`: the same code built with no access key, which must
 * not post at all and must offer the address instead.
 */
const SERVICE = 'https://api.web3forms.com/submit';
const SERVICE_GLOB = 'https://api.web3forms.com/**';
const site = readContent<{
  settings: Record<string, string>;
  placeholders: Record<string, string>;
}>('site.json');
const ACCESS_KEY = site.placeholders['WEB3FORMS_KEY']!;

interface Posted {
  /** Every body the page posted to the service, parsed. */
  readonly bodies: Record<string, unknown>[];
}

/** Everything that is not a GET of this origin is refused, and recorded. */
/** Answers the form service, and records what was posted to it. */
async function mockService(
  page: Page,
  answer: (route: Route) => Promise<void> = (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }),
): Promise<Posted> {
  const bodies: Record<string, unknown>[] = [];
  await page.route(SERVICE_GLOB, async (route, request) => {
    expect(request.method(), 'the form posts').toBe('POST');
    expect(request.url(), 'and only to the documented endpoint').toBe(SERVICE);
    bodies.push(JSON.parse(request.postData() ?? '{}') as Record<string, unknown>);
    await answer(route);
  });
  return { bodies };
}

/**
 * A test that *asks* the service for a 400, a 500 or a dead connection gets the browser's own
 * note about it, which is the answer under test rather than a fault. Only lines that name this
 * service are dropped, plus the exact status the test asked for, so every other console message,
 * failed request and 4xx asset still fails: the shared filters in `watch.ts` are not widened.
 */
function expectCleanApartFromTheService(watcher: Watcher, where: string, asked: RegExp): void {
  const rest = watcher.problems.filter(
    (problem) => !problem.includes('api.web3forms.com') && !asked.test(problem),
  );
  expect(rest, `console, errors and requests on ${where}`).toEqual([]);
}

/** Chrome's own note about the answer a test asked the service for; it names no URL. */
function noteFor(status: string): RegExp {
  return status === 'no network'
    ? /net::ERR_INTERNET_DISCONNECTED/
    : new RegExp(`Failed to load resource: the server responded with a status of ${status}\\b`);
}

async function openForm(page: Page, lang: Lang, query = ''): Promise<void> {
  await page.goto(pathIn('/contact', lang) + query);
  await expect(page.locator('form.contact__form')).toBeVisible();
  await ready(page);
}

let refused: string[];
test.beforeEach(async ({ page }) => {
  refused = [];
  await refuseEverything(page, refused);
});

test('the site posts to the service named in site.json, with the key written in one place', () => {
  expect(site.settings['formEndpoint']).toBe(SERVICE);
  expect(site.settings['formKey'], 'read through the placeholder, never inlined').toBe(
    '[WEB3FORMS_KEY]',
  );
  expect(ACCESS_KEY, 'a key is filled in, so the form really sends').toMatch(/^[0-9a-f-]{36}$/);
});

test('the Content-Security-Policy lets the form reach the service, and nothing wider', async ({
  page,
}) => {
  const headers = await (await page.request.get('/_headers')).text();
  const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? '';
  expect(csp, 'connect-src must name the service, or the post is blocked').toContain(
    `connect-src 'self' ${new URL(SERVICE).origin}`,
  );
  expect(csp).toContain(`form-action 'self' ${new URL(SERVICE).origin}`);
  expect(csp, 'and nothing wider').not.toMatch(/connect-src[^;]*\*/);
});

for (const lang of LANGS) {
  const at = (path: string) => pathIn(path, lang);

  test.describe(`contact form (${lang})`, () => {
    test('posts every field, the key, the language and the preset, then says so', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const posted = await mockService(page);
      await openForm(page, lang, '?service=cra-readiness-scan');
      await expect(page.locator('#contact-need'), 'the link already chose').toHaveValue('cra-scan');
      await fill(page, { need: 'cra-scan' });
      await pastFillTime(page);
      await submit(page);

      const status = page.locator('#contact-status');
      await expect(status).toHaveText(copy.success);
      await expect(status).toHaveAttribute('role', 'status');
      await expect(status, 'focus moves to the answer').toBeFocused();
      await expect(page.locator('form.contact__form')).toHaveCount(0);

      expect(posted.bodies, 'exactly one post').toHaveLength(1);
      expect(posted.bodies[0]).toEqual({
        access_key: ACCESS_KEY,
        form: 'contact',
        lang,
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        company: 'Analytical Engines',
        need: 'cra-scan',
        message: MESSAGE,
        consent: true,
        // The honeypot travels empty: the service drops the message if it ever arrives filled.
        botcheck: '',
        subject: copy.subject.replace(
          '{need}',
          copy.needs.find((need) => need.value === 'cra-scan')!.label,
        ),
      });
      expect(refused, 'nothing else left the page').toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    test('an empty submit names every missing field, beside it and in this language', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const posted = await mockService(page);
      await openForm(page, lang);
      await submit(page);
      await expect(
        page.locator('#contact-name'),
        'focus moves to the first field in error',
      ).toBeFocused();
      for (const field of ['name', 'email', 'need', 'message', 'consent']) {
        const input = page.locator(`#contact-${field}`);
        await expect(input).toHaveAttribute('aria-invalid', 'true');
        await expect(input).toHaveAttribute('aria-describedby', `contact-${field}-error`);
        const error = page.locator(`#contact-${field}-error`);
        await expect(error, `the error for ${field} is on the page`).toBeVisible();
        await expect(error).toHaveText(copy.errors[field]!);
      }
      expect(posted.bodies, 'an invalid form posts nothing').toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    test('refuses an address that is not one, and accepts it once it is', async ({ page }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const posted = await mockService(page);
      await openForm(page, lang);
      await fill(page, { email: 'ada@@example' });
      await submit(page);
      await expect(page.locator('#contact-email-error')).toHaveText(copy.errors['email']!);
      await page.locator('#contact-email').fill('ada@example.com');
      await expect(page.locator('#contact-email-error')).toHaveCount(0);
      expect(posted.bodies).toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    test('refuses a message longer than the field allows', async ({ page }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const posted = await mockService(page);
      await openForm(page, lang);
      await fill(page, { message: 'a'.repeat(5001) });
      await submit(page);
      await expect(page.locator('#contact-message-error')).toHaveText(copy.errors['message']!);
      expect(posted.bodies).toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    /**
     * Emoji, Arabic and Kurdish have to pass validation untouched — Arabic is prepared for a later
     * launch and Kurdish is the founder's own language. HTML and a script tag in the message must
     * survive as the characters they are: accepted as typed, posted verbatim, and never parsed
     * into markup. A name never holds markup, so there the same text is refused beside the field.
     */
    test.describe('difficult input', () => {
      const cases: [string, string][] = [
        ['emoji', 'Shipping 🚀 by Q2 — thanks! 🙏'],
        ['Arabic', 'نحتاج إلى دليل جاهز للتدقيق لمنتجنا المتصل بالإنترنت.'],
        ['Kurdish', 'پێویستمان بە بەڵگەی ئامادە بۆ پشکنین هەیە بۆ بەرهەمەکەمان.'],
        ['HTML and script', '<img src=x onerror="alert(1)"><script>alert(2)</script></p>'],
      ];
      for (const [what, value] of cases) {
        test(`keeps ${what} as text, and posts it as text`, async ({ page }) => {
          const watcher = watch(page);
          const posted = await mockService(page);
          await openForm(page, lang);
          const name = what === 'HTML and script' ? 'Ada Lovelace' : value;
          await fill(page, { name, message: value });
          // Accepted as typed: no field error, and the characters are still the characters.
          await expect(page.locator('#contact-name-error')).toHaveCount(0);
          await expect(page.locator('#contact-message-error')).toHaveCount(0);
          await expect(page.locator('#contact-name')).toHaveValue(name);
          await expect(page.locator('#contact-message')).toHaveValue(value);
          await pastFillTime(page);
          await submit(page);
          await expect(page.locator('#contact-status')).toBeVisible();
          expect(posted.bodies[0], 'posted exactly as typed').toMatchObject({
            name,
            message: value,
          });
          // Never markup: no element the text asked for, and no handler anywhere on the page.
          expect(await page.locator('img[src="x"], main script').count()).toBe(0);
          expect(await page.locator('main').innerHTML()).not.toContain('onerror');
          expectClean(watcher, at('/contact'));
        });
      }
    });

    test('refuses script text in the name, beside the field, and sends nothing', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const posted = await mockService(page);
      await openForm(page, lang);
      await fill(page, { name: '<script>alert(1)</script>' });
      await pastFillTime(page);
      await submit(page);
      await expect(page.locator('#contact-name-error')).toHaveText(copy.errors['nameMarkup']!);
      await expect(page.locator('#contact-name')).toHaveAttribute(
        'aria-describedby',
        'contact-name-error',
      );
      await expect(page.locator('#contact-name')).toBeFocused();
      expect(posted.bodies).toHaveLength(0);
    });

    test('the consent box links to the privacy page of this language and gates Send', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const posted = await mockService(page);
      await openForm(page, lang);
      const link = page.locator('#contact-consent').locator('xpath=../..').locator('a');
      await expect(link).toHaveAttribute('href', at('/legal/privacy'));
      expect((await page.request.get(at('/legal/privacy'))).status()).toBe(200);
      await fill(page, { consent: 'skip' });
      await submit(page);
      await expect(page.locator('#contact-consent-error')).toHaveText(copy.errors['consent']!);
      expect(posted.bodies, 'without consent nothing is posted').toEqual([]);
      await page.locator('#contact-consent').check();
      await expect(page.locator('#contact-consent-error')).toHaveCount(0);
      expectClean(watcher, at('/contact'));
    });

    test('posts nothing when the honeypot is filled or Send came back too fast', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const posted = await mockService(page);
      await openForm(page, lang);
      await fill(page);
      await submit(page); // well inside MIN_FILL_MS of the form rendering
      await expect(page.locator('#contact-status')).toHaveText(copy.success);
      await expect(page.locator('#contact-status'), 'focus moves to the answer').toBeFocused();
      expect(posted.bodies, 'a submission inside the fill time is dropped').toEqual([]);

      await openForm(page, lang);
      await fill(page);
      await page.locator('#contact-botcheck').fill('https://spam.example', { force: true });
      await pastFillTime(page); // so only the trap can be the reason it is dropped
      await submit(page);
      await expect(page.locator('#contact-status')).toHaveText(copy.success);
      expect(posted.bodies, 'and so is a filled honeypot — a bot is told nothing').toEqual([]);
      expect(refused).toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    test('Send pressed twice sends once, and is busy in between', async ({ page }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      const posted = await mockService(page, async (route) => {
        await held;
        await route.fulfill({ status: 200, body: '{"success":true}' });
      });
      await openForm(page, lang);
      await fill(page);
      await pastFillTime(page);
      await page.getByRole('button', { name: copy.submit }).dblclick();
      await expect(
        page.getByRole('button', { name: copy.sending }),
        'the button shows a busy state',
      ).toBeDisabled();
      release();
      await expect(page.locator('#contact-status')).toHaveText(copy.success);
      expect(posted.bodies, 'two presses, one message').toHaveLength(1);
      expect(refused).toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    /**
     * 400 (the service refused the body), 429 (too many), 500 (the service broke) and no network
     * at all. Each one must say the same clear thing in this language, keep what was typed and
     * leave a way through that does not need the form.
     */
    const failures: [string, (route: Route) => Promise<void>][] = [
      ['400', (route) => route.fulfill({ status: 400, body: '{"success":false}' })],
      ['429', (route) => route.fulfill({ status: 429, body: '{"success":false}' })],
      ['500', (route) => route.fulfill({ status: 500, body: 'oops' })],
      ['no network', (route) => route.abort('internetdisconnected')],
    ];
    for (const [what, answer] of failures) {
      test(`answers ${what} with a clear message, the text kept and a way through`, async ({
        page,
      }) => {
        const copy = copyFor(lang);
        const watcher = watch(page);
        const posted = await mockService(page, answer);
        await openForm(page, lang);
        await fill(page);
        await pastFillTime(page);
        await submit(page);

        const status = page.locator('#contact-status');
        await expectReads(status, resolved(copy.error));
        await expect(status).toHaveAttribute('role', 'alert');
        await expect(status, 'focus moves to the answer').toBeFocused();
        await expect(status.locator(`a[href="mailto:${EMAIL}"]`), 'another way').toBeVisible();
        await expect(page.locator('#contact-message'), 'the text is kept').toHaveValue(MESSAGE);
        await expect(page.locator('#contact-name')).toHaveValue('Ada Lovelace');
        await expect(
          page.getByRole('button', { name: copy.submit }),
          'and Send works again',
        ).toBeEnabled();
        expect(posted.bodies).toHaveLength(1);
        expect(refused).toEqual([]);
        expectCleanApartFromTheService(watcher, at('/contact'), noteFor(what));
      });
    }

    test('nothing typed reaches the URL, the console or the browser store', async ({ page }) => {
      const watcher = watch(page);
      await mockService(page);
      await openForm(page, lang);
      await fill(page);
      await pastFillTime(page);
      await submit(page);
      await expect(page.locator('#contact-status')).toBeVisible();
      const url = new URL(page.url());
      expect(url.search, 'no field is mirrored into the query string').toBe('');
      expect(url.hash).toBe('');
      const stored = await page.evaluate(() =>
        JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
      );
      expect(stored).not.toContain('ada@example.com');
      expect(stored).not.toContain('Ada Lovelace');
      expect(refused, 'and no analytics request carries it either').toEqual([]);
      expectClean(watcher, at('/contact'));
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
      const watcher = watch(page);
      await page.goto(at('/contact'));
      const side = page.locator('app-contact-side');
      await expect(side.locator(`a[href="mailto:${EMAIL}"]`)).toBeVisible();
      await expect(side).toContainText(EMAIL);
      expectClean(watcher, at('/contact'));
    });
  });

  test.describe(`"email me this result" (${lang})`, () => {
    test('validates, then posts the result with its language and answers', async ({ page }) => {
      const cra = craCopyFor(lang).email;
      const watcher = watch(page);
      const posted = await mockService(page);
      await page.goto(at('/cra-readiness'), { waitUntil: 'networkidle' });
      await toCraEmailForm(page, lang);
      await page.getByRole('button', { name: cra['submit']! }).click();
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
      expect(posted.bodies, 'an invalid form posts nothing').toEqual([]);

      await page.locator('#cra-email-input').fill('cto@example.com');
      await consent.check();
      await page.getByRole('button', { name: cra['submit']! }).click();
      await expect(page.locator('app-cra-email-form [role=status]')).toHaveText(cra['success']!);
      expect(posted.bodies).toHaveLength(1);
      const body = posted.bodies[0]!;
      expect(body['access_key']).toBe(ACCESS_KEY);
      expect(body['form']).toBe('cra-result');
      expect(body['lang']).toBe(lang);
      expect(body['email']).toBe('cto@example.com');
      expect(body['consent']).toBe(true);
      expect(body['subject']).toBe(cra['subject']);
      expect(body['band']).toEqual(expect.any(String));
      expect(body['percent']).toEqual(expect.any(Number));
      expect(
        Object.keys(body['answers'] as Record<string, string>),
        'the eight questions the visitor answered',
      ).toHaveLength(8);
      expect(Object.keys(body).sort(), 'and nothing else about the visitor').toEqual([
        'access_key',
        'answers',
        'band',
        'consent',
        'email',
        'form',
        'lang',
        'percent',
        'subject',
      ]);
      expect(refused).toEqual([]);
      expectClean(watcher, at('/cra-readiness'));
    });

    test('says the result could not be sent when the service fails, and keeps the address', async ({
      page,
    }) => {
      const cra = craCopyFor(lang).email;
      const watcher = watch(page);
      const posted = await mockService(page, (route) => route.fulfill({ status: 500, body: '' }));
      await page.goto(at('/cra-readiness'), { waitUntil: 'networkidle' });
      await toCraEmailForm(page, lang);
      await page.locator('#cra-email-input').fill('cto@example.com');
      await page.locator('app-cra-email-form input[type=checkbox]').check();
      await page.getByRole('button', { name: cra['submit']! }).click();
      const status = page.locator('app-cra-email-form [role=status]');
      await expectReads(status, resolved(cra['error']!));
      await expect(status.locator(`a[href="mailto:${EMAIL}"]`), 'another way').toBeVisible();
      await expect(page.locator('#cra-email-input'), 'the address is kept').toHaveValue(
        'cto@example.com',
      );
      expect(posted.bodies).toHaveLength(1);
      expectCleanApartFromTheService(watcher, at('/cra-readiness'), noteFor('500'));
    });
  });
}

/**
 * A service that accepts the connection and then never answers. The gateway's own deadline has to
 * end it, or Send would say "Sending…" until the visitor gave up. One language is enough: the
 * deadline is in the gateway, and the message it leads to is checked per language above.
 */
test('gives up on a service that never answers @slow', async ({ page }) => {
  test.setTimeout(60_000);
  const copy = copyFor('en');
  const watcher = watch(page);
  await page.route(SERVICE_GLOB, () => {
    /* accept the request and never answer it */
  });
  await openForm(page, 'en');
  await fill(page);
  await pastFillTime(page);
  await submit(page);
  await expect(page.getByRole('button', { name: copy.sending })).toBeDisabled();
  await expect(page.locator('#contact-status')).toBeVisible({ timeout: 30_000 });
  await expectReads(page.locator('#contact-status'), resolved(copy.error), 'the deadline ends it');
  await expect(page.locator('#contact-message'), 'the text is kept').toHaveValue(MESSAGE);
  expectCleanApartFromTheService(watcher, '/contact', /net::ERR_(ABORTED|FAILED)|signal timed out/);
});
