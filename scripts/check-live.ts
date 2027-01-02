/**
 * Read-only checks against a deployed site (go-live phase `release`, the nightly job and the
 * checks right after a deploy). Nothing here writes, posts or deploys; every request is a GET or
 * a HEAD on a public URL.
 *
 *   LIVE_BASE=https://avestatech.nl npx tsx scripts/check-live.ts
 *   npm run check:live                      the same, reading LIVE_BASE
 *
 * What it proves, which is what `_headers` and `_redirects` promise but only the host can keep:
 * - every URL in the live sitemap answers 200 with no redirect hop (a canonical that redirects is
 *   a canonical Search Console reports as "page with redirect" and leaves out of the index);
 * - every internal link and image on those pages answers (the live twin of `check-links.ts`);
 * - the security headers arrive, and the long-cache rule on a hashed asset is one value, not two
 *   joined ones (Cloudflare Pages joins repeated header values instead of overriding them);
 * - an unknown URL is a real 404, in the language of the URL;
 * - `www` is sent to the apex with a 301.
 */
import { domain } from './lib/site';

const base = (process.env['LIVE_BASE'] ?? `https://${domain()}`).replace(/\/$/, '');
const failures: string[] = [];
const fail = (what: string) => failures.push(what);

async function head(url: string): Promise<Response> {
  return fetch(url, { method: 'HEAD', redirect: 'manual' });
}

async function sitemapUrls(): Promise<string[]> {
  const response = await fetch(`${base}/sitemap.xml`, { redirect: 'manual' });
  if (!response.ok) {
    fail(`sitemap.xml answered ${response.status}`);
    return [];
  }
  const xml = await response.text();
  // Only the path: a `<loc>` names the canonical host, which is not the host being checked when
  // the target is a preview deployment (and must never send these checks to another origin).
  return [...xml.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => `${base}${m[1]!}`);
}

/** Every internal reference a page points at: links, images and nothing off-origin. */
function references(html: string): string[] {
  const hrefs = [...html.matchAll(/(?:href|src)="(\/[^"]*)"/g)].map((m) => m[1]!);
  return [...new Set(hrefs.map((h) => h.split('#')[0]!).filter(Boolean))];
}

async function checkPages(urls: string[]): Promise<void> {
  const targets = new Set<string>();
  for (const url of urls) {
    const response = await fetch(url, { redirect: 'manual' });
    if (response.status !== 200) {
      fail(`${url} answered ${response.status}${location(response)} — the sitemap names it`);
      continue;
    }
    for (const reference of references(await response.text())) targets.add(reference);
  }
  for (const path of targets) {
    const response = await head(`${base}${path}`);
    if (response.status >= 400) fail(`${path} is linked but answers ${response.status}`);
  }
  console.log(`${urls.length} sitemap URLs, ${targets.size} internal references checked`);
}

const location = (response: Response) => {
  const to = response.headers.get('location');
  return to ? ` → ${to}` : '';
};

async function checkHeaders(): Promise<void> {
  const response = await fetch(base, { redirect: 'manual' });
  const required = [
    'content-security-policy',
    'x-content-type-options',
    'referrer-policy',
    'x-frame-options',
    // HSTS only means something over HTTPS, and the local preview server leaves it off on
    // purpose, so it is required of a real host only.
    ...(base.startsWith('https:') ? ['strict-transport-security'] : []),
  ];
  for (const name of required) {
    if (!response.headers.get(name)) fail(`${name} is missing on ${base}`);
  }
  const html = await response.text();
  const asset = /src="\/?([^"]*\.js)"/.exec(html)?.[1];
  if (!asset) {
    fail('no hashed script on the home page to check caching with');
    return;
  }
  const cache = (await head(`${base}/${asset}`)).headers.get('cache-control') ?? '';
  if ((cache.match(/max-age/g) ?? []).length > 1)
    fail(`${asset} has two cache rules joined into one header: ${cache}`);
  else if (!/max-age=3153\d{4}/.test(cache)) fail(`${asset} is not cached for a year: ${cache}`);
}

async function checkNotFound(): Promise<void> {
  for (const [path, lang] of [
    ['/no-such-page-go-live-check', 'en'],
    ['/nl/no-such-page-go-live-check', 'nl'],
    ['/ar/no-such-page-go-live-check', 'ar'],
  ]) {
    const response = await fetch(`${base}${path}`, { redirect: 'manual' });
    if (response.status !== 404) fail(`${path} answered ${response.status}, not a real 404`);
    else if (!(await response.text()).includes(`<html lang="${lang}"`))
      fail(`${path} returns a 404 page in the wrong language`);
  }
}

async function checkWww(): Promise<void> {
  const { host, protocol } = new URL(base);
  // Only a real host has a `www` twin: against a local preview there is nothing to ask.
  if (host.startsWith('www.') || protocol !== 'https:') return;
  const response = await head(`https://www.${host}/`);
  if (response.status !== 301) fail(`www.${host} answered ${response.status}, not a 301`);
  else if (!response.headers.get('location')?.startsWith(`https://${host}`))
    fail(`www.${host} redirects to ${response.headers.get('location')}, not the apex`);
}

const urls = await sitemapUrls();
await checkPages(urls);
await checkHeaders();
await checkNotFound();
await checkWww();

if (failures.length) {
  console.error(`${base}\n` + failures.map((f) => `  ${f}`).join('\n'));
  process.exit(1);
}
console.log(`${base}: sitemap, links, headers, 404 per language and www → apex all pass`);
