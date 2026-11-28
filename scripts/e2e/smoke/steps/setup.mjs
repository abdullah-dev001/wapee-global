/**
 * Step 2 — finish onboarding in the UI (United Kingdom → GBP / Europe/London), then add one service
 * (30 min, 25.50 → must be stored as 2550 minor units), add the owner as staff and give the location
 * and the staff member opening hours every day, so tomorrow has free slots.
 */
import { fill, open, pick, press, waitForText } from '../browser.mjs';
import { NAME_PREFIX, SLUG_PREFIX, assertTestBusiness } from '../safety.mjs';

export async function onboarding(ctx) {
  const { env, admin, stamp } = ctx;
  const page = ctx.ownerPage;
  ctx.lastPage = page;
  const name = `${NAME_PREFIX} ${stamp}`;
  const slug = `${SLUG_PREFIX}${stamp}`;
  ctx.biz = { name, slug };

  if (!page.url().includes('/onboarding')) await open(page, `${env.siteUrl}/onboarding`);
  await fill(page, 'Business name', name);
  await fill(page, 'Your booking address', slug);
  await waitForText(page, 'Available');
  await pick(page, 'What do you do?', 'Salon or barber');
  await press(page, 'Continue');

  await fill(page, 'Location name', 'London');
  const { count } = await pick(page, 'Country', 'United Kingdom', { hint: 'GBP' });
  // B-002 regression: ISO 3166-1 codes only, so one "United Kingdom" (GB).
  ctx.check(
    'Country list shows "United Kingdom" once',
    count === 1,
    count === 1 ? '' : `${count} entries (B-002)`,
  );
  await press(page, 'Create business');
  await page.waitForURL(/\/today/, { timeout: 45000 });

  const { data: biz, error } = await admin
    .from('businesses')
    .select('id, name, slug')
    .eq('slug', slug)
    .maybeSingle();
  if (error || !biz) throw new Error('Onboarding finished but the business row was not found');
  assertTestBusiness(biz);
  ctx.manifest.set({ businessId: biz.id });
  ctx.biz.id = biz.id;

  const { data: branch } = await admin
    .from('branches')
    .select('id, country_code, currency, timezone')
    .eq('business_id', biz.id)
    .maybeSingle();
  ctx.biz.branchId = branch?.id;
  ctx.biz.timezone = branch?.timezone;
  ctx.check(
    'Location is United Kingdom / GBP / Europe/London',
    branch?.country_code === 'GB' &&
      branch?.currency === 'GBP' &&
      branch?.timezone === 'Europe/London',
    branch ? `${branch.country_code} / ${branch.currency} / ${branch.timezone}` : 'no branch',
  );
}

/** Schedule → Opening hours: open every day (the editor's default is 09:00–17:00), Save. */
export async function openingHours(ctx) {
  const page = ctx.ownerPage;
  await open(page, `${ctx.env.siteUrl}/schedule`);
  const closed = page.getByRole('switch', { name: 'Closed' });
  await closed.nth(6).waitFor({ state: 'visible' });
  for (let i = 0; i < 7 && (await closed.count()) > 0; i += 1) await closed.first().click();
  await press(page, 'Save');
  await waitForText(page, 'saved');
  const { count } = await ctx.admin
    .from('branch_hours')
    .select('*', { count: 'exact', head: true })
    .eq('branch_id', ctx.biz.branchId);
  ctx.check('Opening hours saved for 7 days', count === 7, `${count} rows`);
}

/** Services → Add service: "Haircut", 30 min (default), 25.50, done by the owner. 25.50 must be 2550. */
export async function addService(ctx) {
  const page = ctx.ownerPage;
  await open(page, `${ctx.env.siteUrl}/services`);
  await press(page, 'Add service');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Haircut');
  // B-003 regression: too many decimals is refused with a clear message, never cut off.
  const priceField = dialog.getByLabel('Price', { exact: true });
  await priceField.fill('25.505');
  const refused = await dialog
    .getByText('GBP amounts can have at most 2 decimal places.')
    .waitFor({ state: 'visible', timeout: 5000 })
    .then(
      () => true,
      () => false,
    );
  ctx.check('Price with 3 decimals is refused with a clear message', refused);
  await priceField.fill('25.50');
  const who = dialog.getByRole('switch', { name: 'ZZ Test Owner' });
  if ((await who.getAttribute('aria-checked')) !== 'true') await who.click();
  await dialog.getByRole('button', { name: 'Add service', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });

  const { data: svc } = await ctx.admin
    .from('services')
    .select('id, duration_minutes, service_branches(price_minor, enabled), service_staff(staff_id)')
    .eq('business_id', ctx.biz.id)
    .maybeSingle();
  ctx.biz.serviceId = svc?.id;
  const price = svc?.service_branches?.[0]?.price_minor;
  ctx.check(
    'Service saved, 30 min',
    svc?.duration_minutes === 30,
    svc ? `${svc.duration_minutes} min` : 'not found',
  );
  ctx.check('Price 25.50 stored as 2550 minor units (GBP)', price === 2550, `stored ${price}`);
  ctx.check('Owner linked to the service', svc?.service_staff?.length === 1);
}

/** Staff → Schedule (the owner): open every day (default 09:00–17:00), Save. */
export async function staffHours(ctx) {
  const page = ctx.ownerPage;
  await open(page, `${ctx.env.siteUrl}/staff`);
  await page.getByRole('button', { name: 'Schedule', exact: true }).last().click();
  const dialog = page.getByRole('dialog');
  const closed = dialog.getByRole('switch', { name: 'Closed' });
  // The sheet animates in and loads the person's hours: wait for the 7 day switches.
  await closed.nth(6).waitFor({ state: 'visible' });
  for (let i = 0; i < 7 && (await closed.count()) > 0; i += 1) await closed.first().click();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await waitForText(page, 'saved');
  const { count } = await ctx.admin
    .from('staff_working_hours')
    .select('*', { count: 'exact', head: true })
    .eq('staff_id', ctx.biz.staffId);
  ctx.check('Staff working hours saved for 7 days', count === 7, `${count} rows`);

  const { data: bookable } = await ctx.admin.rpc('branch_is_bookable', {
    p_branch_id: ctx.biz.branchId,
  });
  ctx.check(
    'Location is bookable online',
    bookable?.bookable === true,
    bookable?.reasons?.join(', ') || '',
  );
}

/**
 * Settings → Booking → Advanced: customers may change or cancel until 1 hour before (default 24),
 * so the guest manage link can still reschedule and cancel tomorrow's booking.
 */
export async function bookingSettings(ctx) {
  const page = ctx.ownerPage;
  await open(page, `${ctx.env.siteUrl}/settings/booking`);
  await press(page, 'Advanced', { exact: false });
  const cutoff = page.getByLabel('Up until', { exact: true }).first();
  await cutoff.waitFor({ state: 'visible' });
  await cutoff.fill('1');
  // The stepper field commits its value on blur.
  await cutoff.press('Tab');
  await page
    .getByRole('button', { name: 'Save changes', exact: true })
    .and(page.locator(':not([aria-disabled="true"])'))
    .waitFor();
  await press(page, 'Save changes');
  await waitForText(page, 'Booking settings saved');
  const { data } = await ctx.admin
    .from('booking_settings')
    .select('cancel_cutoff_hours, customer_can_cancel')
    .eq('branch_id', ctx.biz.branchId)
    .maybeSingle();
  ctx.check(
    'Booking settings saved (change/cancel until 1 h before)',
    data?.cancel_cutoff_hours === 1 && data?.customer_can_cancel === true,
    data ? `${data.cancel_cutoff_hours} h` : 'not found',
  );
}

/** Today checklist → "Add me as staff". */
export async function addMeAsStaff(ctx) {
  const page = ctx.ownerPage;
  await open(page, `${ctx.env.siteUrl}/today`);
  await press(page, 'Add me as staff');
  await waitForText(page, 'You were added to your staff list');
  const { data } = await ctx.admin
    .from('staff_profiles')
    .select('id')
    .eq('business_id', ctx.biz.id);
  ctx.biz.staffId = data?.[0]?.id;
  ctx.check('Owner is a staff member', data?.length === 1, `${data?.length ?? 0} staff profiles`);
}
