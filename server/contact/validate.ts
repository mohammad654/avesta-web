import contactForm from '../../content/features/contact-form.json';

export type Lang = 'en' | 'nl' | 'ar';

const MAX = { name: 200, email: 254, company: 200, message: 5000 } as const;
const MIN_FILL_MS = 2000;

const MAX_ANSWERS = 20;
const MAX_TOKEN = 40;
const EMAIL = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9-]+)+$/;
const TAG = /<\/?[a-z!][^>]*>/gi;

export interface Enquiry {
  form: 'contact';
  lang: Lang;
  name: string;
  email: string;
  company: string;
  need: string;
  message: string;
}

interface CraResult {
  form: 'cra-result';
  lang: Lang;
  email: string;
  band: string;
  percent: number;
  answers: [string, string][];
}

export type Submission = Enquiry | CraResult;

export type Parsed =
  | { kind: 'ok'; value: Submission }
  /** A filled honeypot: answer as if it worked, send nothing. */
  | { kind: 'bot' }
  | { kind: 'invalid'; error: string };

type Body = Record<string, unknown>;

class Invalid extends Error {}

/** Markup and control characters out; line breaks stay only where `multiline` allows them. */
function clean(value: unknown, multiline: boolean): string {
  if (typeof value !== 'string') return '';
  const text = value.replace(TAG, '').replace(/\r\n?/g, '\n');
  const controls = multiline ? /[^\P{Cc}\n\t]/gu : /\p{Cc}+/gu;
  return text.replace(controls, multiline ? '' : ' ').trim();
}

function field(body: Body, key: keyof typeof MAX, required: boolean): string {
  const text = clean(body[key], key === 'message');
  if (required && !text) throw new Invalid(`Please fill in ${key}.`);
  if (text.length > MAX[key]) throw new Invalid(`The ${key} is too long.`);
  return text;
}

function emailOf(body: Body): string {
  const email = field(body, 'email', true);
  if (!EMAIL.test(email)) throw new Invalid('Please enter a valid email address.');
  return email;
}

function needOf(body: Body): string {
  const need = contactForm.needs.find((option) => option.value === body['need']);
  if (!need) throw new Invalid('Please choose what you need.');
  return need.label;
}

function token(value: unknown): string {
  const text = clean(String(value ?? ''), false);
  if (text.length > MAX_TOKEN) throw new Invalid('The result could not be read.');
  return text;
}

function craResult(body: Body, lang: Lang): CraResult {
  const percent = body['percent'];
  if (typeof percent !== 'number' || !Number.isInteger(percent) || percent < 0 || percent > 100) {
    throw new Invalid('The result could not be read.');
  }
  const entries = Object.entries((body['answers'] ?? {}) as Body);
  if (entries.length > MAX_ANSWERS) throw new Invalid('The result could not be read.');
  return {
    form: 'cra-result',
    lang,
    email: emailOf(body),
    band: token(body['band']),
    percent,
    answers: entries.map(([question, answer]) => [token(question), token(answer)]),
  };
}

function enquiry(body: Body, lang: Lang): Enquiry {
  return {
    form: 'contact',
    lang,
    name: field(body, 'name', true),
    email: emailOf(body),
    company: field(body, 'company', false),
    need: needOf(body),
    message: field(body, 'message', true),
  };
}

/** Turns an untrusted JSON body into a submission, or says why not. */
export function parseSubmission(input: unknown): Parsed {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { kind: 'invalid', error: 'The request could not be read.' };
  }
  const body = input as Body;
  if (body['botcheck']) return { kind: 'bot' };
  const elapsed = body['elapsedMs'];
  if (typeof elapsed !== 'number' || !(elapsed >= MIN_FILL_MS)) {
    return { kind: 'invalid', error: 'That was very fast. Please try again.' };
  }
  if (body['consent'] !== true) {
    return { kind: 'invalid', error: 'Please accept the privacy note.' };
  }
  const lang: Lang = body['lang'] === 'nl' || body['lang'] === 'ar' ? body['lang'] : 'en';
  try {
    const build = body['form'] === 'cra-result' ? craResult : enquiry;
    return { kind: 'ok', value: build(body, lang) };
  } catch (error) {
    if (error instanceof Invalid) return { kind: 'invalid', error: error.message };
    throw error;
  }
}
