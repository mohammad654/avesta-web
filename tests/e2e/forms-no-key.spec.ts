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
  resolved,
  submit,
  toCraEmailForm,
} from './contact';
import { Lang, LANGS, pathIn } from './routes';
import { expectClean, watch, Watcher } from './watch';

/**
 * Phase `forms`, the send path itself. This file runs only in the `forms` project, against the
 * second site `scripts/build-form-fixture.ts` builds: the same code with [FORM_ENDPOINT] filled
 * in, so the endpoint is in the bundle *and* in the `connect-src` of `_headers`. That is the only
 * way to prove in a browser that a post really leaves the page, with the real Content-Security-
 * Policy in force — a wrong `connect-src` would make the form fail silently the day the founder
 * fills the endpoint in.
 *
 * The host is `forms.test.invalid`: it can never resolve, and every test here answers it with
 * `page.route`, so nothing can reach a real form service.
 */
const ENDPOINT = 'https://forms.test.invalid/avesta';
const ENDPOINT_GLOB = 'https://forms.test.invalid/**';

interface Posted {
  /** Every body the page posted to the endpoint, parsed. */
  readonly bodies: Record<string, unknown>[];
  readonly count: () => number;
}

/** Answers the endpoint, and records what was sent to it. */
async function mockEndpoint(
  page: Page,
  answer: (route: Route) => Promise<void> = (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }),
): Promise<Posted> {
  const bodies: Record<string, unknown>[] = [];
  await page.route(ENDPOINT_GLOB, async (route, request) => {
    expect(request.method(), 'the form posts').toBe('POST');
    bodies.push(JSON.parse(request.postData() ?? '{}') as Record<string, unknown>);
    await answer(route);
  });
  return { bodies, count: () => bodies.length };
}

/**
 * A test that *asks* the endpoint for a 400, a 500 or a dead connection gets the browser's own
 * note about it, which is the answer under test rather than a fault. Only lines that name this
 * endpoint are dropped, so every other console message, failed request and 4xx asset still fails
 * the test — the shared filters in `watch.ts` are not widened for it.
 */
function expectCleanApartFromTheEndpoint(watcher: Watcher, where: string, asked: RegExp): void {
  const rest = watcher.problems.filter(
    (problem) => !problem.includes('forms.test.invalid') && !asked.test(problem),
  );
  expect(rest, `console, errors and requests on ${where}`).toEqual([]);
}

/** Chrome's own note about the answer a test asked the endpoint for; it names no URL. */
function noteFor(status: string): RegExp {
  return status === 'no network'
    ? /net::ERR_INTERNET_DISCONNECTED/
    : new RegExp(`Failed to load resource: the server responded with a status of ${status}\\b`);
}

/** Anything that leaves the page for somewhere other than the endpoint fails the test. */
async function refuseEverythingElse(page: Page): Promise<string[]> {
  const strays: string[] = [];
  await page.route('**/*', async (route, request) => {
    const host = new URL(request.url()).hostname;
    if (request.method() === 'GET' && (host === 'localhost' || host === '127.0.0.1')) {
      await route.continue();
      return;
    }
    strays.push(`${request.method()} ${request.url()}`);
    await route.abort('blockedbyclient');
  });
  return strays;
}

async function openForm(page: Page, lang: Lang, query = ''): Promise<void> {
  await page.goto(pathIn('/contact', lang) + query);
  await expect(page.locator('form.contact__form')).toBeVisible();
  await ready(page);
}

for (const lang of LANGS) {
  const at = (path: string) => pathIn(path, lang);

  test.describe(`contact form against an endpoint (${lang})`, () => {
    test('posts the fields, the language and the preset, then says so in this language', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const strays = await refuseEverythingElse(page);
      const posted = await mockEndpoint(page);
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

      expect(posted.count(), 'exactly one post').toBe(1);
      expect(posted.bodies[0]).toEqual({
        form: 'contact',
        lang,
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        company: 'Analytical Engines',
        need: 'cra-scan',
        message: MESSAGE,
        consent: true,
      });
      expect(strays, 'nothing else left the page').toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    /**
     * 400 (the service refused the body), 429 (too many), 500 (the service broke) and no network
     * at all. Each one must say the same clear thing in this language, keep what was typed and
     * leave a way through that does not need the form.
     */
    const failures: [string, (route: Route) => Promise<void>][] = [
      ['400', (route) => route.fulfill({ status: 400, body: '{"error":"bad"}' })],
      ['429', (route) => route.fulfill({ status: 429, body: '{"error":"slow down"}' })],
      ['500', (route) => route.fulfill({ status: 500, body: 'oops' })],
      ['no network', (route) => route.abort('internetdisconnected')],
    ];
    for (const [what, answer] of failures) {
      test(`answers ${what} with a clear message, the text kept and a way through`, async ({
        page,
      }) => {
        const copy = copyFor(lang);
        const watcher = watch(page);
        const strays = await refuseEverythingElse(page);
        const posted = await mockEndpoint(page, answer);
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
        expect(posted.count()).toBe(1);
        expect(strays).toEqual([]);
        expectCleanApartFromTheEndpoint(watcher, at('/contact'), noteFor(what));
      });
    }

    test('sends once when Send is pressed twice, and is busy in between', async ({ page }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const strays = await refuseEverythingElse(page);
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      const posted = await mockEndpoint(page, async (route) => {
        await held;
        await route.fulfill({ status: 200, body: '{}' });
      });
      await openForm(page, lang);
      await fill(page);
      await pastFillTime(page);
      const button = page.getByRole('button', { name: copy.submit });
      await button.dblclick();
      const busy = page.getByRole('button', { name: copy.sending });
      await expect(busy, 'the button shows a busy state').toBeDisabled();
      release();
      await expect(page.locator('#contact-status')).toHaveText(copy.success);
      expect(posted.count(), 'two presses, one message').toBe(1);
      expect(strays).toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    test('posts nothing when the honeypot is filled or the form came back too fast', async ({
      page,
    }) => {
      const copy = copyFor(lang);
      const watcher = watch(page);
      const strays = await refuseEverythingElse(page);
      const posted = await mockEndpoint(page);
      await openForm(page, lang);
      await fill(page);
      await submit(page); // inside the minimum fill time
      await expect(page.locator('#contact-status')).toHaveText(copy.success);
      expect(posted.count(), 'a submission inside the fill time is dropped').toBe(0);

      await openForm(page, lang);
      await fill(page);
      await page.locator('#contact-website').fill('https://spam.example', { force: true });
      await pastFillTime(page);
      await submit(page);
      await expect(page.locator('#contact-status')).toHaveText(copy.success);
      expect(posted.count(), 'and so is a filled honeypot').toBe(0);
      expect(strays).toEqual([]);
      expectClean(watcher, at('/contact'));
    });

    test('keeps what was typed out of the URL and the browser store', async ({ page }) => {
      const watcher = watch(page);
      await refuseEverythingElse(page);
      await mockEndpoint(page);
      await openForm(page, lang);
      await fill(page);
      await pastFillTime(page);
      await submit(page);
      await expect(page.locator('#contact-status')).toBeVisible();
      const url = new URL(page.url());
      expect(url.search).toBe('');
      expect(url.hash).toBe('');
      const stored = await page.evaluate(() =>
        JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
      );
      expect(stored).not.toContain('ada@example.com');
      expect(stored).not.toContain('Ada Lovelace');
      expectClean(watcher, at('/contact'));
    });

    test('posts the result of the CRA check with its language and answers', async ({ page }) => {
      const cra = craCopyFor(lang).email;
      const watcher = watch(page);
      const strays = await refuseEverythingElse(page);
      const posted = await mockEndpoint(page);
      await page.goto(at('/cra-readiness'), { waitUntil: 'networkidle' });
      await toCraEmailForm(page, lang);
      await page.locator('#cra-email-input').fill('cto@example.com');
      await page.locator('app-cra-email-form input[type=checkbox]').check();
      await page.getByRole('button', { name: cra['submit']! }).click();
      await expect(page.locator('app-cra-email-form [role=status]')).toHaveText(cra['success']!);
      expect(posted.count()).toBe(1);
      const body = posted.bodies[0]!;
      expect(body['form']).toBe('cra-result');
      expect(body['lang']).toBe(lang);
      expect(body['email']).toBe('cto@example.com');
      expect(body['consent']).toBe(true);
      expect(body['band']).toEqual(expect.any(String));
      expect(body['percent']).toEqual(expect.any(Number));
      expect(
        Object.keys(body['answers'] as Record<string, string>),
        'the eight questions the visitor answered',
      ).toHaveLength(8);
      expect(Object.keys(body).sort()).toEqual([
        'answers',
        'band',
        'consent',
        'email',
        'form',
        'lang',
        'percent',
      ]);
      expect(strays).toEqual([]);
      expectClean(watcher, at('/cra-readiness'));
    });

    test('says the CRA result could not be sent when the endpoint fails', async ({ page }) => {
      const cra = craCopyFor(lang).email;
      const watcher = watch(page);
      await refuseEverythingElse(page);
      const posted = await mockEndpoint(page, (route) => route.fulfill({ status: 500, body: '' }));
      await page.goto(at('/cra-readiness'), { waitUntil: 'networkidle' });
      await toCraEmailForm(page, lang);
      await page.locator('#cra-email-input').fill('cto@example.com');
      await page.locator('app-cra-email-form input[type=checkbox]').check();
      await page.getByRole('button', { name: cra['submit']! }).click();
      await expectReads(page.locator('app-cra-email-form [role=status]'), resolved(cra['error']!));
      await expect(page.locator('#cra-email-input')).toHaveValue('cto@example.com');
      expect(posted.count()).toBe(1);
      expectCleanApartFromTheEndpoint(watcher, at('/cra-readiness'), noteFor('500'));
    });
  });
}

/**
 * An endpoint that accepts the connection and then never answers. The gateway's own deadline has
 * to end it, or Send would say "Sending…" until the visitor gave up. One language is enough: the
 * deadline is in the gateway, and the message it leads to is checked per language above.
 */
test('gives up on an endpoint that never answers @slow', async ({ page }) => {
  test.setTimeout(60_000);
  const copy = copyFor('en');
  const watcher = watch(page);
  await refuseEverythingElse(page);
  await page.route(ENDPOINT_GLOB, () => {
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
  expectCleanApartFromTheEndpoint(
    watcher,
    '/contact',
    /net::ERR_(ABORTED|FAILED)|signal timed out/,
  );
});

test('the Content-Security-Policy of the built site allows exactly this endpoint', async ({
  page,
}) => {
  const response = await page.request.get('/_headers');
  const headers = await response.text();
  const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? '';
  expect(csp, 'connect-src must name the form origin, or the post is blocked').toContain(
    `connect-src 'self' ${new URL(ENDPOINT).origin}`,
  );
  expect(csp).toContain(`form-action 'self' ${new URL(ENDPOINT).origin}`);
  expect(csp, 'and nothing wider').not.toMatch(/connect-src[^;]*\*/);
});
