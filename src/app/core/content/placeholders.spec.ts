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
