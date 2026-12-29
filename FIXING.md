# When something fails

Every check in this repository fails for one named reason. This file maps the message to the cause
and the smallest fix, and ends with how to roll a deploy back.

The rule behind all of it: **fix the cause, never the check.** Lowering a budget, deleting a test or
dropping a security header turns a visible problem into an invisible one. The one time a target was
relaxed — the Lighthouse performance gate — it was the owner's written decision, recorded with its
reason, and the metric is still measured and printed.

## Something is wrong on the live site, right now

1. **Roll back first, diagnose after.** Cloudflare Pages project → **Deployments** → the last
   deployment that was good → **Rollback**. It is instant and needs no build.
2. Then reproduce it locally: `npm run build && npm run preview`, and open the same URL on
   `http://localhost:4300`. The preview server applies `_headers` and `_redirects` the way the host
   does, so almost everything reproduces.
3. `LIVE_BASE=https://avestatech.nl npm run check:live` says in one run whether the sitemap URLs,
   internal links, security headers, the 404 per language and `www` → apex are all still right.

A rollback restores the **files**. It does not undo anything outside the Pages project: DNS records,
the Cloudflare Redirect Rule that sends `www` to the apex, custom domains, or a change made at the
form service. Those are changed where they were set.

## `npm run check`

| Message                                                       | Cause and fix                                                                                                                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| content schema error naming a file and key                    | A content file does not match its shape — usually a missing `seo` block or a `kind` that has no component. Compare with a working file in the same folder. |
| ESLint: not OnPush / not standalone / `*ngIf`                 | Components must be standalone, OnPush, use signal inputs and `@if`/`@for`. Follow the pattern of a neighbouring component.                                 |
| ESLint `max-lines` (200 per `.ts`, 120 per `.html`)           | Split the component. Do not raise the limit: the limit is what keeps a page's sections separable.                                                          |
| `tsc` errors in `tsconfig.spec.json` or `tsconfig.tools.json` | Tests and build scripts are type-checked too. A script is not "just a script".                                                                             |
| Prettier                                                      | `npm run format`.                                                                                                                                          |
| knip: unused file, export or dependency                       | Delete it, or wire it in. An unused export is usually half a feature; decide which half.                                                                   |
| a failing unit test                                           | Run just it: `npx ng test --watch=false --include=app/<path>`. Logic in `features/*/domain/` is pure TypeScript and can be tested without Angular.         |

## `npm run build`

The build ends in `scripts/postbuild.ts`, which runs the checks below in order. All of them read the
**rendered HTML**, so they cannot be satisfied by where a string sits in the source.

| Check                   | What it means when it fails                                                                                                                                                                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check-budgets.ts`      | Initial JS ≥ 120 kB gzip, a lazy chunk ≥ 40 kB, CSS ≥ 30 kB, an image ≥ 150 kB, or fonts ≥ 100 kB. Usually section or feature code pulled into the initial bundle by a static import where a `@defer` or dynamic `import()` was meant. The margin is thin on purpose: initial JS sits just under the line. |
| `check-copy-rules.ts`   | A banned word, the founder's closing line on a second page, or a CRA date or amount without the counsel line. See [CONTENT.md](CONTENT.md).                                                                                                                                                                |
| `check-links.ts`        | An internal `href`, `<img src>` or `og:image` points at something the build did not publish. Most often a link to a page that was switched off with `"enabled": false`, or a typo in a content file.                                                                                                       |
| `check-placeholders.ts` | Reports the open placeholders. It only **fails** with `STRICT_PLACEHOLDERS=true`, which is the launch build.                                                                                                                                                                                               |

## `npm run e2e`

Playwright runs against `dist/`, so **build first**; a stale build gives stale results. The route
list comes from the built sitemap.

- Run one file in one browser while fixing:
  `npx playwright test --project=chrome tests/e2e/seo.spec.ts -g "canonical"`.
- `npm run e2e:forms` is separate because it needs a second build with the form key blanked, in
  `tmp/form-fixture`. It is the only way to drive the branch where the form cannot send.
- The contact tests never touch the real form service. `tests/e2e/contact.ts` installs a
  `refuseEverything` guard that fails the test if any request escapes to the network. Keep it: it
  is what stops a test run from mailing Mohammad.
- An axe failure names the rule and the element. Fix the markup, not the test.

## `npm run lighthouse`

Judges the median of `LH_RUNS` runs per route against the targets of prompt 12A.4. The gates:
performance ≥ 90, accessibility, best practices and SEO = 100, LCP ≤ 2000 ms, CLS ≤ 0.05.

- **Blocking time is measured and printed but does not fail the run.** Mohammad waived the 150 ms
  target on 2026-12-29 as an Angular bootstrap floor. Remove the entry from `WAIVED_METRIC` in
  `scripts/run-lighthouse.ts` and the gate is back.
- The performance score moves with the machine: Lighthouse's simulated throttling measures the host
  CPU, and the same build has measured 93 to 96 on Home. Before chasing a one-point drop, re-run
  with `LH_RUNS=3` and compare like with like.
- A score that drops by more than the noise is real. Start with `lighthouse/summary.json`: it holds
  the per-route LCP, CLS, blocking time and total weight, so it says which metric moved.

## The host files, `_headers` and `_redirects`

Both are **written by the build** into `dist/avesta-web/browser`, and Cloudflare Pages reads them
from there. Editing the copies in `dist/` changes nothing that survives the next build — edit
`scripts/build-headers.ts`.

- The CSP lists the hash of every inline script in the prerendered HTML. Add or change an inline
  script and the build recomputes the hashes; hand-written hashes go stale silently.
- `connect-src` and `form-action` name `https://api.web3forms.com`. Remove that origin and every
  contact-form post is blocked by the browser while the form still reports that it is sending.
- A `_redirects` status is a plain number. Netlify's forced form (`301!`) is not a number, and Pages
  ignores a line it cannot parse — the rule disappears without an error.
- Pages **joins** a header that two blocks both set rather than letting the later block win, so each
  caching block detaches first with `! Cache-Control`. Remove the detach and `.js` files are served
  with two `max-age` values, the first of which is `0`.
- Pages answers `/about/` from `about/index.html` and sends `/about` there with a 308. Our canonical
  URLs have no trailing slash, so the build writes a `200` rule for each canonical URL to answer it
  directly. `tests/e2e/seo.spec.ts` checks that every published URL has one.

## The contact form

It posts to Web3Forms with a public access key (`WEB3FORMS_KEY` in `content/site.json →
placeholders`). Both the key and the endpoint are baked into the bundle and into the CSP, so
**changing either needs a rebuild and a new deploy**, not just a change at the service.

If the key is empty the form does not post at all: it shows the `mailto:info@avestatech.nl` link
instead. That is the designed behaviour, and `npm run e2e:forms` is its test.

## Reverting a code change

One commit per fix, so `git revert <sha>` is usually enough. Never `git reset --hard`,
`git checkout -- .`, `git clean` or `git stash` on shared work: they throw away what was not
committed, including someone else's.
