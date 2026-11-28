import { describe, expect, it } from 'vitest';

import { loadNodeFs } from '@/test/nodeFs';

import en from '@/lib/i18n/locales/en/common.json';

/**
 * B-013 regression: every code the billing path can answer (billing_prepare SQL, the `billing`
 * Edge Function, its Polar error mapping and the price check) has its own message, so an owner
 * never sees a bare "Something went wrong" for a known failure. Codes the UI already prevents
 * may fall back to the generic server_error message, but only when listed here on purpose.
 */
const GENERIC_IS_FINE = new Set([
  'forbidden', // only an Owner sees the billing actions
  'invalid_input', // the app always sends a valid request
  'invalid_seats', // seat counts come from the app's own stepper
  'not_per_location', // the seats control shows only on per-location plans
  'no_billing_account', // "Manage payment" shows only once a Polar customer exists
]);

async function serverCodes(): Promise<Set<string>> {
  const fs = await loadNodeFs();
  const read = (p: string) => fs.readFileSync(fs.join(fs.root, p), 'utf8');
  const codes = new Set<string>();
  const add = (src: string, re: RegExp) => {
    for (const m of src.matchAll(re)) if (m[1]) codes.add(m[1]);
  };
  add(read('supabase/migrations/20261027120000_billing_actions.sql'), /'code', '([a-z_]+)'/g);
  add(read('supabase/functions/billing/index.ts'), /fail\(req, '([a-z_]+)'/g);
  add(read('supabase/functions/billing/index.ts'), /\? '([a-z_]+)' :/g);
  add(read('supabase/functions/billing/index.ts'), /code: '([a-z_]+)'/g);
  add(read('supabase/functions/_shared/billing/polarErrors.ts'), /return '([a-z_]+)'/g);
  add(read('supabase/functions/_shared/billing/price.ts'), /code: '([a-z_]+)'/g);
  return codes;
}

describe('billing error messages', () => {
  it('every code the server can answer has a message (or is generic on purpose)', async () => {
    const messages = en.plans.billing.actionErrors as Record<string, string>;
    const codes = await serverCodes();
    expect(codes.size).toBeGreaterThan(20);
    const missing = [...codes].filter((c) => !(c in messages) && !GENERIC_IS_FINE.has(c));
    expect(missing).toEqual([]);
  });

  it('a rejected Polar token or Polar being down tells the owner they were not charged', () => {
    const m = en.plans.billing.actionErrors;
    for (const key of [
      'not_configured',
      'polar_unavailable',
      'busy',
      'price_mismatch',
      'server_error',
    ] as const) {
      expect(m[key]).toMatch(/haven't been charged/);
    }
    expect(m.not_configured).toContain('{{email}}');
    expect(m.server_error).toContain('{{email}}');
  });
});
