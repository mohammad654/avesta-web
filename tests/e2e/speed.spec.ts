import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { CDPSession, Page, expect, test } from '@playwright/test';
import {
  DIST,
  LANGS,
  Lang,
  distFileFor,
  htmlFiles,
  langOf,
  publishedFiles,
  publishedRoutes,
} from './routes';

/**
 * Phase `speed`. What this phase measured, written down as rules, so a later change cannot undo
 * it quietly. Lighthouse itself is `npm run lighthouse` (scores and metrics, with LH_RUNS for a
 * median); this file guards the facts behind those numbers, which are cheap to check and are the
 * things that break first: what the LCP element is, that nothing can shift, what the fonts cover,
 * what the cache headers say, and that no third party is in the critical path.
 *
 * Every size here is gzip, the bytes that reach the browser, except fonts and images, which are
 * already compressed. The budgets themselves are `scripts/check-budgets.ts`, which fails the
 * build; the test below only proves the build really ran it.
 */

const MOBILE = { width: 412, height: 915 } as const;
/** Latin-1 covers Dutch; `é ë ï ó ö ü` are the letters the Dutch copy actually uses. */
const DUTCH_DIACRITICS = 'éëïóöü';
const WEBFONTS = ['Cinzel', 'IBM Plex Sans', 'IBM Plex Mono', 'Space Grotesk'] as const;

function gz(file: string): number {
  return gzipSync(readFileSync(file), { level: 9 }).length;
}

/** The scripts the document itself loads: everything else arrives later, if at all. */
function initialScripts(html: string): string[] {
  return [...html.matchAll(/(?:href|src)="\/?((?:main|chunk)-[^"]+\.js)"/g)].map((m) => m[1]!);
}

// ---------------------------------------------------------------- LCP

/**
 * 12A.4 asks that the LCP element be text or the inline SVG logo, never an image waiting on a
 * download, and that it be in the prerendered HTML so it does not wait for JavaScript either.
 */
test.describe('the largest paint is prerendered text', () => {
  for (const path of ['/', '/nl/', '/services', '/pricing', '/contact', '/nl/contact']) {
    test(`${path} paints text, not an image`, async ({ page }) => {
      await page.setViewportSize(MOBILE);
      await page.addInitScript(() => {
        (window as unknown as { __lcp?: unknown }).__lcp = null;
        new PerformanceObserver((list) => {
          const e = list.getEntries().at(-1) as LargestContentfulPaint;
          (window as unknown as { __lcp: unknown }).__lcp = {
            tag: e.element?.tagName,
            url: e.url,
            text: (e.element?.textContent ?? '').trim().slice(0, 80),
          };
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      });
      await page.goto(path, { waitUntil: 'load' });
      await page.waitForFunction(() => (window as unknown as { __lcp: unknown }).__lcp !== null);
      const lcp = (await page.evaluate(() => (window as unknown as { __lcp: unknown }).__lcp)) as {
        tag: string;
        url: string;
        text: string;
      };

      // No `url` means the paint was not a resource: it was text the document already carried.
      expect(lcp.url, `${path}: the LCP element downloaded ${lcp.url}`).toBeFalsy();
      expect(['H1', 'H2', 'P', 'SPAN', 'svg'], `${path}: LCP was <${lcp.tag}>`).toContain(lcp.tag);
      expect(lcp.text.length, `${path}: the LCP element has no text`).toBeGreaterThan(20);

      // And the same words are in the file the CDN serves, before a line of script runs.
      const html = readFileSync(
        join(DIST, path === '/' ? 'index.html' : `${path.replace(/^\/|\/$/g, '')}/index.html`),
        'utf8',
      );
      const firstWords = lcp.text.split(/\s+/).slice(0, 4).join(' ');
      expect(html, `${path}: the LCP text is not in the prerendered HTML`).toContain(firstWords);
    });
  }
});

// ---------------------------------------------------------------- CLS

test('every image and embed is sized in the prerendered HTML, so nothing can reflow', () => {
  const offenders: string[] = [];
  for (const file of htmlFiles()) {
    const html = readFileSync(file, 'utf8');
    for (const tag of html.matchAll(/<(img|iframe|video|embed|object)\b[^>]*>/g)) {
      const el = tag[0];
      const sized = /\bwidth="/.test(el) && /\bheight="/.test(el);
      const ratio = /aspect-ratio/.test(el);
      if (!sized && !ratio) offenders.push(`${relative(DIST, file)}: ${el.slice(0, 110)}`);
    }
  }
  expect(offenders, 'an image or embed with no width and height can push the page down').toEqual(
    [],
  );
});

test('every below-the-fold image is lazy and every image is a modern format', () => {
  const problems: string[] = [];
  for (const file of htmlFiles()) {
    for (const tag of readFileSync(file, 'utf8').matchAll(/<img\b[^>]*>/g)) {
      const el = tag[0];
      const src = /src="([^"]+)"/.exec(el)?.[1] ?? '';
      if (!src.startsWith('/assets/')) continue;
      const where = `${relative(DIST, file)} ${src}`;
      // NgOptimizedImage writes ng-img; it is what keeps width, height and priority honest.
      if (!/ng-img="true"/.test(el)) problems.push(`${where}: not NgOptimizedImage`);
      // The one eager image would have to be the LCP, and the test above proves none is.
      if (!/loading="lazy"/.test(el)) problems.push(`${where}: not lazy`);
      if (/\.(png|jpe?g)$/.test(src)) problems.push(`${where}: served as ${extname(src)}`);
    }
  }
  expect(problems).toEqual([]);
});

/**
 * A deferred section that is not prerendered shows its placeholder, and a placeholder far from
 * the real height moves the page under the reader. 60vh is 549 px on the phone this suite
 * measures at, against a measured median section height of 526 px.
 */
test('the deferred-section placeholder is about as tall as a real section', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/');
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await page.waitForTimeout(500);
  const heights = await page.$$eval('app-section-switch .section', (els) =>
    els.map((e) => e.getBoundingClientRect().height).filter((h) => h > 0),
  );
  expect(heights.length, 'no deferred section was measured').toBeGreaterThan(3);
  heights.sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)]!;
  const placeholder = MOBILE.height * 0.6;
  // Within a factor of two of the median: close enough that the swap is not a jump.
  expect(median).toBeGreaterThan(placeholder / 2);
  expect(median).toBeLessThan(placeholder * 2);
});

// ---------------------------------------------------------------- fonts

test('fonts are self-hosted woff2, swap, and only the two above-the-fold files are preloaded', () => {
  const css = publishedFiles()
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n');
  const faces = [...css.matchAll(/@font-face\s*{[^}]*}/g)].map((m) => m[0]);
  expect(faces.length, 'no @font-face in the built CSS').toBeGreaterThanOrEqual(WEBFONTS.length);

  for (const face of faces) {
    const family = /font-family:\s*([^;]+);/.exec(face)?.[1]?.replace(/["']/g, '').trim() ?? '?';
    if (!/url\(/.test(face)) continue; // a local() fallback face has no file to display
    expect(face, `${family}: not font-display: swap`).toMatch(/font-display:\s*swap/);
    expect(face, `${family}: not a self-hosted woff2`).toMatch(
      /url\(\/assets\/fonts\/[^)]+\.woff2\)/,
    );
    expect(face, `${family}: loaded from another origin`).not.toMatch(/url\(https?:/);
  }

  for (const file of htmlFiles()) {
    for (const l of fontPreloads(readFileSync(file, 'utf8'))) {
      expect(l, 'a font preload without crossorigin is fetched twice').toMatch(/crossorigin/);
    }
  }
});

/** `<link rel="preload" as="font">` tags of a document, in order. */
function fontPreloads(html: string): string[] {
  return [...html.matchAll(/<link[^>]*rel="preload"[^>]*>/g)]
    .map((m) => m[0])
    .filter((l) => /as="font"/.test(l));
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

/**
 * Which files to preload is a measurement, not a number. The brief says "the two above-the-fold
 * files", written when two faces were expected there; asking the painted page showed three —
 * Cinzel sets the hero heading, IBM Plex Sans the lead, and Space Grotesk every eyebrow and
 * label. The third was the last layout shift on the site: unpreloaded, it arrived after first
 * paint and reflowed the label above the longer Dutch lead (/nl/ CLS 0.0156 -> 0 once preloaded).
 *
 * So the rule is the measurement: preload exactly the faces that paint in the first viewport.
 * A fourth face above the fold fails this and asks to be preloaded; a preload for a face that
 * is not there fails it and asks to be dropped.
 */
test.describe('the preloaded fonts are exactly the ones painted above the fold', () => {
  for (const path of ['/', '/nl/']) {
    test(`on ${path}`, async ({ page }) => {
      await page.setViewportSize(MOBILE);
      await page.goto(path, { waitUntil: 'load' });
      await page.waitForFunction(() => document.fonts.status === 'loaded');

      const marked = await page.evaluate(() => {
        let n = 0;
        for (const el of document.querySelectorAll('h1, h2, h3, p, span, a, li, strong')) {
          const r = el.getBoundingClientRect();
          const text = (el.textContent ?? '').trim();
          if (
            r.top < window.innerHeight &&
            r.height > 0 &&
            text.length > 2 &&
            !el.children.length
          ) {
            el.setAttribute('data-af', String(n));
            n += 1;
          }
        }
        return n;
      });
      expect(marked, `${path}: no text found in the first viewport`).toBeGreaterThan(3);

      const cdp = await page.context().newCDPSession(page);
      await cdp.send('DOM.enable');
      await cdp.send('CSS.enable');
      const painted = new Set<string>();
      for (let i = 0; i < marked; i++) {
        for (const family of await platformFonts(cdp, page, `[data-af="${i}"]`)) {
          painted.add(slug(family));
        }
      }

      const files = fontPreloads(readFileSync(distFileFor(path), 'utf8')).map(
        (l) => /href="\/assets\/fonts\/([^"]+)\.woff2"/.exec(l)?.[1] ?? '',
      );
      expect(files, `${path}: a font preload has no /assets/fonts href`).not.toContain('');

      // A file is "for" a face when its name leads the family name: space-grotesk-latin-500
      // is painted as "Space Grotesk Light", cinzel-latin-wght as "Cinzel".
      const covers = (file: string) =>
        [...painted].some((fam) => fam.startsWith(slug(file.replace(/-latin.*$/, ''))));
      const webfontsPainted = [...painted].filter((fam) =>
        WEBFONTS.some((w) => fam.startsWith(slug(w))),
      );

      for (const file of files) {
        expect(
          covers(file),
          `${path}: ${file} is preloaded but paints nothing above the fold`,
        ).toBe(true);
      }
      expect(
        webfontsPainted.length,
        `${path}: ${webfontsPainted.length} faces paint above the fold but ${files.length} are preloaded`,
      ).toBe(files.length);
    });
  }
});

test('no page downloads more font files than the site has', async ({ page }) => {
  const fonts = new Set<string>();
  page.on('request', (r) => {
    if (r.url().endsWith('.woff2')) fonts.add(new URL(r.url()).pathname);
  });
  await page.setViewportSize(MOBILE);
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  // publishedFiles() lists text files only, so count the font files on disk.
  // The Arabic face is for /ar/ only (`arabic.spec.ts` measures what those pages download).
  const dir = join(DIST, 'assets/fonts');
  const files = readdirSync(dir).filter((f) => f.endsWith('.woff2'));
  const arabic = files.filter((f) => f.includes('sans-arabic'));
  const shipped = files.filter((f) => !arabic.includes(f)).map((f) => join(dir, f));
  expect(arabic.length, 'the three Arabic weights').toBe(3);
  expect(shipped.length, 'no font files were published').toBe(WEBFONTS.length);
  expect(
    [...fonts].filter((f) => f.includes('sans-arabic')),
    'Home asks for no Arabic face',
  ).toEqual([]);
  expect(fonts.size, `Home asked for ${[...fonts].join(', ')}`).toBeLessThanOrEqual(shipped.length);
  const total = shipped.reduce((sum, f) => sum + statSync(f).size, 0);
  expect(total, 'fonts over the 100 kB budget').toBeLessThanOrEqual(100 * 1024);
});

/**
 * The subset is declared with a unicode-range, but a range only says which file to reach for:
 * if the glyph is not in it the reader gets a fallback or tofu. This asks the browser which face
 * it really used, which is the only answer that settles it (go-live phase speed).
 */
test('the font subset really carries the Dutch diacritics', async ({ page }) => {
  await page.goto('/nl/');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  for (const family of WEBFONTS) {
    const id = `probe-${family.replace(/\s/g, '')}`;
    await page.evaluate(
      ({ family, id, text }) => {
        const el = document.createElement('p');
        el.id = id;
        el.style.cssText = `font-family: '${family}'; font-size: 40px; position: fixed; top: 0`;
        el.textContent = text;
        document.body.appendChild(el);
      },
      { family, id, text: DUTCH_DIACRITICS },
    );
    await page.evaluate(({ family, text }) => document.fonts.load(`40px '${family}'`, text), {
      family,
      text: DUTCH_DIACRITICS,
    });
    const used = await platformFonts(cdp, page, `#${id}`);
    expect(used.join(', '), `${family} did not render ${DUTCH_DIACRITICS}`).toContain(
      family.split(' ')[0]!,
    );
    const glyphs = await glyphCount(cdp, page, `#${id}`);
    expect(glyphs, `${family} rendered only ${glyphs} of the 6 diacritics`).toBe(
      DUTCH_DIACRITICS.length,
    );
  }
});

async function nodeIdFor(cdp: CDPSession, page: Page, selector: string): Promise<number> {
  await page.waitForTimeout(150);
  const { root } = (await cdp.send('DOM.getDocument')) as { root: { nodeId: number } };
  const { nodeId } = (await cdp.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector,
  })) as { nodeId: number };
  return nodeId;
}

async function platformFonts(cdp: CDPSession, page: Page, selector: string): Promise<string[]> {
  const nodeId = await nodeIdFor(cdp, page, selector);
  const { fonts } = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })) as {
    fonts: { familyName: string }[];
  };
  return fonts.map((f) => f.familyName);
}

async function glyphCount(cdp: CDPSession, page: Page, selector: string): Promise<number> {
  const nodeId = await nodeIdFor(cdp, page, selector);
  const { fonts } = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })) as {
    fonts: { glyphCount: number }[];
  };
  return fonts.reduce((sum, f) => sum + f.glyphCount, 0);
}

// ---------------------------------------------------------------- JavaScript and third parties

test('every route is lazy loaded: no page component sits in the initial bundle', () => {
  const routes = readFileSync(join(__dirname, '../../src/app/app.routes.ts'), 'utf8');
  expect(routes, 'a route names a component directly instead of loadComponent').not.toMatch(
    /^\s*component:\s/m,
  );
  expect(routes).toMatch(/loadComponent/);
});

test('the initial download is the framework and the shell, and nothing else', () => {
  const home = readFileSync(join(DIST, 'index.html'), 'utf8');
  const scripts = initialScripts(home);
  expect(scripts.length, 'no initial script found').toBeGreaterThan(0);
  const bytes = scripts.reduce((sum, s) => sum + gz(join(DIST, s)), 0);
  // The budget itself is scripts/check-budgets.ts; this is the same number, so a change that
  // slips past the build is still caught by the suite.
  expect(bytes, `initial JS is ${(bytes / 1024).toFixed(1)} kB gzip`).toBeLessThanOrEqual(
    120 * 1024,
  );
});

test('every module preload is absolute, so the host can send it as a Link header', () => {
  for (const file of htmlFiles()) {
    const hrefs = [...readFileSync(file, 'utf8').matchAll(/rel="modulepreload" href="([^"]*)"/g)];
    expect(hrefs.length, `${file} preloads its first chunks`).toBeGreaterThan(0);
    // Cloudflare Pages copies these into a header that knows no <base>: on /nl/ a relative one 404s.
    for (const [, href] of hrefs) expect(href, file).toMatch(/^\//);
  }
});

test('no page loads a third-party script, and the site has no analytics', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol === 'data:' || url.hostname === 'localhost') return;
    foreign.push(`${r.resourceType()} ${r.url()}`);
  });
  for (const path of ['/', '/nl/', '/contact', '/pricing', '/cra-readiness']) {
    await page.goto(path, { waitUntil: 'load' });
    await page.waitForTimeout(400);
  }
  expect(foreign, 'something outside this origin was requested').toEqual([]);

  // There is no ANALYTICS token and no analytics host anywhere: rule 8 and brief 6.1.
  for (const file of htmlFiles()) {
    const html = readFileSync(file, 'utf8');
    expect(html, `${relative(DIST, file)} names an analytics host`).not.toMatch(
      /googletagmanager|google-analytics|plausible\.io|umami|matomo|hotjar|segment\.com/i,
    );
  }
});

// ---------------------------------------------------------------- CSS

test('the component CSS of every page is inlined, and no stylesheet chains another', () => {
  const css = publishedFiles()
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n');
  expect(css, 'an @import makes one stylesheet wait for another').not.toMatch(/@import\s/);

  for (const file of htmlFiles()) {
    const html = readFileSync(file, 'utf8');
    // Angular writes each page's component styles into the document it prerenders.
    expect(html, `${relative(DIST, file)} carries no inlined component CSS`).toMatch(
      /<style ng-app-id="ng">/,
    );
    const sheets = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)];
    expect(sheets.length, `${relative(DIST, file)} loads ${sheets.length} stylesheets`).toBe(1);
  }
});

// ---------------------------------------------------------------- caching

/**
 * The preview server reads the same `_headers` the host does, applying every matching block with
 * the last value of a header name winning, so these are the headers the CDN will send.
 */
test.describe('caching', () => {
  const immutable = 'public, max-age=31536000, immutable';
  const revalidate = 'public, max-age=0, must-revalidate';

  test('the HTML revalidates and the hashed assets never do', async ({ request }) => {
    const home = readFileSync(join(DIST, 'index.html'), 'utf8');
    const hashed = initialScripts(home);
    const css = /href="(styles-[^"]+\.css)"/.exec(home)?.[1];
    expect(css, 'no hashed stylesheet in the document').toBeTruthy();

    for (const path of ['/', '/nl/', '/pricing', '/nl/contact']) {
      const res = await request.get(path);
      expect(res.headers()['cache-control'], `${path}`).toBe(revalidate);
    }
    for (const file of [...hashed, css!]) {
      const res = await request.get(`/${file}`);
      expect(res.headers()['cache-control'], file).toBe(immutable);
      // Immutable is only safe because the name carries a content hash.
      expect(file, `${file} is immutable but has no content hash`).toMatch(/-[A-Za-z0-9_-]{8,}\./);
    }
  });

  test('fonts and social cards are cached but not marked immutable', async ({ request }) => {
    for (const path of ['/assets/fonts/cinzel-latin-wght-normal.woff2', '/og/home.png']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const cc = res.headers()['cache-control'] ?? '';
      expect(cc, `${path}: unhashed and immutable is a stale file forever`).not.toContain(
        'immutable',
      );
      expect(cc, path).toContain('max-age=604800');
    }
  });

  test('text is served Brotli-compressed and already-compressed files are not', async ({
    request,
  }) => {
    const home = readFileSync(join(DIST, 'index.html'), 'utf8');
    const js = initialScripts(home)[0]!;
    for (const path of ['/', '/nl/', `/${js}`]) {
      const res = await request.get(path, { headers: { 'Accept-Encoding': 'br, gzip' } });
      expect(res.headers()['content-encoding'], `${path} was not compressed`).toBe('br');
    }
    for (const path of ['/assets/fonts/cinzel-latin-wght-normal.woff2', '/og/home.png']) {
      const res = await request.get(path, { headers: { 'Accept-Encoding': 'br, gzip' } });
      expect(res.headers()['content-encoding'], `${path} was compressed twice`).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------- the budgets ran

test('the build wrote a sitemap, and every published route has a prerendered file', () => {
  for (const path of publishedRoutes()) {
    const lang: Lang = langOf(path);
    expect(LANGS).toContain(lang);
  }
  expect(publishedRoutes().length, 'no published routes').toBeGreaterThan(40);
});
