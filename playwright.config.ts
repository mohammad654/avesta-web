import { defineConfig, devices } from '@playwright/test';

/**
 * E2E against the built site (run `npm run build` first), served like the CDN serves it.
 * BASE_URL=https://… runs the same tests against a deployed site instead (post-deploy smoke).
 */
const remote = process.env['BASE_URL'];

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : [['list']],
  // No trace is kept for a passing test; a failing one keeps one, so `show-trace` works at once.
  use: { baseURL: remote ?? 'http://localhost:4300', trace: 'retain-on-failure' },
  /**
   * Chrome runs the whole suite. WebKit and Firefox run the main flows only (`@main` in
   * `tests/e2e/flows.spec.ts`): the second and third engine confirm the journeys, not the
   * Chrome-only checks such as network throttling or the pixel baselines.
   */
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } },
    {
      name: 'webkit',
      grep: /@main/,
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'firefox',
      grep: /@main/,
      use: { ...devices['Desktop Firefox'] },
    },
  ],
  webServer: remote
    ? undefined
    : {
        command: 'npx tsx scripts/serve-dist.ts',
        url: 'http://localhost:4300/',
        reuseExistingServer: !process.env['CI'],
        env: { PORT: '4300' },
      },
});
