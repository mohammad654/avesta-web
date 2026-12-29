/**
 * Builds a second copy of the site into `tmp/form-fixture/browser` with the Web3Forms access key
 * blanked back to a placeholder, for `tests/e2e/forms-no-key.spec.ts`.
 *
 * Whether the site can send is decided at build time: the key is baked into the JavaScript bundle
 * and the service origin into the `connect-src` and `form-action` of `_headers`. So the only
 * honest way to drive the no-key branch in a browser — the branch the launch bar depends on, where
 * the form must offer the address instead of pretending to send — is to build a site without one.
 * Nothing in that build can post anywhere, with or without a mock.
 *
 *   npx tsx scripts/build-form-fixture.ts     (or: npm run e2e:forms)
 *
 * `content/site.json` is restored before this script exits, whichever way it exits.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/site';

/** What an unfilled key looks like in content: the token itself, as site.json ships it. */
const BLANK_KEY = '[WEB3FORMS_KEY]';
const OUT = join(ROOT, 'tmp/form-fixture');
const SITE = join(ROOT, 'content/site.json');
const BACKUP = join(ROOT, 'tmp/site.json.before-form-fixture');

mkdirSync(join(ROOT, 'tmp'), { recursive: true });
copyFileSync(SITE, BACKUP);
let restored = false;
const restore = (): void => {
  if (restored) return;
  restored = true;
  copyFileSync(BACKUP, SITE);
  rmSync(BACKUP, { force: true });
};
process.on('exit', restore);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    restore();
    process.exit(1);
  });
}

try {
  const site = JSON.parse(readFileSync(SITE, 'utf8')) as { placeholders: Record<string, string> };
  delete site.placeholders['WEB3FORMS_KEY'];
  writeFileSync(SITE, `${JSON.stringify(site, null, 2)}\n`);
  rmSync(OUT, { recursive: true, force: true });
  execFileSync('npx', ['ng', 'build', '--output-path', OUT], { stdio: 'inherit', cwd: ROOT });
  execFileSync('npx', ['tsx', join(import.meta.dirname, 'postbuild.ts')], {
    stdio: 'inherit',
    cwd: ROOT,
    env: { ...process.env, DIST_DIR: join(OUT, 'browser') },
  });
} finally {
  restore();
}
console.log(`\nForm fixture built in ${OUT}/browser with the access key left as ${BLANK_KEY}`);
