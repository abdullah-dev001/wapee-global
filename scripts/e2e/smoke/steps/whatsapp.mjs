/**
 * Step 4b — WhatsApp click-to-send in the appointment drawer. The test customer gets a UAE number
 * (+971 50 123 4567, stored E.164); the owner opens each option. Nothing is sent: `window.open` is
 * stubbed to record the wa.me URL. Checks the number, the text (Europe/London time) and that the
 * re-issued manage link opens the booking. Making that link revokes step 3's link, so step 6 then
 * uses the new one.
 */
import { join } from 'node:path';
import { open, press, waitForText } from '../browser.mjs';
import { openCalendarDay } from './booking.mjs';

const UAE_E164 = '+971501234567';
const UAE_DIGITS = '971501234567';

export async function whatsappActions(ctx) {
  const { admin, biz, booking, customer } = ctx;
  const page = ctx.ownerPage;
  ctx.lastPage = page;

  const { data: appt } = await admin
    .from('appointments')
    .select('client_id, starts_at')
    .eq('id', booking.appointmentId)
    .single();
  const { error } = await admin
    .from('clients')
    .update({ phone_e164: UAE_E164 })
    .eq('id', appt.client_id);
  if (error) throw new Error(`Could not set the UAE number: ${error.message}`);

  // Evidence for the UI at phone width first (each open makes a new link; the desktop one below,
  // made last, is the live one). A breakpoint change remounts the drawer, so open it per width.
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 375, height: 812 });
  await openOptions(ctx, page);
  await page.screenshot({ path: join(ctx.dir, 'step4b-whatsapp-375.png') });
  await page.setViewportSize(desktop);
  await openOptions(ctx, page);
  await page.screenshot({ path: join(ctx.dir, 'step4b-whatsapp-1440.png') });

  const when = new Intl.DateTimeFormat('en-GB', {
    timeZone: biz.timezone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(appt.starts_at))
    .replace(',', '');
  const hm = new Intl.DateTimeFormat('en-US', {
    timeZone: biz.timezone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(new Date(appt.starts_at))
    .replace(/\s+/g, ' '); // newer ICU puts a narrow no-break space before PM
  const dateTime = `${when}, ${hm}`;

  const texts = {};
  for (const [kind, label] of [
    ['confirmation', 'Send confirmation'],
    ['reminder', 'Send reminder'],
    ['manageLink', 'Send manage link (change / cancel)'],
  ]) {
    await press(page, label);
    const url = await page.evaluate(() => window.__waOpened.at(-1) ?? '');
    const parsed = url ? new URL(url) : null;
    const text = parsed?.searchParams.get('text') ?? '';
    texts[kind] = text;
    ctx.check(
      `${label}: wa.me/${UAE_DIGITS}`,
      parsed?.origin === 'https://wa.me' && parsed.pathname === `/${UAE_DIGITS}`,
      parsed ? `${parsed.origin}${parsed.pathname}` : 'no window opened',
    );

    await page.getByRole('button', { name: `Copy message: ${label}`, exact: true }).click();
    await page.waitForTimeout(300);
    const copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    ctx.check(`${label}: copied text = opened text`, copied === text && text !== '');
  }

  // The manage-link message ends with the link (any origin: DEV names its own PUBLIC_SITE_URL).
  const link = /(https?:\/\/\S+\/manage#token=\S+)$/.exec(texts.manageLink)?.[1] ?? null;
  if (link) ctx.secrets.push(link.split('#token=')[1]);
  const first = 'ZZ';
  const svc = 'Haircut with ZZ Test Owner';
  ctx.check(
    'Confirmation text',
    texts.confirmation ===
      `Hi ${first}, your booking at ${biz.name} is confirmed: ${svc} on ${dateTime}. To change or cancel: ${link}. See you soon!`,
    texts.confirmation.replace(/#token=\w+/, '#token=…'),
  );
  ctx.check(
    'Reminder text',
    texts.reminder ===
      `Hi ${first}, reminder of your booking at ${biz.name}: ${svc} on ${dateTime}. To change or cancel: ${link}`,
    texts.reminder.replace(/#token=\w+/, '#token=…'),
  );
  ctx.check(
    'Manage link text',
    texts.manageLink ===
      `Hi ${first}, here is your link to view, change or cancel your booking at ${biz.name}: ${link}`,
  );
  if (!link) throw new Error('No manage link in the WhatsApp message');

  // The re-issued link opens the booking (on the site under test), and step 6 now uses it.
  const local = `${ctx.env.siteUrl}${new URL(link).pathname}${new URL(link).hash}`;
  await open(ctx.customerPage, local);
  await waitForText(ctx.customerPage, "here's your appointment");
  ctx.check('Re-issued manage link opens the booking', true);
  booking.manageUrl = local;
  // Leave the page: a goto to the SAME url#hash in step 6 would not reload it.
  await ctx.customerPage.goto('about:blank');
}

/** Calendar → the booking's drawer → "Send WhatsApp message", waiting until the link is made. */
async function openOptions(ctx, page) {
  await open(page, `${ctx.env.siteUrl}/calendar`);
  await openCalendarDay(page, ctx.booking.day);
  await page.getByText(ctx.customer.name, { exact: false }).first().click();
  await page.evaluate(() => {
    window.__waOpened = [];
    window.open = (url) => {
      window.__waOpened.push(String(url));
      return null;
    };
  });
  await press(page, 'Send WhatsApp message');
  await page
    .getByRole('button', { name: 'Send confirmation', exact: true })
    .waitFor({ state: 'visible' });
  // The manage-link option is enabled once the link is there.
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('[role="button"]')].some(
        (el) =>
          el.textContent?.trim() === 'Send manage link (change / cancel)' &&
          el.getAttribute('aria-disabled') !== 'true',
      ),
    null,
    { timeout: 20000 },
  );
}
