/**
 * Step 3 — a customer books on the public page in a fresh mobile browser (no session):
 * service → staff → tomorrow (branch timezone) → first free time → details → Confirm booking.
 * Step 4 — the booking is in the DB and in the owner's Calendar.
 */
import { newPage, open, press, waitForText } from '../browser.mjs';
import { testEmail } from '../safety.mjs';

/** yyyy-mm-dd in a timezone, `days` from now. */
export function localDate(timeZone, days = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(Date.now() + days * 864e5));
}

/**
 * Choose a date in a month-view calendar (booking page, manage page, new-appointment form):
 * step months by the heading ("November 2026"), never by whether a day button happens to be rendered.
 */
export async function chooseDate(scope, isoDate) {
  const target = new Date(`${isoDate}T12:00:00Z`);
  const heading = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(target);
  const months =
    /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/;
  for (let i = 0; i < 3; i += 1) {
    const shown = scope.getByText(months).first();
    await shown.waitFor({ state: 'visible' });
    const text = (await shown.innerText()).trim();
    if (text === heading) break;
    const shownDate = new Date(`${text} 12:00 UTC`);
    await scope
      .getByRole('button', { name: shownDate < target ? 'Next month' : 'Previous month' })
      .click();
    await scope.getByText(heading, { exact: true }).waitFor({ state: 'visible' });
  }
  await scope.getByRole('button', { name: isoDate, exact: true }).click();
}

/** A slot label ("5:00 PM" or "17:00") as 24h "HH:MM", the format the DB checks compare. */
export function to24h(label) {
  const m = /^(\d{1,2}):(\d\d)(?:\s*([AP])M)?$/i.exec(label.replace(/\s+/g, ' ').trim());
  if (!m) return label;
  let h = Number(m[1]) % (m[3] ? 12 : 24);
  if (m[3] && m[3].toUpperCase() === 'P') h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** First free time on the chosen day; returns it as 24h "HH:MM" (the label may be 12h). */
export async function firstFreeTime(page, { skip = 0 } = {}) {
  const times = page.getByRole('button', { name: /^\d{1,2}:\d\d(\s?[AP]M)?$/ });
  await times.first().waitFor({ state: 'visible' });
  const slot = times.nth(skip);
  const label = (await slot.innerText()).trim();
  await slot.click();
  return to24h(label);
}

export async function publicBooking(ctx) {
  const { env, stamp } = ctx;
  const page = await newPage(ctx.browser, { mobile: true });
  ctx.customerPage = page;
  ctx.lastPage = page;
  const email = testEmail(env.emailBase, 'cust', stamp);
  // Fictional UK number (Ofcom drama range 07700 900000-900999), varied per run.
  const mobile = `7700 900${stamp.slice(-3)}`;
  ctx.customer = { email, name: 'ZZ Test Customer' };

  await open(page, `${env.siteUrl}/${ctx.biz.slug}/book`);
  await page.getByRole('radio', { name: /^Haircut/ }).click();
  await page.getByRole('radio', { name: 'ZZ Test Owner' }).click();
  const day = localDate(ctx.biz.timezone, 1);
  await chooseDate(page, day);
  const time = await firstFreeTime(page);
  ctx.booking = { day, time };

  await page.getByLabel('Your name', { exact: true }).fill(ctx.customer.name);
  await page.getByLabel('Mobile number', { exact: true }).fill(mobile);
  await page.getByLabel('Email', { exact: true }).fill(email);
  // The server refuses a form sent less than 3 s after the times were loaded (bot check).
  await page.waitForTimeout(4000);
  await press(page, 'Confirm booking');
  const result = await Promise.race([
    page
      .getByText("You're booked!")
      .first()
      .waitFor({ timeout: 30000 })
      .then(() => 'ok'),
    page
      .getByText('Too many attempts')
      .first()
      .waitFor({ timeout: 30000 })
      .then(() => 'rate_limited'),
  ]);
  if (result === 'rate_limited') {
    throw new Error(
      'Public booking rate limit hit (10 bookings per hour per IP). Wait up to an hour and run again.',
    );
  }
  ctx.check('Confirmation screen shown', true, `${day} ${time} (Europe/London)`);

  // The manage link is shown once, behind "Copy link".
  await press(page, 'Copy link');
  const href = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  const ok = /\/manage#token=/.test(href);
  if (ok) ctx.secrets.push(href.split('#token=')[1]);
  // Keep path + #token but open it on the site under test (a DEV build names the prod origin).
  ctx.booking.manageUrl = ok
    ? `${env.siteUrl}${new URL(href).pathname}${new URL(href).hash}`
    : null;
  ctx.check('Manage link copied from the confirmation screen', ok, ok ? new URL(href).origin : '');
}

/** Step 4 — the booking exists in the DB and shows in the owner's Calendar on that day. */
export async function verifyBooking(ctx) {
  const { admin, biz, booking } = ctx;
  const { data: rows } = await admin
    .from('appointments')
    .select('id, status, starts_at, source, client_id')
    .eq('business_id', biz.id);
  const appt = rows?.[0];
  ctx.check('One appointment in the DB', rows?.length === 1, `${rows?.length ?? 0} rows`);
  if (!appt) throw new Error('No appointment found for the test business');
  ctx.manifest.set({ appointmentId: appt.id });
  booking.appointmentId = appt.id;
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone: biz.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(appt.starts_at));
  ctx.check(
    'Status confirmed, source online',
    appt.status === 'confirmed' && appt.source === 'online',
    `${appt.status} / ${appt.source}`,
  );
  ctx.check('Stored start matches the slot chosen', local === booking.time, `${local} local`);

  const page = ctx.ownerPage;
  ctx.lastPage = page;
  await open(page, `${ctx.env.siteUrl}/calendar`);
  await openCalendarDay(page, booking.day);
  await waitForText(page, ctx.customer.name);
  ctx.check('Appointment visible in the Calendar', true, `${booking.day} ${booking.time}`);
}

/** The Day view heading on narrow screens ("Mon, Dec 14", app locale `en`). */
export function compactDayLabel(isoDate) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(`${isoDate}T12:00:00Z`));
}

/** Calendar → Day view, stepping with "Next day" until the heading shows `isoDate`. */
export async function openCalendarDay(page, isoDate) {
  const label = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(`${isoDate}T12:00:00Z`));
  const compact = compactDayLabel(isoDate);
  await page.getByRole('tab', { name: 'Day', exact: true }).click();
  for (let i = 0; i < 14; i += 1) {
    for (const text of [label, compact]) {
      if (
        await page
          .getByText(text, { exact: true })
          .first()
          .isVisible()
          .catch(() => false)
      )
        return;
    }
    await press(page, 'Next day');
    await page.waitForTimeout(400);
  }
  throw new Error(`Calendar never showed ${label}`);
}
