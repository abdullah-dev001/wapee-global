/**
 * Operator alert emails (migration 20261129100000, table ops_alerts): billing_reconcile and
 * polar_webhook raise them, the outbox worker sends them. Same shape as adminAlert.ts:
 * `renderOpsAlertEmail` is pure, `sendOpsAlerts` takes its I/O as arguments. English only.
 *
 * Recipient: the OPS_ALERT_EMAIL Edge secret, else DEFAULT_OPS_ALERT_EMAIL (the support address,
 * same value as src/config/brand.ts `supportEmail`).
 */

import { ALERT_ADVICE, alertTypeOf } from '../billing/alerts.ts';
import { formatAlertTime } from './adminAlert.ts';
import type { EmailMessage, ProviderResult } from './types.ts';

export const DEFAULT_OPS_ALERT_EMAIL = 'wapeeglobal@gmail.com';

export type OpsAlert = { id: string; kind: string; detail: string | null; at: string };

function escapeText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderOpsAlertEmail(
  alert: OpsAlert,
  project: string,
): { subject: string; text: string; html: string } {
  const type = alertTypeOf(alert.kind);
  const lines = [
    `Billing alert (${project}): ${alert.kind} at ${formatAlertTime(alert.at)}.`,
    ...(alert.detail ? [`Detail: ${alert.detail}`] : []),
    type ? ALERT_ADVICE[type] : 'Check the Edge Function logs.',
    'You get at most one email per alert type per day. Later failures of the same type today are not emailed.',
  ];
  return {
    subject: `Billing alert (${project}): ${alert.kind}`,
    text: lines.join('\n\n'),
    html: lines.map((l) => `<p>${escapeText(l)}</p>`).join('\n'),
  };
}

export type OpsAlertDeps = {
  claim: (limit: number) => Promise<OpsAlert[]>;
  finish: (id: string, ok: boolean, error: string | null) => Promise<void>;
  sendEmail: (m: EmailMessage) => Promise<ProviderResult>;
  to: string;
  /** Which environment raised it, e.g. the site URL; shown in the subject. */
  project: string;
};

/** Claims and sends one batch of due ops alerts. Returns how many were sent. */
export async function sendOpsAlerts(deps: OpsAlertDeps): Promise<number> {
  const alerts = await deps.claim(10);
  let sent = 0;
  for (const a of alerts) {
    const mail = renderOpsAlertEmail(a, deps.project);
    let result: ProviderResult;
    try {
      result = await deps.sendEmail({
        to: deps.to,
        ...mail,
        idempotencyKey: `ops_alert:${a.id}`,
        unsubscribeUrl: null,
        oneClickUrl: null,
      });
    } catch (err) {
      result = {
        ok: false,
        retryable: true,
        code: 'exception',
        message: err instanceof Error ? err.message : 'error',
      };
    }
    if (result.ok) sent += 1;
    await deps.finish(
      a.id,
      result.ok,
      result.ok ? null : `${result.code ?? 'error'}: ${result.message}`,
    );
  }
  return sent;
}
