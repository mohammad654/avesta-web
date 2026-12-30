import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * Proves the build-time content schema (phase `angular`): the real content tree passes, and a
 * content file with a missing, misspelled or wrong-valued field fails the build and says where.
 * The broken file is committed on purpose: `tests/fixtures/broken-page.json`.
 */

const ROOT = join(__dirname, '..', '..');

function runCheck(args: string[]): { code: number; output: string } {
  try {
    const output = execFileSync('npx', ['tsx', 'scripts/check-content-schema.ts', ...args], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, output };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    return { code: failure.status ?? 1, output: `${failure.stdout ?? ''}${failure.stderr ?? ''}` };
  }
}

test('every content file matches its schema', () => {
  const { code, output } = runCheck([]);
  expect(output, 'content schema problems').toContain('Content schema check passed.');
  expect(code).toBe(0);
});

test('a broken content file fails the build and names every fault', () => {
  const { code, output } = runCheck(['--file', 'tests/fixtures/broken-page.json', '--as', 'page']);
  expect(code, 'the check must fail the build').toBe(1);
  for (const expected of [
    'seo.description: required field is missing',
    'seo.headline: unknown field',
    'sections[0] (hero).sub: required field is missing',
    'sections[0] (hero).ctas[0].variant: expected one of "primary" | "ghost" | "link", got "primary-gold"',
    '"accordion" is not a known kind',
  ]) {
    expect(output, `message for: ${expected}`).toContain(expected);
  }
});
