import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { DIST, LANGS, htmlFiles, langOf, publishedFiles, publishedRoutes } from './routes';
import { expectClean, watch } from './watch';

/**
 * Phase `security`. The host (Cloudflare Pages) reads `_headers` and `_redirects` from the build
 * output, so those two files are the live configuration and this file is their test. The preview
 * server applies the same rules, which is why the response checks below can run locally.
 *
 * What this guards, and why each line is here rather than only in `_headers`:
 * - the CSP really arrives on a response, really has no `unsafe-inline` or `unsafe-eval` for
 *   scripts, and really still names the form service (strip that origin and every contact-form
 *   post is blocked while the form still reports success);
 * - every inline script in the prerendered HTML is covered by a hash in `script-src`, so the
 *   policy and prerendering keep working together as pages change;
 * - no page logs a CSP violation, in any language;
 * - the site sets no cookie at all, on any page, which is what lets it ship with no cookie banner;
 * - the build ships no source map, no `http://` resource and no unprotected new-tab link.
 */

const ORIGIN = 'https://api.web3forms.com';

/** The `_headers` file the host reads, parsed into the `/*` block's header map. */
function globalHeaders(): Map<string, string> {
  const text = readFileSync(join(DIST, '_headers'), 'utf8');
  const block = text.split(/^\/\*$/m)[1]?.split(/\n\S/)[0] ?? '';
  const map = new Map<string, string>();
  for (const line of block.split('\n')) {
    const match = /^\s{2}([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (match) map.set(match[1]!.toLowerCase(), match[2]!.trim());
  }
  return map;
}

function directives(csp: string): Map<string, string> {
  return new Map(
    csp
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...rest] = part.split(/\s+/);
        return [name!.toLowerCase(), rest.join(' ')] as const;
      }),
  );
}

test.describe('response headers', () => {
  test('the host file and a real response carry the same security headers @main', async ({
    request,
  }) => {
    const response = await request.get('/');
    const served = response.headers();
    const file = globalHeaders();
    for (const name of [
      'content-security-policy',
      'x-content-type-options',
      'referrer-policy',
      'permissions-policy',
      'x-frame-options',
      'cross-origin-opener-policy',
      'cross-origin-embedder-policy',
      'cross-origin-resource-policy',
    ]) {
      // The preview server serves the file as the host does, with one documented exception: over
      // plain http on localhost it drops `upgrade-insecure-requests`, which would otherwise send
      // the browser to https://localhost. HSTS is dropped for the same reason and is checked
      // against the file instead, in the test below.
      const want = (file.get(name) ?? '').replace('; upgrade-insecure-requests', '');
      expect(served[name], `${name} on the response`).toBe(want);
    }
    expect(served['x-content-type-options']).toBe('nosniff');
    expect(served['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(served['x-frame-options']).toBe('DENY');
    expect(served['cross-origin-opener-policy']).toBe('same-origin');
    expect(served['cross-origin-embedder-policy']).toBe('require-corp');
  });

  test('HSTS lasts at least a year and covers subdomains; `preload` waits for the owner', () => {
    const hsts = globalHeaders().get('strict-transport-security') ?? '';
    const maxAge = Number(/max-age=(\d+)/.exec(hsts)?.[1] ?? 0);
    expect(maxAge).toBeGreaterThanOrEqual(31536000);
    expect(hsts).toContain('includeSubDomains');
    expect(hsts, 'preload is an opt-in the owner has to agree to').not.toContain('preload');
  });

  test('Permissions-Policy turns off camera, microphone, location and the like', () => {
    const policy = globalHeaders().get('permissions-policy') ?? '';
    for (const feature of [
      'camera',
      'microphone',
      'geolocation',
      'payment',
      'usb',
      'display-capture',
      'accelerometer',
      'gyroscope',
      'magnetometer',
      'midi',
      'autoplay',
      'xr-spatial-tracking',
    ]) {
      expect(policy, feature).toContain(`${feature}=()`);
    }
    // Chrome logs "Unrecognized feature" for a name it does not know, which makes the whole
    // header noise rather than policy (go-live F43).
    expect(policy).not.toContain('browsing-topics');
    expect(policy).not.toContain('interest-cohort');
  });

  test('security.txt answers RFC 9116: contact, an expiry inside a year, all three languages', async ({
    request,
  }) => {
    const response = await request.get('/.well-known/security.txt');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/plain');
    const body = await response.text();
    expect(body).toMatch(/^Contact: mailto:\S+@\S+\.\S+$/m);
    expect(body).toMatch(/^Preferred-Languages: en, nl, ar$/m);
    const expires = new Date(/^Expires: (.+)$/m.exec(body)?.[1] ?? '');
    const year = 365 * 24 * 3600 * 1000;
    expect(expires.getTime()).toBeGreaterThan(Date.now());
    expect(expires.getTime() - Date.now()).toBeLessThanOrEqual(year);
  });
});

test.describe('what the build ships', () => {
  test('no source map is published, and nothing points at one', () => {
    const maps = publishedFiles().filter((f) => f.endsWith('.map'));
    expect(maps, 'production builds ship no source map').toEqual([]);
    const pointing = publishedFiles()
      .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
      .filter((f) => readFileSync(f, 'utf8').includes('sourceMappingURL'));
    expect(pointing).toEqual([]);
  });

  test('every new-tab link carries rel="noopener noreferrer", and no resource is plain http', () => {
    const unprotected: string[] = [];
    const insecure: string[] = [];
    for (const file of htmlFiles()) {
      const html = readFileSync(file, 'utf8');
      for (const anchorTag of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g))
        if (
          !/rel="[^"]*noopener[^"]*noreferrer|rel="[^"]*noreferrer[^"]*noopener/.test(anchorTag[0])
        )
          unprotected.push(`${file}: ${anchorTag[0]}`);
      // Namespace URIs in inline SVG are identifiers, never fetched; everything a browser does
      // fetch comes from src/href, and none of those may be plain http.
      for (const ref of html.matchAll(/\b(?:src|href)="(http:\/\/[^"]*)"/g))
        insecure.push(`${file}: ${ref[1]}`);
    }
    expect(unprotected, 'target="_blank" without rel="noopener noreferrer"').toEqual([]);
    expect(insecure, 'mixed content').toEqual([]);
  });
});

test.describe('content security policy', () => {
  test('scripts run from this origin and listed hashes only; no unsafe-inline, no unsafe-eval', () => {
    const csp = globalHeaders().get('content-security-policy') ?? '';
    const parts = directives(csp);
    const script = parts.get('script-src') ?? '';
    expect(script).toContain("'self'");
    expect(script).not.toContain('unsafe-inline');
    expect(script).not.toContain('unsafe-eval');
    expect(script, 'no script host but this one').not.toMatch(/https?:\/\//);
    expect(parts.get('default-src')).toBe("'self'");
    expect(parts.get('object-src')).toBe("'none'");
    expect(parts.get('base-uri')).toBe("'self'");
    expect(parts.get('frame-ancestors')).toBe("'none'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  test('the only third party the policy allows is the form service', () => {
    const parts = directives(globalHeaders().get('content-security-policy') ?? '');
    // There is no analytics on this site (go-live phase `security`): no analytics host is named
    // anywhere in the policy, and the privacy and cookie pages say so.
    for (const [name, value] of parts) {
      for (const source of value.split(/\s+/).filter((s) => /^https?:/.test(s))) {
        expect(source, `${name} names only the form service`).toBe(ORIGIN);
      }
    }
    expect(parts.get('connect-src'), 'strip this and every post is blocked silently').toContain(
      ORIGIN,
    );
    expect(parts.get('form-action')).toContain(ORIGIN);
    expect(parts.get('img-src')).toBe("'self' data:");
    expect(parts.get('font-src')).toBe("'self'");
  });

  test('every inline script in the prerendered HTML is covered by a hash', async () => {
    const { createHash } = await import('node:crypto');
    const allowed = new Set(
      (directives(globalHeaders().get('content-security-policy') ?? '').get('script-src') ?? '')
        .split(/\s+/)
        .filter((s) => s.startsWith("'sha256-")),
    );
    const uncovered: string[] = [];
    for (const file of htmlFiles()) {
      const html = readFileSync(file, 'utf8');
      for (const match of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
        // JSON-LD and Angular's ng-state are data blocks: the browser never executes them, so
        // CSP neither hashes nor blocks them.
        if (/type="application\/(ld\+)?json"/.test(match[1] ?? '')) continue;
        const hash = `'sha256-${createHash('sha256')
          .update(match[2] ?? '')
          .digest('base64')}'`;
        if (!allowed.has(hash)) uncovered.push(`${file}: ${hash}`);
      }
    }
    expect(uncovered, 'inline scripts with no hash in script-src').toEqual([]);
  });
});

test.describe('the browser agrees', () => {
  /** Every published route, one pass per language: cookies and CSP are per-document facts. */
  for (const lang of LANGS) {
    test(`no ${lang} page sets a cookie or reports a CSP violation`, async ({ page, context }) => {
      test.slow();
      const violations: string[] = [];
      page.on('console', (message) => {
        if (/Content Security Policy|Refused to (load|execute|connect|apply)/i.test(message.text()))
          violations.push(`${page.url()}: ${message.text()}`);
      });
      const withCookies: string[] = [];
      // The 404 page is not in the sitemap, so an unknown URL per language is added by hand.
      const missing = `${lang === 'en' ? '' : `/${lang}`}/no-such-page`;
      for (const route of [...publishedRoutes().filter((r) => langOf(r) === lang), missing]) {
        await page.goto(route, { waitUntil: 'load' });
        const cookies = await context.cookies();
        if (cookies.length) withCookies.push(`${route}: ${cookies.map((c) => c.name).join(', ')}`);
      }
      expect(withCookies, 'this site needs no cookie banner because it sets no cookie').toEqual([]);
      expect(violations, 'CSP violations in the console').toEqual([]);
    });
  }

  // A page of its own per route: navigating away mid-hydration cancels the chunk the previous
  // document was still fetching, which is the test moving on, not a fault of the page.
  for (const route of ['/contact', '/nl/contact']) {
    test(`the contact page runs clean under the policy: ${route} @main`, async ({
      browser,
      baseURL,
    }) => {
      const page = await browser.newPage({ baseURL });
      const watcher = watch(page);
      await page.goto(route);
      await page
        .getByLabel(/name|naam/i)
        .first()
        .fill('Test');
      expectClean(watcher, route);
      await page.close();
    });
  }
});
