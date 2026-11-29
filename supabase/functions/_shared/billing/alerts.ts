/**
 * Which billing failures email the operator (migration 20261129100000, table ops_alerts).
 * Pure (no Deno globals), unit-tested in alerts.test.ts.
 *
 * An alert kind is "<source>:<type>", and the database keeps at most one per kind per UTC
 * day, so a flood of the same failure sends one email. Only failures that are OURS to fix
 * alert: a rejected token, Polar being down, a bad webhook signature, a missing secret, a
 * follow-up that could not run. A customer's declined card (402) or a normal refusal
 * (404 / 409 / 422) never alerts.
 */
import type { PolarFailure } from './polarErrors.ts';

export type AlertSource = 'polar_webhook' | 'billing_reconcile' | 'billing';

export type AlertType =
  | 'polar_auth'
  | 'polar_rate_limited'
  | 'polar_unavailable'
  | 'signature'
  | 'not_configured'
  | 'followups_failed'
  | 'crashed';

export type Alert = { kind: string; detail: string };

export function alertKind(source: AlertSource, type: AlertType): string {
  return `${source}:${type}`;
}

/** The alert type for a failed Polar call, or null when it is not ours to fix. */
export function polarAlertType(r: PolarFailure): AlertType | null {
  if (r.status === 401 || r.status === 403) return 'polar_auth';
  if (r.status === 429) return 'polar_rate_limited';
  if (r.status === 0 || r.status >= 500) return 'polar_unavailable';
  return null;
}

/** The alert for a failed Polar call (`call` names it, e.g. "get subscription"), or null. */
export function polarAlert(source: AlertSource, call: string, r: PolarFailure): Alert | null {
  const type = polarAlertType(r);
  if (!type) return null;
  return { kind: alertKind(source, type), detail: `polar ${call}: ${r.status} ${r.error}` };
}

/** What the operator should do, per type (English; one operator). */
export const ALERT_ADVICE: Record<AlertType, string> = {
  polar_auth:
    'Polar refused our access token (expired, revoked or missing a scope). Create a new token in Polar (no expiry, scopes as in docs) and update the POLAR_ACCESS_TOKEN Edge secret. Until then checkout fails and webhooks cannot re-read subscriptions, so paid plans can lock when their grace ends.',
  polar_rate_limited:
    'Polar is rate-limiting our calls. Usually temporary; if it repeats, check for a loop or a burst of webhooks.',
  polar_unavailable:
    'Polar did not answer (5xx, timeout or network). Usually temporary: check status.polar.sh. Webhooks are retried by Polar and the nightly reconcile catches up.',
  signature:
    'A webhook arrived with an invalid signature. If real deliveries are failing, POLAR_WEBHOOK_SECRET no longer matches the endpoint signing secret in Polar: copy it again. A single one can also be a stranger probing the URL.',
  not_configured:
    'Polar secrets are missing (POLAR_ACCESS_TOKEN, POLAR_SERVER or POLAR_WEBHOOK_SECRET). Billing is not running until they are set.',
  followups_failed:
    'A billing follow-up (cancel / revoke / refund of a duplicate or an add-on) could not run. It is retried, but check the Edge Function logs and the business in Polar.',
  crashed:
    'The job stopped with an unexpected error (often the database). Check the Edge Function logs; the next run starts from scratch.',
};

/** The type part of a kind ("polar_webhook:signature" -> "signature"), or null. */
export function alertTypeOf(kind: string): AlertType | null {
  const type = kind.split(':')[1] ?? '';
  return type in ALERT_ADVICE ? (type as AlertType) : null;
}
