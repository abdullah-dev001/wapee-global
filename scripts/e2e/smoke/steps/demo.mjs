/**
 * Step 8b — sales demo page. Builds the fictional example demo (demos/example-dubai-barber.json)
 * under a "ZZ Test Demo <stamp>" name and zz-test- slug through the demo:create code, then, in a
 * fresh mobile browser (375): the website shows the demo banner + noindex and its WhatsApp link,
 * the booking page goes all the way to "Confirm booking" and answers "This is a demo" with NO
 * appointment stored; create_booking over HTTP answers demo_not_live. Then demo:delete removes it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildDemo } from '../../../demo/create.mjs';
import { validateDemoFile } from '../../../demo/demoFile.mjs';
import { removeDemo } from '../../../demo/manage.mjs';
import { newPage, open, press } from '../browser.mjs';
import { NAME_PREFIX, SLUG_PREFIX } from '../safety.mjs';
import { chooseDate, firstFreeTime, localDate } from './booking.mjs';

const EXAMPLE = new URL('../../../../demos/example-dubai-barber.json', import.meta.url);

export async function demoPage(ctx) {
  const { env, admin, stamp } = ctx;
  const raw = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  raw.name = `${NAME_PREFIX} Demo ${stamp}`;
  raw.slug = `${SLUG_PREFIX}demo-${stamp}`;
  const { ok, errors, demo } = validateDemoFile(raw);
  if (!ok) throw new Error(`example demo file invalid: ${errors.join('; ')}`);
  ctx.manifest.set({ demoSlug: demo.slug });

  const built = await buildDemo({ env, admin, demo, days: 30 });
  ctx.check(
    'Demo created (flagged, 30-day expiry)',
    true,
    `${demo.slug}, expires ${built.expiresAt.slice(0, 10)}`,
  );
  try {
    await checkPages(ctx, demo);
    await checkHttp(ctx, demo, built.businessId);
  } finally {
    await removeDemo({ env, admin, slug: demo.slug });
    const { data } = await admin
      .from('businesses')
      .select('id')
      .eq('slug', demo.slug)
      .maybeSingle();
    ctx.check('Demo and its demo owner deleted (demo:delete)', !data);
    ctx.manifest.set({ demoDeleted: true });
  }
}

async function checkPages(ctx, demo) {
  const { env } = ctx;
  const page = await newPage(ctx.browser, { mobile: true, timezoneId: demo.timezone });
  ctx.lastPage = page;
  // Capture wa.me instead of leaving the page.
  await page.addInitScript(() => {
    window.__opened = [];
    window.open = (url) => {
      window.__opened.push(String(url));
      return null;
    };
  });

  await open(page, `${env.siteUrl}/${demo.slug}`);
  const banner = page
    .getByText(`This is a free demo page made for ${demo.name}`, { exact: false })
    .first();
  await banner.waitFor({ state: 'visible' });
  ctx.check('Website: demo banner shown', true);
  const robots = await page
    .locator('meta[name="robots"]')
    .first()
    .getAttribute('content')
    .catch(() => null);
  ctx.check('Website: noindex', /noindex/.test(robots ?? ''), robots ?? 'no robots meta');
  await page.screenshot({ path: join(ctx.dir, 'demo-website-375.png') });

  await page.getByText('Message us on WhatsApp').first().click();
  const opened = await page.evaluate(() => window.__opened[0] ?? '');
  const expected = `Hi, I saw the demo page for ${demo.name}`;
  const url = opened ? new URL(opened) : null;
  ctx.check(
    'Website: WhatsApp link opens wa.me with the prefilled text',
    !!url && url.hostname === 'wa.me' && url.searchParams.get('text') === expected,
    opened ? `${url.origin}${url.pathname}` : 'nothing opened',
  );

  await open(page, `${env.siteUrl}/${demo.slug}/book`);
  await page
    .getByText(`This is a free demo page made for ${demo.name}`, { exact: false })
    .first()
    .waitFor();
  ctx.check('Booking page: demo banner shown', true);
  // The first service in the file is listed first ("Haircut" also prefixes "Haircut and beard").
  await page
    .getByRole('radio', { name: new RegExp(`^${demo.services[0].name}`) })
    .first()
    .click();
  await page.getByRole('radio', { name: demo.staff[0].name, exact: true }).click();
  await chooseDate(page, localDate(demo.timezone, 1));
  await firstFreeTime(page);
  await page.getByLabel('Your name', { exact: true }).fill('ZZ Test Demo Visitor');
  await page.getByLabel('Mobile number', { exact: true }).fill('50 123 4567');
  // The server refuses a form sent less than 3 s after the times were loaded (bot check).
  await page.waitForTimeout(4000);
  await press(page, 'Confirm booking');
  await page
    .getByText('Online bookings are not live yet.', { exact: false })
    .first()
    .waitFor({ timeout: 30000 });
  ctx.check('Booking page: last step says "This is a demo — not live yet"', true);
  await page.screenshot({ path: join(ctx.dir, 'demo-booking-blocked-375.png') });
  await page.context().close();
}

async function checkHttp(ctx, demo, businessId) {
  const { env, admin } = ctx;
  const call = async (fn, body) => {
    const r = await fetch(`${env.supabaseUrl}/functions/v1/${fn}`, {
      method: 'POST',
      headers: {
        apikey: env.anonKey,
        Authorization: `Bearer ${env.anonKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  const pageRes = await call('get_booking_page', { slug: demo.slug });
  const service = pageRes.body.data.services[0];
  const day = localDate(demo.timezone, 1);
  const slots = await call('get_slots', {
    slug: demo.slug,
    service_id: service.id,
    from_date: day,
    to_date: day,
  });
  const slot = slots.body.data.slots.find((s) => s.available);
  await new Promise((r) => setTimeout(r, 3500));
  const res = await call('create_booking', {
    slug: demo.slug,
    service_id: service.id,
    starts_at: slot.starts_at,
    client: { name: 'ZZ Test Demo Visitor', phone: '+971501234567' },
    start_token: slots.body.data.start_token,
  });
  ctx.check(
    'create_booking on a demo answers demo_not_live',
    res.status === 409 && res.body.code === 'demo_not_live',
    `${res.status} ${res.body.code ?? ''}`,
  );
  const { count } = await admin
    .from('appointments')
    .select('*', { count: 'exact', head: true })
    .eq('business_id', businessId);
  ctx.check('No appointment stored for the demo', count === 0, `${count} appointments`);

  const chat = await call('booking_chat', { slug: demo.slug, action: 'config' });
  ctx.check(
    'Demo chat: on, with FAQs, AI off',
    chat.body.data?.enabled === true &&
      chat.body.data.ai === false &&
      chat.body.data.faqs.length > 0,
    `${chat.status}`,
  );
  const left = await call('booking_chat', {
    slug: demo.slug,
    action: 'leave_message',
    name: 'ZZ Test Demo Visitor',
    phone: '+971501234567',
    message: 'ZZ test message',
  });
  ctx.check(
    'Demo chat: leaving a message is blocked',
    left.body.code === 'demo_not_live',
    `${left.status}`,
  );
}
