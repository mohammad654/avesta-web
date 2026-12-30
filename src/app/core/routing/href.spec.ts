import { parseHref, whatsappHref } from './href';

describe('whatsappHref', () => {
  it('keeps only the digits of an international number', () => {
    expect(whatsappHref('+31 6 1234-5678')).toBe('https://wa.me/31612345678');
    expect(whatsappHref('+31 (0)6 12345678')).toBe('https://wa.me/31612345678');
  });
  it('pre-fills an encoded message and ignores a blank one', () => {
    expect(whatsappHref('+31612345678', 'Hi there, a question?')).toBe(
      'https://wa.me/31612345678?text=Hi%20there%2C%20a%20question%3F',
    );
    expect(whatsappHref('+31612345678', '   ')).toBe('https://wa.me/31612345678');
  });
  it('gives no link for a placeholder or a number too short to dial', () => {
    expect(whatsappHref('[PHONE]')).toBeUndefined();
    expect(whatsappHref('')).toBeUndefined();
    expect(whatsappHref('+31 6')).toBeUndefined();
  });
});

describe('parseHref', () => {
  it('classifies internal routes with query and fragment', () => {
    expect(parseHref('/contact?topic=demo#form')).toEqual({
      kind: 'internal',
      path: '/contact',
      queryParams: { topic: 'demo' },
      fragment: 'form',
    });
    expect(parseHref('/product')).toEqual({ kind: 'internal', path: '/product', queryParams: {} });
  });
  it('classifies external links, downloads and placeholders', () => {
    expect(parseHref('mailto:a@b.c')).toEqual({
      kind: 'external',
      href: 'mailto:a@b.c',
      download: false,
    });
    expect(parseHref('/assets/sample-report/report.json')).toEqual({
      kind: 'external',
      href: '/assets/sample-report/report.json',
      download: true,
    });
    expect(parseHref('/.well-known/security.txt').kind).toBe('external');
    expect(parseHref('[CV_PDF]')).toEqual({ kind: 'placeholder', token: '[CV_PDF]' });
  });
});
