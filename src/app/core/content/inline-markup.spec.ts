import { foldLead, isolateLatin, parseInline, toPlainText } from './inline-markup';

describe('inline markup', () => {
  it('parses code, links, lang spans and placeholders in order', () => {
    expect(
      parseInline('Run `x` see [policy](/legal/privacy), {lang:ckb|فەرنجی} and [EMAIL].'),
    ).toEqual([
      { type: 'text', text: 'Run ' },
      { type: 'code', text: 'x' },
      { type: 'text', text: ' see ' },
      { type: 'link', text: 'policy', href: '/legal/privacy' },
      { type: 'text', text: ', ' },
      { type: 'lang', text: 'فەرنجی', lang: 'ckb', dir: 'rtl' },
      { type: 'text', text: ' and ' },
      { type: 'ph', text: '[EMAIL]' },
      { type: 'text', text: '.' },
    ]);
  });

  it('marks non-RTL languages as ltr and returns plain text for meta tags', () => {
    expect(parseInline('{lang:nl|hallo}')[0]).toEqual({
      type: 'lang',
      text: 'hallo',
      lang: 'nl',
      dir: 'ltr',
    });
    expect(toPlainText('See `a` and [b](/c).')).toBe('See a and b.');
    expect(parseInline('plain')).toEqual([{ type: 'text', text: 'plain' }]);
  });
});

describe('isolateLatin (right-to-left pages)', () => {
  const latin = (source: string) =>
    isolateLatin(parseInline(source))
      .filter((t) => t.type === 'bdi')
      .map((t) => t.text);

  it('isolates names, phone numbers, prices and addresses', () => {
    expect(latin('اتصل +31 6 1234 5678 أو اكتب إلى info@example.com')).toEqual([
      '+31 6 1234 5678',
      'info@example.com',
    ]);
    expect(latin('خبرة في C/C++ و Avesta Proof بسعر €1,500.')).toEqual([
      'C/C++',
      'Avesta Proof',
      '€1,500',
    ]);
  });

  it('leaves a string with no Arabic in it alone', () => {
    expect(latin('Handover and a walkthrough')).toEqual([]);
  });

  it('leaves a bracket that opened outside the run outside the isolate', () => {
    expect(latin('اللائحة (EU) 2024/2847)')).toEqual(['EU', '2024/2847']);
    expect(latin('شهادة Scrum Master (PSM I) فقط')).toEqual(['Scrum Master (PSM I)']);
  });

  it('keeps every character of the sentence', () => {
    const source = 'نستخدم pytest، و Robot Framework (CI/CD).';
    expect(
      isolateLatin(parseInline(source))
        .map((t) => t.text)
        .join(''),
    ).toBe(source);
  });
});

describe('foldLead', () => {
  it('carries the words before a Latin run on the run itself, so each pair is one view', () => {
    expect(foldLead(isolateLatin(parseInline('خبرة في Java و Python.')))).toEqual([
      { type: 'bdi', text: 'Java', lead: 'خبرة في ' },
      { type: 'bdi', text: 'Python', lead: ' و ' },
      { type: 'text', text: '.' },
    ]);
  });

  it('leaves text that no Latin run follows as it was', () => {
    const tokens = parseInline('نص `x` ثم [رابط](/about)');
    expect(foldLead(tokens)).toEqual(tokens);
  });
});
