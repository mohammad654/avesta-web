/**
 * Checks every file in `content/` against the schema in `lib/content-schema.ts` and fails with a
 * list of "file: path: what is wrong" lines. It runs before `ng build` (see `npm run build`), so a
 * content file with a missing or misspelled field can never reach a page as `undefined`.
 *
 *   npx tsx scripts/check-content-schema.ts                      # the real content/ tree
 *   npx tsx scripts/check-content-schema.ts --file x.json --as page
 *
 * `--file … --as <schema>` checks one file against one named schema; `tests/e2e/content-schema.spec.ts`
 * uses it with `tests/fixtures/broken-page.json` to prove the check really fails a build.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  FILE_SCHEMAS,
  SECTION_SCHEMAS,
  Schema,
  compareKeyTrees,
  validate,
} from './lib/content-schema';

const ROOT = join(import.meta.dirname, '..');
const CONTENT = join(ROOT, 'content');

/** Files written by `npm run sync:proof` and the per-language twins of the English originals. */
const BY_NAME: Readonly<Record<string, keyof typeof FILE_SCHEMAS>> = {
  'site.json': 'site',
  'chrome.json': 'chrome',
  'services.json': 'services',
  'pricing.json': 'pricing',
  'faq.json': 'faq',
  'cra-checker.json': 'craChecker',
  'route-map.json': 'routeMap',
  'keywords.json': 'keywords',
  'slots.json': 'slots',
  'standards.json': 'standards',
  'sample-report.json': 'report',
  'sample-report.summary.json': 'reportSummary',
};

function schemaFor(path: string): { name: string; schema: Schema } | undefined {
  const parts = relative(CONTENT, path).split('/');
  const name = parts[parts.length - 1] ?? '';
  const folder = parts[parts.length - 2] ?? '';
  const key = folder === 'pages' ? 'page' : folder === 'features' ? 'featureCopy' : BY_NAME[name];
  const schema = key ? FILE_SCHEMAS[key] : undefined;
  return schema && key ? { name: key, schema } : undefined;
}

function jsonFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return jsonFiles(path);
    return path.endsWith('.json') ? [path] : [];
  });
}

function read(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`${relative(ROOT, path)} is not valid JSON: ${(error as Error).message}`, {
      cause: error,
    });
  }
}

/** The English file a language file must match key for key (`typeof`-derived types, brief 7.3). */
function englishTwin(path: string): string | undefined {
  const parts = relative(CONTENT, path).split('/');
  if (parts.length < 2 || parts[0] === 'pages' || parts[0] === 'features') return undefined;
  return join(CONTENT, ...parts.slice(1));
}

/**
 * Every member of the `Section` union needs a schema, or a new section kind would be waved
 * through unchecked. The union is the source of truth, so it is read from the model file.
 */
function checkSchemaCoverage(): string[] {
  const source = readFileSync(join(ROOT, 'src/app/core/content/models/section.models.ts'), 'utf8');
  const union = source.slice(source.indexOf('export type Section ='));
  const kinds = [...union.matchAll(/\|\s*([A-Za-z]+)Section/g)]
    .map(([, name = '']) => name[0]?.toLowerCase() + name.slice(1))
    .filter((kind) => kind !== 'undefined');
  const known = new Set(Object.keys(SECTION_SCHEMAS));
  return kinds
    .filter((kind) => !known.has(kind))
    .map(
      (kind) => `the Section union has "${kind}", SECTION_SCHEMAS does not. Add a schema for it.`,
    );
}

function checkTree(): string[] {
  const problems: string[] = checkSchemaCoverage();
  const files = jsonFiles(CONTENT).sort();
  let checked = 0;
  for (const path of files) {
    const name = relative(ROOT, path);
    const match = schemaFor(path);
    if (!match) {
      problems.push(
        `${name}: no schema. Add one in scripts/lib/content-schema.ts, or the file is unused.`,
      );
      continue;
    }
    const value = read(path);
    checked += 1;
    for (const problem of validate(value, match.schema)) problems.push(`${name}: ${problem}`);
    // A language twin of a file whose type is `typeof` the English one: same keys, or the page
    // reads a field that does not exist there.
    const twin = englishTwin(path);
    if (
      twin &&
      (match.name === 'featureCopy' || match.name === 'services' || match.name === 'pricing')
    ) {
      const expected =
        match.name === 'featureCopy' ? read(twin) : (read(twin) as { labels: unknown }).labels;
      const actual = match.name === 'featureCopy' ? value : (value as { labels: unknown }).labels;
      const where = match.name === 'featureCopy' ? '' : 'labels.';
      for (const problem of compareKeyTrees(actual, expected, ''))
        problems.push(`${name}: ${where}${problem}`);
    }
  }
  console.log(
    `Content schema: ${checked} files checked against ${Object.keys(FILE_SCHEMAS).length} schemas.`,
  );
  return problems;
}

function checkOneFile(file: string, as: string): string[] {
  const schema = FILE_SCHEMAS[as];
  if (!schema)
    throw new Error(`Unknown schema "${as}". Known: ${Object.keys(FILE_SCHEMAS).join(', ')}`);
  return validate(read(file), schema).map((problem) => `${file}: ${problem}`);
}

const args = process.argv.slice(2);
const fileArg = args.indexOf('--file');
const asArg = args.indexOf('--as');
const problems =
  fileArg >= 0 && asArg >= 0
    ? checkOneFile(args[fileArg + 1] ?? '', args[asArg + 1] ?? '')
    : checkTree();

if (problems.length > 0) {
  console.error(`\n✖ ${problems.length} content problem(s):\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  console.error('\nFix the content file, or widen the schema in scripts/lib/content-schema.ts.\n');
  process.exit(1);
}
console.log('Content schema check passed.');
