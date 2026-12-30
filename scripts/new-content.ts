/**
 * Creates a content file from its template in every site language (prompt 13.1):
 *
 *   npm run new:service -- my-service
 *   npm run new:case -- my-case-study
 *   npm run new:post -- my-blog-post
 *
 * Templates live in content/templates/. `{{slug}}` and `{{date}}` are filled in; everything else
 * is left for you (or an AI assistant) to write. Run `npm run check` afterwards.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CONTENT, ROOT, SiteJson, readJson } from './lib/site';

const KINDS = {
  service: { template: 'service.json', folder: 'services', ext: '.json' },
  case: { template: 'case.json', folder: 'work', ext: '.json' },
  post: { template: 'post.md', folder: 'insights', ext: '.md' },
} as const;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const [kind, slug] = process.argv.slice(2);
const spec = KINDS[kind as keyof typeof KINDS];
if (!spec) fail(`Unknown kind "${kind}". Use one of: ${Object.keys(KINDS).join(', ')}.`);
if (!slug || !SLUG.test(slug)) {
  fail(`Give a slug in lower-case-with-dashes, for example: npm run new:${kind} -- my-new-page`);
}

const template = join(CONTENT, 'templates', spec.template);
if (!existsSync(template)) fail(`Template ${relative(ROOT, template)} does not exist yet.`);

const languages = readJson<SiteJson>(join(CONTENT, 'site.json')).settings.languages ?? ['en'];
const targets = languages.map((lang) => join(CONTENT, lang, spec.folder, slug + spec.ext));
const existing = targets.filter((file) => existsSync(file));
if (existing.length) fail(`Already exists: ${existing.map((f) => relative(ROOT, f)).join(', ')}`);

const today = new Date().toISOString().slice(0, 10);
const text = readFileSync(template, 'utf8')
  .replaceAll('{{slug}}', slug)
  .replaceAll('{{date}}', today);
for (const file of targets) {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, text);
  console.log(`created ${relative(ROOT, file)}`);
}
console.log('\nFill in the new files, then run `npm run check`.');

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
