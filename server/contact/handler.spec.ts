import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoReply, notification } from './emails';
import { Env, handleContact } from './handler';
import { allow, IP_LIMIT, memoryStore, RECIPIENT_LIMIT } from './rate-limit';
import { Enquiry, parseSubmission, Submission } from './validate';

const ORIGIN = 'https://avestatech.nl';
const valid = {
  form: 'contact',
  lang: 'en',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  company: 'Analytical Engines',
  need: 'demo',
  message: 'Hello there',
  consent: true,
  botcheck: '',
  elapsedMs: 5000,
};

const send = vi.fn();
beforeEach(() => {
  send.mockReset().mockImplementation(async () => new Response('{}'));
  // No test may reach Resend: every fetch is this mock.
  vi.stubGlobal('fetch', send);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let visitor = 0;
/** A new IP and recipient each time, so the limits of one test do not reach the next. */
function post(body: object = {}, headers: Record<string, string> = {}, env: Env = {}) {
  visitor += 1;
  const request = new Request(`${ORIGIN}/api/contact`, {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      'Content-Type': 'application/json',
      'CF-Connecting-IP': `10.0.0.${visitor}`,
      ...headers,
    },
    body: JSON.stringify({ ...valid, email: `v${visitor}@example.com`, ...body }),
  });
  return handleContact(request, { RESEND_API_KEY: 'test-key', ...env });
}

function parsed(body: object = {}): Submission {
  const result = parseSubmission({ ...valid, ...body });
  if (result.kind !== 'ok') throw new Error(result.kind);
  return result.value;
}

describe('validation', () => {
  it.each([
    ['no name', { name: ' ' }],
    ['a long name', { name: 'a'.repeat(201) }],
    ['a bad email', { email: 'ada@@example' }],
    ['two recipients', { email: 'a@example.com,b@example.com' }],
    ['an unknown need', { need: 'free-money' }],
    ['a long message', { message: 'a'.repeat(5001) }],
    ['no consent', { consent: false }],
    ['a submit within 2 seconds', { elapsedMs: 1999 }],
  ])('refuses %s', (_what, body) => {
    expect(parseSubmission({ ...valid, ...body }).kind).toBe('invalid');
  });

  it('strips markup and header-breaking characters, and keeps plain "<" and line breaks', () => {
    const value = parsed({
      name: 'Ada\r\nBcc: x@example.com <b>L</b>',
      message: 'a < b\n<script>alert(1)</script>',
    }) as Enquiry;
    expect(value.name).toBe('Ada Bcc: x@example.com L');
    expect(value.message).toBe('a < b\nalert(1)');
  });
});

describe('emails', () => {
  it('builds the notification without the internal rows', () => {
    const email = notification(parsed({ lang: 'nl' }));
    expect(email.subject).toBe('New enquiry: Avesta Proof demo – Ada Lovelace');
    expect(email.to).toBe('info@avestatech.nl');
    expect(email.reply_to).toBe('ada@example.com');
    expect(email.html).toContain('>NL<');
    expect(email.text).toContain('Company: Analytical Engines');
    expect(email.html + email.text).not.toMatch(/\b(Form|Lang|Consent)\b/);
  });

  it.each([
    ['en', 'Thanks for contacting Avesta Tech', 'ltr'],
    ['nl', 'Bedankt voor je bericht aan Avesta Tech', 'ltr'],
    ['ar', 'شكرًا لتواصلك مع Avesta Tech', 'rtl'],
  ])('writes the auto-reply in %s', (lang, subject, dir) => {
    const email = autoReply(parsed({ lang }));
    expect(email.from).toBe('Avesta Tech <info@avestatech.nl>');
    expect(email.to).toBe('ada@example.com');
    expect(email.subject).toBe(subject);
    expect(email.html).toContain(`<html lang="${lang}" dir="${dir}">`);
    expect(email.html).toContain('+31 6 12161341');
    expect(email.text).toContain('Hello there');
  });

  it('sends a stranger no name, no links and no more than a short quote', () => {
    const message = `Buy at https://spam.example/x or spam.example ${'z'.repeat(400)}`;
    const { html, text } = autoReply(parsed({ name: 'Cheap Pills', message }));
    expect(html + text).not.toContain('Cheap Pills');
    expect(html + text).not.toContain('spam.example');
    expect(text).not.toContain('z'.repeat(300));
  });
});

describe('the endpoint', () => {
  it('sends the notification and then the auto-reply, with the key in the header only', async () => {
    const response = await post();
    expect(await response.json()).toEqual({ ok: true });
    expect(send).toHaveBeenCalledTimes(2);
    const [url, init] = send.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-key' });
    expect(init.body).not.toContain('test-key');
  });

  it('handles a CRA result', async () => {
    const body = { form: 'cra-result', band: 'early', percent: 40, answers: { '1': 0 } };
    expect((await post(body)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('refuses other origins and other methods', async () => {
    expect((await post({}, { Origin: 'https://evil.example' })).status).toBe(403);
    const get = new Request(`${ORIGIN}/api/contact`);
    expect((await handleContact(get, {})).status).toBe(405);
    expect(send).not.toHaveBeenCalled();
  });

  it('tells a bot it worked and sends nothing', async () => {
    expect((await post({ botcheck: 'x' })).status).toBe(200);
    expect(send).not.toHaveBeenCalled();
  });

  it('answers 429 past the limit', async () => {
    const env = { RATE_LIMIT: memoryStore() };
    const from = { 'CF-Connecting-IP': '192.0.2.1' };
    for (let i = 0; i < IP_LIMIT.max; i++) expect((await post({}, from, env)).status).toBe(200);
    expect((await post({}, from, env)).status).toBe(429);
    expect(send).toHaveBeenCalledTimes(IP_LIMIT.max * 2);
  });

  it('delivers an enquiry past the recipient limit, but sends that address no more mail', async () => {
    const env = { RATE_LIMIT: memoryStore() };
    const body = { email: 'ada@example.com' };
    for (let i = 0; i < RECIPIENT_LIMIT.max; i++) await post(body, {}, env);
    send.mockClear();
    expect((await post(body, {}, env)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0]![1].body).to).toBe('info@avestatech.nl');
  });

  it('refuses a CRA result past the recipient limit', async () => {
    const env = { RATE_LIMIT: memoryStore() };
    const body = {
      form: 'cra-result',
      email: 'ada@example.com',
      percent: 50,
      band: 'b',
      answers: {},
    };
    for (let i = 0; i < RECIPIENT_LIMIT.max; i++) await post(body, {}, env);
    expect((await post(body, {}, env)).status).toBe(429);
  });

  it('opens again in the next window', async () => {
    const store = memoryStore();
    const one = { ...IP_LIMIT, max: 1 };
    expect(await allow(store, one, 'a', 0)).toBe(true);
    expect(await allow(store, one, 'a', 0)).toBe(false);
    expect(await allow(store, one, 'a', one.windowSeconds * 1000)).toBe(true);
  });

  it('answers 502 without leaking why when Resend refuses the notification', async () => {
    send.mockResolvedValue(new Response('domain not verified', { status: 403 }));
    const response = await post();
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain('domain');
  });

  it('still succeeds when only the auto-reply fails', async () => {
    send.mockResolvedValueOnce(new Response('{}')).mockRejectedValueOnce(new Error('timeout'));
    expect((await post()).status).toBe(200);
  });

  it('says it cannot send without a key', async () => {
    expect((await post({}, {}, { RESEND_API_KEY: undefined })).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
  });
});
