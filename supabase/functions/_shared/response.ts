/**
 * One response shape for every public endpoint, and one place that decides what
 * a failure is allowed to say.
 *
 * Two rules the public endpoints must never break:
 *
 * 1. **A failure reveals nothing a stranger did not already know.** Whether a
 *    slug exists, whether a phone number is already a client, whether a
 *    business's trial has lapsed — none of that may be inferable from an error.
 *    So the RPC's machine codes are mapped to a SMALL set of public reasons
 *    here, and anything unrecognised becomes a generic failure.
 *
 * 2. **The client never sees a database string.** Codes go over the wire; the
 *    app translates them (i18n, CLAUDE.md §8). A Postgres message would be
 *    untranslatable, would leak schema detail, and would be unusable on a
 *    customer-facing page.
 */

import { corsHeaders } from './cors.ts';

/** Reasons the public page is allowed to be told about. */
export type PublicErrorCode =
  // the request itself was malformed
  | 'bad_request'
  // this business/branch cannot take online bookings right now. Deliberately
  // covers "no such slug", "trial expired", "booking switched off" and
  // "branch not bookable" so none of them can be told apart.
  | 'not_bookable'
  // the chosen slot is gone or was never offered
  | 'slot_unavailable'
  // a form answer is wrong; `field_id` says which
  | 'invalid_answer'
  // a required answer is missing; `field_id` says which
  | 'missing_answer'
  // the phone number could not be understood
  | 'invalid_phone'
  // the name was empty
  | 'invalid_name'
  // the branch requires an email and none (or an unusable one) was sent.
  // A 400 the page can show under the email field (QA follow-up: this was an
  // unmapped RPC code and came back as a 500 server_error).
  | 'email_required'
  // too many requests
  | 'rate_limited'
  // the form was submitted implausibly fast. A distinct code ONLY because the
  // page can recover gracefully ("that was quick, please try again") where a
  // generic bad_request would be a dead end. It says nothing about why we think
  // so, and a tripped honeypot deliberately does NOT use it.
  | 'too_fast'
  // --- the guest manage link ---
  // The manage token is unknown, expired, revoked, or for a booking that is
  // gone. ONE code for all of them, so the endpoint cannot be used as an oracle
  // for guessing tokens.
  | 'invalid_token'
  // Past the "customer can cancel" window (doc §6.2).
  | 'cancel_window_passed'
  // Already cancelled/completed/no-show, or the business does not allow guests
  // to cancel at all.
  | 'not_cancellable'
  // --- website and widget ---
  // Nothing public lives here. ONE code for "no such slug", "unpublished",
  // "inactive business", "widget key/origin not allowed" so none can be told apart.
  | 'not_found'
  // --- Forms & Consent signing page ---
  // the signature is missing / not a valid drawing
  | 'signature_required'
  | 'invalid_signature'
  // --- the client portal ---
  | 'invalid_session'
  | 'needs_details'
  // --- demo businesses (sales demos) ---
  // The demo page passed its expiry date; the page shows "this demo has expired".
  | 'demo_expired'
  // A live demo: the flow works but no booking is ever created.
  | 'demo_not_live'
  // --- booking chat AI ---
  // no AI provider configured
  | 'ai_off'
  // the business used up this month's chat sessions / this session its messages
  | 'monthly_limit'
  | 'session_limit'
  // something broke on our side
  | 'server_error';

/**
 * RPC code -> public reason.
 *
 * Several distinct internal codes collapse into `not_bookable` on purpose: a
 * stranger probing slugs must not be able to tell "no such business" from
 * "trial expired" from "booking disabled".
 */
const CODE_MAP: Record<string, PublicErrorCode> = {
  business_inactive: 'not_bookable',
  booking_disabled: 'not_bookable',
  unknown_service: 'not_bookable',
  service_unavailable: 'not_bookable',
  no_staff: 'slot_unavailable',
  staff_unavailable: 'slot_unavailable',
  no_resource: 'slot_unavailable',
  slot_unavailable: 'slot_unavailable',
  slot_taken: 'slot_unavailable',
  outside_window: 'slot_unavailable',
  too_soon: 'slot_unavailable',
  invalid_phone: 'invalid_phone',
  invalid_name: 'invalid_name',
  email_required: 'email_required',
  missing_answer: 'missing_answer',
  invalid_answer: 'invalid_answer',
  unknown_field: 'invalid_answer',
  too_many_answers: 'bad_request',
  demo_business: 'demo_not_live',
};

export function toPublicCode(rpcCode: string | null | undefined): PublicErrorCode {
  if (!rpcCode) return 'server_error';
  // An unmapped code is a code we have not thought about. Fail generically
  // rather than forwarding something that might describe our internals.
  return CODE_MAP[rpcCode] ?? 'server_error';
}

/** HTTP status for a public reason. */
function statusFor(code: PublicErrorCode): number {
  switch (code) {
    case 'bad_request':
    case 'invalid_answer':
    case 'missing_answer':
    case 'invalid_phone':
    case 'invalid_name':
    case 'email_required':
    case 'signature_required':
    case 'invalid_signature':
    case 'needs_details':
    case 'too_fast':
      return 400;
    case 'invalid_session':
      return 401;
    case 'not_bookable':
      // 404, not 403: "there is nothing bookable here" without confirming that
      // a business exists behind the slug.
      return 404;
    case 'not_found':
      return 404;
    case 'invalid_token':
      // 404, deliberately, and identical for every token failure: a 401 or 403
      // would confirm that the token format was recognised.
      return 404;
    case 'cancel_window_passed':
    case 'not_cancellable':
      // 409: the request was well formed, but the booking's state or the
      // business's rules do not allow it.
      return 409;
    case 'demo_not_live':
      // 409: well formed, but this business does not take real bookings.
      return 409;
    case 'demo_expired':
      // 410 Gone: the demo page existed and has ended.
      return 410;
    case 'slot_unavailable':
      // 409: the request was well-formed but the world moved. The page should
      // refresh the slots and let the customer pick again.
      return 409;
    case 'rate_limited':
    case 'monthly_limit':
    case 'session_limit':
      return 429;
    case 'ai_off':
      return 503;
    case 'server_error':
      return 500;
  }
}

export function jsonOk(req: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { ...corsHeaders(req.headers.get('origin')), 'Content-Type': 'application/json' },
  });
}

export function jsonError(
  req: Request,
  code: PublicErrorCode,
  extra?: { fieldId?: string | null; retryAfterSeconds?: number; businessName?: string | null },
): Response {
  const body: Record<string, unknown> = { ok: false, code };
  if (extra?.fieldId) body.field_id = extra.fieldId;
  // Only for demo codes: the expired page names the business in its WhatsApp text.
  if (extra?.businessName && (code === 'demo_expired' || code === 'demo_not_live')) {
    body.business_name = extra.businessName;
  }

  const headers: Record<string, string> = {
    ...corsHeaders(req.headers.get('origin')),
    'Content-Type': 'application/json',
  };

  // A 429 without Retry-After leaves a well-behaved client guessing, and a
  // guessing client retries in a tight loop — which is the behaviour the limit
  // exists to stop. The value comes from the RPC (when the oldest attempt in the
  // window expires), so it is honest rather than a fixed guess.
  if (code === 'rate_limited') {
    headers['Retry-After'] = String(Math.max(1, extra?.retryAfterSeconds ?? 60));
  }

  return new Response(JSON.stringify(body), { status: statusFor(code), headers });
}

/**
 * Log an unexpected failure server-side with enough context to debug, while the
 * customer gets only `server_error`.
 *
 * Never log the request body: it holds a name, a phone number and possibly
 * medical answers. Only the endpoint, the slug and the error.
 */
export function logUnexpected(endpoint: string, slug: string | null, err: unknown): void {
  console.error(
    JSON.stringify({
      endpoint,
      slug,
      error: err instanceof Error ? { name: err.name, message: err.message } : String(err),
    }),
  );
}
