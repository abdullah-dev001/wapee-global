/**
 * Step 9 — remove everything the run created, through the app's own paths:
 *   1. the owner erases the business (Edge Function `gdpr`, action erase_business, typed name),
 *   2. the owner deletes their account (Edge Function `account`, password re-check).
 * Admin fallbacks only for rows that pass the zz-test- / +zz checks. Then the before/after
 * row-count snapshot proves nothing else changed (apart from the documented leftovers).
 */
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { removeDemo } from '../../demo/manage.mjs';
import { SLUG_PREFIX, assertTestBusiness, assertTestEmail } from './safety.mjs';

/** Tables counted before and after a run. All are tenant tables or ledgers a run touches. */
export const SNAPSHOT_TABLES = [
  'businesses',
  'branches',
  'business_members',
  'profiles',
  'services',
  'staff_profiles',
  'clients',
  'appointments',
  'booking_manage_tokens',
  'invoices',
  'invoice_payments',
  'message_outbox',
  'messages',
  'review_requests',
  'reviews',
  'audit_logs',
  'erasure_log',
  'public_request_attempts',
  'booking_chat_settings',
  'booking_chat_messages',
];

/**
 * Rows that are expected to stay after a clean run (by design, not leaks):
 * one erasure_log row (ids + counts only); hashed rate-limit rows (purged after 7 days by cron);
 * the account-deletion audit row (no business, keeps the deleted user id only).
 */
export const EXPECTED_LEFTOVERS = {
  erasure_log: 1,
  public_request_attempts: null,
  audit_logs: null,
};

export async function snapshot(admin) {
  const counts = {};
  for (const table of SNAPSHOT_TABLES) {
    const { count, error } = await admin.from(table).select('*', { count: 'exact', head: true });
    counts[table] = error ? `error:${error.code ?? 'unknown'}` : count;
  }
  const users = await countAuthUsers(admin);
  counts['auth.users'] = users;
  return counts;
}

async function countAuthUsers(admin) {
  let total = 0;
  for (let page = 1; page < 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return `error:${error.code ?? 'unknown'}`;
    total += data.users.length;
    if (data.users.length < 1000) break;
  }
  return total;
}

/**
 * Compare two snapshots; returns { ok, diffs: [{table, before, after, expected}] }.
 * `overrides` replaces an expected leftover for this run (e.g. erasure_log: 2 when the demo step ran).
 */
export function compareSnapshots(before, after, overrides = {}) {
  const diffs = [];
  for (const key of Object.keys(before)) {
    const b = before[key];
    const a = after[key];
    if (a === b) continue;
    const exp = key in overrides ? overrides[key] : EXPECTED_LEFTOVERS[key];
    const isExpected =
      typeof a === 'number' && typeof b === 'number' && a > b && (exp === null || a - b === exp);
    diffs.push({ table: key, before: b, after: a, expected: isExpected });
  }
  return { ok: diffs.every((d) => d.expected), diffs };
}

async function signInOwner(env, email, password) {
  const client = createClient(env.supabaseUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`owner sign-in for cleanup: ${error.code ?? error.message}`);
  return client;
}

async function invoke(client, fn, body) {
  const { data, error } = await client.functions.invoke(fn, { body });
  if (error) {
    let code = error.message;
    try {
      code = (await error.context.json()).code ?? code;
    } catch {
      /* no JSON body */
    }
    throw new Error(`${fn}: ${code}`);
  }
  return data;
}

export async function cleanup(ctx) {
  const { env, admin, manifest } = ctx;
  const m = manifest.data;
  const done = [];
  // Step 8b's demo, if the run stopped before the step deleted it (zz-test- demos only).
  if (m.demoSlug && !m.demoDeleted && m.demoSlug.startsWith(SLUG_PREFIX)) {
    const { data: demoBiz } = await admin
      .from('businesses')
      .select('id, is_demo')
      .eq('slug', m.demoSlug)
      .maybeSingle();
    if (demoBiz?.is_demo) {
      await removeDemo({ env, admin, slug: m.demoSlug });
      done.push(`demo ${m.demoSlug} deleted`);
    }
    manifest.set({ demoDeleted: true });
  }
  if (!m.userId && m.ownerEmail) {
    // The run stopped before it read the id: look the test account up by its +zz email.
    assertTestEmail(m.ownerEmail, env.emailBase);
    const { data } = await admin
      .from('profiles')
      .select('id')
      .eq('email', m.ownerEmail)
      .maybeSingle();
    if (data?.id) manifest.set({ userId: data.id });
  }
  if (!m.userId && !m.businessId) {
    ctx.note('Nothing to clean (no user or business was created)');
    manifest.set({ cleaned: true });
    return done;
  }

  // The owner's password lives in memory only; after a crash (--cleanup-only) give the TEST user
  // a fresh one so the business can still be erased through the app's own path.
  let password = ctx.owner?.password;
  let email = ctx.owner?.email ?? m.ownerEmail;
  if (m.userId) {
    const { data } = await admin.auth.admin.getUserById(m.userId);
    if (data?.user) {
      assertTestEmail(data.user.email, env.emailBase);
      email = data.user.email;
      if (!password) {
        password = `${randomBytes(18).toString('base64url')}aA1!`;
        const { error } = await admin.auth.admin.updateUserById(m.userId, { password });
        if (error) throw new Error(`reset test password: ${error.code ?? error.message}`);
      }
    }
  }

  if (m.businessId) {
    const { data: biz } = await admin
      .from('businesses')
      .select('id, name, slug')
      .eq('id', m.businessId)
      .maybeSingle();
    if (biz) {
      assertTestBusiness(biz);
      const owner = await signInOwner(env, email, password);
      const out = await invoke(owner, 'gdpr', {
        action: 'erase_business',
        business_id: biz.id,
        confirm_name: biz.name,
      });
      if (out && out.ok === false) throw new Error(`erase_business refused: ${out.code}`);
      const { data: still } = await admin
        .from('businesses')
        .select('id')
        .eq('id', biz.id)
        .maybeSingle();
      if (still) throw new Error('Business still exists after erase');
      done.push(`business ${biz.slug} erased`);
      await owner.auth.signOut();
    } else {
      done.push('business already gone');
    }
  }

  if (m.userId) {
    const { data } = await admin.auth.admin.getUserById(m.userId);
    if (data?.user) {
      assertTestEmail(data.user.email, env.emailBase);
      try {
        const owner = await signInOwner(env, email, password);
        await invoke(owner, 'account', { action: 'delete', password, confirm_email: email });
        done.push('owner account deleted (account function)');
      } catch (e) {
        ctx.note(`account function failed (${e.message}); using the admin fallback`);
        const { error } = await admin.auth.admin.deleteUser(m.userId);
        if (error) throw new Error(`admin deleteUser: ${error.code ?? error.message}`);
        done.push('owner account deleted (admin fallback)');
      }
      const { data: gone } = await admin.auth.admin.getUserById(m.userId);
      if (gone?.user) throw new Error('Owner account still exists after delete');
    } else {
      done.push('owner account already gone');
    }
  }

  manifest.set({ cleaned: true, cleanedAt: new Date().toISOString() });
  return done;
}
