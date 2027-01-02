import { inject } from '@angular/core';
import { pages, patterns } from '../../../../content/route-map.json';
import { APP_LOCALE, LANGUAGES, Locale, languageFor } from './locale';

/** One URL per language. */
type Urls = Readonly<Record<Locale, string>>;

/** A family of URLs; `slugs` maps an English slug to its translation, per language. */
type Pattern = Urls & {
  readonly slugs: Readonly<Partial<Record<Locale, Readonly<Record<string, string>>>>>;
};

// Named imports, so the note at the top of the file stays out of the bundle.
const PAGES: readonly Urls[] = pages;
const PATTERNS: readonly Pattern[] = patterns;

/** Strips a language prefix: `/nl/pricing` → `/pricing`, `/nl/` → `/`. Pure. */
function withoutPrefix(path: string): string {
  for (const lang of LANGUAGES) {
    if (!lang.prefix) continue;
    if (path === lang.prefix || path === `${lang.prefix}/`) return '/';
    if (path.startsWith(`${lang.prefix}/`)) return path.slice(lang.prefix.length);
  }
  return path;
}

/** Normalises a path the way the table spells it: no trailing slash except on `/`. */
function tidy(path: string): string {
  const clean = path.replace(/\/+$/, '');
  return clean || '/';
}

/** The English path of a page, whatever language its URL is in. Pure. */
export function canonicalPath(path: string): string {
  const bare = tidy(path);
  const row = PAGES.find((p) => LANGUAGES.some(({ code }) => tidy(p[code]) === bare));
  if (row) return row.en;
  for (const { code } of LANGUAGES) {
    const pattern = PATTERNS.find((p) => bare.startsWith(tidy(p[code]) + '/'));
    if (!pattern) continue;
    const slug = bare.slice(tidy(pattern[code]).length + 1);
    const back = Object.entries(pattern.slugs[code] ?? {}).find(([, own]) => own === slug)?.[0];
    return `${tidy(pattern.en)}/${back ?? slug}`;
  }
  // Not a published page (a typo a visitor typed): drop the prefix and keep the rest.
  return withoutPrefix(bare);
}

/**
 * The same page in another language: `('/pricing', 'nl')` → `/nl/pricing`. Reads the one
 * mapping table in `content/route-map.json`, so the language switch, the hreflang links and
 * the sitemap can never disagree. Pure.
 */
export function pathIn(path: string, locale: Locale): string {
  const en = canonicalPath(path);
  const row = PAGES.find((p) => p.en === en);
  if (row) return row[locale];
  const pattern = PATTERNS.find((p) => en.startsWith(tidy(p.en) + '/'));
  if (pattern) {
    const slug = en.slice(tidy(pattern.en).length + 1);
    return `${tidy(pattern[locale])}/${pattern.slugs[locale]?.[slug] ?? slug}`;
  }
  // Unknown path (a typo a visitor typed): keep it, only move the language prefix.
  return `${languageFor(locale).prefix}${en}` || '/';
}

/**
 * The twin of the URL the visitor is on, anchor kept, for the language switch.
 * `('/nl/pricing?billing=year#plans', 'en')` → `/pricing?billing=year#plans`. Pure.
 */
export function twinUrl(url: string, locale: Locale): string {
  const [beforeHash = '', fragment] = url.split('#', 2);
  const [path = '/', query] = beforeHash.split('?', 2);
  const twin = pathIn(path, locale);
  return `${twin}${query ? `?${query}` : ''}${fragment ? `#${fragment}` : ''}`;
}

/**
 * A link in the language of the page being rendered. Components that build a link in code
 * (the logo, a service card, the "book a call" button) write the English path and pass it
 * through this, so a Dutch page never links to an English one. Idempotent: a path that is
 * already Dutch comes back unchanged.
 */
export function injectLocalUrl(): (url: string) => string {
  const locale = inject(APP_LOCALE);
  return (url) => twinUrl(url, locale);
}

/** Every language's URL for this page, for the hreflang links. Pure. */
export function alternates(path: string): { language: (typeof LANGUAGES)[number]; path: string }[] {
  return LANGUAGES.map((language) => ({ language, path: pathIn(path, language.code) }));
}
