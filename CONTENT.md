# Editing the website's text

Every word on the site lives in `content/` as JSON. Components read it through one token
(`CONTENT_PROVIDER`) and never hold text of their own, so changing copy is editing a JSON file and
rebuilding — no TypeScript, no deploy of new code logic.

After any edit: `npm run check` (the content schema check is the first thing it runs), then
`npm run build`.

## Where a text lives

| File                                                         | Holds                                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `content/site.json`                                          | Navigation, footer, shared microcopy, **placeholder values**, settings          |
| `content/pages/*.json`                                       | One file per page: its SEO block and its list of sections                       |
| `content/services.json`                                      | The services, each with its own SEO block and page sections                     |
| `content/pricing.json`, `faq.json`, `cra-checker.json`       | Plans, FAQ, the CRA readiness checker                                           |
| `content/features/*.json`                                    | Labels and microcopy of the interactive features                                |
| `content/keywords.json`                                      | The one search phrase each page is written for                                  |
| `content/route-map.json`                                     | Every URL, its Dutch twin, and the short-URL aliases                            |
| `content/standards.json`, `sample-report*.json`, `snippets/` | **Synced** from the Avesta Proof repo by `npm run sync:proof` — never hand-edit |
| `content/nl/…`                                               | The Dutch site, mirroring the English tree                                      |

The Dutch tree mirrors the English one file for file. `content/nl/chrome.json` holds the Dutch
navigation and footer and merges over the shared `settings` and `placeholders`.

## Placeholders: the things only Mohammad can fill in

A value nobody may invent — a KvK number, a price, an address — is written in content as a visible
token such as `[KVK_NUMBER]`, and its real value is filled in **one** place:
`content/site.json → placeholders`. Fill it there and every page that mentions it updates.

```jsonc
"placeholders": {
  "KVK_NUMBER": "42249968",
  "BTW_NUMBER": ""               // still open: everything that needs it stays hidden
}
```

- `npm run placeholders` lists what is still open.
- `STRICT_PLACEHOLDERS=true npm run build` refuses to build while any is open. Use it for the
  launch build once the list is empty.
- Never replace a token with a guess. An empty page section is better than an invented fact.

**A bare token must never reach a live page.** Copy written around an open value says so in one of
two ways, and both come back by themselves the moment the value is filled in `site.json`:

```jsonc
// 1. An optional fragment: published only while the key has a value ({! …} is the opposite).
"bottom": "© 2026 Avesta Tech · KvK [KVK_NUMBER]{?BTW_NUMBER| · BTW [BTW_NUMBER]} · Utrecht"

// 2. `requires`: this whole section, card, button or link waits for that key.
{ "kind": "richText", "id": "s3", "requires": "PAYMENT_TERMS", "paragraphs": ["Payment terms: [PAYMENT_TERMS]."] }
```

`resolvePlaceholders` drops the fragment, tidies what it leaves (a double space, a space before a
full stop, a middot with nothing beside it), and drops a list entry it has emptied, so a hidden
value never leaves an empty heading, a dangling `·` or a bare bullet. `tests/e2e/content.spec.ts`
fails the build's test run if any `[TOKEN]` reaches the rendered text of any page, in either
language.

**Confirm gates.** Copy that may only be published once Mohammad agrees is written as a small
object, and the build picks the branch:

```jsonc
{
  "confirm": "CONFIRM_EMPLOYER_NAMES",
  "yes": "…at Capgemini Engineering…",
  "no": "…at a large engineering firm…",
}
```

Set `CONFIRM_EMPLOYER_NAMES` to `-` in `placeholders` to publish the `yes` branch. Until then the
page reads as finished prose with the `no` branch. A name or figure that needs permission belongs
in `placeholders`, never inside the `yes` text — text in `yes` ships inside the JavaScript bundle
whether it is shown or not.

**Switching something off.** Any item in a content list with `"enabled": false` disappears from the
menus, grids, sitemap, prerender and structured data. Hand-written links to it do **not**
disappear: the link check fails the build until they are removed. The entry still sits in the
JavaScript bundle, so this hides an item, it does not keep it secret.

## Adding or changing a page

A new **service** needs only a new entry in `content/services.json` (and its Dutch twin) plus a line
in `content/route-map.json`: the route, the sitemap entry, the hreflang pair and the Dutch URL all
follow from there.

A new **page** needs a file in `content/pages/` and three wiring points in code, which is why it is
a developer task rather than a content task — `docs/ARCHITECTURE.md` lists them.

The `npm run new:service` / `new:case` / `new:post` helpers are wired up but cannot run yet: the
`content/templates/` folder they copy from does not exist in the repository. Copy an existing
content file instead.

## Dutch

Dutch is natural "je/jij" Dutch, not a word-for-word translation, and the slugs stay English
(`/nl/pricing`, not `/nl/tarieven`). Every Dutch text written during the go-live run carries an
`"nlReview": "[NL_REVIEW] …"` marker in its file so a native speaker can find it. Remove the marker
once the text has been read and approved. Titles, descriptions and the Dutch strings inside the
structured data are search words and need the same read as the body text.

Arabic is prepared in the layout (`dir="rtl"`, logical CSS) but not published. Do not add Arabic
pages without deciding the whole language first.

## Rules the build enforces on copy

`scripts/check-copy-rules.ts` runs on the rendered HTML, so a rule cannot be dodged by where the
text sits:

- "certified", "compliant", "guaranteed", "military-grade" and "100% secure" are banned outside the
  legal pages and FAQ entry `G2`. Avesta Proof copy says "audit-ready evidence".
- The founder's closing line appears exactly once, on Home.
- Any page that names a CRA date or amount must also carry "Dates and amounts: verify with
  counsel."
- One contact address, `info@avestatech.nl`, written only in `content/site.json`. A second copy
  anywhere in `src/`, `content/` or `public/` fails the e2e suite.

If a check fails, [FIXING.md](FIXING.md) says what it means and what to do.
