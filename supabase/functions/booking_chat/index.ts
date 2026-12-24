/**
 * POST /functions/v1/booking_chat
 *
 * Request
 *   { slug, action: 'config' }
 *   { slug, action: 'leave_message', name, phone, message, company_website?: honeypot }
 * Response
 *   config:        { ok: true, data: { enabled: false } }
 *                  { ok: true, data: { enabled: true, business_name, brand_color, greeting, faqs,
 *                    handover_phone, locations, demo, ai } }
 *   leave_message: { ok: true, data: {} }   (never an id)
 *   { ok: false, code: 'bad_request' | 'not_bookable' | 'invalid_name' | 'invalid_phone' |
 *     'demo_not_live' | 'demo_expired' | 'rate_limited' | 'server_error' }
 *
 * Unknown slug, chat off and no feature give the identical `{ enabled: false }`.
 * The RPCs return {ok:false,code} and never raise, so the rate-limit counters survive.
 */

import { z } from 'npm:zod@3';
import { handlePreflight } from '../_shared/cors.ts';
import { jsonError, jsonOk, logUnexpected } from '../_shared/response.ts';
import { resolveBusinessId, serviceClient } from '../_shared/supabase.ts';
import { checkRateLimit } from '../_shared/rateLimit.ts';
import { honeypotTripped } from '../_shared/startToken.ts';
import { loadDemo, publicDemo } from '../_shared/demo.ts';
import { aiProvider } from '../_shared/chatAi/provider.ts';

const Slug = z
  .string()
  .trim()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'invalid slug');

const RequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('config'), slug: Slug }).strict(),
  z
    .object({
      action: z.literal('leave_message'),
      slug: Slug,
      name: z.string().max(200),
      phone: z.string().max(40),
      message: z.string().max(2000),
      company_website: z.string().max(200).nullish(),
    })
    .strict(),
]);

type PublicData = {
  business_name: string;
  brand_color: string | null;
  greeting: string | null;
  faqs: Array<{ q: string; a: string }>;
  handover_phone: string | null;
  locations: Array<{
    name: string;
    address: string | null;
    phone: string | null;
    timezone: string;
    hours: Array<{ day_of_week: number; start_minute: number; end_minute: number }>;
  }>;
};

Deno.serve(async (req: Request): Promise<Response> => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return jsonError(req, 'bad_request');

  let slug: string | null = null;

  try {
    const db = serviceClient();

    // Read first: the action decides which limit applies. A bad body counts as 'config'.
    let body: unknown = null;
    try {
      body = await req.json();
    } catch {
      body = null;
    }
    const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
    const leaving = record?.action === 'leave_message';

    const limit = await checkRateLimit(req, db, leaving ? 'booking_chat_message' : 'booking_chat');
    if (!limit.allowed) {
      return jsonError(req, 'rate_limited', { retryAfterSeconds: limit.retryAfterSeconds });
    }

    if (record && honeypotTripped(record)) return jsonError(req, 'bad_request'); // generic: no tuning hint
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) return jsonError(req, 'bad_request');
    const input = parsed.data;
    slug = input.slug;

    const demoInfo = await loadDemo(db, input.slug);

    if (input.action === 'config') {
      if (demoInfo?.expired) {
        return jsonError(req, 'demo_expired', { businessName: demoInfo.businessName });
      }
      const businessId = await resolveBusinessId(db, input.slug);
      if (!businessId) return jsonOk(req, { enabled: false });

      const { data, error } = await db.rpc('get_booking_chat_public', {
        p_business_id: businessId,
      });
      if (error) throw error;
      if (!data) return jsonOk(req, { enabled: false });
      const d = data as PublicData;

      // Mapped field by field, never spread.
      return jsonOk(req, {
        enabled: true,
        business_name: d.business_name,
        brand_color: d.brand_color,
        greeting: d.greeting,
        faqs: d.faqs.map((f) => ({ q: f.q, a: f.a })),
        handover_phone: d.handover_phone,
        locations: d.locations.map((l) => ({
          name: l.name,
          address: l.address,
          phone: l.phone,
          timezone: l.timezone,
          hours: l.hours.map((h) => ({
            day_of_week: h.day_of_week,
            start_minute: h.start_minute,
            end_minute: h.end_minute,
          })),
        })),
        demo: publicDemo(demoInfo),
        ai: aiProvider() !== null,
      });
    }

    // A demo business takes no real messages. Checked before the business cap and the RPC.
    if (demoInfo) {
      return demoInfo.expired
        ? jsonError(req, 'demo_expired', { businessName: demoInfo.businessName })
        : jsonError(req, 'demo_not_live');
    }

    const businessId = await resolveBusinessId(db, input.slug);
    if (!businessId) return jsonError(req, 'not_bookable');

    // Second call for the per-business daily cap; the IP was counted above.
    const bizLimit = await checkRateLimit(req, db, 'booking_chat_message', {
      businessId,
      skipIp: true,
    });
    if (!bizLimit.allowed) {
      return jsonError(req, 'rate_limited', { retryAfterSeconds: bizLimit.retryAfterSeconds });
    }

    const { data, error } = await db.rpc('submit_booking_chat_message', {
      p_business_id: businessId,
      p_name: input.name,
      p_phone: input.phone,
      p_message: input.message,
    });
    if (error) throw error;

    const r = data as { ok?: boolean; code?: string } | null;
    if (!r || r.ok !== true) {
      if (r?.code === 'invalid_name' || r?.code === 'invalid_phone') {
        return jsonError(req, r.code);
      }
      return jsonError(req, r?.code === 'unavailable' ? 'not_bookable' : 'bad_request');
    }

    return jsonOk(req, {});
  } catch (err) {
    logUnexpected('booking_chat', slug, err);
    return jsonError(req, 'server_error');
  }
});
