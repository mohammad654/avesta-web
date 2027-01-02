/** The two calls of a Cloudflare KV namespace that the limit needs. */
export interface RateStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
}

export interface Limit {
  scope: 'ip' | 'to';
  max: number;
  windowSeconds: number;
}

/** Posts from one address, and mails to one recipient (the auto-reply must not flood a stranger). */
export const IP_LIMIT: Limit = { scope: 'ip', max: 5, windowSeconds: 600 };
export const RECIPIENT_LIMIT: Limit = { scope: 'to', max: 3, windowSeconds: 3600 };

const KV_MIN_TTL = 60;
const MEMORY_MAX_KEYS = 1000;

/** Fallback without a KV binding: per Worker instance only, so weaker, but never nothing. */
export function memoryStore(): RateStore {
  const values = new Map<string, string>();
  return {
    get: async (key) => values.get(key) ?? null,
    put: async (key, value) => {
      if (values.size >= MEMORY_MAX_KEYS) values.clear();
      values.set(key, value);
    },
  };
}

/** No address is stored in the clear. */
async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Fixed-window counter. Counts this attempt and says whether it is still within the limit. */
export async function allow(
  store: RateStore,
  limit: Limit,
  subject: string,
  now: number,
): Promise<boolean> {
  const window = Math.floor(now / 1000 / limit.windowSeconds);
  const key = `${limit.scope}:${window}:${await digest(subject.toLowerCase())}`;
  try {
    const count = Number(await store.get(key)) || 0;
    if (count >= limit.max) return false;
    const expirationTtl = Math.max(KV_MIN_TTL, limit.windowSeconds);
    await store.put(key, String(count + 1), { expirationTtl });
  } catch (error) {
    // A KV outage or used-up quota must not take the contact form down with it.
    console.error('Rate limit store failed', error);
  }
  return true;
}
