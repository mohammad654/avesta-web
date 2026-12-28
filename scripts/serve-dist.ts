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
function rules(): [RegExp, [string, string][]][] {
  const file = join(DIST, '_headers');
  if (!existsSync(file)) return [];
  const out: [RegExp, [string, string][]][] = [];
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
        .filter(Boolean)
        .map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]),
    ]);
  }
  return out;
}

/**
 * The 301 rules from _redirects, so the alias URLs answer here the way the host answers them.
 * Rules with an absolute `from` (www → apex) belong to the host and cannot be tested on
 * localhost; the `404` rules are handled by `notFoundPage`.
 */
function redirectFor(urlPath: string): string | undefined {
  const file = join(DIST, '_redirects');
  if (!existsSync(file)) return undefined;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const [from, to, code] = line.trim().split(/\s+/);
    if (!from || !to || code !== '301!' || !from.startsWith('/')) continue;
    if (from.endsWith('/*')) {
      const base = from.slice(0, -2);
      if (urlPath.startsWith(`${base}/`))
        return to.replace(':splat', urlPath.slice(base.length + 1));
    } else if (urlPath === from) return to;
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

const port = Number(process.env['PORT'] ?? 4300);
createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const target = redirectFor(url.pathname);
  if (target) {
    res.statusCode = 301;
    res.setHeader('Location', target + url.search);
    res.end();
    return;
  }
  const { file, status } = resolveFile(url.pathname);
  const ext = extname(file);
  let body: Buffer = readFileSync(file);
  res.statusCode = status;
  res.setHeader('Content-Type', TYPES[ext] ?? 'application/octet-stream');
  for (const [re, headers] of rules()) {
    if (re.test(url.pathname))
      for (const [k, v] of headers)
        if (k !== 'Strict-Transport-Security' && !v.includes('upgrade-insecure'))
          res.setHeader(k, v);
    if (re.test(url.pathname))
      for (const [k, v] of headers)
        if (k === 'Content-Security-Policy')
          res.setHeader(k, v.replace('; upgrade-insecure-requests', ''));
  }
  const accept = String(req.headers['accept-encoding'] ?? '');
  if (COMPRESS.has(ext)) {
    if (accept.includes('br')) {
      body = brotliCompressSync(body);
      res.setHeader('Content-Encoding', 'br');
    } else if (accept.includes('gzip')) {
      body = gzipSync(body);
      res.setHeader('Content-Encoding', 'gzip');
    }
    res.setHeader('Vary', 'Accept-Encoding');
  }
  res.setHeader('Content-Length', body.length);
  res.end(req.method === 'HEAD' ? undefined : body);
}).listen(port, () => console.log(`Serving ${DIST} on http://localhost:${port}`));
