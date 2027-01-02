/**
 * Builds a second copy of the site into `tmp/form-fixture/browser` with the form endpoint
 * blanked back to a placeholder, for `tests/e2e/forms-no-key.spec.ts`.
 *
 * Whether the site can send is decided at build time: the endpoint is baked into the JavaScript
 * bundle. So the only honest way to drive the cannot-send branch in a browser — where the form
 * must offer the address instead of pretending to send — is to build a site without one.
 *
 *   npx tsx scripts/build-form-fixture.ts     (or: npm run e2e:forms)
 *
 * `content/site.json` is restored before this script exits, whichever way it exits.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/site';

/** An unfilled endpoint looks like any open value in content: a bare token. */
const BLANK_ENDPOINT = '[FORM_ENDPOINT]';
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
  const site = JSON.parse(readFileSync(SITE, 'utf8')) as { settings: Record<string, unknown> };
  site.settings['formEndpoint'] = BLANK_ENDPOINT;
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
console.log(`\nForm fixture built in ${OUT}/browser with the endpoint left as ${BLANK_ENDPOINT}`);
