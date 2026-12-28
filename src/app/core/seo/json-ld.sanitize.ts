import { hasPlaceholder } from '../content/placeholders';

/**
 * Removes every property, array entry or object whose value is (or became) a placeholder, so an
 * unfilled `[BTW_NUMBER]` or `[LINKEDIN_URL]` is left out of the markup rather than published as
 * a guess (brief 5.3). An `@id` counts as content: a node that is only an `@id` is a reference
 * to another node, not an empty one.
 */
export function sanitizeJsonLd(value: unknown): unknown {
  if (typeof value === 'string') return hasPlaceholder(value) ? undefined : value;
  if (Array.isArray(value)) {
    const items = value.map(sanitizeJsonLd).filter((v) => v !== undefined);
    return items.length ? items : undefined;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .map(([k, v]) => [k, sanitizeJsonLd(v)] as const)
      .filter(([, v]) => v !== undefined);
    const meaningful = entries.filter(([k]) => k !== '@type' && k !== '@context');
    return meaningful.length ? Object.fromEntries(entries) : undefined;
  }
  return value;
}
