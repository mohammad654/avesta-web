import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/**
 * E2E against the built site (run `npm run build` first), served like the CDN serves it.
 * BASE_URL=https://… runs the same tests against a deployed site instead (post-deploy smoke).
 */
const remote = process.env['BASE_URL'];
/** Parallel worktrees each need their own port, or one would test another's build. */
const port = process.env['E2E_PORT'] ?? '4300';
/**
 * `npm run e2e:forms` builds a second site in `tmp/form-fixture` with the Web3Forms access key
 * blanked and serves it on 4301, so `tests/e2e/forms-no-key.spec.ts` can drive the branch where
 * the form cannot send, with that build's own CSP. `npm run e2e` is unaffected: without the flag
 * there is no second server and no `no-key` project, so the suite can never run against a stale
 * fixture.
 */
const fixture = join(__dirname, 'tmp/form-fixture/browser');
const withFixture = !remote && !!process.env['FORM_FIXTURE'] && existsSync(fixture);
/** Only the `no-key` project may run this file: it needs the site built without a key. */
const FIXTURE_ONLY = ['**/forms-no-key.spec.ts'];

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : [['list']],
  // No trace is kept for a passing test; a failing one keeps one, so `show-trace` works at once.
  use: { baseURL: remote ?? `http://localhost:${port}`, trace: 'retain-on-failure' },
  /**
   * Chrome runs the whole suite. WebKit and Firefox run the main flows only (`@main` in
   * `tests/e2e/flows.spec.ts`): the second and third engine confirm the journeys, not the
   * Chrome-only checks such as network throttling or the pixel baselines. `iphone` runs the five
   * `@iphone` flows of `tests/e2e/pages.spec.ts` in WebKit at a phone size.
   */
  projects: [
    { name: 'chrome', testIgnore: FIXTURE_ONLY, grepInvert: /@iphone/, use: { channel: 'chrome' } },
    {
      name: 'webkit',
      grep: /@main/,
      testIgnore: FIXTURE_ONLY,
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'iphone',
      grep: /@iphone/,
      testIgnore: FIXTURE_ONLY,
      use: { ...devices['iPhone 13'] },
    },
    {
      name: 'firefox',
      grep: /@main/,
      testIgnore: FIXTURE_ONLY,
      use: { ...devices['Desktop Firefox'] },
    },
    ...(withFixture
      ? [
          {
            name: 'no-key',
            testMatch: /forms-no-key\.spec\.ts/,
            use: { channel: 'chrome', baseURL: 'http://localhost:4301' },
          },
        ]
      : []),
  ],
  webServer: remote
    ? undefined
    : [
        {
          command: 'npx tsx scripts/serve-dist.ts',
          url: `http://localhost:${port}/`,
          reuseExistingServer: !process.env['CI'],
          env: { PORT: port },
        },
        ...(withFixture
          ? [
              {
                command: 'npx tsx scripts/serve-dist.ts',
                url: 'http://localhost:4301/',
                reuseExistingServer: !process.env['CI'],
                env: { PORT: '4301', DIST_DIR: fixture },
              },
            ]
          : []),
      ],
});
