import { describe, expect, it } from 'vitest';

import { ALERT_ADVICE, alertKind, alertTypeOf, polarAlert, polarAlertType } from './alerts.ts';
import type { PolarFailure } from './polarErrors.ts';

const fail = (status: number, error = `http_${status}`): PolarFailure => ({
  ok: false,
  status,
  error,
});

describe('polarAlertType', () => {
  it('alerts on what is ours to fix', () => {
    expect(polarAlertType(fail(401, 'invalid_token'))).toBe('polar_auth');
    expect(polarAlertType(fail(403))).toBe('polar_auth');
    expect(polarAlertType(fail(429))).toBe('polar_rate_limited');
    expect(polarAlertType(fail(0, 'network'))).toBe('polar_unavailable');
    expect(polarAlertType(fail(500))).toBe('polar_unavailable');
    expect(polarAlertType(fail(503))).toBe('polar_unavailable');
  });

  it('never alerts on a customer card or a normal refusal', () => {
    for (const s of [400, 402, 404, 409, 422]) expect(polarAlertType(fail(s))).toBeNull();
  });
});

describe('polarAlert', () => {
  it('builds "<source>:<type>" and a detail without any body', () => {
    expect(
      polarAlert('billing_reconcile', 'list subscriptions', fail(401, 'invalid_token')),
    ).toEqual({
      kind: 'billing_reconcile:polar_auth',
      detail: 'polar list subscriptions: 401 invalid_token',
    });
    expect(polarAlert('polar_webhook', 'get subscription', fail(404))).toBeNull();
  });

  it('the billing function (checkout / portal) alerts the same way, never on a declined card', () => {
    expect(polarAlert('billing', 'create checkout', fail(401, 'invalid_token'))).toEqual({
      kind: 'billing:polar_auth',
      detail: 'polar create checkout: 401 invalid_token',
    });
    expect(polarAlert('billing', 'create customer session', fail(502))).toEqual({
      kind: 'billing:polar_unavailable',
      detail: 'polar create customer session: 502 http_502',
    });
    expect(polarAlert('billing', 'update subscription (change_plan)', fail(402))).toBeNull();
    expect(polarAlert('billing', 'get product', fail(404))).toBeNull();
  });

  it('kinds fit the database check (^[a-z0-9_.:-]{1,80}$)', () => {
    for (const type of Object.keys(ALERT_ADVICE) as (keyof typeof ALERT_ADVICE)[]) {
      for (const source of ['polar_webhook', 'billing_reconcile', 'billing'] as const) {
        expect(alertKind(source, type)).toMatch(/^[a-z0-9_.:-]{1,80}$/);
      }
    }
  });
});

describe('alertTypeOf', () => {
  it('reads the type back from a kind', () => {
    expect(alertTypeOf('polar_webhook:signature')).toBe('signature');
    expect(alertTypeOf('billing_reconcile:crashed')).toBe('crashed');
    expect(alertTypeOf('something:else')).toBeNull();
    expect(alertTypeOf('nocolon')).toBeNull();
  });
});
