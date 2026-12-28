import { defineConfig } from '@playwright/test';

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
  use: { baseURL: remote ?? 'http://localhost:4300', channel: 'chrome' },
  webServer: remote
    ? undefined
    : {
        command: 'npx tsx scripts/serve-dist.ts',
        url: 'http://localhost:4300/',
        reuseExistingServer: !process.env['CI'],
        env: { PORT: '4300' },
      },
});
