import { expect, Locator, Page } from '@playwright/test';
import { Lang, readContent } from './routes';

/** The copy both form specs assert against, so a test can never claim words the site does not use. */
export interface ContactCopy {
  fields: Record<string, string>;
  needs: { value: string; label: string }[];
  submit: string;
  sending: string;
  subject: string;
  success: string;
  error: string;
  errorSummary: string;
  noScript: { text: string; linkLabel: string };
  offline: { text: string; linkLabel: string };
  errors: Record<string, string>;
}

const site = readContent<{ placeholders: Record<string, string> }>('site.json');
export const EMAIL = site.placeholders['EMAIL']!;

export function copyFor(lang: Lang): ContactCopy {
  return readContent<ContactCopy>(
    lang === 'en' ? 'features/contact-form.json' : `${lang}/features/contact-form.json`,
  );
}

export function craCopyFor(lang: Lang): {
  email: Record<string, string>;
  next: string;
  seeResult: string;
} {
  return readContent(lang === 'en' ? 'cra-checker.json' : `${lang}/cra-checker.json`);
}

/**
 * The words a copy string puts on the page: `[EMAIL]` becomes what the founder filled in, and
 * `[label](href)` becomes its label, which is what a visitor reads.
 */
export function resolved(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[([A-Z0-9_]+)\]/g, (token, key: string) => site.placeholders[key] || token);
}

/**
 * The words a locator shows, with the runs of whitespace that inline markup leaves between its
 * pieces collapsed — what a visitor reads, rather than how the renderer spaced it.
 */
export async function expectReads(
  locator: Locator,
  expected: string,
  because?: string,
): Promise<void> {
  await expect
    .poll(async () => (await locator.innerText()).replace(/\s+/g, ' ').trim(), {
      message: because,
    })
    .toBe(expected);
}

/** The message every valid fill types, so a test can check it is still there afterwards. */
export const MESSAGE = 'We ship a connected controller and need CRA evidence.';

export async function fill(
  page: Page,
  values: Partial<Record<string, string>> = {},
): Promise<void> {
  const filled = {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    company: 'Analytical Engines',
    message: MESSAGE,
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
export async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const form = document.querySelector('form.contact__form');
    return !!form && !form.hasAttribute('jsaction');
  });
}

/**
 * The form drops a submission made within `MIN_FILL_MS` of rendering (its time check against
 * bots), so a test that wants the real send path has to wait that out first.
 */
export async function pastFillTime(page: Page): Promise<void> {
  await page.waitForTimeout(3100);
}

export function submit(page: Page): Promise<void> {
  return page.locator('form.contact__form button[type=submit]').click();
}

/** Walks the CRA checker to its result and opens "email me this result". */
export async function toCraEmailForm(page: Page, lang: Lang): Promise<void> {
  const copy = craCopyFor(lang);
  await page.locator('.cra__start').click();
  for (let q = 1; q <= 8; q++) {
    await expect(page.locator('#cra-progress-label')).toContainText(String(q));
    await page.locator('input[type=radio]').first().check();
    await page.getByRole('button', { name: q === 8 ? copy.seeResult : copy.next }).click();
  }
  await page.getByRole('button', { name: copy.email['legend']! }).click();
}

/**
 * The guard every suite that opens a page with a form installs first: all traffic is routed and
 * anything that is not a GET of this origin is refused, so **no test can ever reach the real form
 * service**. A test that wants the send path answers `https://api.web3forms.com/**` itself; a
 * forgotten mock shows up as a refused request and fails its test, instead of e-mailing the
 * founder. One definition, shared by `forms.spec.ts`, `forms-no-key.spec.ts` and the keyboard
 * tests of `a11y-interaction.spec.ts`.
 */
export async function refuseEverything(page: Page, refused: string[]): Promise<void> {
  await page.route('**/*', async (route, request) => {
    const host = new URL(request.url()).hostname;
    if (request.method() === 'GET' && (host === 'localhost' || host === '127.0.0.1')) {
      await route.continue();
      return;
    }
    refused.push(`${request.method()} ${request.url()}`);
    await route.abort('blockedbyclient');
  });
}
