# CLAUDE.md

**Read PROJECT.md first.**

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Avesta Tech company website. It is front end only: Angular 22 (standalone, zoneless, signals, OnPush), and every route is prerendered to static HTML (`outputMode: "static"`) with incremental hydration. Comments like "brief 8.2" refer to sections of the _Avesta Tech website build brief v1.0_ (`../avesta-tech-website-brief.pdf`). Full architecture: `docs/ARCHITECTURE.md`. Open founder inputs: `docs/OWNER-REVIEW.md`.

## Commands

```bash
npm run dev                # dev server (unfilled placeholders get a dashed outline)
npm run check              # lint (0 warnings), type check, Prettier, knip (unused code), unit tests with coverage
npm run build              # ng build + scripts/postbuild.ts (sitemap, robots, security.txt, OG images, _headers, 404, budgets, copy rules)
                           # STRICT_PLACEHOLDERS=true fails on any placeholder left; STAGING=1 builds noindex
npm run e2e                # Playwright + axe against the BUILT site: run `npm run build` first
npm run e2e:forms          # builds a second site in tmp/form-fixture with WEB3FORMS_KEY blanked,
                           # serves it on :4301 and runs tests/e2e/forms-no-key.spec.ts against it:
                           # the only way to drive the branch where the form cannot send
npm run preview            # serve dist/ like the CDN on :4300 (clean URLs, real 404, _headers, Brotli)
npm run lighthouse         # Lighthouse on every sitemap route with the 12A.4 targets; fails when one is missed
npm run new:service -- <slug>   # also new:case, new:post: content file from content/templates/
npm run placeholders       # list placeholders that are still open
npm run sync:proof         # copy standards.json, CI snippet, sample report from the Avesta Proof repo
```

Single tests:

```bash
npx ng test --watch=false --include=app/features/cra-checker/domain   # path is relative to src/; a dir or file
npx ng test --watch=false --filter="^CRA scoring"                       # regex on suite/test names
npx playwright test tests/e2e/seo.spec.ts -g "canonical"
```

E2E uses the `chrome` channel and reads its route list from `dist/avesta-web/browser/sitemap.xml`. A stale build means stale e2e results.

## Architecture

The layers depend inwards: `features/` (one folder per page or interactive feature) → `shared/sections/` → `shared/ui/` → `core/`. Code in `features/*/domain/` is pure TypeScript with no Angular imports. Scoring, filtering and sorting live there and carry the coverage requirement.

**Content is data, never template text.** All copy lives in `content/` at the repo root. Components read it only through the `CONTENT_PROVIDER` token (`StaticContentProvider`). They never import JSON paths, `fetch` or `HttpClient` directly. Form posts go through the `FORM_GATEWAY` token. In tests, use `testProviders()` and `FakeContentProvider` from `src/app/testing/`.

**Per-route content loading.** Only `site.json` is in the initial bundle. A route's `pageResolver` calls `ContentLoader.ensure(keys)`, which dynamically imports that page's JSON and the data files it needs. After that, provider calls are synchronous. `contentKeysForPage()` in `core/content/content-keys.ts` derives the data keys from the page's section kinds and features. Each file is wired in three places:

- `PAGE_IDS` / `DataKey` in `content-keys.ts`
- a literal `import()` line in `content-loaders.ts` (the bundler needs literal paths)
- a route in `app.routes.ts`, plus `app.routes.server.ts` if the route is parameterized (`getPrerenderParams` reads service slugs and legal docs from content)

**Sections.** Pages are lists of `Section` items, a discriminated union on `kind` in `core/content/models/section.models.ts`. `SectionRendererComponent` renders the first hero eagerly (it is the LCP). It wraps every other section in `@defer (on idle; hydrate on viewport)` → `SectionSwitchComponent`, which is the registry of kinds. To add a section kind:

1. Add a union member.
2. Add a component in `shared/sections/`.
3. Add a case in `section-switch.component.ts`.
4. If the kind needs data, add it to `contentKeysForPage`.

Interactive features (`craChecker`, `standards`, `pipeline`, `sampleReport`, `pricing`, `contactForm`) are a `feature` section kind rendered by `FeatureHostComponent`.

**State.** State is signals only. Use `effect` solely for side effects such as URL sync and announcements. State that must survive a reload or be shareable (filters, tabs, billing period) is mirrored to query params via `core/routing/query-state.ts`.

**SEO.** `SeoService` writes meta, canonical, hreflang, OG and JSON-LD during prerender through the route resolver, so the tags land in the static HTML. JSON-LD builders in `core/seo/json-ld.builders.ts` are pure functions and drop any property whose value is still a placeholder.

## Rules the build enforces

- **Placeholders**: tokens like `[KVK_NUMBER]` stay in content as visible strings. Their values are filled only in `site.json → placeholders`. Setting a `CONFIRM_*` key to `-` removes the token and keeps the sentence. Don't invent values for placeholders. **No bare token may reach a published page**: copy around an open value is written as `{?KEY|…}` (published only while the key is filled; `{!KEY|…}` is the opposite) or carries `requires: "KEY"` on the section, card, button or list item, which `resolvePlaceholders` then drops whole — `tests/e2e/content.spec.ts` fails on a `[TOKEN]` in any rendered page in either language. `PhTagComponent` is the development-time outline for a token that is still visible on purpose.
- **Confirm gates**: copy that may only be published once a `CONFIRM_*` key is filled is written as `{ "confirm": "CONFIRM_X", "yes": "…", "no": "…" }`. `resolvePlaceholders` picks the branch, so the unconfirmed page reads as finished prose. A name or figure that needs permission lives in `site.json → placeholders`, never in the `yes` text, or it would ship inside the JavaScript bundle.
- **`enabled: false`**: any item in a content list with this flag is dropped by `resolvePlaceholders`, by the route list in `scripts/lib/site.ts` and by `getPrerenderParams`, so it leaves the menus, grids, sitemap, prerender and JSON-LD. Hand-written links to it do not disappear: the link check fails the build until you remove them. The entry still sits in the JavaScript bundle, so switching an item off hides it, it does not keep it secret.
- **Copy rules** (`scripts/check-copy-rules.ts`, which runs on the rendered HTML):
  - The words "certified", "compliant", "guaranteed", "military-grade" and the phrase "100% secure" are banned outside legal pages and FAQ `G2`.
  - The founder closing line appears exactly once, on Home only.
  - Any page that mentions a CRA date or amount must also carry "Dates and amounts: verify with counsel."
- **Links** (`scripts/check-links.ts`): every internal `href` in the rendered HTML must resolve to a published page or file.
- **Budgets** (`scripts/check-budgets.ts`, prompt 12A.4): initial JS < 120 KB gzip, each lazy chunk < 40 KB gzip, total CSS < 30 KB gzip, any image < 150 KB, fonts < 100 KB in total. The build fails when one is exceeded. Don't pull section or feature code into the initial bundle.
- **Unused code**: `knip` (in `npm run check`) fails on unused files, exports and dependencies; TypeScript has `noUnusedLocals` and `noUnusedParameters`.
- **Synced files**: `standards.json`, `sample-report*.json` and `snippets/` come from Avesta Proof via `npm run sync:proof`. Don't hand-edit them.
- **ESLint**:
  - Components must be OnPush and standalone, use signal inputs, and use built-in control flow (`@if` / `@for`, not `*ngIf`).
  - Selectors use the `app` prefix.
  - No `any`.
  - `max-lines` is 200 per `.ts` file and 120 per `.html` template. Spec, e2e and script files are exempt. Split a component rather than raise the limit.
- **One address**: `info@avestatech.nl` is written only in `content/site.json`; the footer, the
  contact page, the legal pages, the JSON-LD, `SECURITY.md` and `/.well-known/security.txt` all
  read it from there. `tests/e2e/content.spec.ts` fails on a second copy anywhere in `src/`,
  `content/` or `public/` (addresses at `example.com`, `.invalid` and `.test` are test data and
  are allowed).
- **Deploy output**: `dist/avesta-web/browser` is a static site. `_headers` (CSP with script hashes, HSTS) and `_redirects` use the Netlify / Cloudflare Pages format. `build-headers.ts` computes the CSP, and its `connect-src` and `form-action` name the form service (`https://api.web3forms.com`) whenever `settings.formEndpoint` and `WEB3FORMS_KEY` are both filled — remove that origin and every form post is blocked silently. Inline scripts need their hashes regenerated by the build, so don't hand-edit `_headers` in `dist`.
