/**
 * Step 7 — the owner books the same customer for YESTERDAY 10:00 from the Calendar (always in the
 * past, whatever time the run starts), marks it completed, creates the invoice, issues it and
 * records the full amount in cash. The invoice must end issued + paid for 25.50.
 */
import { open, pick, press, waitForText } from '../browser.mjs';
import { chooseDate, localDate } from './booking.mjs';

export async function invoiceFlow(ctx) {
  const { admin, biz } = ctx;
  const page = ctx.ownerPage;
  ctx.lastPage = page;
  const day = localDate(biz.timezone, -1);

  await open(page, `${ctx.env.siteUrl}/calendar`);
  await press(page, 'New appointment');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Existing client' }).click();
  await dialog.getByRole('textbox', { name: 'Search by name or phone' }).fill('ZZ Test Customer');
  await dialog.getByRole('button', { name: /^ZZ Test Customer/ }).first().click();
  await pick(page, 'Service', 'Haircut');
  await pick(page, 'Staff', 'ZZ Test Owner');
  await chooseDate(dialog, day);
  await pick(page, 'Time', '10:00');
  await dialog.getByRole('button', { name: 'Book appointment', exact: true }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 30000 });

  const { data: rows } = await admin
    .from('appointments')
    .select('id, status, starts_at, client_id')
    .eq('business_id', biz.id)
    .neq('id', ctx.booking?.appointmentId ?? '00000000-0000-0000-0000-000000000000');
  const appt = rows?.[0];
  ctx.check('Past appointment created from the Calendar', rows?.length === 1, appt ? `${day} 10:00, ${appt.status}` : 'not found');
  if (!appt) throw new Error('Dashboard appointment not found');
  ctx.manifest.set({ pastAppointmentId: appt.id });

  // Open it from the Calendar day view and complete it.
  await openCalendarDayBack(page, day);
  await page.getByText('ZZ Test Customer', { exact: false }).first().click();
  await press(page, 'Mark completed');
  // Confirm dialog ("Mark as completed?") has its own "Mark completed" button.
  await page.getByRole('alert').getByRole('button', { name: 'Mark completed', exact: true }).click();
  await waitForCompleted(admin, appt.id);
  ctx.check('Marked completed', true);
  // Completing shows the one-time review link for the customer: close it.
  const review = page.getByRole('alert').filter({ hasText: 'Review link' });
  await review.waitFor({ state: 'visible', timeout: 20000 });
  const doneBtn = review.getByRole('button', { name: 'Done', exact: true });
  // B-012: on desktop the dialog opens under the drawer's backdrop, which takes the click.
  const clickable = await doneBtn.click({ trial: true, timeout: 3000 }).then(() => true, () => false);
  ctx.check('"Review link" dialog can be closed with Done', clickable, clickable ? '' : 'drawer backdrop covers the dialog', { knownBug: 'B-012' });
  if (clickable) {
    await doneBtn.click();
  } else {
    // A mouse click lands on the backdrop (it closes the drawer and leaves the dialog open);
    // the keyboard still reaches the button.
    await doneBtn.focus();
    await page.keyboard.press('Enter');
  }
  await review.waitFor({ state: 'hidden' });
  // B-012 (part 2): the open drawer keeps showing "Confirmed" after completing. Close it, refresh
  // the Calendar and open the appointment again, as a user would.
  const createInvoice = page.getByRole('button', { name: 'Create invoice', exact: true });
  const fresh = await createInvoice.isVisible({ timeout: 3000 }).catch(() => false);
  ctx.check('Drawer shows the completed state right away', fresh, fresh ? '' : 'still "Confirmed" until reopened', { knownBug: 'B-012' });
  if (!fresh) {
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await press(page, 'Refresh');
    await page.getByRole('button', { name: /^ZZ Test Customer, Haircut/ }).first().click();
  }

  await press(page, 'Create invoice');
  await press(page, 'Issue invoice');
  await page.getByRole('button', { name: 'Issue', exact: true }).last().click();
  await waitForText(page, 'issued');
  await press(page, 'Add payment');
  await pick(page, 'Method', 'Cash').catch(() => page.getByRole('radio', { name: 'Cash' }).click());
  await press(page, 'Pay the full balance', { exact: false }).catch(() => {});
  await page.getByRole('dialog').getByRole('button', { name: 'Add payment', exact: true }).click();
  await waitForText(page, 'Payment added');

  const { data: inv } = await admin
    .from('invoices')
    .select('id, status, number, total_minor, currency')
    .eq('appointment_id', appt.id)
    .maybeSingle();
  ctx.manifest.set({ invoiceId: inv?.id });
  ctx.check('Invoice issued for £25.50', inv?.status === 'issued' && inv?.total_minor === 2550 && inv?.currency === 'GBP', inv ? `${inv.number} ${inv.status} ${inv.total_minor} ${inv.currency}` : 'not found');
  if (!inv) return;
  const { data: state } = await admin.from('invoice_payment_state').select('payment_status').eq('invoice_id', inv.id).maybeSingle();
  const { data: pays } = await admin.from('invoice_payments').select('*').eq('invoice_id', inv.id);
  const cash = (pays ?? []).filter((p) => p.method === 'cash').reduce((s, p) => s + Number(p.amount_minor ?? 0), 0);
  ctx.check('Invoice paid in cash', state?.payment_status === 'paid' && cash === 2550, `${state?.payment_status ?? 'no state'}, cash ${cash}`);
}

/** Day view starts on today: step back with "Previous day" to `isoDate`. */
async function openCalendarDayBack(page, isoDate) {
  const label = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  }).format(new Date(`${isoDate}T12:00:00Z`));
  await open(page, page.url());
  await page.getByRole('tab', { name: 'Day', exact: true }).click();
  for (let i = 0; i < 7; i += 1) {
    if (await page.getByText(label, { exact: true }).isVisible().catch(() => false)) return;
    await press(page, 'Previous day');
    await page.waitForTimeout(400);
  }
  throw new Error(`Calendar never showed ${label}`);
}

async function waitForCompleted(admin, id) {
  for (let i = 0; i < 20; i += 1) {
    const { data } = await admin.from('appointments').select('status').eq('id', id).single();
    if (data?.status === 'completed') return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Appointment did not become completed');
}
