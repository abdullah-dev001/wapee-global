/**
 * Step 10 — writes qa-results/smoke-<env>-<date>-<time>.md (git-ignored) and returns the one-line summary.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export const RESULTS_DIR = join(process.cwd(), 'qa-results');

export function artifactsDir(envName, stamp) {
  const dir = join(RESULTS_DIR, `smoke-${envName}-${stamp.slice(0, 8)}-${stamp.slice(8, 14)}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

const icon = {
  PASS: 'PASS',
  FAIL: 'FAIL',
  INFO: 'INFO',
  SKIP: 'SKIP',
  'NOT COVERED': 'NOT COVERED',
};

export function summaryLine(envName, results, totalMs) {
  const n = (s) => results.filter((r) => r.status === s).length;
  const failed = results.filter((r) => r.status === 'FAIL');
  const known = results.flatMap((r) =>
    r.checks.filter((c) => !c.ok && c.knownBug).map((c) => c.knownBug),
  );
  const verdict = failed.length ? 'FAIL' : 'PASS';
  const parts = [
    `${n('PASS')} pass`,
    n('INFO') && `${n('INFO')} info`,
    n('SKIP') && `${n('SKIP')} skipped`,
    failed.length && `${failed.length} fail`,
  ]
    .filter(Boolean)
    .join(', ');
  const tail = failed.length
    ? ` — failed: ${failed.map((r) => `${r.id} ${r.name}`).join('; ')}`
    : '';
  const bugs = known.length ? ` — known bugs seen: ${[...new Set(known)].join(', ')}` : '';
  return `Smoke ${envName.toUpperCase()} ${verdict}: ${parts} (${Math.round(totalMs / 1000)} s)${tail}${bugs}`;
}

export function writeReport({ env, stamp, results, totalMs, snapshot, flags }) {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const date = new Date();
  const file = join(RESULTS_DIR, `smoke-${env.name}-${stamp.slice(0, 8)}-${stamp.slice(8, 14)}.md`);
  const summary = summaryLine(env.name, results, totalMs);
  const lines = [
    `# Smoke test — ${env.name.toUpperCase()} — ${date.toISOString()}`,
    '',
    `**${summary}**`,
    '',
    `Site: ${env.siteUrl} · Supabase project: ${env.ref} · flags: ${flags.join(' ') || 'none'}`,
    env.emailIsInfo
      ? 'Email delivery checks are INFO on this environment (the DEV Resend sender refuses outside addresses).'
      : '',
    '',
    '| # | Step | Result | Time | Details |',
    '|---|---|---|---|---|',
  ];
  for (const r of results) {
    const mark = (c) =>
      c.ok ? '✔' : c.knownBug ? `⚠ known bug ${c.knownBug} —` : c.info ? 'ℹ' : '✘';
    const details = [
      ...r.checks.map((c) => `${mark(c)} ${c.name}${c.detail ? `: ${c.detail}` : ''}`),
      ...r.notes,
    ]
      .concat(r.error ? [`Error: ${r.error}`] : [])
      .concat(r.screenshot ? [`Screenshot: ${relative(RESULTS_DIR, r.screenshot)}`] : [])
      .join('<br>')
      .replace(/\|/g, '\\|');
    lines.push(
      `| ${r.id} | ${r.name} | ${icon[r.status] ?? r.status} | ${(r.ms / 1000).toFixed(1)} s | ${details} |`,
    );
  }
  if (snapshot) {
    lines.push(
      '',
      '## Row counts before and after (whole database)',
      '',
      '| Table | Before | After | |',
      '|---|---|---|---|',
    );
    for (const key of Object.keys(snapshot.before)) {
      const d = snapshot.diff.diffs.find((x) => x.table === key);
      const mark = d ? (d.expected ? 'expected leftover' : '**changed**') : 'same';
      lines.push(`| ${key} | ${snapshot.before[key]} | ${snapshot.after[key] ?? '—'} | ${mark} |`);
    }
    lines.push(
      '',
      'Expected leftovers by design: one `erasure_log` row (ids and counts only), hashed `public_request_attempts` rows (purged after 7 days), the account-deletion audit row. On a database with real users, other changes can be their normal activity.',
    );
  }
  lines.push(
    '',
    'Test data: business name `ZZ Test <stamp>`, slug `zz-test-<stamp>`, emails `+zz…@gmail.com`. No password or key is written here.',
  );
  writeFileSync(file, `${lines.filter((l) => l !== null).join('\n')}\n`);
  return { file, summary };
}
