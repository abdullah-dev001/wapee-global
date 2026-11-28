/**
 * How a failed Polar call becomes a code the app can word, and what gets logged.
 * Pure (no Deno globals), unit-tested in billing.test.ts.
 *
 * Incident 2026-11-28 (B-013): the production token was rejected (401 invalid_token); the
 * function answered a generic 502 and logged nothing, so the only trace was the nightly
 * reconcile job. Now a 401 is `not_configured` (our setup, 503) and every failure that is not
 * the customer's own card is logged as "polar <call>: <status> <error name>".
 */
import type { PolarResult } from './polarClient.ts';

export type PolarFailure = Exclude<PolarResult<unknown>, { ok: true }>;

/** A Polar refusal as a code the app can word. */
export function polarCode(r: PolarFailure): string {
  if (r.status === 401) return 'not_configured'; // bad / expired / revoked token: ours to fix
  if (r.status === 402) return 'payment_failed';
  if (r.status === 403 || r.status === 409) return 'not_allowed';
  if (r.status === 429) return 'busy';
  return 'polar_unavailable'; // network (0), timeouts, 5xx, unexpected 4xx such as 422
}

/** False only for the customer's own payment failure; everything else is ours to look at. */
export function shouldLogPolarFailure(r: PolarFailure): boolean {
  return r.status !== 402;
}

/** One log line: which call failed, the HTTP status and Polar's error name. Never a body or token. */
export function polarFailureMessage(call: string, r: PolarFailure): string {
  return `polar ${call}: ${r.status} ${r.error}`;
}
