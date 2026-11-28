/**
 * Step 8 (only with --with-admin) — the super admin signs in with a password and finds the test
 * business in /admin. Side effects outside the test data (by design of the app): an
 * `admin.signed_in` audit row and a sign-in alert email to the super admin.
 */
import { fill, newPage, open, press, waitForText } from '../browser.mjs';

export function adminSkip(ctx) {
  if (!ctx.withAdmin) return 'Off by default (run with --with-admin)';
  if (!ctx.env.superAdmin) return 'SMOKE_SUPER_ADMIN_EMAIL / SMOKE_SUPER_ADMIN_PASSWORD not set';
  return null;
}

export async function superAdmin(ctx) {
  const { env } = ctx;
  ctx.secrets.push(env.superAdmin.password);
  const page = await newPage(ctx.browser);
  ctx.lastPage = page;
  await open(page, `${env.siteUrl}/login`);
  await fill(page, 'Email', env.superAdmin.email);
  await fill(page, 'Password', env.superAdmin.password);
  await press(page, 'Sign in');
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30000 });
  await open(page, `${env.siteUrl}/admin`);
  await page
    .getByRole('textbox', { name: /Search/ })
    .first()
    .fill(ctx.biz.slug);
  await waitForText(page, ctx.biz.name);
  ctx.check('Test business listed in /admin', true, ctx.biz.slug);
  await page.context().close();
}
