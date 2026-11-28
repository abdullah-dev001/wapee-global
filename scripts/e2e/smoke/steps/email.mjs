/**
 * Email checks: the outbox row for (appointment, event) must reach `sent`, its `messages` log row
 * carries the Resend id, and — when SMOKE_RESEND_READ_KEY is set — Resend must report `delivered`.
 * On DEV these are INFO (its Resend sender refuses outside addresses).
 */
const FINAL = new Set(['sent', 'dead', 'skipped', 'cancelled']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function checkEmail(ctx, appointmentId, event, { timeoutMs = 180000 } = {}) {
  const { admin, env } = ctx;
  const info = env.emailIsInfo;
  const deadline = Date.now() + timeoutMs;

  let row = null;
  while (Date.now() < deadline) {
    const { data } = await admin
      .from('message_outbox')
      .select('id, status, attempts, last_error')
      .eq('appointment_id', appointmentId)
      .eq('event', event)
      .eq('channel', 'email')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    row = data;
    if (row && FINAL.has(row.status)) break;
    await sleep(5000);
  }
  if (!row) {
    ctx.check(`"${event}" email queued`, false, 'no outbox row', { info });
    return;
  }
  const sent = row.status === 'sent';
  ctx.check(
    `"${event}" email sent`,
    sent,
    sent ? '' : `outbox status ${row.status}${row.last_error ? ` (${clean(row.last_error)})` : ''}`,
    { info },
  );
  if (!sent) return;

  const { data: log } = await admin
    .from('messages')
    .select('provider, provider_id, status')
    .eq('outbox_id', row.id)
    .eq('status', 'sent')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!log?.provider_id) {
    ctx.check(`"${event}" provider id logged`, false, 'no provider id in messages', { info });
    return;
  }
  if (!env.resendReadKey) {
    ctx.note(`"${event}": Resend delivery not checked (SMOKE_RESEND_READ_KEY not set)`);
    return;
  }

  let last = 'unknown';
  while (Date.now() < deadline) {
    const res = await fetch(
      `https://api.resend.com/emails/${encodeURIComponent(log.provider_id)}`,
      {
        headers: { Authorization: `Bearer ${env.resendReadKey}` },
      },
    );
    if (res.status === 401 || res.status === 403) {
      ctx.check(
        `"${event}" delivered (Resend)`,
        false,
        'Resend key cannot read emails (needs Full access)',
        { info },
      );
      return;
    }
    if (res.ok) {
      last = (await res.json()).last_event ?? 'unknown';
      if (['delivered', 'bounced', 'complained', 'failed'].includes(last)) break;
    }
    await sleep(5000);
  }
  ctx.check(`"${event}" delivered (Resend)`, last === 'delivered', `last event: ${last}`, { info });
}

/** Short, single-line error code from the worker (never an address). */
function clean(text) {
  return String(text)
    .split('\n')[0]
    .replace(/[\w.+-]+@[\w.-]+/g, '<email>')
    .slice(0, 120);
}

export async function confirmationEmail(ctx) {
  await checkEmail(ctx, ctx.booking.appointmentId, 'booking_confirmed');
}
