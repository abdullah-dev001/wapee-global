import { describe, expect, it } from 'vitest';

import {
  CHECKOUT_MEMORY_TTL_MS,
  CHECKOUT_WAIT_MS,
  checkoutWait,
  parsePurchase,
  parseReturnedAt,
  purchaseApplied,
  stripCheckoutParams,
  type BillingStateLike,
} from './checkoutReturn';

const NOW = 1_800_000_000_000;

describe('stripCheckoutParams', () => {
  it('removes the checkout id and Polar customer session token', () => {
    expect(
      stripCheckoutParams('?checkout=done&checkout_id=abc&customer_session_token=polar_cst_x'),
    ).toEqual({ search: '', returned: true });
  });

  it('keeps every other param in order', () => {
    expect(
      stripCheckoutParams('?plan=team&checkout=done&customer_session_token=polar_cst_x&tab=2'),
    ).toEqual({ search: '?plan=team&tab=2', returned: true });
  });

  it('strips a stray token even without a completed checkout (not a return)', () => {
    expect(stripCheckoutParams('?customer_session_token=polar_cst_x')).toEqual({
      search: '',
      returned: false,
    });
    expect(stripCheckoutParams('?checkout_id=abc')).toEqual({ search: '', returned: true });
  });

  it('returns null when there is nothing to strip', () => {
    expect(stripCheckoutParams('')).toBeNull();
    expect(stripCheckoutParams('?plan=team')).toBeNull();
  });
});

describe('parsePurchase / parseReturnedAt', () => {
  const raw = (o: unknown) => JSON.stringify(o);

  it('accepts a fresh, well-formed purchase', () => {
    expect(parsePurchase(raw({ kind: 'plan', key: 'solo', startedAt: NOW - 1000 }), NOW)).toEqual({
      kind: 'plan',
      key: 'solo',
      startedAt: NOW - 1000,
    });
  });

  it('rejects malformed, tampered or stale ones', () => {
    expect(parsePurchase(null, NOW)).toBeNull();
    expect(parsePurchase('not json', NOW)).toBeNull();
    expect(parsePurchase(raw({ kind: 'seat', key: 'solo', startedAt: NOW }), NOW)).toBeNull();
    expect(parsePurchase(raw({ kind: 'plan', key: 'Solo!', startedAt: NOW }), NOW)).toBeNull();
    expect(parsePurchase(raw({ kind: 'plan', key: 'solo', startedAt: 'x' }), NOW)).toBeNull();
    expect(
      parsePurchase(
        raw({ kind: 'plan', key: 'solo', startedAt: NOW - CHECKOUT_MEMORY_TTL_MS - 1 }),
        NOW,
      ),
    ).toBeNull();
    expect(
      parsePurchase(raw({ kind: 'plan', key: 'solo', startedAt: NOW + 3_600_000 }), NOW),
    ).toBeNull();
  });

  it('reads a returned-at time within the memory window only', () => {
    expect(parseReturnedAt(String(NOW - 5000), NOW)).toBe(NOW - 5000);
    expect(parseReturnedAt(null, NOW)).toBeNull();
    expect(parseReturnedAt('abc', NOW)).toBeNull();
    expect(parseReturnedAt(String(NOW - CHECKOUT_MEMORY_TTL_MS - 1), NOW)).toBeNull();
  });
});

describe('purchaseApplied', () => {
  const state = (over: Partial<BillingStateLike> = {}): BillingStateLike => ({
    billingSource: 'polar',
    plan: { key: 'solo' },
    addons: [],
    ...over,
  });

  it('a plan purchase is applied once that plan is the Polar plan', () => {
    const p = { kind: 'plan' as const, key: 'team', startedAt: NOW };
    expect(purchaseApplied(p, state())).toBe(false);
    expect(purchaseApplied(p, state({ plan: { key: 'team' } }))).toBe(true);
    expect(purchaseApplied(p, state({ billingSource: 'manual', plan: { key: 'team' } }))).toBe(
      false,
    );
  });

  it('an add-on purchase is applied once the add-on is live', () => {
    const p = { kind: 'addon' as const, key: 'custom_roles', startedAt: NOW };
    expect(purchaseApplied(p, state())).toBe(false);
    expect(purchaseApplied(p, state({ addons: [{ key: 'custom_roles' }] }))).toBe(true);
  });

  it('without a remembered purchase any Polar plan counts', () => {
    expect(purchaseApplied(null, state())).toBe(true);
    expect(purchaseApplied(null, state({ plan: null }))).toBe(false);
    expect(purchaseApplied(null, state({ billingSource: 'manual' }))).toBe(false);
  });
});

describe('checkoutWait', () => {
  it('no return or already applied -> none', () => {
    expect(checkoutWait(null, false, NOW)).toBe('none');
    expect(checkoutWait(NOW - 1000, true, NOW)).toBe('none');
  });

  it('waits, then turns slow when the bounded wait runs out', () => {
    expect(checkoutWait(NOW - 1000, false, NOW)).toBe('waiting');
    expect(checkoutWait(NOW - CHECKOUT_WAIT_MS, false, NOW)).toBe('slow');
  });
});
