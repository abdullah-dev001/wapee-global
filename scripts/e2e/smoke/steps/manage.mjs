/**
 * Step 6 — the customer opens the guest manage link (no sign-in), moves the booking to another free
 * time tomorrow, then cancels it. Each change must be stored and send its email.
 */
import { open, press, waitForText } from '../browser.mjs';
import { chooseDate, firstFreeTime } from './booking.mjs';
import { checkEmail } from './email.mjs';

export async function manageLink(ctx) {
  const { admin, booking, biz } = ctx;
  if (!booking.manageUrl) throw new Error('No manage link from step 3');
  const page = ctx.customerPage;
  ctx.lastPage = page;

  await open(page, booking.manageUrl);
  await waitForText(page, "here's your appointment");

  // Reschedule: same day, the next free time after the current one (the current one is not offered).
  await press(page, 'Reschedule');
  await chooseDate(page, booking.day);
  const newTime = await firstFreeTime(page);
  await press(page, 'Confirm new time');
  await waitForText(page, 'Your booking has been moved');
  const moved = await appointment(admin, booking.appointmentId);
  const local = localTime(moved.starts_at, biz.timezone);
  ctx.check(
    'Rescheduled in the DB',
    local === newTime && moved.status === 'confirmed',
    `${booking.time} → ${local}`,
  );
  booking.time = newTime;
  // Wait for this email first: a cancel would supersede it while it is still unsent (by design).
  await checkEmail(ctx, booking.appointmentId, 'rescheduled');

  // Cancel.
  await open(page, booking.manageUrl);
  await press(page, 'Cancel booking');
  await press(page, 'Yes, cancel it');
  await waitForText(page, 'Your booking has been cancelled');
  const cancelled = await appointment(admin, booking.appointmentId);
  ctx.check('Cancelled in the DB', cancelled.status === 'cancelled', cancelled.status);

  await checkEmail(ctx, booking.appointmentId, 'cancelled');
}

async function appointment(admin, id) {
  const { data } = await admin
    .from('appointments')
    .select('status, starts_at')
    .eq('id', id)
    .single();
  return data;
}

export function localTime(iso, timeZone) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}
