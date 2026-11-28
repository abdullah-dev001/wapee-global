/**
 * Every id a run creates is written to ~/.wapee-e2e/runs/<env>-<stamp>.json the moment it exists,
 * so `--cleanup-only` can finish a run that crashed. Holds ids and test emails only, no secrets.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STATE_DIR } from './env.mjs';

const RUNS_DIR = join(STATE_DIR, 'runs');

export function createManifest(envName, stamp) {
  mkdirSync(RUNS_DIR, { recursive: true, mode: 0o700 });
  const path = join(RUNS_DIR, `${envName}-${stamp}.json`);
  const data = { env: envName, stamp, startedAt: new Date().toISOString(), cleaned: false };
  const save = () => writeFileSync(path, JSON.stringify(data, null, 2), { mode: 0o600 });
  save();
  return {
    path,
    data,
    set(patch) {
      Object.assign(data, patch);
      save();
    },
  };
}

export function loadManifest(path) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  return {
    path,
    data,
    set(patch) {
      Object.assign(data, patch);
      writeFileSync(path, JSON.stringify(data, null, 2), { mode: 0o600 });
    },
  };
}

/** Manifests of this env that were never cleaned (newest first). */
export function uncleanedManifests(envName) {
  let files = [];
  try {
    files = readdirSync(RUNS_DIR).filter((f) => f.startsWith(`${envName}-`) && f.endsWith('.json'));
  } catch {
    return [];
  }
  return files
    .sort()
    .reverse()
    .map((f) => join(RUNS_DIR, f))
    .filter((p) => !JSON.parse(readFileSync(p, 'utf8')).cleaned);
}
