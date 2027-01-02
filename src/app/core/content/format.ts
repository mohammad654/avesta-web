import { DEFAULT_LOCALE, Locale, languageFor } from '../i18n/locale';
import { Price } from './content.models';

const NUMBER = new Map<Locale, Intl.NumberFormat>();

function numberFormat(locale: Locale): Intl.NumberFormat {
  let format = NUMBER.get(locale);
  if (!format) {
    format = new Intl.NumberFormat(languageFor(locale).intl, { maximumFractionDigits: 2 });
    NUMBER.set(locale, format);
  }
  return format;
}

/**
 * Brief 1.6: "EUR 1,500" in tables, "€1,500" in body copy. Null when not yet priced.
 * Dutch groups with a dot and puts a space after the symbol ("€ 1.500"), as Dutch readers
 * expect; the locale decides, so no page mixes the two. Pure.
 */
export function formatAmount(
  amount: number | null,
  style: 'table' | 'body' = 'body',
  locale: Locale = DEFAULT_LOCALE,
): string | null {
  if (amount === null || !Number.isFinite(amount)) return null;
  const n = numberFormat(locale).format(amount);
  const text = style === 'table' ? `EUR ${n}` : locale === 'en' ? `€${n}` : `€ ${n}`;
  // These prices are put into sentences; in right-to-left text the isolate marks keep the
  // symbol on the side it belongs.
  return languageFor(locale).dir === 'rtl' ? `\u2066${text}\u2069` : text;
}

export function formatPrice(
  price: Price,
  style: 'table' | 'body' = 'body',
  locale: Locale = DEFAULT_LOCALE,
): string | null {
  if (price.display) return price.display;
  return formatAmount(price.amount, style, locale);
}

const DATE = new Map<Locale, Intl.DateTimeFormat>();

/** A date in the page's language: "28 December 2026" / "28 december 2026". Pure. */
export function formatDate(iso: string, locale: Locale = DEFAULT_LOCALE): string {
  let format = DATE.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(languageFor(locale).intl, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    DATE.set(locale, format);
  }
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : format.format(parsed);
}

/** Replaces {name} tokens in a template string. Pure. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (token, key: string) =>
    key in values ? String(values[key]) : token,
  );
}
