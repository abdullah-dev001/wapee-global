import { describe, expect, it } from 'vitest';

import { jsonError, toPublicCode } from './response.ts';

describe('toPublicCode', () => {
  it('maps email_required to its own public code (not server_error)', () => {
    expect(toPublicCode('email_required')).toBe('email_required');
  });

  it('still collapses an unknown code to server_error', () => {
    expect(toPublicCode('something_new')).toBe('server_error');
  });
});

describe('jsonError', () => {
  it('returns email_required as a 400 with the code in the body', async () => {
    const res = jsonError(new Request('https://example.test/'), 'email_required');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, code: 'email_required' });
  });
});

describe('demo codes', () => {
  it('maps the RPC demo_business to the public demo_not_live (409)', async () => {
    expect(toPublicCode('demo_business')).toBe('demo_not_live');
    const res = jsonError(new Request('https://example.test/'), 'demo_not_live');
    expect(res.status).toBe(409);
  });

  it('returns demo_expired as 410 with the business name', async () => {
    const res = jsonError(new Request('https://example.test/'), 'demo_expired', {
      businessName: 'Test Fade Barbers Demo',
    });
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({
      ok: false,
      code: 'demo_expired',
      business_name: 'Test Fade Barbers Demo',
    });
  });

  it('never adds a business name to other codes', async () => {
    const res = jsonError(new Request('https://example.test/'), 'not_found', {
      businessName: 'Secret',
    });
    expect(await res.json()).toEqual({ ok: false, code: 'not_found' });
  });
});
