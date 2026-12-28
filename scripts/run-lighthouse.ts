/**
 * Lighthouse (mobile, simulated slow 4G) on every route in the sitemap, with the targets from
 * prompt 12A.4. Fails when any target is missed. Writes lighthouse/summary.json (a CI artifact,
 * and the source for the scores on the Avesta Web case study).
 *
 *   npm run lighthouse              local build, served like the CDN
 *   npm run lighthouse -- / /about  only these routes
 *   LH_BASE=https://example.com npm run lighthouse   a deployed site (nightly job)
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';
import { DIST, ROOT, domain } from './lib/site';

const LOCAL_PORT = '4310';
const MIN_SCORE = { performance: 95, accessibility: 100, 'best-practices': 100, seo: 100 };
const MAX_METRIC = {
  'largest-contentful-paint': 2000,
  'cumulative-layout-shift': 0.05,
  'total-blocking-time': 150,
};
const HOME_WEIGHT_KB = 500;
// These two audits need the real domain in canonical URLs and robots.txt.
const DOMAIN_AUDITS = new Set(['canonical', 'robots-txt']);

type Category = keyof typeof MIN_SCORE;
interface Row {
  path: string;
  scores: Record<Category, number>;
  lcpMs: number;
  cls: number;
  tbtMs: number;
  totalKb: number;
  skipped: string[];
  failures: string[];
}

const domainMissing = domain().includes('[');
const remoteBase = process.env['LH_BASE'];
const base = remoteBase ?? `http://localhost:${LOCAL_PORT}`;
const xml = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
const routes = [...xml.matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!);
const only = process.argv.slice(2);
const targets = only.length ? routes.filter((r) => only.includes(r)) : routes;

const server = remoteBase ? undefined : await startLocalServer();
const chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-sandbox'] });
const rows: Row[] = [];
try {
  for (const path of targets) {
    const result = await lighthouse(`${base}${path}`, { port: chrome.port, output: 'json' });
    if (!result) throw new Error(`Lighthouse returned no result for ${path}`);
    rows.push(evaluate(path, result.lhr));
    printRow(rows.at(-1)!);
  }
} finally {
  await chrome.kill();
  server?.kill();
}
mkdirSync(join(ROOT, 'lighthouse'), { recursive: true });
writeFileSync(join(ROOT, 'lighthouse/summary.json'), JSON.stringify(rows, null, 2));

const failed = rows.filter((r) => r.failures.length);
if (failed.length) {
  console.error(`\n${failed.length} route(s) missed a Lighthouse target. See FIXING.md.`);
  process.exit(1);
}
console.log(`\nAll ${rows.length} route(s) meet the Lighthouse targets.`);

type Lhr = NonNullable<Awaited<ReturnType<typeof lighthouse>>>['lhr'];

function evaluate(path: string, lhr: Lhr): Row {
  const audit = (id: string) => lhr.audits[id]?.numericValue ?? Number.NaN;
  const skipped = domainMissing ? failingAudits(lhr).filter((id) => DOMAIN_AUDITS.has(id)) : [];
  const scores = Object.fromEntries(
    (Object.keys(MIN_SCORE) as Category[]).map((cat) => [cat, categoryScore(lhr, cat, skipped)]),
  ) as Record<Category, number>;
  const row: Row = {
    path,
    scores,
    lcpMs: Math.round(audit('largest-contentful-paint')),
    cls: Number(audit('cumulative-layout-shift').toFixed(3)),
    tbtMs: Math.round(audit('total-blocking-time')),
    totalKb: Math.round(audit('total-byte-weight') / 1024),
    skipped,
    failures: [],
  };
  for (const [cat, min] of Object.entries(MIN_SCORE) as [Category, number][]) {
    if (scores[cat] < min) row.failures.push(`${cat} ${scores[cat]} < ${min}`);
  }
  for (const [id, max] of Object.entries(MAX_METRIC)) {
    if (audit(id) > max) row.failures.push(`${id} ${audit(id).toFixed(2)} > ${max}`);
  }
  if (path === '/' && row.totalKb > HOME_WEIGHT_KB) {
    row.failures.push(`home page weight ${row.totalKb} kB > ${HOME_WEIGHT_KB}`);
  }
  return row;
}

function failingAudits(lhr: Lhr): string[] {
  return Object.values(lhr.categories).flatMap((cat) =>
    cat.auditRefs
      .filter((ref) => ref.weight > 0 && (lhr.audits[ref.id]?.score ?? 1) < 1)
      .map((ref) => ref.id),
  );
}

/** Category score in percent, leaving out skipped audits (reported separately, never as a pass). */
function categoryScore(lhr: Lhr, cat: Category, skipped: string[]): number {
  const refs = lhr.categories[cat]!.auditRefs.filter(
    (r) => r.weight > 0 && !skipped.includes(r.id),
  );
  const weight = refs.reduce((sum, r) => sum + r.weight, 0);
  const score = refs.reduce((sum, r) => sum + r.weight * (lhr.audits[r.id]?.score ?? 1), 0);
  return weight ? Math.round((score / weight) * 100) : 100;
}

function printRow(row: Row): void {
  const s = row.scores;
  const scores = `${s.performance}/${s.accessibility}/${s['best-practices']}/${s.seo}`;
  const metrics = `LCP ${row.lcpMs} ms · CLS ${row.cls} · TBT ${row.tbtMs} ms · ${row.totalKb} kB`;
  console.log(`${row.failures.length ? 'FAIL' : 'pass'}  ${row.path}  ${scores}  ${metrics}`);
  if (row.skipped.length) console.log(`      skipped (DOMAIN not set): ${row.skipped.join(', ')}`);
  for (const failure of row.failures) console.log(`      ${failure}`);
}

async function startLocalServer() {
  const child = spawn('npx', ['tsx', join(ROOT, 'scripts/serve-dist.ts')], {
    env: { ...process.env, PORT: LOCAL_PORT },
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch(base)).ok) return child;
    } catch {
      // Server not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  child.kill();
  throw new Error(`Local server did not start on ${base}`);
}
