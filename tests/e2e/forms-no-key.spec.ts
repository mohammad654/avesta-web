import { expect, Page, test } from '@playwright/test';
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
import { expectClean, watch } from './watch';

/**
 * Phase `forms`, the branch that takes over when there is no access key. This file runs only in
 * the `no-key` project, against the second site `scripts/build-form-fixture.ts` builds: the same
 * code with `WEB3FORMS_KEY` blanked back to a placeholder, which is how the site stood before the
 * founder opened the form account and how it would stand again if the key were ever withdrawn.
 *
 * The rule it guards is the launch bar's: **a form must never pretend to send.** With no key the
 * form still validates, says up front that it cannot send, and answers a valid submit with the
 * address and the WhatsApp link, keeping what was typed — rather than losing a message quietly.
 *
 * Every test routes *all* traffic and refuses anything that is not a GET of this origin, so a
 * post of any kind, to any host, fails the test it runs in.
 */
interface Guard {
  readonly sent: string[];
  readonly problems: string[];
}

/** Opens the form with nothing allowed to leave the page. */
async function guard(page: Page, lang: Lang, path = '/contact'): Promise<Guard> {
  const watcher = watch(page);
  const sent: string[] = [];
  await page.route('**/*', async (route, request) => {
    const host = new URL(request.url()).hostname;
    if (request.method() === 'GET' && (host === 'localhost' || host === '127.0.0.1')) {
      await route.continue();
      return;
    }
    sent.push(`${request.method()} ${request.url()}`);
    await route.abort('blockedbyclient');
  });
  await page.goto(pathIn(path, lang), path === '/contact' ? {} : { waitUntil: 'networkidle' });
  if (path === '/contact') {
    await expect(page.locator('form.contact__form')).toBeVisible();
    await ready(page);
  }
  return { sent, problems: watcher.problems };
}

for (const lang of LANGS) {
  const at = (path: string) => pathIn(path, lang);

  test.describe(`contact form with no access key (${lang})`, () => {
    test('says up front that it cannot send, and gives two ways that work', async ({ page }) => {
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

    test('a valid message is answered honestly and never quietly dropped', async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await fill(page);
      await pastFillTime(page);
      await submit(page);
      const status = page.locator('#contact-status');
      await expect(status).toHaveAttribute('role', 'alert');
      await expect(status).toContainText(copy.offline.text);
      await expect(status.locator(`a[href="mailto:${EMAIL}"]`)).toBeVisible();
      await expect(status, 'focus moves to the answer').toBeFocused();
      await expect(page.locator('#contact-message'), 'and the text is still here').toHaveValue(
        MESSAGE,
      );
      expect(g.sent, 'no message is posted anywhere').toEqual([]);
      expectClean(g, at('/contact'));
    });

    /** Validation must not go soft: a visitor is never taught a wrong address is acceptable. */
    test('still names every missing field, and still refuses a bad address', async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await submit(page);
      for (const field of ['name', 'email', 'need', 'message', 'consent']) {
        await expect(page.locator(`#contact-${field}-error`)).toHaveText(copy.errors[field]!);
      }
      await fill(page, { email: 'ada@@example' });
      await submit(page);
      await expect(page.locator('#contact-email-error')).toHaveText(copy.errors['email']!);
      expect(g.sent).toEqual([]);
      expectClean(g, at('/contact'));
    });

    test('the spam traps still drop a submission without a word', async ({ page }) => {
      const copy = copyFor(lang);
      const g = await guard(page, lang);
      await fill(page);
      await page.locator('#contact-botcheck').fill('https://spam.example', { force: true });
      await pastFillTime(page);
      await submit(page);
      await expect(
        page.locator('#contact-status'),
        'a bot is told it worked, and nothing happens',
      ).toHaveText(copy.success);
      expect(g.sent).toEqual([]);
      expectClean(g, at('/contact'));
    });
  });

  test.describe(`"email me this result" with no access key (${lang})`, () => {
    test('validates, says it cannot send, and posts nothing', async ({ page }) => {
      const cra = craCopyFor(lang).email;
      const g = await guard(page, lang, '/cra-readiness');
      await toCraEmailForm(page, lang);
      await page.getByRole('button', { name: cra['submit']! }).click();
      await expect(page.locator('#cra-email-error')).toHaveText(cra['emailError']!);
      await expect(page.locator('#cra-consent-error')).toHaveText(cra['consentError']!);
      await page.locator('#cra-email-input').fill('cto@example.com');
      await page.locator('app-cra-email-form input[type=checkbox]').check();
      await page.getByRole('button', { name: cra['submit']! }).click();
      const status = page.locator('app-cra-email-form [role=status]');
      await expectReads(status, resolved(cra['offline']!));
      await expect(page.locator('#cra-email-input'), 'the address is kept').toHaveValue(
        'cto@example.com',
      );
      expect(g.sent, 'no result is posted anywhere').toEqual([]);
      expectClean(g, at('/cra-readiness'));
    });
  });
}

/**
 * With no key there is nothing to connect to, so the policy must not name a form service either.
 * A `connect-src` that still listed one would be a permission the site has no use for.
 */
test('the Content-Security-Policy of a site with no key names no form service', async ({
  page,
}) => {
  const headers = await (await page.request.get('/_headers')).text();
  const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? '';
  expect(csp).toContain("connect-src 'self';");
  expect(csp).toContain("form-action 'self';");
  expect(csp).not.toContain('web3forms');
});
