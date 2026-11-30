/**
 * demo:claim, demo:delete, demo:list. Every write goes through the app's own paths:
 *   claim  : the demo owner adds the real owner as Owner (add_member_by_email; its "you were
 *            added" email is skipped as stale once the membership is active), the real owner's
 *            account joins (claim_pending_memberships),
 *            `demo_claim` clears the flag and starts a normal 14-day trial, the normal password-reset
 *            email goes out, and the demo owner deletes their own account (`account` function).
 *   delete : the demo owner erases the business (`gdpr` erase_business) and deletes the account.
 * Both refuse anything that is not a demo.
 */
import { demoOwnerEmail } from './demoFile.mjs';
import {
  anonClient,
  businessBySlug,
  ensureDemoOwner,
  fail,
  findUserId,
  fmtDate,
  invoke,
  logCredentials,
  must,
  newPassword,
  setup,
  signIn,
} from './lib.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function needSlug(args) {
  if (!args.slug || args.slug === true) fail('--slug <slug> is required');
  return String(args.slug).toLowerCase();
}

async function demoBusiness(admin, slug) {
  const biz = await businessBySlug(admin, slug);
  if (!biz || biz.deleted_at) fail(`No business with slug "${slug}".`);
  if (!biz.is_demo)
    fail(`"${slug}" is not a demo (already claimed, or a real business). Nothing changed.`);
  return biz;
}

/** Signs in as the demo owner with a fresh password (logged privately). */
async function demoOwnerSession(env, admin, slug) {
  const email = demoOwnerEmail(slug);
  const userId = await findUserId(admin, email);
  if (!userId) return null;
  const owner = await ensureDemoOwner(admin, { email, fullName: null, envName: env.name, slug });
  return { ...owner, client: await signIn(env, email, owner.password) };
}

export async function claimDemo(args) {
  const slug = needSlug(args);
  const email = typeof args.email === 'string' ? args.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) fail('--email <real owner email> is required');
  if (email.endsWith('@gmail.com') && email.startsWith('wapeeglobal+demo-'))
    fail('That is a demo owner address.');
  const { env, admin } = setup(args);
  const biz = await demoBusiness(admin, slug);

  if (await findUserId(admin, email)) {
    fail(
      `${email} already has an account. demo:claim only hands a demo to a NEW account. Nothing changed.`,
    );
  }
  const demoOwner = await demoOwnerSession(env, admin, slug);
  if (!demoOwner) fail(`Demo owner ${demoOwnerEmail(slug)} not found. Nothing changed.`);

  // 1. The real owner's account: confirmed, random password nobody knows (they set their own
  //    through the reset email below).
  const tempPassword = newPassword();
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
  });
  if (error) fail(`create account for ${email}: ${error.code ?? error.message}`);
  const newUserId = created.user.id;
  logCredentials({
    envName: env.name,
    slug,
    email,
    userId: newUserId,
    note: 'claimed-owner (no password stored)',
  });

  // 2. Added as Owner by the demo owner (normal path).
  const owners = must(
    'owner role',
    await demoOwner.client.from('roles').select('id').is('business_id', null).eq('key', 'owner'),
  );
  must(
    'add_member_by_email',
    await demoOwner.client.rpc('add_member_by_email', {
      p_business_id: biz.id,
      p_email: email,
      p_role_id: owners[0].id,
    }),
  );
  const real = await signIn(env, email, tempPassword);
  must('claim_pending_memberships', await real.rpc('claim_pending_memberships'));
  await real.auth.signOut({ scope: 'global' });

  // 3. Not a demo any more: flag cleared, normal 14-day trial from today (service role only).
  const claim = must(
    'demo_claim',
    await admin.rpc('demo_claim', { p_business_id: biz.id, p_new_owner: newUserId }),
  );

  // 4. The normal "set your password" email (same call as the app's Forgot password screen).
  const reset = await anonClient(env).auth.resetPasswordForEmail(email, {
    redirectTo: `${env.siteUrl}/reset-password`,
  });
  if (reset.error)
    console.warn(
      `warning: reset email not sent (${reset.error.message}); ask them to use "Forgot password"`,
    );

  // 5. The demo owner leaves: their own account deletion (memberships, tokens, auth user).
  await invoke(demoOwner.client, 'account', {
    action: 'delete',
    password: demoOwner.password,
    confirm_email: demoOwner.email,
  });

  console.log(`\nClaimed "${biz.name}" for ${email} on ${env.name.toUpperCase()}`);
  console.log(`  Trial ends:   ${fmtDate(claim.trial_ends_at)} (14 days)`);
  console.log(`  Sign in:      ${env.siteUrl}/login (they set a password from the reset email)`);
  console.log(`  Website:      ${env.siteUrl}/${slug}  ·  Booking: ${env.siteUrl}/${slug}/book`);
  console.log('  Demo owner account deleted.');
}

export async function deleteDemo(args) {
  const slug = needSlug(args);
  const { env, admin } = setup(args);
  const name = await removeDemo({ env, admin, slug });
  console.log(`Deleted demo "${name}" (${slug}) and its demo owner on ${env.name.toUpperCase()}.`);
}

/** Erases a DEMO business and deletes its demo owner (CLI + smoke step). Returns the name. */
export async function removeDemo({ env, admin, slug }) {
  const biz = await demoBusiness(admin, slug);
  const demoOwner = await demoOwnerSession(env, admin, slug);
  if (!demoOwner)
    fail(`Demo owner ${demoOwnerEmail(slug)} not found; erase it from the super admin instead.`);

  await invoke(demoOwner.client, 'gdpr', {
    action: 'erase_business',
    business_id: biz.id,
    confirm_name: biz.name,
  });
  if (await businessBySlug(admin, slug)) fail('The business still exists after the erase.');
  await invoke(demoOwner.client, 'account', {
    action: 'delete',
    password: demoOwner.password,
    confirm_email: demoOwner.email,
  });
  return biz.name;
}

export async function listDemos(args) {
  const { env, admin } = setup(args);
  const live = must(
    'demos',
    await admin
      .from('businesses')
      .select('id, name, slug, created_at, demo_expires_at')
      .eq('is_demo', true)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
  );
  const claimedLog = must(
    'claimed',
    await admin.from('audit_logs').select('business_id, created_at').eq('action', 'demo.claimed'),
  );
  const claimedIds = [...new Set(claimedLog.map((r) => r.business_id).filter(Boolean))];
  const claimed = claimedIds.length
    ? must(
        'claimed businesses',
        await admin
          .from('businesses')
          .select('id, name, slug, created_at')
          .in('id', claimedIds)
          .is('deleted_at', null),
      )
    : [];

  const now = Date.now();
  const rows = [
    ...live.map((b) => ({
      name: b.name,
      slug: b.slug,
      created: fmtDate(b.created_at),
      expires: fmtDate(b.demo_expires_at),
      state: new Date(b.demo_expires_at).getTime() <= now ? 'expired' : 'live',
    })),
    ...claimed.map((b) => ({
      name: b.name,
      slug: b.slug,
      created: fmtDate(b.created_at),
      expires: '-',
      state: 'CLAIMED',
    })),
  ];
  console.log(`Demos on ${env.name.toUpperCase()}: ${rows.length}`);
  if (rows.length) console.table(rows);
}
