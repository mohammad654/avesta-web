/**
 * Runs after `ng build`: 404 page, sitemap, robots, security.txt, OG images, headers, then the
 * checks. Environment:
 *   STRICT_PLACEHOLDERS=true  fail on any [PLACEHOLDER] left in the output (production deploys)
 *   STAGING=1                 noindex robots.txt and X-Robots-Tag (preview deploys)
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const strict = process.env['STRICT_PLACEHOLDERS'] === 'true';
const steps: [string, string[]][] = [
  ['build-404.ts', []],
  ['build-sitemap.ts', []],
  ['build-security-txt.ts', []],
  ['build-og-images.ts', []],
  ['build-headers.ts', []],
  ['check-budgets.ts', []],
  ['check-copy-rules.ts', []],
  ['check-links.ts', []],
  ['check-placeholders.ts', strict ? ['--strict'] : []],
];
for (const [script, args] of steps) {
  console.log(`\n▶ ${script} ${args.join(' ')}`);
  execFileSync('npx', ['tsx', join(import.meta.dirname, script), ...args], { stdio: 'inherit' });
}
