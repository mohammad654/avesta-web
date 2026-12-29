/**
 * _headers (Netlify / Cloudflare Pages format) and _redirects (brief 6.3, 8.1 step 16).
 * CSP has no 'unsafe-inline' for scripts: the hash of every inline script in the prerendered
 * HTML is listed. JSON-LD and ng-state are data blocks, which CSP does not execute or block.
 * Styles keep 'unsafe-inline' because Angular adds component styles at runtime.
 *
 * Caching (prompt 12A.4). The host applies every matching block and the last value of a header
 * name wins, so the `/*` block carries the HTML rule and the blocks below it override that for
 * assets. `outputHashing: "all"` gives every .js and .css a content hash, so those are immutable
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
  LANGS,
  SiteJson,
  aliases,
  domain,
  htmlFiles,
  readJson,
  resolveValues,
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
  Cache-Control: public, max-age=31536000, immutable

/*.css
  Cache-Control: public, max-age=31536000, immutable

/assets/*
  Cache-Control: public, max-age=604800

/og/*
  Cache-Control: public, max-age=604800

/.well-known/security.txt
  Content-Type: text/plain; charset=utf-8
`;
writeFileSync(join(DIST, '_headers'), headers);

// One canonical host: www → apex, permanent (HTTP → HTTPS is enforced by HSTS and the host).
// No language redirect: a Dutch visitor who opens an English URL gets the English page
// (go-live phase i18n). The only language rule is which 404 page a wrong URL gets.
const host = domain();
const canonical = host.includes('[') ? '' : `https://www.${host}/* https://${host}/:splat 301!\n`;
// Short URLs that were never pages (/websites, /ai), from content/route-map.json. They come
// before the catch-all 404 rule, which the host applies first-match-wins.
const short = aliases()
  .map(({ from, to }) => `${from} ${to} 301!\n`)
  .join('');
const notFound = LANGS.filter((l) => l.prefix)
  .map((l) => `${l.prefix}/* ${l.prefix}/404.html 404\n`)
  .join('');
const redirects = `${canonical}${short}${notFound}`;
writeFileSync(join(DIST, '_redirects'), redirects);
console.log(
  `_headers written (${hashes.size} inline script hash(es)); _redirects: ` +
    `${canonical ? 'www → apex' : 'www rule waits for [DOMAIN]'}, ` +
    `${aliases().length} alias 301(s), ${LANGS.filter((l) => l.prefix).length} localized 404 rule(s)`,
);
