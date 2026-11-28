import { describe, expect, it } from 'vitest';

import {
  polarCode,
  polarFailureMessage,
  shouldLogPolarFailure,
  type PolarFailure,
} from './polarErrors.ts';

const fail = (status: number, error = `http_${status}`): PolarFailure => ({
  ok: false,
  status,
  error,
});

describe('polarCode (B-013)', () => {
  it('a rejected token is our setup problem, not "Polar is down"', () => {
    expect(polarCode(fail(401, 'invalid_token'))).toBe('not_configured');
  });

  it('keeps the existing business codes', () => {
    expect(polarCode(fail(402, 'PaymentFailed'))).toBe('payment_failed');
    expect(polarCode(fail(403))).toBe('not_allowed');
    expect(polarCode(fail(409))).toBe('not_allowed');
    expect(polarCode(fail(429))).toBe('busy');
  });

  it('network, 5xx and unexpected 4xx are polar_unavailable', () => {
    expect(polarCode(fail(0, 'network'))).toBe('polar_unavailable');
    expect(polarCode(fail(500))).toBe('polar_unavailable');
    expect(polarCode(fail(422, 'RequestValidationError'))).toBe('polar_unavailable');
  });
});

describe('logging Polar failures (B-013)', () => {
  it('logs everything except the customer’s own declined payment', () => {
    expect(shouldLogPolarFailure(fail(401, 'invalid_token'))).toBe(true);
    expect(shouldLogPolarFailure(fail(404))).toBe(true);
    expect(shouldLogPolarFailure(fail(0, 'network'))).toBe(true);
    expect(shouldLogPolarFailure(fail(402, 'PaymentFailed'))).toBe(false);
  });

  it('one line: call, status, Polar error name — nothing else', () => {
    expect(polarFailureMessage('get product', fail(401, 'invalid_token'))).toBe(
      'polar get product: 401 invalid_token',
    );
  });
});
