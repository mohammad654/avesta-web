export interface Email {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
  headers?: Record<string, string>;
}

const ENDPOINT = 'https://api.resend.com/emails';
/** Two sends must finish inside the 15 s the form waits. */
const TIMEOUT_MS = 6000;

export async function sendEmail(apiKey: string, email: Email): Promise<void> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(email),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Resend answered ${response.status}`);
}
