/**
 * Shared helpers for the demo commands: environment, clients, the demo owner account, the
 * private credentials log. Keys come from ~/.wapee-e2e/<env>.env (same files and the same
 * project checks as the smoke test); nothing secret is ever printed.
 */
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { STATE_DIR, loadEnv } from '../e2e/smoke/env.mjs';

export const LOG_FILE = join(STATE_DIR, 'demos.log');

export class DemoError extends Error {}

/** Stops the command with a clear message (no stack trace for expected failures). */
export function fail(message) {
  throw new DemoError(message);
}

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      out._.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    if (eq > 0) out[a.slice(2, eq)] = a.slice(eq + 1);
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) out[a.slice(2)] = argv[(i += 1)];
    else out[a.slice(2)] = true;
  }
  return out;
}

export function setup(args) {
  const envName = args.env;
  if (envName !== 'dev' && envName !== 'prod') fail('--env=dev or --env=prod is required');
  const env = loadEnv(envName);
  const admin = createClient(env.supabaseUrl, env.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { env, admin };
}

export function anonClient(env) {
  return createClient(env.supabaseUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** `{data, error}` -> data, or a clear failure. Also fails on an RPC's `{ ok: false, code }`. */
export function must(label, { data, error }) {
  if (error) fail(`${label}: ${error.code ?? ''} ${error.message}`.trim());
  if (data && typeof data === 'object' && data.ok === false) {
    fail(`${label}: ${JSON.stringify(data)}`);
  }
  return data;
}

export const newPassword = () => `${randomBytes(18).toString('base64url')}aA1!`;

/** auth user id for an email (profiles.email is kept in sync with auth.users by a trigger). */
export async function findUserId(admin, email) {
  const { data, error } = await admin
    .from('profiles')
    .select('id')
    .eq('email', email.toLowerCase())
    .maybeSingle();
  if (error) fail(`profiles lookup: ${error.message}`);
  return data?.id ?? null;
}

/**
 * The demo owner: created confirmed (no email is sent), or reused with a NEW random password
 * (the old one is not stored anywhere we read). Credentials go to the private log only.
 */
export async function ensureDemoOwner(admin, { email, fullName, envName, slug }) {
  const password = newPassword();
  let userId = await findUserId(admin, email);
  if (userId) {
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) fail(`reset demo owner password: ${error.code ?? error.message}`);
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error) fail(`create demo owner: ${error.code ?? error.message}`);
    userId = data.user.id;
  }
  logCredentials({ envName, slug, email, password, userId });
  return { userId, email, password };
}

export async function signIn(env, email, password) {
  const client = anonClient(env);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) fail(`sign-in ${email}: ${error.code ?? error.message}`);
  return client;
}

/** Appends one line to ~/.wapee-e2e/demos.log (mode 600, outside the repo). */
export function logCredentials({ envName, slug, email, password, userId, note }) {
  if (!existsSync(STATE_DIR)) mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  const line = [
    new Date().toISOString(),
    `env=${envName}`,
    `slug=${slug}`,
    `email=${email}`,
    password ? `password=${password}` : null,
    userId ? `user=${userId}` : null,
    note ? `note=${note}` : null,
  ]
    .filter(Boolean)
    .join('  ');
  appendFileSync(LOG_FILE, `${line}\n`, { mode: 0o600 });
  chmodSync(LOG_FILE, 0o600);
}

/** Invokes an Edge Function as a signed-in user; returns data or fails with the function's code. */
export async function invoke(client, fn, body) {
  const { data, error } = await client.functions.invoke(fn, { body });
  if (error) {
    let code = error.message;
    try {
      code = (await error.context.json()).code ?? code;
    } catch {
      /* no JSON body */
    }
    fail(`${fn}: ${code}`);
  }
  if (data && data.ok === false) fail(`${fn}: ${data.code}`);
  return data;
}

/** A business by slug, with its demo flags (service key). */
export async function businessBySlug(admin, slug) {
  const { data, error } = await admin
    .from('businesses')
    .select('id, name, slug, is_demo, demo_expires_at, created_at, deleted_at')
    .eq('slug', slug)
    .maybeSingle();
  if (error) fail(`business lookup: ${error.message}`);
  return data;
}

export const fmtDate = (iso) => (iso ? new Date(iso).toISOString().slice(0, 10) : '-');
