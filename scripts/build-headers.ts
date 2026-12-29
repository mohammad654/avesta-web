/**
 * _headers (Netlify / Cloudflare Pages format) and _redirects (brief 6.3, 8.1 step 16).
 * CSP has no 'unsafe-inline' for scripts: the hash of every inline script in the prerendered
 * HTML is listed. JSON-LD and ng-state are data blocks, which CSP does not execute or block.
 * Styles keep 'unsafe-inline' because Angular adds component styles at runtime.
 *
 * Caching (prompt 12A.4). Cloudflare Pages applies every matching block and **joins** repeated
 * header values with a comma instead of letting the last one win, which for `Cache-Control` leaves
 * two `max-age` directives in one header and makes the first (`max-age=0`) the one caches obey.
 * Each narrower block therefore detaches the inherited value first (`! Cache-Control`, with the
 * space, placed above its own value and below the `/*` block — the documented order).
 * `outputHashing: "all"` gives every .js and .css a content hash, so those are immutable
 * for a year; a new build writes new names. The HTML has no hash — it is the file that names the
 * hashed ones — so it is revalidated on every request and a deploy is visible at once. Fonts,
 * images and social cards keep their own names (index.html preloads two fonts by name), so they
 * get a week rather than a year and are not marked immutable.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  CONTENT,
  DIST,
  SiteJson,
  aliases,
  htmlFiles,
  readJson,
  resolveValues,
  routes,
} from './lib/site';

const hashes = new Set<string>();
for (const file of htmlFiles()) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
    const attrs = m[1] ?? '';
    if (/type="application\/(ld\+)?json"/.test(attrs)) continue;
    hashes.add(
      `'sha256-${createHash('sha256')
        .update(m[2] ?? '')
        .digest('base64')}'`,
    );
  }
}

const site = readJson<SiteJson>(join(CONTENT, 'site.json'));
const endpoint = resolveValues(site.settings.formEndpoint);
const key = resolveValues(site.settings.formKey);
/**
 * The site can only post once it has both the endpoint and the access key, so until then the
 * policy grants the form service nothing: a permission with no use is a permission to drop.
 * Phase 13 (security) must keep this origin here — without it every post is blocked silently.
 */
const formOrigin =
  /^https:\/\//.test(endpoint) && !/\[[A-Z0-9_]+\]/.test(key) ? new URL(endpoint).origin : '';

const csp = [
  "default-src 'self'",
  `script-src 'self' ${[...hashes].sort().join(' ')}`.trim(),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self'${formOrigin ? ' ' + formOrigin : ''}`,
  `form-action 'self'${formOrigin ? ' ' + formOrigin : ''}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

/**
 * Permissions-Policy. Every powerful feature this site never uses is turned off for the document
 * and for anything it embeds. The names are only the ones the three test engines recognise:
 * `browsing-topics` was dropped in phase `security` (go-live F43) because Chrome no longer knows
 * the name and logged "Unrecognized feature" on every page, which made the policy inert and the
 * console noisy. `fullscreen` stays allowed for the document itself, nothing else.
 */
const PERMISSIONS_POLICY = [
  'accelerometer=()',
  'autoplay=()',
  'camera=()',
  'display-capture=()',
  'encrypted-media=()',
  'fullscreen=(self)',
  'geolocation=()',
  'gyroscope=()',
  'magnetometer=()',
  'microphone=()',
  'midi=()',
  'payment=()',
  'picture-in-picture=()',
  'screen-wake-lock=()',
  'usb=()',
  'xr-spatial-tracking=()',
].join(', ');

const staging = process.env['STAGING'] === '1';
/**
 * `preload` is deliberately absent from Strict-Transport-Security: submitting the apex to the
 * browsers' preload list commits every present and future subdomain to HTTPS and is hard to undo,
 * so it waits for the owner's explicit agreement (go-live phase `security`, "For Mohammad").
 * max-age and includeSubDomains already satisfy the preload requirements, so adding the one token
 * is all it takes later.
 */
const headers = `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=63072000; includeSubDomains
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: ${PERMISSIONS_POLICY}
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  Cross-Origin-Resource-Policy: same-origin${staging ? '\n  X-Robots-Tag: noindex' : ''}
  Cache-Control: public, max-age=0, must-revalidate

/*.js
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/*.css
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=604800

/og/*
  ! Cache-Control
  Cache-Control: public, max-age=604800

/.well-known/security.txt
  Content-Type: text/plain; charset=utf-8
`;
writeFileSync(join(DIST, '_headers'), headers);

/**
 * `_redirects`, in the three forms Cloudflare Pages documents as supported (go-live phase
 * `release`, checked against the Pages docs and measured on live `*.pages.dev` sites):
 *
 * - **301** for the two short URLs that were never pages (`/websites`, `/ai`, per language), in
 *   both their slash forms. Written `301`, not `301!`: the status field is a number, and Pages
 *   ignores any line that does not match `[source] [destination] [code?]`, so the `!` of Netlify's
 *   forced form would silently drop the rule and leave the alias on the catch-all 404.
 * - **200** for every canonical page URL. Pages serves `about/index.html` at `/about/` and
 *   **308s `/about` to `/about/`** — measured on three unrelated Pages sites, so it is the host's
 *   own normalisation, not a framework's. Our canonical form has no trailing slash (phase `seo`),
 *   so without these rules every canonical, hreflang, `og:url` and sitemap entry would name a URL
 *   that redirects. A proxy rule answers the canonical URL itself: the docs say redirects "are
 *   always followed, regardless of whether or not an asset matches the incoming request", so the
 *   rule is reached before the normalisation. The slash form stays reachable and the canonical tag
 *   on the page names the slash-less one, which is what a canonical tag is for. If a preview
 *   deploy shows the 308 winning anyway, the site still works exactly as it does without these
 *   rules — nothing here can make it worse (see go-live/LAUNCH.md).
 *
 * Two forms are **not** written, because Pages does not honour them:
 * - a domain-level rule (`https://www.…/* …`): the source of a Pages rule is a path, and the docs
 *   mark domain-level redirects unsupported. `www` → apex is a Cloudflare **Redirect Rule** on the
 *   zone, a dashboard step in go-live/LAUNCH.md.
 * - a 404 rewrite (`/nl/* /nl/404.html 404`): the docs mark rewrites to other status codes
 *   unsupported, with that exact line as the example. Pages instead walks up the directory tree
 *   for the nearest `404.html`, so `nl/404.html` (written by `build-404.ts`) already answers a
 *   wrong `/nl/…` URL in Dutch, with a real 404.
 *
 * No language redirect: a Dutch visitor who opens an English URL gets the English page (phase
 * `i18n`). No comments in the file either — Pages allows `#`, but the e2e checks read it line by
 * line and the reasoning belongs here, next to the code that writes it.
 */
const bothSlashForms = (from: string) => [from, `${from}/`];
// Static rules first, aliases before pages: Pages applies the top-most rule for a source.
const short = aliases()
  .flatMap(({ from, to }) => bothSlashForms(from).map((f) => `${f} ${to} 301\n`))
  .join('');
// Every canonical page URL, answered at the URL the page itself calls canonical. The two language
// homes already end in `/`, which is the form Pages serves, so they need no rule.
const canonicalPages = routes()
  .map(({ path }) => path)
  .filter((path) => !path.endsWith('/'))
  .map((path) => `${path} ${path}/index.html 200\n`)
  .join('');
writeFileSync(join(DIST, '_redirects'), `${short}${canonicalPages}`);
console.log(
  `_headers written (${hashes.size} inline script hash(es)); _redirects: ` +
    `${aliases().length * 2} alias 301(s), ` +
    `${canonicalPages.split('\n').length - 1} canonical 200(s); ` +
    `www → apex is a Cloudflare Redirect Rule, the 404 per language is nearest-404.html`,
);
