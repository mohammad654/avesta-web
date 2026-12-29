import { expect, Page } from '@playwright/test';

/**
 * The browser watch every e2e test of the go-live run shares: an uncaught exception, a console
 * error or warning, a failed request or a 4xx/5xx asset fails the test.
 *
 * Only three messages are ever allowed through, each by its own name, so any other complaint of
 * the same kind still fails: the Permissions-Policy feature name `browsing-topics` that this
 * Chrome no longer knows (go-live finding F43), WebKit's note about the absent
 * `Cross-Origin-Embedder-Policy` response header (F50) and Firefox's note about a font preload it
 * took from its own cache (F52). Phases `security` and `speed` own those three decisions.
 */
const BROWSING_TOPICS = /Unrecognized feature: ['"]?browsing-topics/;
/**
 * WebKit prints this on every document that does not send `Cross-Origin-Embedder-Policy`. Like
 * `browsing-topics` it is a note about a response header, not about the page, and phase `security`
 * owns the decision (go-live finding F50). Filtered by that header's name only, so any other
 * cross-origin complaint still fails the test.
 */
const COEP_NOTE = /Cross-Origin-Embedder-Policy header is missing/;
/**
 * Firefox says this about a font `<link rel="preload">` on the *second* document of a session,
 * when the font comes from its cache. It is a note about a resource hint, not about the page:
 * on a cold load Firefox requests and loads both preloaded fonts (go-live F52, phase `speed`
 * confirms). Filtered by that wording only, so any other preload complaint still fails.
 */
const CACHED_PRELOAD = /preloaded with link preload was not used/;
/** Chrome's own note that a document came back 404. The 404 flow asks for exactly that. */
export const DOCUMENT_404 = /Failed to load resource:.*404/;

export interface Watcher {
  readonly problems: string[];
}

export function watch(page: Page, alsoAllowed?: RegExp): Watcher {
  const problems: string[] = [];
  const allowed = (text: string) =>
    BROWSING_TOPICS.test(text) ||
    COEP_NOTE.test(text) ||
    CACHED_PRELOAD.test(text) ||
    (alsoAllowed?.test(text) ?? false);
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    if (allowed(message.text())) return;
    problems.push(`${type}: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    // A request the page itself cancelled when we navigated away is not a fault.
    const failure = request.failure()?.errorText ?? '';
    if (/ERR_ABORTED|NS_BINDING_ABORTED|Request was cancelled/i.test(failure)) return;
    problems.push(`requestfailed: ${request.url()} (${failure})`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && response.request().resourceType() !== 'document')
      problems.push(`asset ${response.status()}: ${response.url()}`);
  });
  return { problems };
}

export function expectClean(watcher: Watcher, where: string): void {
  expect(watcher.problems, `console, errors and requests on ${where}`).toEqual([]);
}
