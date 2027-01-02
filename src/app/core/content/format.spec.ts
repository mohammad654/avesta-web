import { fill, formatAmount, formatDate, formatPrice } from './format';

describe('format (brief 1.6)', () => {
  it('writes "EUR 1,500" in tables and "€1,500" in body copy', () => {
    expect(formatAmount(1500, 'table')).toBe('EUR 1,500');
    expect(formatAmount(1500)).toBe('€1,500');
    expect(formatAmount(null)).toBeNull();
    expect(formatAmount(Number.NaN)).toBeNull();
  });

  it('formats prices, preferring an explicit display', () => {
    expect(formatPrice({ amount: 750, unit: 'month' }, 'table')).toBe('EUR 750');
    expect(formatPrice({ amount: null, unit: 'fixed', display: 'From €900' })).toBe('From €900');
    expect(formatPrice({ amount: null, unit: 'fixed' })).toBeNull();
  });

  it('writes Dutch numbers in Dutch style and English numbers in English style', () => {
    expect(formatAmount(2500, 'body', 'nl')).toBe('€ 2.500');
    expect(formatAmount(2500, 'body', 'en')).toBe('€2,500');
    expect(formatAmount(2500, 'table', 'nl')).toBe('EUR 2.500');
    expect(formatPrice({ amount: 1500, unit: 'month' }, 'body', 'nl')).toBe('€ 1.500');
  });

  it('writes Arabic prices and dates with Latin digits, isolated from right-to-left text', () => {
    expect(formatAmount(2500, 'body', 'ar')).toMatch(/^\u2066€ 2[,.]500\u2069$/);
    const date = formatDate('2026-12-28', 'ar');
    expect(date).toContain('28');
    expect(date).toContain('2026');
    expect(date).toContain('ديسمبر');
  });

  it('writes a date in the language of the page', () => {
    expect(formatDate('2026-12-28', 'en')).toBe('28 December 2026');
    expect(formatDate('2026-12-28', 'nl')).toBe('28 december 2026');
    expect(formatDate('not a date', 'nl')).toBe('not a date');
  });

  it('fills {tokens} and leaves unknown ones', () => {
    expect(fill('Showing {shown} of {total} {x}', { shown: 4, total: 10 })).toBe(
      'Showing 4 of 10 {x}',
    );
  });
});
