import { autoReply, notification } from './emails';
import { allow, IP_LIMIT, memoryStore, RateStore, RECIPIENT_LIMIT } from './rate-limit';
import { sendEmail } from './resend';
import { parseSubmission, Submission } from './validate';

export interface Env {
  /** Secret, set in Cloudflare Pages. Never in code. */
  RESEND_API_KEY?: string;
  /** KV namespace binding for the rate limit. */
  RATE_LIMIT?: RateStore;
}

const MAX_BODY_CHARS = 32_000;
const fallbackStore = memoryStore();

function reply(status: number, error?: string): Response {
  return new Response(JSON.stringify(error ? { ok: false, error } : { ok: true }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return null;
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

type Verdict = 'send' | 'no-auto-reply' | 'refuse';

/**
 * The limit per recipient only keeps strangers from being flooded with auto-replies, so a real
 * enquiry past it still reaches the inbox. A CRA result is nothing but that mail: it is refused.
 */
async function limitsFor(request: Request, env: Env, submission: Submission): Promise<Verdict> {
  const store = env.RATE_LIMIT ?? fallbackStore;
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const now = Date.now();
  if (!(await allow(store, IP_LIMIT, ip, now))) return 'refuse';
  if (await allow(store, RECIPIENT_LIMIT, submission.email, now)) return 'send';
  return submission.form === 'contact' ? 'no-auto-reply' : 'refuse';
}

/** The enquiry must arrive; a failed auto-reply is logged but does not ask the visitor to resend. */
async function deliver(
  apiKey: string,
  submission: Submission,
  withReply: boolean,
): Promise<Response> {
  try {
    await sendEmail(apiKey, notification(submission));
  } catch (error) {
    console.error('Notification not sent', error);
    return reply(502, 'Your message could not be sent. Please try again or email us.');
  }
  if (!withReply) return reply(200);
  try {
    await sendEmail(apiKey, autoReply(submission));
  } catch (error) {
    console.error('Auto-reply not sent', error);
  }
  return reply(200);
}

export async function handleContact(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return reply(405, 'Method not allowed.');
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return reply(403, 'Origin not allowed.');
  }
  const parsed = parseSubmission(await readJson(request));
  if (parsed.kind === 'bot') return reply(200);
  if (parsed.kind === 'invalid') return reply(400, parsed.error);
  if (!env.RESEND_API_KEY) {
    console.error('RESEND_API_KEY is not set');
    return reply(503, 'The form cannot send right now. Please email us.');
  }
  const verdict = await limitsFor(request, env, parsed.value);
  if (verdict === 'refuse') return reply(429, 'Too many messages. Please try again later.');
  return deliver(env.RESEND_API_KEY, parsed.value, verdict === 'send');
}
