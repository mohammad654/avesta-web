import { InjectionToken, inject } from '@angular/core';
import { PlatformLocation } from '@angular/common';

/**
 * The languages the site publishes: English at `/`, Dutch at `/nl/`, Arabic at `/ar/`. This table
 * is the language list (it is not in `site.json`): routes, prerendering, the language switch,
 * hreflang, the sitemap and the 404 pages all follow it. `dir` is what turns a page right to left;
 * the styles use logical properties only, so nothing else has to know.
 */
/** The language codes the site publishes. Keep in step with `LANGUAGES`. */
export type Locale = 'en' | 'nl' | 'ar';

export interface Language {
  /** BCP 47 code, also the `<html lang>` value. */
  readonly code: Locale;
  /** URL prefix, without a trailing slash. Empty for the default language. */
  readonly prefix: string;
  /** The language's name in its own language (brief: never "Dutch" on a Dutch page). */
  readonly label: string;
  /** Short visible code in the switch. */
  readonly short: string;
  readonly dir: 'ltr' | 'rtl';
  /** Locale for `Intl` number and date formatting. */
  readonly intl: string;
  /** Open Graph locale. */
  readonly ogLocale: string;
}

export const LANGUAGES: readonly Language[] = [
  {
    code: 'en',
    prefix: '',
    label: 'English',
    short: 'EN',
    dir: 'ltr',
    intl: 'en-GB',
    ogLocale: 'en_GB',
  },
  {
    code: 'nl',
    prefix: '/nl',
    label: 'Nederlands',
    short: 'NL',
    dir: 'ltr',
    intl: 'nl-NL',
    ogLocale: 'nl_NL',
  },
  {
    code: 'ar',
    prefix: '/ar',
    label: 'العربية',
    short: 'AR',
    dir: 'rtl',
    // Latin digits and the Gregorian calendar, as on cards and invoices.
    intl: 'ar-u-nu-latn-ca-gregory',
    ogLocale: 'ar_AR',
  },
];

export const DEFAULT_LOCALE: Locale = 'en';

export function languageFor(locale: string): Language {
  return LANGUAGES.find((l) => l.code === locale) ?? LANGUAGES[0]!;
}

/** The locale a URL path belongs to: `/nl/pricing` → `nl`, everything else → `en`. Pure. */
export function localeFromPath(pathname: string): Locale {
  const first = pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  const hit = LANGUAGES.find((l) => l.prefix && l.prefix === `/${first}`);
  return (hit?.code as Locale) ?? DEFAULT_LOCALE;
}

/**
 * The locale of the page being rendered, taken from its URL. One value per app instance: the
 * site is prerendered route by route, so every prerendered page knows its language before the
 * first component renders — the `<html lang>` and the chrome land in the static HTML.
 */
export const APP_LOCALE = new InjectionToken<Locale>('APP_LOCALE', {
  providedIn: 'root',
  factory: () => localeFromPath(inject(PlatformLocation).pathname),
});

/** The `Language` row of the page being rendered. */
export const APP_LANGUAGE = new InjectionToken<Language>('APP_LANGUAGE', {
  providedIn: 'root',
  factory: () => languageFor(inject(APP_LOCALE)),
});
