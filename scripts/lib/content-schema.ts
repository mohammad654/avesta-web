/**
 * The shape every file in `content/` must have, as data, plus a validator that reports a missing
 * or misspelled field with the file, the path inside it and what was expected.
 *
 * Why this exists: `StaticContentProvider` casts the imported JSON to the interfaces in
 * `src/app/core/content/models/` (`siteJson as SiteContent`), and the feature-copy and label types
 * are derived from the English file with `typeof`. A cast checks nothing, so a field dropped from
 * a content file used to reach the browser and render as `undefined`. This schema is the gate:
 * `scripts/check-content-schema.ts` runs it before the build.
 *
 * It is deliberately hand-written: adding a validation library would put a dependency in the tree
 * for a job 200 lines of plain TypeScript do, and the schema has to understand two rules that no
 * general validator knows — a confirm gate (`{ confirm, yes, no }`) may stand in for any string,
 * and `enabled: false` marks an item the founder has switched off.
 */

export type Schema =
  | { t: 'string'; allowEmpty?: boolean }
  | { t: 'number'; int?: boolean; min?: number; max?: number }
  | { t: 'boolean' }
  | { t: 'enum'; values: readonly (string | number)[] }
  | { t: 'nullable'; of: Schema }
  | { t: 'array'; of: Schema; min?: number }
  | { t: 'tuple'; of: readonly Schema[] }
  | { t: 'object'; fields: Readonly<Record<string, Field>>; extra?: 'allow' }
  | { t: 'record'; of: Schema }
  | { t: 'variant'; on: string; of: Readonly<Record<string, Schema>> }
  | { t: 'unknown' };

interface Field {
  schema: Schema;
  optional?: boolean;
}

// --- builders -------------------------------------------------------------------------------

const str: Schema = { t: 'string' };
const text: Schema = { t: 'string', allowEmpty: true };
const bool: Schema = { t: 'boolean' };
const num: Schema = { t: 'number' };
const int: Schema = { t: 'number', int: true };
const unknown: Schema = { t: 'unknown' };
const enumOf = (...values: readonly (string | number)[]): Schema => ({ t: 'enum', values });
const arr = (of: Schema, min?: number): Schema =>
  min === undefined ? { t: 'array', of } : { t: 'array', of, min };
const tuple = (...of: readonly Schema[]): Schema => ({ t: 'tuple', of });
const record = (of: Schema): Schema => ({ t: 'record', of });
const nullable = (of: Schema): Schema => ({ t: 'nullable', of });
const variant = (on: string, of: Readonly<Record<string, Schema>>): Schema => ({
  t: 'variant',
  on,
  of,
});

/** Every field required unless wrapped in `opt`; an unknown field is a problem. */
const obj = (fields: Readonly<Record<string, Schema | Field>>): Schema => ({
  t: 'object',
  fields: Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key,
      'schema' in value ? value : { schema: value },
    ]),
  ),
});
/**
 * Same, but an unknown field is allowed. Only for the files `npm run sync:proof` writes: the
 * Avesta Proof repo adds fields of its own, and the site must not break when it does. The fields
 * the site reads are still required.
 */
const openObj = (fields: Readonly<Record<string, Schema | Field>>): Schema => ({
  ...(obj(fields) as Extract<Schema, { t: 'object' }>),
  extra: 'allow',
});
const opt = (schema: Schema): Field => ({ schema, optional: true });

/**
 * `requires`: the placeholder key an item waits for; until it is filled the item is published
 * nowhere (`resolvePlaceholders` drops it), so no list shows a token or an empty entry.
 */
const requires = opt(str);

// --- shared shapes --------------------------------------------------------------------------

const cta = obj({
  label: str,
  href: str,
  variant: enumOf('primary', 'ghost', 'link'),
  ariaLabel: opt(str),
  requires,
});

const seo = obj({
  title: str,
  description: str,
  path: str,
  ogImage: opt(str),
  ogImageAlt: opt(str),
  noindex: opt(bool),
  priority: opt({ t: 'number', min: 0, max: 1 }),
  breadcrumb: opt(str),
  parent: opt(obj({ name: str, path: str })),
  ogTitle: opt(str),
  schema: opt(arr(enumOf('person', 'softwareApplication', 'aboutSoftware', 'service'))),
});

const gridItem = obj({
  eyebrow: opt(str),
  title: str,
  body: str,
  tag: opt(str),
  icon: opt(str),
  cta: opt(cta),
});

const pairMedia = variant('kind', {
  image: obj({ kind: str, webp: str, avif: str, alt: str, width: int, height: int }),
  timeline: obj({
    kind: str,
    label: str,
    steps: arr(obj({ text: str, optional: opt(bool) }), 1),
  }),
});

const sectionBase = { id: str, tone: opt(enumOf('light', 'navy', 'quiet')), requires };

/** One entry per member of the `Section` union in `models/section.models.ts`. */
export const SECTION_SCHEMAS: Readonly<Record<string, Schema>> = {
  hero: obj({
    ...sectionBase,
    kind: str,
    eyebrow: opt(str),
    heading: str,
    sub: str,
    ctas: arr(cta),
    micro: opt(str),
    meta: opt(str),
    visual: opt(enumOf('reportCard')),
  }),
  featureGrid: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    layout: opt(enumOf('cards', 'strip')),
    intro: opt(str),
    items: arr(gridItem, 1),
    columns: opt(enumOf(2, 3, 4)),
    footnote: opt(str),
    ctas: opt(arr(cta)),
  }),
  comparison: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    caption: str,
    columns: tuple(str, str),
    rows: arr(obj({ label: str, a: str, b: str }), 1),
  }),
  steps: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    intro: opt(str),
    // An empty title is allowed: the list numbers itself, so a step may be body only.
    steps: arr(obj({ title: text, body: str }), 1),
    ctas: opt(arr(cta)),
  }),
  richText: obj({
    ...sectionBase,
    kind: str,
    heading: opt(str),
    // May be empty: a heading-less, paragraph-less richText is the "buttons only" band used to
    // close /sample-report.
    paragraphs: arr(str),
    ctas: opt(arr(cta)),
    note: opt(str),
    centered: opt(bool),
  }),
  featureRows: obj({
    ...sectionBase,
    kind: str,
    rows: arr(obj({ heading: str, body: str, icon: opt(str) }), 1),
    ctas: opt(arr(cta)),
  }),
  faq: obj({ ...sectionBase, kind: str, heading: str, faqIds: arr(str, 1) }),
  ctaBand: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    body: str,
    ctas: arr(cta, 1),
    micro: opt(str),
    priceOf: opt(str),
    priceTemplate: opt(str),
  }),
  closingLine: obj({ ...sectionBase, kind: str, line: str, support: str }),
  table: obj({
    ...sectionBase,
    kind: str,
    heading: opt(str),
    caption: str,
    columns: arr(str, 1),
    rows: arr(arr(text, 1), 1),
    note: opt(str),
    hideCaption: opt(bool),
  }),
  list: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    items: arr(obj({ title: opt(str), body: str }), 1),
  }),
  disclosure: obj({ ...sectionBase, kind: str, heading: str, items: arr(str, 1) }),
  founder: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    name: str,
    role: str,
    paragraphs: arr(str, 1),
    quote: str,
    quoteFlag: opt(str),
    photo: str,
    photoAlt: str,
    ctas: arr(cta),
    footnote: opt(str),
  }),
  facts: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    hideHeading: opt(bool),
    items: arr(obj({ label: str, value: str, requires: opt(str) }), 1),
  }),
  code: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    intro: opt(str),
    language: str,
    snippet: enumOf('githubAction'),
    ctas: opt(arr(cta)),
  }),
  services: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    layout: enumOf('cards', 'table'),
    note: opt(str),
  }),
  stats: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    hideHeading: opt(bool),
    items: arr(obj({ value: num, label: str }), 1),
  }),
  imagePair: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    items: arr(
      obj({ media: pairMedia, eyebrow: opt(str), title: str, body: str, cta: opt(cta) }),
      1,
    ),
  }),
  testimonials: obj({
    ...sectionBase,
    kind: str,
    heading: str,
    // Empty until there are real, consented quotes; the component renders nothing then.
    items: arr(obj({ quote: str, name: str, role: opt(str), company: opt(str) })),
  }),
  feature: obj({
    ...sectionBase,
    kind: str,
    feature: enumOf(
      'craChecker',
      'standards',
      'pipeline',
      'sampleReport',
      'pricing',
      'contactForm',
    ),
    heading: opt(str),
    intro: opt(str),
  }),
};

const section = variant('kind', SECTION_SCHEMAS);

// --- file schemas ---------------------------------------------------------------------------

const page = obj({
  id: str,
  seo,
  sections: arr(section, 1),
  nlReview: opt(str),
  arReview: opt(str),
});

const price = obj({
  amount: nullable(num),
  unit: enumOf('fixed', 'month', 'hour'),
  display: opt(str),
  note: opt(str),
  launchLabel: opt(str),
  placeholder: opt(str),
});

const serviceNote = obj({ heading: str, body: str, note: opt(str) });

const service = obj({
  slug: str,
  name: str,
  heading: opt(str),
  serviceType: str,
  card: str,
  promise: str,
  href: opt(str),
  enabled: opt(bool),
  // Empty on a service that points at a page of its own (`href`) instead of a detail page.
  whoFor: arr(str),
  deliverables: arr(str),
  deliverablesNote: opt(str),
  steps: arr(obj({ day: str, text: str })),
  needs: arr(str),
  microcopy: opt(str),
  delivery: opt(str),
  price,
  seo,
  faqIds: arr(str),
  problem: opt(serviceNote),
  topics: opt(arr(serviceNote, 1)),
  proof: opt(serviceNote),
  quote: opt(str),
  related: opt(arr(cta, 1)),
});

const services = obj({
  labels: record(unknown),
  needs: arr(str, 1),
  services: arr(service, 1),
  nlReview: opt(str),
  arReview: opt(str),
});

const plan = obj({
  id: enumOf('community', 'team', 'business', 'enterprise'),
  name: str,
  for: str,
  includes: arr(obj({ text: str, comingSoon: opt(bool) }), 1),
  monthly: nullable(num),
  yearly: nullable(num),
  display: opt(str),
  note: opt(str),
  launchLabel: opt(str),
  placeholder: opt(str),
  unitLabel: opt(str),
  highlighted: opt(bool),
  highlightLabel: opt(str),
  cta,
});

const pricing = obj({
  plans: arr(plan, 1),
  annualDiscount: str,
  launchNote: opt(str),
  plansNote: opt(str),
  businessThreshold: int,
  thresholdFlag: str,
  labels: record(unknown),
  nlReview: opt(str),
  arReview: opt(str),
});

const faq = obj({
  items: arr(obj({ id: str, question: str, answer: str, footnote: opt(str) }), 1),
  nlReview: opt(str),
  arReview: opt(str),
});

const craChecker = obj({
  heading: str,
  sub: str,
  start: str,
  micro: str,
  progress: str,
  back: str,
  next: str,
  seeResult: str,
  hintLabel: str,
  questions: arr(
    obj({
      id: int,
      text: str,
      hint: str,
      hintFootnote: opt(str),
      options: arr(obj({ label: str, points: num, exit: opt(bool) }), 2),
      // Empty when the question needs no follow-up action in the result list.
      action: text,
    }),
    1,
  ),
  bands: obj({
    strong: obj({ headline: str, body: str }),
    progress: obj({ headline: str, body: str }),
    early: obj({ headline: str, body: str }),
  }),
  critical: str,
  actionsHeading: str,
  scoreLabel: str,
  exit: obj({ body: str, cta }),
  ctas: obj({ book: cta, email: str, restart: str }),
  disclaimer: str,
  email: obj({
    legend: str,
    emailLabel: str,
    consent: str,
    subject: str,
    submit: str,
    sending: str,
    success: str,
    error: str,
    offline: str,
    emailError: str,
    consentError: str,
  }),
  nlReview: opt(str),
  arReview: opt(str),
});

const navItem = obj({
  label: str,
  href: str,
  children: opt(arr(obj({ label: str, href: str }), 1)),
});

/** The parts of `SiteContent` a language file may override; `site.json` must carry them all. */
const CHROME_FIELDS: Readonly<Record<string, Schema>> = {
  schema: obj({ organizationDescription: str, founderJobTitle: str, founderLocation: str }),
  utilityBar: obj({ label: str, emailLabel: str, location: str }),
  whatsapp: obj({
    label: str,
    newTabHint: str,
    message: str,
    // Optional: a language whose pre-chat copy is not written yet links straight to WhatsApp.
    prechat: opt(
      obj({
        title: str,
        intro: str,
        reasonsLabel: str,
        reasons: arr(str, 2),
        whenLabel: str,
        whenOptions: arr(str, 2),
        preferLabel: str,
        preferOptions: arr(str, 2),
        submit: str,
        close: str,
        greeting: str,
        reasonsLine: str,
        whenLine: str,
        preferLine: str,
        closingLine: str,
      }),
    ),
  }),
  nav: obj({
    items: arr(navItem, 1),
    ctas: arr(cta),
    menu: str,
    close: str,
    label: str,
    submenu: str,
  }),
  footer: obj({
    brandLine: str,
    ctas: arr(cta),
    columns: arr(obj({ heading: str, links: arr(obj({ label: str, href: str }), 1) }), 1),
    bottom: str,
    legal: arr(obj({ label: str, href: str }), 1),
    social: arr(obj({ label: str, href: str, requires: opt(str) })),
    languageLabel: str,
    disclaimer: str,
    backToTop: str,
    logoAlt: str,
  }),
  microcopy: obj({
    skipLink: str,
    craFootnote: str,
    evidenceDisclaimer: str,
    demoBadge: str,
    copy: str,
    copied: str,
    copyLabel: str,
    comingSoon: str,
    loading: str,
    homeLogoAlt: str,
    breadcrumbHome: str,
    breadcrumbLabel: str,
    exampleTag: str,
    excludingVat: str,
    contactUs: str,
    perHour: str,
    perMonth: str,
    fixed: str,
    reportScore: str,
    reportGrade: str,
    reportFindings: str,
    faqFootnoteAria: str,
    tableTopic: str,
    reportStandards: record(str),
    reportStatuses: record(str),
    reportVerdicts: str,
    reportSignature: str,
    reportRow: str,
  }),
};

const site = obj({
  settings: obj({
    company: str,
    kvk: str,
    btw: str,
    address: str,
    email: str,
    phone: str,
    securityEmail: str,
    bookingUrl: str,
    formEndpoint: str,
    formKey: str,
    social: obj({ linkedin: str, github: str, founderLinkedin: str }),
    domain: str,
    foundingDate: str,
    currentVersion: str,
    founderPhoto: str,
  }),
  placeholders: record(text),
  ...CHROME_FIELDS,
});

/** A language file merges over `site.json`, so each key is optional but must be whole when given. */
const chrome = obj({
  ...Object.fromEntries(Object.entries(CHROME_FIELDS).map(([key, value]) => [key, opt(value)])),
  nlReview: opt(str),
  arReview: opt(str),
});

/** One URL per published language (`LANGUAGES` in the app). */
const URLS = { en: str, nl: str, ar: str };

const routeMap = obj({
  note: str,
  pages: arr(obj(URLS), 1),
  aliases: arr(obj({ from: str, to: str }), 1),
  patterns: arr(obj({ ...URLS, slugs: record(record(str)) }), 1),
});

const keywords = obj({ note: str, pages: record(record(str)) });

const slots = obj({ note: str, pages: record(obj({ enabled: bool })) });

/** Written by `npm run sync:proof` from the Avesta Proof repo, never by hand. */
const standards = openObj({
  _note: str,
  frameworks: record(
    openObj({
      title: str,
      note: opt(str),
      controls: record(
        openObj({
          name: str,
          evidence: opt(arr(str)),
          manual: opt(bool),
          derived: opt(str),
          note: opt(str),
        }),
      ),
    }),
  ),
  by_category: opt(record(unknown)),
  by_rule: opt(record(unknown)),
});

const reportSummary = openObj({
  project: str,
  score: num,
  grade: str,
  verdict: str,
  findings: int,
  started: str,
  fingerprint_sha256: str,
  signature: obj({ alg: str, key_id: str }),
  verdicts: arr(obj({ standard: str, statuses: arr(str, 1) }), 1),
});

const report = openObj({
  project: str,
  score: num,
  grade: str,
  verdict: str,
  started: str,
  fingerprint_sha256: str,
  baseline: unknown,
  counts: record(int),
  findings: arr(
    openObj({
      id: str,
      title: str,
      description: text,
      severity: enumOf('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'),
      scanner: str,
      category: str,
      rule_id: str,
      file: nullable(str),
      line: nullable(int),
      controls: arr(str),
      remediation: text,
      references: arr(str),
      kev: bool,
      epss: nullable(num),
      new: nullable(bool),
      cve: nullable(str),
    }),
  ),
  controls: record(
    openObj({
      items: arr(
        openObj({
          id: str,
          name: str,
          kind: str,
          status: enumOf('pass', 'partial', 'warn', 'fail', 'not-assessed'),
          evidence: arr(str),
          missing: arr(str),
          findings: int,
          note: text,
        }),
      ),
    }),
  ),
});

/** Schema per content file, by its path under `content/` (language folders share the schema). */
export const FILE_SCHEMAS: Readonly<Record<string, Schema>> = {
  page,
  site,
  chrome,
  services,
  pricing,
  faq,
  craChecker,
  routeMap,
  keywords,
  slots,
  standards,
  report,
  reportSummary,
  /** Feature copy: the TypeScript type is `typeof` the English file, so that file is the schema. */
  featureCopy: record(unknown),
};

// --- the validator --------------------------------------------------------------------------

function describe(schema: Schema): string {
  switch (schema.t) {
    case 'enum':
      return schema.values.map((v) => JSON.stringify(v)).join(' | ');
    case 'array':
      return `an array of ${describe(schema.of)}`;
    case 'tuple':
      return `an array of exactly ${schema.of.length} items`;
    case 'object':
      return 'an object';
    case 'record':
      return 'an object';
    case 'nullable':
      return `${describe(schema.of)} or null`;
    case 'variant':
      return `an object with "${schema.on}": ${Object.keys(schema.of).join(' | ')}`;
    case 'number':
      return schema.int ? 'a whole number' : 'a number';
    default:
      return `a ${schema.t}`;
  }
}

function typeName(value: unknown): string {
  if (value === null) return 'null';
  return Array.isArray(value) ? 'an array' : `a ${typeof value}`;
}

/** `{ confirm, yes, no }` stands in for any string: `resolvePlaceholders` picks a branch. */
function isConfirmGate(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  const gate = value as Record<string, unknown>;
  return (
    typeof gate['confirm'] === 'string' &&
    typeof gate['yes'] === 'string' &&
    typeof gate['no'] === 'string'
  );
}

class Problems {
  readonly list: string[] = [];
  add(path: string, message: string): void {
    this.list.push(`${path || 'the file'}: ${message}`);
  }
}

function checkObject(
  value: Record<string, unknown>,
  schema: Extract<Schema, { t: 'object' }>,
  path: string,
  out: Problems,
): void {
  for (const [key, field] of Object.entries(schema.fields)) {
    const child = `${path}${path ? '.' : ''}${key}`;
    if (!(key in value) || value[key] === undefined) {
      if (!field.optional)
        out.add(child, `required field is missing (expected ${describe(field.schema)})`);
      continue;
    }
    check(value[key], field.schema, child, out);
  }
  if (schema.extra === 'allow') return;
  for (const key of Object.keys(value)) {
    if (key in schema.fields) continue;
    out.add(
      `${path}${path ? '.' : ''}${key}`,
      `unknown field — the schema has no such field. Known fields: ${Object.keys(schema.fields).join(', ')}`,
    );
  }
}

function check(value: unknown, schema: Schema, path: string, out: Problems): void {
  switch (schema.t) {
    case 'unknown':
      return;
    case 'string': {
      if (isConfirmGate(value)) return;
      if (typeof value !== 'string')
        return out.add(path, `expected a string, got ${typeName(value)}`);
      if (!schema.allowEmpty && value.trim() === '')
        out.add(path, 'is empty; give it text or remove the field');
      return;
    }
    case 'number': {
      if (typeof value !== 'number' || Number.isNaN(value))
        return out.add(path, `expected ${describe(schema)}, got ${typeName(value)}`);
      if (schema.int && !Number.isInteger(value))
        return out.add(path, `expected a whole number, got ${value}`);
      if (schema.min !== undefined && value < schema.min)
        out.add(path, `must be at least ${schema.min}, got ${value}`);
      if (schema.max !== undefined && value > schema.max)
        out.add(path, `must be at most ${schema.max}, got ${value}`);
      return;
    }
    case 'boolean':
      if (typeof value !== 'boolean')
        out.add(path, `expected true or false, got ${typeName(value)}`);
      return;
    case 'enum':
      if (!schema.values.includes(value as string | number))
        out.add(path, `expected one of ${describe(schema)}, got ${JSON.stringify(value)}`);
      return;
    case 'nullable':
      if (value !== null) check(value, schema.of, path, out);
      return;
    case 'array': {
      if (!Array.isArray(value))
        return out.add(path, `expected ${describe(schema)}, got ${typeName(value)}`);
      if (schema.min !== undefined && value.length < schema.min)
        out.add(path, `needs at least ${schema.min} item(s), has ${value.length}`);
      value.forEach((item, index) => check(item, schema.of, `${path}[${index}]`, out));
      return;
    }
    case 'tuple': {
      if (!Array.isArray(value))
        return out.add(path, `expected ${describe(schema)}, got ${typeName(value)}`);
      if (value.length !== schema.of.length)
        return out.add(path, `expected exactly ${schema.of.length} items, got ${value.length}`);
      schema.of.forEach((item, index) => check(value[index], item, `${path}[${index}]`, out));
      return;
    }
    case 'record': {
      if (value === null || typeof value !== 'object' || Array.isArray(value))
        return out.add(path, `expected ${describe(schema)}, got ${typeName(value)}`);
      for (const [key, item] of Object.entries(value))
        check(item, schema.of, `${path}${path ? '.' : ''}${key}`, out);
      return;
    }
    case 'object': {
      if (value === null || typeof value !== 'object' || Array.isArray(value))
        return out.add(path, `expected ${describe(schema)}, got ${typeName(value)}`);
      checkObject(value as Record<string, unknown>, schema, path, out);
      return;
    }
    case 'variant': {
      if (value === null || typeof value !== 'object' || Array.isArray(value))
        return out.add(path, `expected ${describe(schema)}, got ${typeName(value)}`);
      const tag = (value as Record<string, unknown>)[schema.on];
      if (typeof tag !== 'string')
        return out.add(
          path,
          `needs a "${schema.on}" field naming one of: ${Object.keys(schema.of).join(', ')}`,
        );
      const chosen = schema.of[tag];
      if (!chosen)
        return out.add(
          `${path}.${schema.on}`,
          `"${tag}" is not a known kind. Known kinds: ${Object.keys(schema.of).join(', ')}`,
        );
      check(value, chosen, `${path} (${tag})`, out);
      return;
    }
  }
}

/** Every problem in `value`, as human sentences. Empty means the file matches the schema. Pure. */
export function validate(value: unknown, schema: Schema): string[] {
  const out = new Problems();
  check(value, schema, '', out);
  return out.list;
}

/**
 * The keys of `actual` that the English twin does not have, and the other way round. The
 * feature-copy and `labels` types are `typeof` the English file, so the twin is the schema and a
 * key missing there reaches the page as `undefined`. Pure.
 */
export function compareKeyTrees(actual: unknown, expected: unknown, path = ''): string[] {
  const problems: string[] = [];
  const isPlain = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isPlain(actual) || !isPlain(expected)) return problems;
  if (isConfirmGate(actual) || isConfirmGate(expected)) return problems;
  for (const key of Object.keys(expected)) {
    const child = `${path}${path ? '.' : ''}${key}`;
    if (!(key in actual)) problems.push(`${child}: missing; the English file has it`);
    else problems.push(...compareKeyTrees(actual[key], expected[key], child));
  }
  for (const key of Object.keys(actual)) {
    if (key in expected || key === 'nlReview' || key === 'arReview') continue;
    problems.push(`${path}${path ? '.' : ''}${key}: the English file has no such field`);
  }
  return problems;
}
