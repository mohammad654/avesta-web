import { filledValues, hasPlaceholder, resolvePlaceholders } from './placeholders';

describe('placeholders (brief 7.4)', () => {
  it('detects the brief pattern', () => {
    expect(hasPlaceholder('KvK [KVK_NUMBER]')).toBe(true);
    expect(hasPlaceholder('no [placeholder] here')).toBe(false);
  });

  it('only counts filled values, and "-" confirms by removing the token', () => {
    expect([...filledValues({ A: 'x', B: '', C: '  ' }).keys()]).toEqual(['A']);
    const values = filledValues({ CONFIRM_TITLE: '-' });
    expect(resolvePlaceholders('Founder [CONFIRM_TITLE]', values)).toBe('Founder ');
    expect(resolvePlaceholders('one month [CONFIRM_TITLE].', values)).toBe('one month.');
  });

  it('replaces filled keys deeply and leaves open ones visible', () => {
    const values = new Map([['KVK_NUMBER', '12345678']]);
    const input = {
      a: 'KvK [KVK_NUMBER] · BTW [BTW_NUMBER]',
      list: ['[KVK_NUMBER]', 3, null, true],
    };
    expect(resolvePlaceholders(input, values)).toEqual({
      a: 'KvK 12345678 · BTW [BTW_NUMBER]',
      list: ['12345678', 3, null, true],
    });
    expect(resolvePlaceholders(input, new Map())).toEqual(input);
  });

  it('publishes the confirmed wording of a gate only once its CONFIRM_ key is filled', () => {
    const gate = {
      confirm: 'CONFIRM_EMPLOYER_NAMES',
      yes: 'client work at [EMPLOYER] on calibration software',
      no: 'client work at a semiconductor equipment maker',
    };
    expect(resolvePlaceholders({ body: gate }, new Map())).toEqual({
      body: 'client work at a semiconductor equipment maker',
    });
    expect(
      resolvePlaceholders(
        { body: gate },
        filledValues({ CONFIRM_EMPLOYER_NAMES: '-', EMPLOYER: 'a semiconductor equipment maker' }),
      ),
    ).toEqual({ body: 'client work at a semiconductor equipment maker on calibration software' });
  });

  it('publishes an optional fragment only while its value is filled', () => {
    const line = '© 2026 Avesta Tech · KvK [KVK_NUMBER]{?BTW_NUMBER| · BTW [BTW_NUMBER]} · Utrecht';
    expect(
      resolvePlaceholders(line, filledValues({ KVK_NUMBER: '42249968', BTW_NUMBER: '' })),
    ).toBe('© 2026 Avesta Tech · KvK 42249968 · Utrecht');
    expect(
      resolvePlaceholders(line, filledValues({ KVK_NUMBER: '42249968', BTW_NUMBER: 'NL1234B01' })),
    ).toBe('© 2026 Avesta Tech · KvK 42249968 · BTW NL1234B01 · Utrecht');
  });

  it('publishes a `{!KEY|…}` fragment only while its value is open', () => {
    const heading = '{?BOOKING_URL|Prefer to pick a time?}{!BOOKING_URL|Prefer to email us?}';
    expect(resolvePlaceholders(heading, new Map())).toBe('Prefer to email us?');
    expect(resolvePlaceholders(heading, filledValues({ BOOKING_URL: 'https://cal.example' }))).toBe(
      'Prefer to pick a time?',
    );
  });

  it('leaves no dangling separator, double space or empty line behind', () => {
    const values = filledValues({ AVAILABLE_FROM: 'March', DAYS_PER_WEEK: '', HOURLY_RATE: '' });
    const meta =
      '{?AVAILABLE_FROM|Available from [AVAILABLE_FROM] · }{?DAYS_PER_WEEK|[DAYS_PER_WEEK] days · }' +
      '{?HOURLY_RATE|Rate [HOURLY_RATE]}';
    expect(resolvePlaceholders(meta, values)).toBe('Available from March');
    expect(resolvePlaceholders('{?HOURLY_RATE|Rate [HOURLY_RATE]}', values)).toBe('');
  });

  it('drops a list entry that an omitted fragment has emptied, and keeps one written empty', () => {
    const input = {
      paragraphs: ['{?PROCESSORS_LIST|We use: [PROCESSORS_LIST].}', 'Kept.', ''],
    };
    expect(resolvePlaceholders(input, new Map()).paragraphs).toEqual(['Kept.', '']);
  });

  it('publishes nothing that `requires` an open value, in a list or as a field', () => {
    const input = {
      side: { book: { label: 'Book a call', href: '[BOOKING_URL]', requires: 'BOOKING_URL' } },
      social: [
        { label: 'LinkedIn', href: '[LINKEDIN_URL]', requires: 'LINKEDIN_URL' },
        { label: 'Mastodon', href: 'https://m.example', requires: 'MASTODON_URL' },
      ],
    };
    const hidden = resolvePlaceholders(input, new Map());
    expect(hidden.social).toEqual([]);
    expect('book' in hidden.side).toBe(false);
    const shown = resolvePlaceholders(
      input,
      filledValues({ BOOKING_URL: 'https://cal.example', LINKEDIN_URL: 'https://li.example' }),
    );
    expect(shown.side.book?.href).toBe('https://cal.example');
    expect(shown.social.map((s) => s.href)).toEqual(['https://li.example']);
  });

  it('drops every list item the founder switched off', () => {
    const input = {
      services: [
        { slug: 'quality-scan', name: 'Quality Scan' },
        { slug: 'rtl-radar', name: 'RTL Radar', enabled: false },
        { slug: 'proof', name: 'Avesta Proof', enabled: true },
      ],
    };
    expect(resolvePlaceholders(input, new Map()).services.map((s) => s.slug)).toEqual([
      'quality-scan',
      'proof',
    ]);
  });
});
