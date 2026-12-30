import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../i18n/locale';
import { PAGE_IDS, type DataKey } from './content-keys';
import { loaderFor } from './content-loaders';

/**
 * Every content key must resolve to a file that exists and parses, in every language the site
 * publishes. `Record<DataKey, true>` makes the list exhaustive: a new data key fails to compile
 * here until it is added.
 */
const DATA_KEYS = Object.keys({
  services: true,
  pricing: true,
  faq: true,
  cra: true,
  standards: true,
  sampleReport: true,
  sampleReportSummary: true,
  'copy:standards': true,
  'copy:sampleReport': true,
  'copy:pipeline': true,
  'copy:contactForm': true,
  snippets: true,
} satisfies Record<DataKey, true>) as DataKey[];

describe('content loaders', () => {
  for (const language of LANGUAGES) {
    it(`loads every page of ${language.code}`, async () => {
      const empty: string[] = [];
      for (const page of PAGE_IDS) {
        const loaded = await loaderFor(`page:${page}`, language.code)();
        if (!loaded.default || Object.keys(loaded.default).length === 0) empty.push(page);
      }
      expect(empty, `empty page files in ${language.code}`).toEqual([]);
    });

    it(`loads every data file of ${language.code}`, async () => {
      const empty: string[] = [];
      for (const key of DATA_KEYS) {
        const loaded = await loaderFor(key, language.code)();
        if (!loaded.default || Object.keys(loaded.default).length === 0) empty.push(key);
      }
      expect(empty, `empty data files in ${language.code}`).toEqual([]);
    });
  }

  it('falls back to the shared file when a language does not translate a data key', async () => {
    const shared = await loaderFor('standards', 'nl')();
    const english = await loaderFor('standards', 'en')();
    expect(shared.default).toEqual(english.default);
  });

  it('serves a translated data file when the language has one', async () => {
    const dutch = await loaderFor('faq', 'nl')();
    const english = await loaderFor('faq', 'en')();
    expect(dutch.default).not.toEqual(english.default);
  });
});
