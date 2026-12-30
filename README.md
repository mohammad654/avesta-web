# Avesta Tech website

Company website for Avesta Tech: front end only, Angular 22 (standalone, zoneless, signals,
OnPush), every route prerendered to static HTML. English at `/`, Dutch at `/nl/`. Built to the
_Avesta Tech website build brief v1.0_.

- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Editing text, prices and pages: [CONTENT.md](CONTENT.md)
- When a check fails, or a deploy has to be rolled back: [FIXING.md](FIXING.md)
- What the founder still has to fill in or confirm: [docs/OWNER-REVIEW.md](docs/OWNER-REVIEW.md)

## Run it

```bash
npm ci          # Node 24 or newer; the version is pinned in package.json
npm run dev     # dev server on http://localhost:4200, live reload
                # unfilled placeholders get a dashed outline so they cannot be missed
```

The dev server is for writing code. Anything about URLs, headers, 404s, caching or speed must be
judged on the built site, because that is what the host serves:

```bash
npm run build     # prerender, then sitemap, robots, security.txt, OG images, _headers,
                  # _redirects, and the budget, copy-rule, link and placeholder checks
npm run preview   # serve dist/ the way Cloudflare Pages serves it, on http://localhost:4300
```

## Commands

| Command                    | Does                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `npm run dev`              | Dev server with live reload                                                             |
| `npm run build`            | Production build and every build-time check (see above)                                 |
| `npm run preview`          | Serve `dist/` like the host: clean URLs, real 404, `_headers`, `_redirects`, Brotli     |
| `npm run check`            | Content schema, ESLint (0 warnings), types, Prettier, knip (unused code), unit tests    |
| `npm test`                 | Unit tests once (`npm run test:coverage` adds coverage)                                 |
| `npm run e2e`              | Playwright and axe against the **built** site, in Chrome, WebKit and Firefox            |
| `npm run e2e:forms`        | A second build with no form key, to drive the branch where the form cannot send         |
| `npm run lighthouse`       | Lighthouse (mobile) on every route in the sitemap; writes `lighthouse/summary.json`     |
| `npm run check:live`       | Read-only checks against a deployed site (`LIVE_BASE=…`): links, headers, 404, www      |
| `npm run placeholders`     | List the placeholders that are still open                                               |
| `npm run sync:proof`       | Copy `standards.json`, the sample report and the CI snippets from the Avesta Proof repo |
| `npm run new:service -- …` | New service, case or post content file (`new:case`, `new:post`)                         |
| `npm run format`           | Prettier over the repo                                                                  |

Environment switches on `npm run build`:

| Variable                   | Effect                                                    |
| -------------------------- | --------------------------------------------------------- |
| `STRICT_PLACEHOLDERS=true` | Fails the build while any placeholder is still open       |
| `STAGING=1`                | Builds the site `noindex` (robots.txt and `X-Robots-Tag`) |

Single tests:

```bash
npx ng test --watch=false --include=app/features/cra-checker/domain
npx playwright test --project=chrome tests/e2e/seo.spec.ts -g "canonical"
```

E2E reads its route list from `dist/avesta-web/browser/sitemap.xml`. A stale build gives stale
results: build first.

## Test before a release

`npm run check` → `npm run build` → `npm run e2e` → `npm run e2e:forms` → `npm run lighthouse`.
That is the same order the pull request workflow uses (`.github/workflows/ci.yml`), so a green run
locally is a green run there. The nightly workflow repeats the links, headers, Lighthouse and
`npm audit` checks against the live site once it has a `SITE_URL`.

## Deploy and roll back

The host is **Cloudflare Pages**, serving `dist/avesta-web/browser` as a static site. `_headers`
(CSP with script hashes, HSTS, caching) and `_redirects` are written by the build and read by the
host from that folder; never hand-edit the copies in `dist/`, edit `scripts/build-headers.ts`.

Two host behaviours the build works with, both checked against Cloudflare's documentation:

- a `_redirects` status is a plain number (`301`, not Netlify's `301!`), the source is a path, and
  a rewrite to another status (`404`) is not supported. `www` → apex is a Redirect Rule on the
  Cloudflare zone, not a line in this file.
- `_headers` **joins** a header two blocks both set instead of letting the later one win, so each
  narrower caching block detaches the inherited value first (`! Cache-Control`).

Rolling back: in the Cloudflare Pages project, **Deployments → the last good deployment →
Rollback**. It is instant, needs no build, and is the first thing to do when something is wrong on
the live site — diagnose afterwards. [FIXING.md](FIXING.md) has the longer version, including what
a rollback does _not_ undo (DNS, Redirect Rules, the form service).
