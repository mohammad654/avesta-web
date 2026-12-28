/** Brief 8.2: the placeholder pattern. */
const PLACEHOLDER_PATTERN = /\[[A-Z0-9_]+\]/;
const PLACEHOLDER_GLOBAL = /\[([A-Z0-9_]+)\]/g;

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

/** An item the founder has switched off (brief 4, 5.2): it is published nowhere. */
function isDisabled(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as { enabled?: boolean }).enabled === false
  );
}

/**
 * Deep-replaces every filled [KEY] in strings; unfilled keys stay visible. Also resolves
 * confirm gates and drops `enabled: false` items from every list. Pure.
 */
export function resolvePlaceholders<T>(value: T, values: ReadonlyMap<string, string>): T {
  return walk(value, values) as T;
}

function walk(value: unknown, values: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') {
    return value
      .replace(PLACEHOLDER_GLOBAL, (token, key: string) => values.get(key) ?? token)
      .replace(/ {2,}/g, ' ')
      .replace(/ ([.,;:])/g, '$1');
  }
  if (Array.isArray(value)) {
    return value.filter((item) => !isDisabled(item)).map((item) => walk(item, values));
  }
  if (value !== null && typeof value === 'object') {
    if (isConfirmGate(value)) {
      return walk(values.has(value.confirm) ? value.yes : value.no, values);
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, values)]));
  }
  return value;
}
