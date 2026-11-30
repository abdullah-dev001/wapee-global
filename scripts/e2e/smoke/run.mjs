#!/usr/bin/env node
/**
 * End-to-end smoke test: signup → setup → public booking → emails → manage link → invoice →
 * (super admin) → cleanup → report. How-to: docs/e2e/smoke-prod.md.
 *
 *   npm run smoke:prod                       production (https://wapee.online)
 *   npm run smoke:prod -- --env=dev          DEV project, local web build on :8090
 *   npm run smoke:prod -- --with-admin       also check the business in /admin (writes an admin audit row)
 *   npm run smoke:prod -- --cleanup-only     finish cleanup of earlier runs that crashed
 *   npm run smoke:prod -- --headed           show the browser
 *   npm run smoke:prod -- --until=2b         stop after that step (cleanup still runs); for building steps
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { ariaDump, launch } from './browser.mjs';
import { cleanup, compareSnapshots, snapshot } from './cleanup.mjs';
import { loadEnv } from './env.mjs';
import { createManifest, loadManifest, uncleanedManifests } from './manifest.mjs';
import { artifactsDir, writeReport } from './report.mjs';
import { runStamp, signupBudget } from './safety.mjs';
import { STEPS } from './steps/index.mjs';

const out = (s) => process.stdout.write(`${s}\n`);
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const envName = (args.find((a) => a.startsWith('--env=')) ?? '--env=prod').slice(6);
const until = args.find((a) => a.startsWith('--until='))?.slice(8) ?? null;

const env = loadEnv(envName);
const admin = createClient(env.supabaseUrl, env.serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

if (flag('cleanup-only')) {
  const paths = uncleanedManifests(env.name);
  if (!paths.length) out(`No uncleaned ${env.name} runs.`);
  for (const p of paths) {
    const manifest = loadManifest(p);
    const ctx = { env, admin, manifest, note: (n) => out(`  ${n}`) };
    try {
      out(`${p}: ${(await cleanup(ctx)).join('; ') || 'nothing to do'}`);
    } catch (e) {
      out(`${p}: FAILED — ${e.message}`);
      process.exitCode = 1;
    }
  }
  process.exit();
}

const server = await ensureServer(env);
const stamp = runStamp();
const dir = artifactsDir(env.name, stamp);
const manifest = createManifest(env.name, stamp);
const browser = await launch({ headed: flag('headed') });
const ctx = {
  env,
  admin,
  browser,
  stamp,
  manifest,
  dir,
  withAdmin: flag('with-admin'),
  useSignup: signupBudget(),
  // Every key from the env file is redacted from anything written to disk.
  secrets: [
    env.anonKey,
    env.serviceKey,
    env.resendReadKey,
    env.polarToken,
    env.superAdmin?.password,
  ].filter(Boolean),
  note: () => {},
  check: () => {},
};
/** Every secret value the run knows is replaced before anything is written to disk. */
const redact = (text) =>
  ctx.secrets
    .reduce((t, s) => (s ? t.split(s).join('<redacted>') : t), String(text ?? ''))
    // Link tokens the run did not read itself (review / manage / form / portal links, auth fragments).
    .replace(/((?:#|[?&])(?:token|t|access_token|refresh_token)=)[^&\s"']+/g, '$1<redacted>');

const t0 = Date.now();
const results = [];
let snap = null;
try {
  snap = { before: await snapshot(admin) };
} catch (e) {
  out(`Snapshot before the run failed: ${e.message}`);
}

let stopped = false;
let passedUntil = false;
for (const step of STEPS) {
  const r = {
    id: step.id,
    name: step.name,
    status: 'PASS',
    ms: 0,
    checks: [],
    notes: [],
    error: null,
    screenshot: null,
  };
  results.push(r);
  if (passedUntil && !step.always) {
    r.status = 'SKIP';
    r.notes.push(`Skipped: --until=${until}`);
    continue;
  }
  const reachedUntil = until !== null && String(step.id) === until;
  const skipReason = step.skip?.(ctx);
  if (skipReason) {
    r.status = 'SKIP';
    r.notes.push(skipReason);
    if (reachedUntil) passedUntil = true; // a skipped --until step still ends the run there
    continue;
  }
  if (stopped && !step.always) {
    r.status = 'SKIP';
    r.notes.push('Skipped: an earlier critical step failed');
    if (reachedUntil) passedUntil = true;
    continue;
  }
  ctx.note = (n) => r.notes.push(n);
  // info: reported, never fails (e.g. email on DEV). knownBug: reported with its bug id, never fails.
  ctx.check = (name, ok, detail = '', { info = false, knownBug = null } = {}) => {
    r.checks.push({ name, ok, detail, info, knownBug });
    if (!ok && !info && !knownBug) r.status = 'FAIL';
  };
  const s = Date.now();
  out(`▶ ${step.id}. ${step.name}`);
  try {
    await step.run(ctx);
  } catch (e) {
    r.status = 'FAIL';
    r.error = redact(e.message.split('\n')[0]);
    await captureFailure(ctx, step, r);
    const { writeFileSync } = await import('node:fs');
    writeFileSync(join(ctx.dir, `step${step.id}.error.txt`), redact(e.stack ?? e.message));
  }
  if (r.status === 'PASS' && r.checks.length && r.checks.every((c) => c.info && !c.ok))
    r.status = 'INFO';
  if (r.status === 'FAIL' && step.critical) stopped = true;
  r.ms = Date.now() - s;
  out(`  ${r.status} (${(r.ms / 1000).toFixed(1)} s)${r.error ? ` — ${r.error}` : ''}`);
  if (until !== null && String(step.id) === until) passedUntil = true;
}

await browser.close().catch(() => {});
if (snap) {
  try {
    snap.after = await snapshot(admin);
    // The demo step (8b) erases a second business: one more erasure_log row.
    snap.diff = compareSnapshots(snap.before, snap.after, {
      erasure_log: 1 + (manifest.data.demoDeleted ? 1 : 0),
    });
    const cleanRow = results.find((x) => x.id === 9);
    if (cleanRow) {
      const unexpected = snap.diff.diffs.filter((d) => !d.expected);
      cleanRow.checks.push({
        name: 'Nothing else changed (row counts)',
        ok: unexpected.length === 0,
        detail: unexpected.length
          ? unexpected.map((d) => `${d.table} ${d.before}→${d.after}`).join(', ')
          : 'only expected leftovers',
        info: false,
      });
      if (unexpected.length) cleanRow.status = 'FAIL';
    }
  } catch (e) {
    out(`Snapshot after the run failed: ${e.message}`);
  }
}

const totalMs = Date.now() - t0;
const flags = ['--env=' + env.name, ctx.withAdmin ? '--with-admin' : ''].filter(Boolean);
const { file, summary } = writeReport({
  env,
  stamp,
  results,
  totalMs,
  snapshot: snap?.after ? snap : null,
  flags,
});
server?.kill();
out('');
out(summary);
out(`Report: ${file}`);
process.exit(results.some((r) => r.status === 'FAIL') ? 1 : 0);

async function captureFailure(c, step, r) {
  const page = c.lastPage;
  if (!page) return;
  try {
    const base = join(c.dir, `step${step.id}`);
    await page.screenshot({ path: `${base}.png`, fullPage: true });
    r.screenshot = `${base}.png`;
    const { writeFileSync } = await import('node:fs');
    writeFileSync(`${base}.aria.txt`, redact(`${page.url()}\n\n${await ariaDump(page)}`));
  } catch {
    /* the page may already be closed */
  }
}

/** DEV only: start the local web build if nothing is listening yet. */
async function ensureServer(e) {
  if (!e.distDir) return null;
  if (await reachable(e.siteUrl)) return null;
  if (!existsSync(e.distDir))
    throw new Error(`No local build at ${e.distDir}. Build it first (docs/e2e/smoke-prod.md).`);
  const child = spawn(
    process.execPath,
    [new URL('../serve-dist.mjs', import.meta.url).pathname, e.distDir, String(e.port)],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 40; i += 1) {
    if (await reachable(e.siteUrl)) return child;
    await new Promise((res) => setTimeout(res, 250));
  }
  child.kill();
  throw new Error(`Local server did not start on ${e.siteUrl}`);
}

async function reachable(url) {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}
