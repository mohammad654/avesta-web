/** Shared helpers for the build scripts: paths, content, routes and rendered pages. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');
export const CONTENT = join(ROOT, 'content');
/**
 * The built site the scripts work on. `DIST_DIR` points them at another copy — the only use is
 * `scripts/build-form-fixture.ts`, which builds a second site with the form access key blanked.
 */
export const DIST = process.env['DIST_DIR']
  ? resolve(process.env['DIST_DIR'])
  : join(ROOT, 'dist/avesta-web/browser');

export interface SiteJson {
  settings: {
    domain: string;
    securityEmail: string;
    formEndpoint: string;
    formKey: string;
    languages?: string[];
  };
  placeholders: Record<string, string>;
}

export interface RouteEntry {
  path: string;
  title: string;
  heading: string;
  sub: string;
  source: string;
  noindex: boolean;
  priority: number;
  /** BCP 47 code of the language this route is published in. */
  lang: string;
}

export function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

/** Applies the founder's filled values from site.json, like the app does. */
export function resolveValues(text: string): string {
  const site = readJson<SiteJson>(join(CONTENT, 'site.json'));
  const filled = (key: string): boolean => !!site.placeholders[key]?.trim();
  return text
    .replace(
      /\{([?!])([A-Z0-9_]+)\|([^{}]*)\}/g,
      (_whole, sign: string, key: string, body: string) =>
        filled(key) === (sign === '?') ? body : '',
    )
    .replace(/\[([A-Z0-9_]+)\]/g, (token, key: string) => {
      const value = site.placeholders[key]?.trim();
      return value === '-' ? '' : value || token;
    });
}

export function domain(): string {
  return resolveValues(readJson<SiteJson>(join(CONTENT, 'site.json')).settings.domain);
}

/** Every language this build publishes, in the order the switch shows them. */
export const LANGS = [
  { code: 'en', prefix: '' },
  { code: 'nl', prefix: '/nl' },
  { code: 'ar', prefix: '/ar' },
] as const;
export type Lang = (typeof LANGS)[number]['code'];

/** One URL per language. */
type Urls = Record<Lang, string>;

/** `content/route-map.json`: the one table that pairs an English URL with its twins. */
interface RouteMapJson {
  pages: Urls[];
  aliases: { from: string; to: string }[];
  patterns: (Urls & { slugs: Partial<Record<Lang, Record<string, string>>> })[];
}

function routeMap(): RouteMapJson {
  return readJson<RouteMapJson>(join(CONTENT, 'route-map.json'));
}

/** Short URLs that are not pages: the host 301s them to the page they mean, per language. */
export function aliases(): { from: string; to: string }[] {
  return LANGS.flatMap(({ code }) =>
    routeMap().aliases.map(({ from, to }) => ({
      from: pathIn(from, code),
      to: pathIn(to, code),
    })),
  );
}

function tidy(path: string): string {
  return path.replace(/\/+$/, '') || '/';
}

/**
 * The same page in another language, straight from `content/route-map.json`, so the sitemap's
 * hreflang links and the app's `<link rel="alternate">` can never disagree.
 */
export function pathIn(path: string, lang: Lang): string {
  const map = routeMap();
  const bare = tidy(path);
  const row = map.pages.find((p) => LANGS.some(({ code }) => tidy(p[code]) === bare));
  if (row) return row[lang];
  for (const pattern of map.patterns) {
    for (const { code: side } of LANGS) {
      const base = tidy(pattern[side]);
      if (!bare.startsWith(`${base}/`)) continue;
      const slug = bare.slice(base.length + 1);
      const en = reverseSlug(pattern.slugs[side] ?? {}, slug) ?? slug;
      return `${tidy(pattern[lang])}/${pattern.slugs[lang]?.[en] ?? en}`;
    }
  }
  const prefix = LANGS.find((l) => l.code === lang)?.prefix ?? '';
  return `${prefix}${bare === '/' ? '' : bare}` || '/';
}

function reverseSlug(slugs: Record<string, string>, slug: string): string | undefined {
  return Object.entries(slugs).find(([, own]) => own === slug)?.[0];
}

/** `content/slots.json`: optional pages that stay unpublished until switched on. */
function slotEnabled(id: string): boolean {
  const slots = readJson<{ pages: Record<string, { enabled: boolean }> }>(
    join(CONTENT, 'slots.json'),
  );
  return slots.pages[id]?.enabled !== false;
}

interface PageJson {
  id: string;
  enabled?: boolean;
  seo: { title: string; path: string; noindex?: boolean; priority?: number };
  sections: { kind: string; heading?: string; sub?: string }[];
}

interface ServicesJson {
  services: {
    slug: string;
    name: string;
    promise: string;
    href?: string;
    enabled?: boolean;
    seo: { title: string; path: string; priority?: number };
  }[];
}

/** Every route from the content files (brief 2.1): pages plus service slugs, in every language. */
export function routes(): RouteEntry[] {
  const all = LANGS.flatMap(({ code }) => {
    const pagesDir = join(ROOT, code === 'en' ? 'content/pages' : `content/${code}/pages`);
    const servicesFile = join(CONTENT, code === 'en' ? 'services.json' : `${code}/services.json`);
    const pages = readdirSync(pagesDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => ({ file: join(pagesDir, f), page: readJson<PageJson>(join(pagesDir, f)) }))
      .filter(({ page }) => page.enabled !== false && slotEnabled(page.id))
      .map(({ file, page }) => {
        const hero = page.sections.find((s) => s.kind === 'hero');
        return {
          path: page.seo.path,
          title: page.seo.title,
          heading: hero?.heading ?? page.seo.title,
          sub: hero?.sub ?? '',
          source: file,
          noindex: page.seo.noindex === true,
          priority: page.seo.priority ?? 0.5,
          lang: code,
        };
      });
    const services = readJson<ServicesJson>(servicesFile)
      .services.filter((s) => !s.href && s.enabled !== false)
      .map((s) => ({
        path: s.seo.path,
        title: s.seo.title,
        heading: s.name,
        sub: s.promise,
        source: servicesFile,
        noindex: false,
        priority: s.seo.priority ?? 0.8,
        lang: code,
      }));
    return [...pages, ...services];
  });
  return all.sort((a, b) => a.path.localeCompare(b.path));
}

/** cra-readiness → "cra-readiness"; "/" → "home"; "/nl/" → "nl" (OG image file names). */
export function slugFor(path: string): string {
  const clean = tidy(path);
  return clean === '/' ? 'home' : clean.slice(1).replace(/\//g, '-');
}

/** Last commit date of a file (ISO date), or today when it is not committed yet. */
export function gitDate(file: string): string {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', relative(ROOT, file)], {
      cwd: ROOT,
    })
      .toString()
      .trim();
    if (out) return out;
  } catch {
    /* not a git checkout */
  }
  return new Date().toISOString().slice(0, 10);
}

/** Rendered site pages (downloads under /assets are not pages). */
export function htmlFiles(dir = DIST): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'assets' ? [] : htmlFiles(full);
    return name.endsWith('.html') && name !== 'index.csr.html' ? [full] : [];
  });
}

/** dist/.../product/index.html → /product */
export function pathOf(file: string): string {
  const rel = relative(DIST, file).replace(/\\/g, '/');
  if (rel === 'index.html') return '/';
  if (rel === '404.html') return '/404.html';
  return '/' + rel.replace(/\/index\.html$/, '');
}

/** Visible text of a rendered page: scripts, styles and tags removed, entities decoded. */
export function visibleText(html: string): string {
  return (
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      // <bdi> wraps Latin runs on Arabic pages, inside a word's own spacing: drop, do not space.
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\/?bdi[^>]*>/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&#x27;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
  );
}

export function jsonLdBlocks(html: string): string[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => m[1] ?? '',
  );
}
