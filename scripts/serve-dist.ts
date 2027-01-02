/**
 * Local static server that behaves like the CDN: clean URLs, the _redirects 301 rules, 404.html
 * with status 404, the _headers rules, and Brotli/gzip. Used for e2e tests and Lighthouse.
 * PORT (default 4300).
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { DIST, LANGS } from './lib/site';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.md': 'text/markdown; charset=utf-8',
  '.sarif': 'application/json',
  '.pub': 'text/plain; charset=utf-8',
};
const COMPRESS = new Set([
  '.html',
  '.js',
  '.css',
  '.json',
  '.svg',
  '.xml',
  '.txt',
  '.webmanifest',
  '.md',
  '.sarif',
]);

/** Parses _headers into [pattern, headers] rules (re-read per request, so rebuilds apply). */
function rules(): [RegExp, [string, string | null][]][] {
  const file = join(DIST, '_headers');
  if (!existsSync(file)) return [];
  const out: [RegExp, [string, string | null][]][] = [];
  for (const block of readFileSync(file, 'utf8').split(/\n(?=\/)/)) {
    const [pattern, ...lines] = block.trim().split('\n');
    if (!pattern) continue;
    const re = new RegExp(
      '^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$',
    );
    out.push([
      re,
      lines
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
        // `! Header-Name` detaches the value earlier blocks added; it carries no value of its own.
        .map((l) =>
          l.startsWith('! ')
            ? [l.slice(2).trim(), null]
            : [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()],
        ),
    ]);
  }
  return out;
}

/**
 * The headers Cloudflare Pages would send for this path. Every matching block applies in file
 * order, and a header name that two blocks both set is **joined** with a comma, not overridden —
 * which is why the narrower blocks detach `Cache-Control` first. Emulating the join rather than an
 * override is what lets a missing detach fail here instead of on the live site.
 */
function headersFor(urlPath: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [re, headers] of rules()) {
    if (!re.test(urlPath)) continue;
    for (const [name, value] of headers) {
      if (value === null) out.delete(name);
      else out.set(name, out.has(name) ? `${out.get(name)}, ${value}` : value);
    }
  }
  return out;
}

/**
 * The _redirects rules, so a URL answers here the way Cloudflare Pages answers it: `301` sends the
 * alias URLs on, `200` serves another file's bytes at this URL (the canonical page rules). The
 * host applies the top-most rule for a source, so the first match wins here too. `www` → apex is a
 * Cloudflare Redirect Rule on the zone, not a Pages rule, so there is nothing to emulate for it;
 * the 404 per language is `notFoundPage` below, which is Pages' nearest-`404.html` walk.
 */
function ruleFor(urlPath: string): { to: string; code: number } | undefined {
  const file = join(DIST, '_redirects');
  if (!existsSync(file)) return undefined;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const [from, to, code] = line.trim().split(/\s+/);
    if (!from || !to || !from.startsWith('/')) continue;
    if (code !== '301' && code !== '200') continue;
    if (from.endsWith('/*')) {
      const base = from.slice(0, -2);
      if (urlPath.startsWith(`${base}/`))
        return { to: to.replace(':splat', urlPath.slice(base.length + 1)), code: Number(code) };
    } else if (urlPath === from) return { to, code: Number(code) };
  }
  return undefined;
}

/** The 404 page of the language the URL belongs to, as `_redirects` tells the CDN to serve. */
function notFoundPage(urlPath: string): string {
  const lang = LANGS.find((l) => l.prefix && urlPath.startsWith(`${l.prefix}/`));
  const localized = lang ? join(DIST, `${lang.prefix.slice(1)}/404.html`) : '';
  return localized && existsSync(localized) ? localized : join(DIST, '404.html');
}

function resolveFile(urlPath: string): { file: string; status: number } {
  const clean = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  const candidates = [
    join(DIST, clean),
    join(DIST, clean, 'index.html'),
    join(DIST, `${clean}.html`),
  ];
  const hit = candidates.find((c) => c.startsWith(DIST) && existsSync(c) && statSync(c).isFile());
  return hit ? { file: hit, status: 200 } : { file: notFoundPage(urlPath), status: 404 };
}

/** Brotli at full quality is slow, and a test run asks for the same files thousands of times. */
const compressed = new Map<string, Buffer>();

function compress(file: string, encoding: 'br' | 'gzip', body: Buffer): Buffer {
  const key = `${encoding}:${file}:${statSync(file).mtimeMs}`;
  const cached = compressed.get(key);
  if (cached) return cached;
  const out = encoding === 'br' ? brotliCompressSync(body) : gzipSync(body);
  compressed.set(key, out);
  return out;
}

const port = Number(process.env['PORT'] ?? 4300);
createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const rule = ruleFor(url.pathname);
  if (rule?.code === 301) {
    res.statusCode = 301;
    res.setHeader('Location', rule.to + url.search);
    res.end();
    return;
  }
  // Cloudflare Pages' own normalisation, measured on live Pages sites: a URL with no trailing
  // slash that resolves to a directory's index.html is 308'd to the slash form. It is emulated
  // here so a canonical URL that no `_redirects` rule answers fails locally instead of on the
  // live site. `_redirects` is consulted first, which is what the Pages docs promise.
  if (!rule && !url.pathname.endsWith('/')) {
    const index = join(DIST, normalize(decodeURIComponent(url.pathname)), 'index.html');
    if (index.startsWith(DIST) && existsSync(index)) {
      res.statusCode = 308;
      res.setHeader('Location', `${url.pathname}/${url.search}`);
      res.end();
      return;
    }
  }
  const { file, status } = resolveFile(rule?.code === 200 ? rule.to : url.pathname);
  const ext = extname(file);
  let body: Buffer = readFileSync(file);
  res.statusCode = status;
  res.setHeader('Content-Type', TYPES[ext] ?? 'application/octet-stream');
  for (const [name, value] of headersFor(url.pathname)) {
    // Two headers cannot hold on plain localhost: HSTS, and the CSP directive that would rewrite
    // every http:// request. Everything else is sent exactly as the host would send it.
    if (name === 'Strict-Transport-Security') continue;
    res.setHeader(name, value.replace('; upgrade-insecure-requests', ''));
  }
  const accept = String(req.headers['accept-encoding'] ?? '');
  if (COMPRESS.has(ext)) {
    const encoding = accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : null;
    if (encoding) {
      body = compress(file, encoding, body);
      res.setHeader('Content-Encoding', encoding);
    }
    res.setHeader('Vary', 'Accept-Encoding');
  }
  res.setHeader('Content-Length', body.length);
  res.end(req.method === 'HEAD' ? undefined : body);
}).listen(port, () => console.log(`Serving ${DIST} on http://localhost:${port}`));
