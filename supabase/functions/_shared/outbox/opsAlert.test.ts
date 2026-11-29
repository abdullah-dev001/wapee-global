import { describe, expect, it } from 'vitest';

import { renderOpsAlertEmail, sendOpsAlerts, type OpsAlert } from './opsAlert.ts';
import type { EmailMessage, ProviderResult } from './types.ts';

const PROJECT = 'https://app.example.com';

function alert(over: Partial<OpsAlert> = {}): OpsAlert {
  return {
    id: 'o1',
    kind: 'billing_reconcile:polar_auth',
    detail: 'polar list subscriptions: 401 invalid_token',
    at: '2026-11-29T03:17:05Z',
    ...over,
  };
}

describe('renderOpsAlertEmail', () => {
  it('names the kind, the environment, the time, the detail and the advice', () => {
    const m = renderOpsAlertEmail(alert(), PROJECT);
    expect(m.subject).toBe(`Billing alert (${PROJECT}): billing_reconcile:polar_auth`);
    expect(m.text).toContain('2026-11-29 03:17 UTC');
    expect(m.text).toContain('401 invalid_token');
    expect(m.text).toContain('POLAR_ACCESS_TOKEN');
    expect(m.text).toContain('at most one email per alert type per day');
  });

  it('escapes the detail in html and copes with no detail / unknown kind', () => {
    const m = renderOpsAlertEmail(alert({ detail: '<b>x</b>' }), PROJECT);
    expect(m.html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(m.html).not.toContain('<b>x</b>');
    const bare = renderOpsAlertEmail(alert({ kind: 'x:unknown', detail: null }), PROJECT);
    expect(bare.text).not.toContain('Detail:');
    expect(bare.text).toContain('Check the Edge Function logs.');
  });
});

describe('sendOpsAlerts', () => {
  it('sends each claimed alert to the operator once and finishes it', async () => {
    const sent: EmailMessage[] = [];
    const finished: [string, boolean, string | null][] = [];
    const n = await sendOpsAlerts({
      claim: async () => [alert(), alert({ id: 'o2', kind: 'polar_webhook:signature' })],
      finish: async (id, ok, err) => {
        finished.push([id, ok, err]);
      },
      sendEmail: async (m): Promise<ProviderResult> => {
        sent.push(m);
        return m.idempotencyKey === 'ops_alert:o2'
          ? { ok: false, retryable: true, code: 'rate_limited', message: 'slow down' }
          : { ok: true, id: 'e1' };
      },
      to: 'ops@example.com',
      project: PROJECT,
    });
    expect(n).toBe(1);
    expect(sent.map((m) => m.to)).toEqual(['ops@example.com', 'ops@example.com']);
    expect(sent[0]?.idempotencyKey).toBe('ops_alert:o1');
    expect(finished).toEqual([
      ['o1', true, null],
      ['o2', false, 'rate_limited: slow down'],
    ]);
  });

  it('a throwing provider is a failed (retryable) send, not a crash', async () => {
    const finished: [string, boolean, string | null][] = [];
    const n = await sendOpsAlerts({
      claim: async () => [alert()],
      finish: async (id, ok, err) => {
        finished.push([id, ok, err]);
      },
      sendEmail: async () => {
        throw new Error('boom');
      },
      to: 'ops@example.com',
      project: PROJECT,
    });
    expect(n).toBe(0);
    expect(finished).toEqual([['o1', false, 'exception: boom']]);
  });
});
