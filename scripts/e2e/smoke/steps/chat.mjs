/**
 * Step 8a — booking chat, over HTTP (no browser): the owner turns it on, a visitor loads the
 * launcher and config, books through the same public functions the chat uses and leaves a message,
 * the owner reads it and marks it done, then the chat is turned off again. The rows go with the
 * business in the cleanup step.
 */
import { createClient } from '@supabase/supabase-js';

import { localDate } from './booking.mjs';

export async function bookingChat(ctx) {
  const { env, admin, biz, stamp } = ctx;
  const owner = createClient(env.supabaseUrl, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signedIn = await owner.auth.signInWithPassword(ctx.owner);
  if (signedIn.error) throw new Error(`owner sign-in: ${signedIn.error.message}`);

  const save = async (enabled) => {
    const { data, error } = await owner.rpc('save_booking_chat_settings', {
      p_business_id: biz.id,
      p_enabled: enabled,
      p_greeting: 'ZZ test greeting',
      p_handover_phone: null,
      p_faqs: [{ q: 'Is there parking?', a: 'Yes.' }],
      p_email_messages: false,
    });
    if (error) throw new Error(`save chat settings: ${error.message}`);
    if (!data.ok) throw new Error(`save chat settings: ${data.code}`);
  };
  const call = async (fn, body, query = '') => {
    const r = await fetch(`${env.supabaseUrl}/functions/v1/${fn}${query}`, {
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

  await save(true);
  ctx.check('Owner turned the chat on', true);

  const slug = biz.slug;
  const launcher = await call('booking_chat', { slug, action: 'launcher' }, '?action=launcher');
  ctx.check('Launcher: enabled', launcher.body.data?.enabled === true, `${launcher.status}`);
  const config = await call('booking_chat', { slug, action: 'config' });
  ctx.check(
    'Config: greeting, FAQ and a location',
    config.body.data?.greeting === 'ZZ test greeting' &&
      config.body.data.faqs.length === 1 &&
      config.body.data.locations.length >= 1,
    `${config.status}, ai ${config.body.data?.ai}`,
  );
  const status = await call('booking_chat', { action: 'ai_status' });
  ctx.check(
    'ai_status answers a flag only, the same as config',
    Object.keys(status.body.data ?? {}).join() === 'ai' &&
      status.body.data.ai === config.body.data?.ai,
  );

  const page = await call('get_booking_page', { slug });
  const service = page.body.data.services[0];
  const slots = await call('get_slots', {
    slug,
    service_id: service.id,
    from_date: localDate(biz.timezone, 2),
    to_date: localDate(biz.timezone, 8),
  });
  const slot = slots.body.data.slots.find((s) => s.available);
  if (!slot) throw new Error('no free time for the chat booking');
  // The server refuses a booking sent less than 3 s after the times were loaded (bot check).
  await new Promise((r) => setTimeout(r, 3500));
  const phone = `+44770090${stamp.slice(-4).padStart(4, '0')}`;
  const booked = await call('create_booking', {
    slug,
    service_id: service.id,
    starts_at: slot.starts_at,
    client: { name: 'ZZ Test Chat Visitor', phone },
    start_token: slots.body.data.start_token,
  });
  ctx.check(
    'Booked through the public functions',
    booked.body.ok === true,
    `${booked.status} ${booked.body.code ?? ''}`,
  );

  const sent = await call('booking_chat', {
    slug,
    action: 'leave_message',
    name: 'ZZ Test Chat Visitor',
    phone,
    message: 'ZZ test message',
  });
  ctx.check('Left a message', sent.body.ok === true, `${sent.status} ${sent.body.code ?? ''}`);

  const { data: rows, error } = await owner
    .from('booking_chat_messages')
    .select('id, message, status')
    .eq('business_id', biz.id);
  if (error) throw new Error(`owner reads messages: ${error.message}`);
  ctx.check(
    'Owner sees the message as new',
    rows.length === 1 && rows[0].message === 'ZZ test message' && rows[0].status === 'new',
    `${rows.length} rows`,
  );
  const done = await owner.rpc('set_booking_chat_message_status', {
    p_id: rows[0]?.id,
    p_status: 'done',
  });
  ctx.check('Owner marked it done', done.data?.ok === true, done.data?.code ?? '');

  await save(false);
  const off = await call('booking_chat', { slug, action: 'config' });
  ctx.check('Chat off again: config shows nothing', off.body.data?.enabled === false);
  const { count } = await admin
    .from('booking_chat_sessions')
    .select('*', { count: 'exact', head: true })
    .eq('business_id', biz.id);
  ctx.check('No AI session was created', count === 0, `${count} sessions`);
}
