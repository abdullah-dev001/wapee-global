/**
 * POST /functions/v1/booking_chat_ai
 *
 * One model call per customer message. The model returns fixed JSON; the app shows the real cards.
 * The model never sees free slots, never books, and never gets phone numbers or emails.
 *
 * Request
 *   { slug, branch_id?, session_token (client-made, 32+ chars), message (1-500),
 *     history?: [{ role: 'customer' | 'bot', text }] (max 8),
 *     booking?: { service_id, staff_id, date, time (HH:MM) } (each nullable; only while the
 *       customer is choosing a booking. Ids the catalogue lacks are ignored) }
 * Response
 *   { ok: true, data: { reply, card, service_id, staff_id, date, part, time } }
 *     A model failure is `ok` with reply null and card 'contact', so the chat can fall back.
 *   { ok: false, code: 'ai_off' | 'monthly_limit' | 'session_limit' | 'rate_limited' |
 *     'not_bookable' | 'demo_expired' | 'bad_request' | 'server_error' }
 *
 * With several bookable locations and no branch_id: hours and addresses of all of them, and no
 * services or staff (they differ per location).
 *
 * Message text and keys are never logged.
 */

import { z } from 'npm:zod@3';
import { handlePreflight } from '../_shared/cors.ts';
import { jsonError, jsonOk, logUnexpected } from '../_shared/response.ts';
import {
  listBookableBranches,
  loadBranch,
  resolveBusinessId,
  serviceClient,
} from '../_shared/supabase.ts';
import { chooseBranch } from '../_shared/branchChoice.ts';
import { checkRateLimit } from '../_shared/rateLimit.ts';
import { hashWithSalt } from '../_shared/crypto.ts';
import { loadDemo } from '../_shared/demo.ts';
import { aiProvider, type ChatTurn } from '../_shared/chatAi/provider.ts';
import { buildPrompt, OUTPUT_SCHEMA, type PromptInput } from '../_shared/chatAi/prompt.ts';
import { type Answer, FALLBACK, guardAnswer, maskPersonal } from '../_shared/chatAi/guard.ts';

const RequestSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(1)
      .max(63)
      .regex(/^[a-z0-9][a-z0-9-]*$/, 'invalid slug'),
    branch_id: z.string().uuid().nullish(),
    session_token: z.string().min(32).max(128),
    message: z.string().trim().min(1).max(500),
    history: z
      .array(
        z
          .object({ role: z.enum(['customer', 'bot']), text: z.string().trim().min(1).max(1000) })
          .strict(),
      )
      .max(8)
      .nullish(),
    booking: z
      .object({
        service_id: z.string().uuid().nullable(),
        staff_id: z.string().uuid().nullable(),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
        time: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .nullable(),
      })
      .strict()
      .nullish(),
  })
  .strict();

type Catalogue = Pick<PromptInput, 'services' | 'staff' | 'serviceStaff'>;

const RPC_CODES = {
  monthly_limit: 'monthly_limit',
  session_limit: 'session_limit',
  unavailable: 'not_bookable',
  bad_request: 'bad_request',
} as const;

Deno.serve(async (req: Request): Promise<Response> => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return jsonError(req, 'bad_request');

  let slug: string | null = null;

  try {
    const db = serviceClient();

    const limit = await checkRateLimit(req, db, 'booking_chat_ai');
    if (!limit.allowed) {
      return jsonError(req, 'rate_limited', { retryAfterSeconds: limit.retryAfterSeconds });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonError(req, 'bad_request');
    }
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) return jsonError(req, 'bad_request');
    const input = parsed.data;
    slug = input.slug;

    const demoInfo = await loadDemo(db, input.slug);
    if (demoInfo?.expired) {
      return jsonError(req, 'demo_expired', { businessName: demoInfo.businessName });
    }

    // Demo pages never spend a model call.
    const provider = demoInfo ? null : aiProvider();
    if (!provider) return jsonError(req, 'ai_off');

    const businessId = await resolveBusinessId(db, input.slug);
    if (!businessId) return jsonError(req, 'not_bookable');

    // Second call for the per-business daily cap; the IP was counted above.
    const bizLimit = await checkRateLimit(req, db, 'booking_chat_ai', {
      businessId,
      skipIp: true,
    });
    if (!bizLimit.allowed) {
      return jsonError(req, 'rate_limited', { retryAfterSeconds: bizLimit.retryAfterSeconds });
    }

    // Null when the chat is off or the business lacks the feature.
    const { data: pub, error: pubErr } = await db.rpc('get_booking_chat_public', {
      p_business_id: businessId,
    });
    if (pubErr) throw pubErr;
    if (!pub) return jsonError(req, 'not_bookable');
    const info = pub as {
      business_name: string;
      faqs: PromptInput['faqs'];
      locations: PromptInput['locations'];
    };

    // Same order as the locations above: both come from get_bookable_branches.
    const bookable = await listBookableBranches(db, businessId);
    const choice = chooseBranch(bookable, input.branch_id ?? null);
    const chosen = choice.kind === 'one' ? choice.branch : null;
    const reference = chosen ?? bookable[0];
    if (!reference) return jsonError(req, 'not_bookable');
    const branch = await loadBranch(db, businessId, reference.id);
    if (!branch) return jsonError(req, 'not_bookable');

    let catalogue: Catalogue = { services: [], staff: [], serviceStaff: [] };
    if (chosen) {
      const { data, error } = await db.rpc('get_booking_page_catalogue', {
        p_branch_id: chosen.id,
      });
      if (error) throw error;
      const c = data as {
        services: Catalogue['services'];
        staff: Catalogue['staff'];
        service_staff: Catalogue['serviceStaff'];
      };
      const showStaff = branch.settings.staffChoice !== 'hidden';
      catalogue = {
        services: c.services,
        staff: showStaff ? c.staff : [],
        serviceStaff: showStaff ? c.service_staff : [],
      };
    }

    // The token is hashed with the business id, so one token on two sites is two sessions.
    const tokenHash = await hashWithSalt(`chat:${businessId}:${input.session_token}`);
    const { data: begun, error: beginErr } = await db.rpc('booking_chat_ai_begin', {
      p_business_id: businessId,
      p_token_hash: tokenHash,
    });
    if (beginErr) throw beginErr;
    const session = begun as { ok: boolean; code: keyof typeof RPC_CODES; session_id?: string };
    if (!session.ok) return jsonError(req, RPC_CODES[session.code] ?? 'server_error');

    const prompt = buildPrompt({
      businessName: info.business_name,
      now: new Date(),
      timezone: branch.timezone,
      bookingWindowDays: branch.settings.bookingWindowDays,
      currency: branch.currency,
      showPrices: branch.settings.showPrices,
      ...catalogue,
      locations: chosen ? [info.locations[bookable.indexOf(chosen)]!] : info.locations,
      faqs: info.faqs,
      booking: input.booking,
    });

    const message = maskPersonal(input.message);
    const messages: ChatTurn[] = (input.history ?? []).map((h) => ({
      role: h.role === 'bot' ? 'assistant' : 'user',
      content: maskPersonal(h.text),
    }));
    while (messages[0]?.role === 'assistant') messages.shift();
    messages.push({ role: 'user', content: message });

    let answer: Answer = { ...FALLBACK };
    try {
      const raw = await provider.complete({
        system: prompt.system,
        messages,
        schema: OUTPUT_SCHEMA,
      });
      answer = guardAnswer(raw, {
        services: prompt.services,
        staff: prompt.staff,
        serviceStaff: catalogue.serviceStaff,
        today: prompt.today,
        bookingWindowDays: branch.settings.bookingWindowDays,
        currency: branch.currency,
        prices: prompt.prices,
        faqs: info.faqs,
      });
    } catch (err) {
      logUnexpected(`booking_chat_ai:${provider.name}`, slug, err);
    }

    // A failed save must not cost the customer the answer.
    const { error: saveErr } = await db.rpc('booking_chat_ai_save', {
      p_session_id: session.session_id,
      p_customer: message,
      p_bot: answer.reply === null ? null : maskPersonal(answer.reply),
    });
    if (saveErr) logUnexpected('booking_chat_ai:save', slug, saveErr.code);

    return jsonOk(req, answer);
  } catch (err) {
    logUnexpected('booking_chat_ai', slug, err);
    return jsonError(req, 'server_error');
  }
});
