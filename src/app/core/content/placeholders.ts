/** Brief 8.2: the placeholder pattern. */
const PLACEHOLDER_PATTERN = /\[[A-Z0-9_]+\]/;
const PLACEHOLDER_GLOBAL = /\[([A-Z0-9_]+)\]/g;

/**
 * An optional fragment: `{?KEY|text}` is published only while KEY is filled, `{!KEY|text}` only
 * while it is empty. It is how a sentence loses one clause, or a line one segment, instead of
 * showing a raw token — paste the value in `site.json` and the fragment reappears as written.
 */
const FRAGMENT = /\{([?!])([A-Z0-9_]+)\|([^{}]*)\}/g;

export function hasPlaceholder(value: string): boolean {
  return PLACEHOLDER_PATTERN.test(value);
}

/** Value meaning "confirmed, remove the token" (for CONFIRM_* flags). */
const CONFIRMED = '-';

/** The values the founder has filled in (empty strings are still open; "-" removes the token). */
export function filledValues(placeholders: Readonly<Record<string, string>>): Map<string, string> {
  return new Map(
    Object.entries(placeholders)
      .filter(([, value]) => value.trim() !== '')
      .map(([key, value]) => [key, value.trim() === CONFIRMED ? '' : value]),
  );
}

/**
 * Copy that may only be published once a CONFIRM_* key is filled: `yes` while it is, `no` while
 * it is not. Unlike a bare token, the unconfirmed wording carries no detail to withhold.
 */
interface ConfirmGate {
  confirm: string;
  yes: string;
  no: string;
}

function isConfirmGate(value: object): value is ConfirmGate {
  const gate = value as Partial<ConfirmGate>;
  return (
    typeof gate.confirm === 'string' && typeof gate.yes === 'string' && typeof gate.no === 'string'
  );
}

/**
 * An item the founder has switched off (brief 4, 5.2): it is published nowhere. `requires` says
 * the same thing conditionally: the item waits for a placeholder value and is published nowhere
 * until it is filled, so no section, card, button or link can stand there showing a raw token.
 */
function isDisabled(value: unknown, values: ReadonlyMap<string, string>): boolean {
  if (value === null || typeof value !== 'object') return false;
  const item = value as { enabled?: boolean; requires?: string };
  return item.enabled === false || (item.requires !== undefined && !values.has(item.requires));
}

/**
 * Tidies what an omitted fragment leaves behind: a double space, a space before punctuation, a
 * middot with nothing on one side of it, or a line that is now only separators and spaces.
 */
function tidy(text: string): string {
  const out = text
    .replace(/ {2,}/g, ' ')
    .replace(/ ([.,;:])/g, '$1')
    .replace(/·(\s*·)+/g, '·')
    .replace(/^\s*·\s*/, '')
    .replace(/\s*·\s*$/, '');
  return out.trim() === '' ? '' : out;
}

/**
 * Deep-replaces every filled [KEY] in strings, drops the `{?KEY|…}` fragments whose value is
 * still open, and resolves confirm gates; unfilled bare keys stay visible, so forgetting one is
 * loud. Items that are `enabled: false` or still waiting on a `requires` key leave every list,
 * and so does anything a dropped fragment has emptied — no bare bullet, no empty card. Pure.
 */
export function resolvePlaceholders<T>(value: T, values: ReadonlyMap<string, string>): T {
  return walk(value, values) as T;
}

/**
 * A list entry whose copy was all in an omitted fragment, so it resolved to nothing: it leaves
 * the list, rather than render as a bare bullet. An entry written empty stays as it was written.
 */
function isEmptied(before: unknown, after: unknown): boolean {
  return typeof before === 'string' && before !== '' && after === '';
}

function walk(value: unknown, values: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') {
    return tidy(
      value
        .replace(FRAGMENT, (_whole, sign: string, key: string, body: string) =>
          values.has(key) === (sign === '?') ? body : '',
        )
        .replace(PLACEHOLDER_GLOBAL, (token, key: string) => values.get(key) ?? token),
    );
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => !isDisabled(item, values))
      .map((item) => [item, walk(item, values)] as const)
      .filter(([before, after]) => !isEmptied(before, after))
      .map(([, after]) => after);
  }
  if (value !== null && typeof value === 'object') {
    if (isConfirmGate(value)) {
      return walk(values.has(value.confirm) ? value.yes : value.no, values);
    }
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => !isDisabled(v, values))
        .map(([k, v]) => [k, walk(v, values)]),
    );
  }
  return value;
}
