# Avesta Tech website — the whole thing in 2 minutes

## 1. What it is

Marketing website for Avesta Tech (Mohammad Ali Shikhi, Utrecht, NL). It sells software
quality, test automation and CRA-readiness services, and the "Avesta Proof" product.

|           |                                                                                  |
| --------- | -------------------------------------------------------------------------------- |
| Stack     | Angular 22, standalone + zoneless + signals, **prerendered to static HTML**      |
| Backend   | **None.** No database, no server. Static files on a CDN                          |
| Languages | English at `/`, Dutch at `/nl/` — equal, full sites (25 routes each, 50 pages)   |
| Arabic    | Prepared (logical CSS, `dir` from the language) but **not launched**             |
| Live      | https://avestatech.nl on Cloudflare Pages, project `avesta-web`                  |
| Repo      | `main` is live. The pre-launch pass lives in branch `go-live`, tag `pre-go-live` |

Only two things leave the browser: the contact form post, and nothing else — **there is no
analytics and there are no cookies at all.**

## 2. Map

```mermaid
flowchart TD
  subgraph content["content/ — the single source of truth"]
    site["site.json<br/>brand, legal, placeholders, formKey"]
    rmap["route-map.json<br/>every route, both languages"]
    pages["pages/*.json (EN)<br/>nl/pages/*.json (NL)"]
    data["services · pricing · faq<br/>standards · cra-checker"]
  end

  subgraph app["src/app"]
    core["core/<br/>content · seo · i18n · forms<br/>layout · routing · a11y"]
    feat["features/<br/>content-page · service-detail<br/>contact-form · pricing<br/>cra-checker · sample-report<br/>standards-explorer · pipeline"]
    shared["shared/<br/>sections + ui"]
  end

  subgraph build["build time"]
    ng["ng build → prerender"]
    post["postbuild.ts<br/>sitemap · 404 · headers<br/>og-images · security.txt<br/>link + budget checks"]
  end

  site --> core
  rmap --> core
  pages --> feat
  data --> feat
  core --> ng
  feat --> ng
  shared --> feat
  ng --> post
  post --> dist["dist/avesta-web/browser<br/>50 HTML pages + _headers + _redirects"]
```

`content/site.json` holds the brand and legal values **once**. Pages reference tokens like
`[KVK_NUMBER]`; the content layer substitutes them. **An empty value hides its section**
instead of printing the token — that is how the BTW line is currently hidden.

### To change X, edit Y

| To change                           | Edit                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------- |
| KvK, BTW, email, phone, address     | `content/site.json` → the values block                                     |
| The Web3Forms key                   | `content/site.json` → `WEB3FORMS_KEY`                                      |
| Any page's text (EN)                | `content/pages/<page>.json`                                                |
| Any page's text (NL)                | `content/nl/pages/<page>.json`                                             |
| A service                           | `content/services.json` + `content/nl/services.json`                       |
| Prices                              | `content/pricing.json` + `content/nl/pricing.json`                         |
| FAQ                                 | `content/faq.json` + `content/nl/faq.json`                                 |
| Menu, footer, buttons, form labels  | `content/site.json` (EN) · `content/nl/chrome.json` (NL)                   |
| Routes, slugs, aliases, redirects   | `content/route-map.json` (switch, hreflang, sitemap all read it)           |
| Title / description / keywords      | the page's own JSON + `content/keywords.json`                              |
| Structured data (JSON-LD)           | `src/app/core/seo/json-ld.builders.ts`                                     |
| Security headers / caching          | `scripts/build-headers.ts` → emits `_headers`                              |
| Redirects (`/websites`, `/ai`, www) | `content/route-map.json` → emits `_redirects`                              |
| Colours, fonts, spacing             | `src/styles/` design tokens                                                |
| Turn a service/page off             | set `"enabled": false` — it vanishes from menu, sitemap, links and JSON-LD |

## 3. Hosting and domain

Registrar **Hostinger**. Nameservers **Cloudflare** (`ali` / `piers.ns.cloudflare.com`).
DNS is edited **in Cloudflare only**, never in hPanel.

```mermaid
flowchart LR
  v["Visitor"] --> dns["Cloudflare DNS<br/>avestatech.nl"]
  dns --> pages["Cloudflare Pages<br/>project: avesta-web<br/>avesta-web.pages.dev"]
  pages --> site["50 prerendered pages<br/>_headers · _redirects"]

  mail["Mail to info@avestatech.nl"] --> mx["MX → Cloudflare Email Routing"]
  mx --> worker["Worker: avesta-autoreply"]
  worker --> inbox["nubihartv@gmail.com"]

  form["Contact form"] --> w3f["api.web3forms.com"]
  w3f --> inbox
```

### DNS records

| Record                    | Value                            | What it is for          | Touchable?           |
| ------------------------- | -------------------------------- | ----------------------- | -------------------- |
| `avestatech.nl` CNAME     | `avesta-web.pages.dev` (proxied) | The website             | yes — website record |
| `www` CNAME               | `avesta-web.pages.dev` (proxied) | www → same site         | yes — website record |
| `avestatech.nl` MX ×3     | `route1/2/3.mx.cloudflare.net`   | Receives mail for info@ | **NEVER TOUCH**      |
| `avestatech.nl` TXT       | `v=spf1 …`                       | SPF, anti-spoofing      | **NEVER TOUCH**      |
| `cf2024-1._domainkey` TXT | `v=DKIM1 …`                      | DKIM signing            | **NEVER TOUCH**      |
| `_dmarc` TXT              | `v=DMARC1 …`                     | DMARC policy            | **NEVER TOUCH**      |

Also never touch: the **Email Routing** rule, the Worker **`avesta-autoreply`**, and the
unrelated Pages project **`hajaro`**.

## 4. Contact form

No backend, so the form posts straight to **Web3Forms**, which emails info@avestatech.nl.

|               |                                                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Endpoint      | `https://api.web3forms.com/submit`                                                                                                       |
| Key           | `content/site.json` → `WEB3FORMS_KEY`. **Public by design** (Web3Forms: "the Access Key is not a secret API Key"), so it is committed    |
| Sends         | `access_key`, `name`, `email`, `subject`, `message`, `lang`, `botcheck` honeypot                                                         |
| CSP           | `api.web3forms.com` is in `connect-src` **and** `form-action` — remove it and every send is blocked while the form still reports success |
| **Empty key** | The form does **not** post. It shows a `mailto:info@avestatech.nl` link instead                                                          |
| No JavaScript | Says so plainly and offers the email + WhatsApp link. A message is never silently lost                                                   |
| Tests         | Always mock with `page.route`. A shared `refuseEverything` guard fails any test that reaches the real endpoint                           |

## 5. Open items

| Item                              | Where                                      | Note                                                                                                        |
| --------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| **BTW number**                    | `content/site.json` → `BTW_NUMBER`         | Paste it, rebuild, deploy. The `· BTW …` line reappears in the footer and imprint of all 50 pages by itself |
| LinkedIn / GitHub URLs            | `site.json` → `LINKEDIN_URL`, `GITHUB_URL` | Footer links hidden until filled                                                                            |
| Prices                            | `content/pricing.json` + NL                | Every plan reads "Contact us" while empty                                                                   |
| Legal form, address               | `site.json`                                | Address deliberately not published — page says "address available on request"                               |
| Processors list                   | `content/pages/legal-privacy.json` + NL    | Must name Web3Forms and its DPA                                                                             |
| CV download                       | `site.json` → `CV_PDF`                     | Button disabled until filled                                                                                |
| A11y statement date, legal review | `site.json`                                |                                                                                                             |
| **`[NL_REVIEW]`**                 | every file under `content/nl/`             | All 26 Dutch pages were written in one pass; **no native speaker has read them yet**                        |
| Web3Forms settings                | web3forms.com                              | Restrict the form to avestatech.nl, turn the spam filter on                                                 |
| Live form test                    | https://avestatech.nl/contact              | Send one message, confirm it lands in nubihartv@gmail.com                                                   |
| HSTS `preload`                    | `scripts/build-headers.ts`                 | One word, once Mohammad agrees                                                                              |

Verdict of the pre-launch pass: **GO WITH CONDITIONS**, weighted 86/100. Full detail in
`go-live/REPORT.md` and `go-live/STATE.md` (both gitignored, local only).

## 6. Release in 5 steps

```bash
# 1. edit content or code
# 2. build (runs schema, copy, link, placeholder and budget checks)
npm run build
# 3. test ONLY what changed, e.g.
npx playwright test tests/e2e/content.spec.ts
# 4. merge to main
git checkout main && git merge --no-ff <branch> && git push origin main
# 5. deploy
npx wrangler login            # only if not authenticated
npx wrangler pages deploy dist/avesta-web/browser --project-name=avesta-web
npx wrangler logout           # always, when done
```

Rollback: Cloudflare Pages → `avesta-web` → Deployments → an older deployment → Rollback.

Useful: `npm run preview` (serves `dist/` on :4300 with real headers), `npm run check`
(lint, types, format, knip, unit), `npm run lighthouse`, `npm run check:live`.

## 7. Rules for an AI working here

1. **Read this file first. Do not scan the whole repo.** It is ~1 400 files.
2. Change **only** what was asked. No refactors, no extra features, no new dependencies.
3. **Never re-run a test that already passed.** Re-test only the affected part.
4. Run Lighthouse once at the end, not after every change. Show **only failures** — never
   paste passing output or full logs.
5. Reply in **at most 5 lines**.
6. **Never touch**: the email DNS records (MX, SPF, DKIM, DMARC), Email Routing, the Worker
   `avesta-autoreply`, the `hajaro` Pages project, billing, password or 2FA.
7. Never weaken, delete or raise a test, budget, lint rule or security header to get green.
8. Never invent a fact, price, client, review or number. An unfilled placeholder stays a
   placeholder — hide its section rather than making something up.
9. Never post to the real form endpoint from a test.
10. Dutch you write gets `[NL_REVIEW]` in the content file.
