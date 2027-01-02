# Contact form e-mail: your steps

Both site forms post to `/api/contact`. It sends you the enquiry and sends the visitor a
thank-you in their language. Nothing works until steps 1–4 are done, so **do them before
deploying**: a deploy without the key makes the form show "could not send".

## 1. Resend account and domain

1. Create a free account at https://resend.com (100 e-mails a day, 3,000 a month; one enquiry
   uses two).
2. **Domains → Add domain →** `avestatech.nl`.
3. In Cloudflare DNS add exactly the records Resend shows, all **DNS only**:

   | Type | Name                | Value                                                      |
   | ---- | ------------------- | ---------------------------------------------------------- |
   | MX   | `send`              | the host Resend shows (priority 10)                        |
   | TXT  | `send`              | the SPF Resend shows (`v=spf1 include:amazonses.com ~all`) |
   | TXT  | `resend._domainkey` | the DKIM key Resend shows                                  |

4. **Do not change the existing root records.** Resend's SPF sits on the `send` subdomain, so
   your root SPF needs no merge and no new include. The MX records on the root stay for Email
   Routing.
5. DMARC: a `_dmarc` record already exists. Keep it; never add a second one.
6. Press **Verify** in Resend. If Resend shows different records from the table, theirs win.

## 2. API key

**API Keys → Create**, permission **Sending access**, domain `avestatech.nl`. Copy it once.

## 3. Secret in Cloudflare

Workers & Pages → `avesta-web` → **Settings → Variables and Secrets** → add `RESEND_API_KEY`,
type **Secret**, for **Production** and **Preview**. Never put it in a file in the repo.

## 4. Rate limit store

Done: the namespace `avesta-contact-rate` exists and `wrangler.toml` binds it as `RATE_LIMIT`. That
file now owns the bindings, so change them there, not in the dashboard. Secrets stay in the dashboard.

Why KV and not Turnstile: no third-party script, no cookie or widget, no CSP change. It allows
5 posts per IP in 10 minutes and 3 auto-replies to one recipient per hour (a later enquiry still reaches you), and stores only hashes.
KV is eventually consistent, so a fast burst can slip a few past; if spam gets through anyway,
add Turnstile. Without the binding the limit is kept in memory only, which is much weaker.

## 5. Deploy

Only after you write "push it". Deploy **from the repo root**, otherwise `functions/` is left out:

```bash
npm run build
npx wrangler pages deploy dist/avesta-web/browser --project-name=avesta-web
```

A secret or binding added or changed later needs a new deploy.

## 6. Test once, live

Send one message from https://avestatech.nl/contact with an address that is not info@.

- The enquiry arrives (info@ forwards to your Gmail) and Reply goes to the visitor.
- The auto-reply arrives, **not in spam**, and **only once**.
- You get no extra thank-you from the `avesta-autoreply` Worker for the enquiry itself.

Keep that Worker as it is; it answers people who e-mail info@ directly. If the enquiry does set it
off, tell me: both e-mails carry `Auto-Submitted: auto-generated`, which the Worker can skip.

Afterwards, delete the Web3Forms form or key in your Web3Forms account: the old key is public in
the git history.

## Worth knowing

- The auto-reply goes to whatever address was typed, so it quotes only 300 characters of the
  message, with links removed, and never the name.
- The Dutch and Arabic auto-reply text (`server/contact/copy.ts`) and the updated "Processors"
  paragraph of the privacy pages need a reader before you rely on them. Resend is a US company:
  accept its DPA and check the "International transfers" paragraph.
- Local try-out, no real mail: `npm run build && npx wrangler pages dev dist/avesta-web/browser`
  without a key answers "could not send". `npm run test:server` mocks Resend.
