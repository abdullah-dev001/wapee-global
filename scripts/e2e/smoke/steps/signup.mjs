/**
 * Step 1 — Signup through the real /signup screen, then past email confirmation without an inbox:
 * Supabase Auth must report the confirmation email as sent (`confirmation_sent_at`), and the admin
 * API generates the same confirmation link the email carries. The link is opened server-side and
 * its redirect (with the session in the #fragment) is loaded on the site under test.
 */
import { randomBytes } from 'node:crypto';
import { fill, newPage, open, press } from '../browser.mjs';
import { assertTestEmail, testEmail } from '../safety.mjs';

export async function signup(ctx) {
  const { env, admin, stamp } = ctx;
  const email = testEmail(env.emailBase, 'owner', stamp);
  // Kept in memory only for this run; never written or printed.
  const password = `${randomBytes(18).toString('base64url')}aA1!`;
  ctx.owner = { email, password };
  ctx.secrets.push(password);
  // Recorded before submitting, so cleanup can find the account even if the id is never read.
  ctx.manifest.set({ ownerEmail: email });
  ctx.useSignup();

  const page = await newPage(ctx.browser);
  ctx.ownerPage = page;
  ctx.lastPage = page;
  await open(page, `${env.siteUrl}/signup`);
  await fill(page, 'Your name', 'ZZ Test Owner');
  await fill(page, 'Email', email);
  await fill(page, 'Password', password);
  // All three must still hold their values just before submitting (hydration can wipe them).
  for (const [label, v] of [
    ['Your name', 'ZZ Test Owner'],
    ['Email', email],
    ['Password', password],
  ]) {
    if ((await page.getByLabel(label, { exact: true }).first().inputValue()) !== v)
      await fill(page, label, v);
  }
  await press(page, 'Create account');

  const outcome = await Promise.race([
    page.waitForURL(/\/verify/, { timeout: 30000 }).then(() => 'verify'),
    page
      .getByText('Too many attempts', { exact: false })
      .first()
      .waitFor({ timeout: 30000 })
      .then(() => 'rate_limited'),
  ]);

  let userId;
  if (outcome === 'rate_limited') {
    // DEV uses Supabase's built-in mailer (a few emails per hour). Production uses Resend SMTP,
    // so there this is a real failure.
    if (!env.emailIsInfo)
      throw new Error('Signup refused: "Too many attempts" (Auth email rate limit)');
    ctx.check(
      'Signup screen sent the confirmation email',
      false,
      'DEV built-in mailer rate limit; account created with the admin API instead',
      { info: true },
    );
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: false,
      user_metadata: { full_name: 'ZZ Test Owner' },
    });
    if (error) throw new Error(`admin createUser: ${error.code ?? error.message}`);
    userId = data.user.id;
    ctx.manifest.set({ userId });
  } else {
    // The account exists now: record it before anything else can fail.
    userId = await findUserId(admin, email);
    if (!userId)
      throw new Error('Signup screen moved on, but no auth user exists for the test email');
    ctx.manifest.set({ userId });

    const { data: got, error: getErr } = await admin.auth.admin.getUserById(userId);
    if (getErr) throw new Error(`getUserById: ${getErr.code ?? getErr.message}`);
    assertTestEmail(got.user.email, env.emailBase);
    const sentAt = got.user.confirmation_sent_at ? new Date(got.user.confirmation_sent_at) : null;
    const recent = !!sentAt && Date.now() - sentAt.getTime() < 10 * 60 * 1000;
    ctx.check(
      'Supabase Auth reported the confirmation email as sent',
      recent,
      sentAt ? sentAt.toISOString() : 'no confirmation_sent_at',
    );
    if (!recent)
      throw new Error('Supabase Auth did not report a confirmation email for this signup');
  }

  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({
    type: 'signup',
    email,
    password,
    options: { redirectTo: `${env.siteUrl}/verify` },
  });
  if (linkErr) throw new Error(`generateLink: ${linkErr.code ?? linkErr.message}`);

  const res = await fetch(link.properties.action_link, { redirect: 'manual' });
  const location = res.headers.get('location');
  if (!location || !location.includes('access_token=')) {
    throw new Error(`Confirmation link did not return a session (HTTP ${res.status})`);
  }
  // Keep path + query + fragment, but on the site under test (the allow-list may name another origin).
  const target = new URL(location);
  await page.goto(`${env.siteUrl}${target.pathname}${target.search}${target.hash}`, {
    waitUntil: 'networkidle',
  });
  await page.waitForURL(/\/onboarding/, { timeout: 30000 });

  const { data: after } = await admin.auth.admin.getUserById(userId);
  ctx.check(
    'Email confirmed through the generated link',
    !!after?.user?.email_confirmed_at,
    'landed on /onboarding',
  );
}

export async function findUserId(admin, email) {
  // profiles.email is kept in sync with auth.users by a trigger.
  for (let i = 0; i < 10; i += 1) {
    const { data } = await admin.from('profiles').select('id').eq('email', email).maybeSingle();
    if (data?.id) return data.id;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}
