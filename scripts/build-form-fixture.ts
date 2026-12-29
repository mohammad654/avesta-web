/**
 * Builds a second copy of the site into `tmp/form-fixture/browser` with [FORM_ENDPOINT] filled
 * in, for `tests/e2e/forms-endpoint.spec.ts`.
 *
 * The endpoint is baked into the JavaScript bundle *and* into the `connect-src` and `form-action`
 * of `_headers`, so the only honest way to drive a real send in a browser is to build a site that
 * has one. The host is `.invalid`, which can never resolve: every test in that file mocks it with
 * `page.route`, and nothing can reach a real form service even if a mock were forgotten.
 *
 *   npx tsx scripts/build-form-fixture.ts     (or: npm run e2e:forms)
 *
 * `content/site.json` is restored before this script exits, whichever way it exits.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/site';

/** Keep in step with `ENDPOINT` in tests/e2e/forms-endpoint.spec.ts. */
const FIXTURE_ENDPOINT = 'https://forms.test.invalid/avesta';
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
  site.placeholders['FORM_ENDPOINT'] = FIXTURE_ENDPOINT;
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
console.log(`\nForm fixture built in ${OUT}/browser with endpoint ${FIXTURE_ENDPOINT}`);
