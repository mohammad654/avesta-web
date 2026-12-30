import { alternates, canonicalPath, pathIn, twinUrl } from './route-map';
import { LANGUAGES, localeFromPath } from './locale';

describe('language table and URL map (go-live phase i18n)', () => {
  it('reads the locale from the URL and nothing else', () => {
    expect(localeFromPath('/')).toBe('en');
    expect(localeFromPath('/pricing')).toBe('en');
    expect(localeFromPath('/nl')).toBe('nl');
    expect(localeFromPath('/nl/')).toBe('nl');
    expect(localeFromPath('/nl/services/quality-scan')).toBe('nl');
    // No Arabic route is published yet: /ar/… is an English URL that does not exist.
    expect(localeFromPath('/ar/')).toBe('en');
  });

  it('keeps Arabic prepared but not launched', () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(['en', 'nl']);
    expect(LANGUAGES.every((l) => l.dir === 'ltr' || l.dir === 'rtl')).toBe(true);
  });

  it('maps a page to its twin in both directions', () => {
    expect(pathIn('/pricing', 'nl')).toBe('/nl/pricing');
    expect(pathIn('/nl/pricing', 'en')).toBe('/pricing');
    expect(pathIn('/', 'nl')).toBe('/nl/');
    expect(pathIn('/nl/', 'en')).toBe('/');
    expect(pathIn('/legal/imprint', 'nl')).toBe('/nl/legal/imprint');
  });

  it('maps a service page through the pattern, not the page list', () => {
    expect(pathIn('/services/quality-scan', 'nl')).toBe('/nl/services/quality-scan');
    expect(pathIn('/nl/services/quality-scan', 'en')).toBe('/services/quality-scan');
  });

  it('is idempotent, so a path that is already translated survives', () => {
    expect(pathIn('/nl/pricing', 'nl')).toBe('/nl/pricing');
    expect(pathIn('/pricing', 'en')).toBe('/pricing');
  });

  it('keeps the query and the anchor when the visitor switches language', () => {
    expect(twinUrl('/nl/pricing?billing=year#plans', 'en')).toBe('/pricing?billing=year#plans');
    expect(twinUrl('/contact?topic=demo', 'nl')).toBe('/nl/contact?topic=demo');
  });

  it('sends an unknown URL to the same unknown URL in the other language', () => {
    expect(canonicalPath('/nl/nope')).toBe('/nope');
    expect(pathIn('/nl/nope', 'en')).toBe('/nope');
    expect(pathIn('/nope', 'nl')).toBe('/nl/nope');
  });

  it('offers one alternate per language for the hreflang links', () => {
    expect(alternates('/trust')).toEqual([
      { language: LANGUAGES[0], path: '/trust' },
      { language: LANGUAGES[1], path: '/nl/trust' },
    ]);
  });
});
