/**
 * Loads the smoke-test environment from ~/.wapee-e2e/<env>.env (git-ignored, outside the repo)
 * and refuses to run when the keys do not belong to the expected Supabase project.
 * Never prints a value: errors name the variable only.
 */
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const STATE_DIR = process.env.SMOKE_STATE_DIR ?? join(homedir(), '.wapee-e2e');

export const ENVS = {
  prod: {
    ref: 'bvnurpuqrcwfqguxniio',
    siteUrl: 'https://wapee.online',
    polarApi: 'https://api.polar.sh/v1',
    /** Real delivery is expected: a non-delivered email is a FAIL. */
    emailIsInfo: false,
  },
  dev: {
    ref: 'rfuovquhultjydtswtqf',
    siteUrl: 'http://localhost:8090',
    polarApi: 'https://sandbox-api.polar.sh/v1',
    /** DEV's Resend sender refuses outside addresses: email results are reported as INFO. */
    emailIsInfo: true,
    /** Local web build served like Vercel (scripts/e2e/serve-dist.mjs). */
    distDir: join(STATE_DIR, 'web-dist'),
    port: 8090,
  },
};

const REQUIRED = [
  'SMOKE_SUPABASE_URL',
  'SMOKE_SUPABASE_ANON_KEY',
  'SMOKE_SUPABASE_SERVICE_ROLE_KEY',
  'SMOKE_EMAIL_BASE',
];

function parseEnvFile(path) {
  const out = {};
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // Inline comments after a value: `KEY=value   # note`.
    value = value.replace(/\s+#.*$/, '').replace(/^["']|["']$/g, '');
    out[key] = value;
  }
  return out;
}

/** Decodes a JWT payload without verifying it (only to check which project / role a key is for). */
function jwtPayload(token) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function loadEnv(name) {
  const base = ENVS[name];
  if (!base) throw new Error(`Unknown --env=${name} (use prod or dev)`);
  const file = join(STATE_DIR, `${name}.env`);
  if (!existsSync(file))
    throw new Error(`Missing ${file}. See docs/e2e/smoke-prod.md for the variable names.`);
  const vars = parseEnvFile(file);

  const missing = REQUIRED.filter((k) => !vars[k]);
  if (missing.length) throw new Error(`${file} is missing: ${missing.join(', ')}`);

  if (!vars.SMOKE_SUPABASE_URL.includes(`https://${base.ref}.supabase.co`)) {
    throw new Error(`STOP: SMOKE_SUPABASE_URL is not the ${name} project (${base.ref}).`);
  }
  for (const [key, role] of [
    ['SMOKE_SUPABASE_ANON_KEY', 'anon'],
    ['SMOKE_SUPABASE_SERVICE_ROLE_KEY', 'service_role'],
  ]) {
    const payload = jwtPayload(vars[key]);
    // New-style sb_publishable_/sb_secret_ keys carry no ref; the URL check above covers them.
    if (payload && (payload.ref !== base.ref || payload.role !== role)) {
      throw new Error(`STOP: ${key} is not a ${role} key for the ${name} project.`);
    }
  }
  const emailBase = vars.SMOKE_EMAIL_BASE.toLowerCase();
  if (!/^[a-z0-9._-]+@gmail\.com$/.test(emailBase)) {
    throw new Error('SMOKE_EMAIL_BASE must be a plain Gmail address (no +tag).');
  }

  return {
    name,
    ...base,
    siteUrl: vars.SMOKE_SITE_URL || base.siteUrl,
    supabaseUrl: vars.SMOKE_SUPABASE_URL.replace(/\/$/, ''),
    anonKey: vars.SMOKE_SUPABASE_ANON_KEY,
    serviceKey: vars.SMOKE_SUPABASE_SERVICE_ROLE_KEY,
    resendReadKey: vars.SMOKE_RESEND_READ_KEY || null,
    /** Optional: Polar organization token (production on prod, sandbox on DEV) for step 2c. */
    polarToken: vars.SMOKE_POLAR_TOKEN || null,
    emailBase,
    superAdmin:
      vars.SMOKE_SUPER_ADMIN_EMAIL && vars.SMOKE_SUPER_ADMIN_PASSWORD
        ? { email: vars.SMOKE_SUPER_ADMIN_EMAIL, password: vars.SMOKE_SUPER_ADMIN_PASSWORD }
        : null,
  };
}
