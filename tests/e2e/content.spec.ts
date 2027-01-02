import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  CONTENT,
  DIST,
  LANGS,
  distFileFor,
  htmlFiles,
  jsonLdBlocks,
  pathOf,
  publishedFiles,
  publishedRoutes,
  readContent,
  visibleText,
} from './routes';

/**
 * Content rules of the build prompt (section 8 copy, section 9 calls to action, 13.2 tests), run
 * on the built site. One test per rule, looping over every page or service, so the whole of
 * `dist/` is covered without a test per page.
 */

interface ServiceEntry {
  slug: string;
  name: string;
  href?: string;
  enabled?: boolean;
  whoFor: string[];
  steps: { day: string; text: string }[];
  faqIds: string[];
}

interface ServicesFile {
  labels: Record<string, string>;
  services: ServiceEntry[];
}

const services = readContent<ServicesFile>('services.json');
const site = readContent<{ placeholders: Record<string, string> }>('site.json');
/** The same service list per language: English at `/`, Dutch at `/nl/`. */
const serviceSets = [
  { prefix: '', file: services },
  { prefix: '/nl', file: readContent<ServicesFile>('nl/services.json') },
];

/** The visible text of every rendered page, keyed by route. */
function pages(): Map<string, string> {
  return new Map(
    htmlFiles().map((file) => [pathOf(file), visibleText(readFileSync(file, 'utf8'))]),
  );
}

test('every enabled service page has all nine sections (prompt 4), in both languages', () => {
  const rendered = pages();
  const gaps: string[] = [];
  for (const { prefix, file } of serviceSets) {
    const l = file.labels;
    for (const service of file.services.filter((s) => !s.href && s.enabled !== false)) {
      const path = `${prefix}/services/${service.slug}`;
      const text = rendered.get(path);
      if (!text) {
        gaps.push(`${path}: not rendered`);
        continue;
      }
      const monthly = text.includes(l['deliverablesMonthly']!);
      const sections: [string, boolean][] = [
        ['1 hero', text.includes(service.name)],
        ['2 who it is for', text.includes(l['whoFor']!) && service.whoFor.length >= 3],
        ['3 what you get', monthly || text.includes(l['deliverables']!)],
        ['4 how it runs', text.includes(l['steps']!) && service.steps.length >= 3],
        ['5 what we need from you', text.includes(l['needs']!)],
        ['6 price', text.includes(l['price']!)],
        ['7 related', text.includes(l['related']!)],
        ['8 faq', text.includes(l['faq']!) && service.faqIds.length >= 3],
        ['9 cta band', text.includes(l['ctaBandBody']!)],
      ];
      for (const [name, present] of sections) if (!present) gaps.push(`${path}: no ${name}`);
    }
  }
  expect(gaps, 'missing service sections').toEqual([]);
});

test('the fresh-air closing line appears exactly once per language, on Home', () => {
  const arabic = readContent<{ sections: { kind: string; line?: string }[] }>(
    'ar/pages/home.json',
  ).sections.find((section) => section.kind === 'closingLine')!.line!;
  expect(arabic, 'the Arabic line is written in Arabic').toMatch(/\p{Script=Arabic}/u);
  const lines = [
    "Hi, everyone, it's time to get some fresh air!",
    'Hoi allemaal, tijd voor een frisse neus!',
    arabic,
  ];
  const found = [...pages()].flatMap(([path, text]) =>
    lines.flatMap((line) => Array<string>(text.split(line).length - 1).fill(path)),
  );
  expect(found.sort(), 'pages carrying the closing line').toEqual(['/', '/ar', '/nl']);
});

/**
 * Forbidden words in all three languages, everywhere a reader or a crawler can meet them: the
 * visible text, the title, the meta descriptions and the JSON-LD. The legal pages and FAQ G2,
 * which answers the question "is this a certificate?", are the two exceptions (brief 8.2).
 */
test('no page claims Avesta Proof is certified or compliant', () => {
  const banned =
    /\b(certified|compliant|guaranteed|military-grade|gecertificeerd|gegarandeerd)\b|100% (secure|veilig)|(?<!\p{L})(?:ال)?(?:معتمد|متوافق|مضمون)(?:ة|ون|ين|ات)?(?![\p{L}\p{M}])|آمن 100%/giu;
  const hits: string[] = [];
  for (const file of htmlFiles()) {
    const path = pathOf(file);
    if (/^(\/nl|\/ar)?\/legal\//.test(path)) continue;
    const html = readFileSync(file, 'utf8').replace(
      /<details[^>]*id="faq-G2"[\s\S]*?<\/details>/g,
      '',
    );
    const head = [...html.matchAll(/<meta [^>]*content="([^"]*)"/g)].map((m) => m[1]);
    const text = [visibleText(html), ...head, ...jsonLdBlocks(html)].join(' ');
    for (const word of new Set((text.match(banned) ?? []).map((w) => w.toLowerCase()))) {
      hits.push(`${path}: "${word}"`);
    }
  }
  expect(hits, 'certification claims in the published copy').toEqual([]);
  // The Avesta Proof pages say what the evidence is worth instead.
  expect(pages().get('/product')).toContain('audit-ready evidence');
});

test('a page slot that is switched off is published nowhere', () => {
  const slots = readContent<{ pages: Record<string, { enabled: boolean }> }>('slots.json').pages;
  const off = Object.keys(slots).filter((id) => !slots[id]!.enabled);
  const paths = off.flatMap((id) =>
    LANGS.map((lang) => {
      const file = lang === 'en' ? `pages/${id}.json` : `${lang}/pages/${id}.json`;
      return readContent<{ seo: { path: string } }>(file).seo.path;
    }),
  );
  const published = [...htmlFiles(), join(DIST, 'sitemap.xml'), join(DIST, '_redirects')].map(
    (file) => readFileSync(file, 'utf8'),
  );
  const found = paths.filter(
    (path) =>
      existsSync(distFileFor(path)) ||
      published.some((text) => new RegExp(`${path}(?![\\w/-])`).test(text)),
  );
  expect(found, 'switched-off pages that are built or linked').toEqual([]);
});

test('CONFIRM_EMPLOYER_NAMES=false keeps the employers and the 70% figure out of the build', () => {
  const confirmed = (site.placeholders['CONFIRM_EMPLOYER_NAMES'] ?? '').trim() !== '';
  test.skip(confirmed, 'the founder has confirmed the employer names');
  const secrets = /Capgemini|ASML|70\s?%/g;
  const hits: string[] = [];
  // Every published byte, the JavaScript bundles included: a reader can open those too.
  for (const file of publishedFiles()) {
    const found = new Set(readFileSync(file, 'utf8').match(secrets) ?? []);
    if (found.size) hits.push(`${relative(DIST, file)}: ${[...found].join(', ')}`);
  }
  expect(hits, 'unconfirmed employer names in the build output').toEqual([]);
});

test('nothing the founder switched off is published', () => {
  const disabled = disabledItems();
  // Menus, pages, internal links, JSON-LD and the sitemap: everything a visitor or a crawler
  // reads. The JavaScript bundles still carry the switched-off entry, so hiding an item is not
  // the same as deleting it.
  const texts = [...htmlFiles(), join(DIST, 'sitemap.xml')].map((f) => readFileSync(f, 'utf8'));
  const published = disabled.filter((name) => texts.some((text) => text.includes(name)));
  expect(published, 'names of disabled items found in the output').toEqual([]);
  expect(
    disabled.filter((name) => publishedRoutes().some((path) => path.includes(slugLike(name)))),
    'routes published for disabled items',
  ).toEqual([]);
});

test('no page is empty, lorem ipsum or a TODO', () => {
  const faults: string[] = [];
  for (const [path, text] of pages()) {
    if (text.trim().length < 400) faults.push(`${path}: only ${text.trim().length} characters`);
    const stub = /lorem ipsum|\bTODO\b|\bTBD\b|\bFIXME\b|XXX/i.exec(text);
    if (stub) faults.push(`${path}: "${stub[0]}"`);
  }
  expect(faults, 'empty or unfinished pages').toEqual([]);
});

test('every link and call to action points at a published page', () => {
  const published = new Set([...publishedRoutes(), '/404', '/404.html']);
  const broken: string[] = [];
  for (const file of htmlFiles()) {
    const html = readFileSync(file, 'utf8');
    for (const match of html.matchAll(/href="(\/[^"#]*)"/g)) {
      const target = match[1]!.split('?')[0]!.replace(/\/$/, '') || '/';
      if (published.has(target) || existsSync(join(DIST, target))) continue;
      broken.push(`${pathOf(file)} → ${match[1]}`);
    }
  }
  expect([...new Set(broken)], 'links to pages that are not published').toEqual([]);
});

/**
 * The confirmed details are on every page; the BTW number is the one Dutch detail the founder has
 * not sent yet, so its segment is published if and only if `BTW_NUMBER` holds a value — the day he
 * pastes it in `site.json` this test fails until the footer and the imprint both show it again.
 */
test('the imprint page and the footer carry the Dutch business details', () => {
  const imprint = pages().get('/legal/imprint') ?? '';
  const btw = (site.placeholders['BTW_NUMBER'] ?? '').trim();
  for (const label of ['KvK', 'Utrecht', 'Avesta Tech']) {
    expect(imprint, `imprint without ${label}`).toContain(label);
  }
  const home = readFileSync(join(DIST, 'index.html'), 'utf8');
  const footer = visibleText(home.slice(home.lastIndexOf('<footer')));
  for (const label of ['KvK', 'Utrecht, the Netherlands']) {
    expect(footer, `footer without ${label}`).toContain(label);
  }
  for (const [where, text] of [
    ['imprint', imprint],
    ['footer', footer],
  ] as const) {
    expect(text.includes(`BTW ${btw}`) || text.includes(`BTW: ${btw}`), `BTW in the ${where}`).toBe(
      btw !== '',
    );
  }
});

/**
 * The last gate before a visitor sees one: no `[TOKEN]`, and no unresolved `{?KEY|…}` fragment,
 * may reach the text of any published page in any language. An open value hides its fragment or
 * its whole section instead (`resolvePlaceholders`); a token in the rendered text means a page is
 * asking the visitor to fill in the founder's data.
 */
test('no placeholder reaches the rendered text of any page, in both languages', () => {
  const found: string[] = [];
  for (const [path, text] of pages()) {
    for (const token of new Set(text.match(/\[[A-Z0-9_]+\]|\{[?!][A-Z0-9_]+\|/g) ?? [])) {
      found.push(`${path}: ${token}`);
    }
  }
  expect(found, 'placeholders in the rendered text').toEqual([]);
});

test('the JSON-LD of every page is valid and free of placeholders', () => {
  const faults: string[] = [];
  for (const file of htmlFiles()) {
    for (const block of jsonLdBlocks(readFileSync(file, 'utf8'))) {
      if (/\[[A-Z0-9_]+\]/.test(block)) faults.push(`${pathOf(file)}: placeholder in JSON-LD`);
      try {
        JSON.parse(block);
      } catch {
        faults.push(`${pathOf(file)}: JSON-LD does not parse`);
      }
    }
  }
  expect(faults, 'JSON-LD faults').toEqual([]);
});

/**
 * The business address lives in exactly one place, `content/site.json`, and every page, the
 * footer, the legal pages, the JSON-LD and `/.well-known/security.txt` read it from there. These
 * three tests fail the day a second copy appears, the day a page loses it, or the day the two
 * files that cannot read it (this repo's SECURITY.md) fall out of step with it.
 */
const EMAIL = readContent<{ placeholders: Record<string, string> }>('site.json').placeholders[
  'EMAIL'
]!;
// A real address, not a package coordinate: `requests@2.19.1` in an SBOM is not one, because a
// top-level domain is letters.
const EMAIL_LIKE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g;
/** Addresses a test or an example may use: RFC 2606 reserves these for exactly that. */
const ALLOWED_ELSEWHERE = /@(example\.(com|org|net)|[\w-]+\.(example|invalid|test))$/;

test('the business address is written in one place only', () => {
  const strays: string[] = [];
  const roots = [join(CONTENT, '..', 'src'), CONTENT, join(CONTENT, '..', 'public')];
  for (const root of roots) {
    for (const file of sourceFiles(root)) {
      if (file === join(CONTENT, 'site.json')) continue;
      if (/\.spec\.ts$/.test(file)) continue; // specs assert against it, see the test below
      for (const found of readFileSync(file, 'utf8').match(EMAIL_LIKE) ?? []) {
        if (!ALLOWED_ELSEWHERE.test(found)) strays.push(`${relative(CONTENT, file)}: ${found}`);
      }
    }
  }
  expect(strays, 'an address outside content/site.json').toEqual([]);
});

test('every page and the footer show the address, in both languages', () => {
  const missing = htmlFiles()
    .filter((file) => !readFileSync(file, 'utf8').includes(`mailto:${EMAIL}`))
    .map(pathOf);
  expect(missing, 'pages without a clickable address in the footer').toEqual([]);
  for (const path of ['/contact', '/nl/contact', '/legal/privacy', '/nl/legal/privacy']) {
    const html = readFileSync(join(DIST, `${path.slice(1)}/index.html`), 'utf8');
    expect(visibleText(html), `${path} names the address`).toContain(EMAIL);
  }
});

test('security.txt and SECURITY.md point at the same address', () => {
  const txt = readFileSync(join(DIST, '.well-known/security.txt'), 'utf8');
  expect(txt).toContain(`Contact: mailto:${EMAIL}`);
  const md = readFileSync(join(CONTENT, '..', 'SECURITY.md'), 'utf8');
  expect(md.match(EMAIL_LIKE) ?? [], 'SECURITY.md names that address and no other').toEqual([
    EMAIL,
  ]);
});

/** Every source file a stray address could hide in. */
function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(dir, entry.name))
      : /\.(ts|html|json|scss|md|txt|webmanifest)$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );
}

/** Every `name` in content that sits on an item with `enabled: false`. */
function disabledItems(): string[] {
  const names: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    const item = value as Record<string, unknown>;
    if (item['enabled'] === false) {
      for (const key of ['name', 'label', 'title', 'heading']) {
        if (typeof item[key] === 'string') names.push(item[key]);
      }
    }
    for (const nested of Object.values(item)) walk(nested);
  };
  for (const file of contentFiles(CONTENT)) walk(JSON.parse(readFileSync(file, 'utf8')));
  return [...new Set(names)];
}

function contentFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? contentFiles(join(dir, entry.name))
      : entry.name.endsWith('.json')
        ? [join(dir, entry.name)]
        : [],
  );
}

function slugLike(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
