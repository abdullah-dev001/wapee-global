import { describe, expect, it } from 'vitest';

import { DEMO_WHATSAPP_NUMBER } from '@/config/demo';

import { demoWhatsAppUrl, mapDemo } from './demoLogic';

describe('mapDemo', () => {
  it('maps a live demo block', () => {
    expect(
      mapDemo({ business_name: 'Test Fade Barbers Demo', expires_at: '2026-12-30T10:00:00Z' }),
    ).toEqual({ businessName: 'Test Fade Barbers Demo', expiresAt: '2026-12-30T10:00:00Z' });
  });

  it('treats null, arrays and a missing name as "not a demo"', () => {
    expect(mapDemo(null)).toBeNull();
    expect(mapDemo(undefined)).toBeNull();
    expect(mapDemo([])).toBeNull();
    expect(mapDemo({ business_name: '' })).toBeNull();
    expect(mapDemo({ expires_at: '2026-12-30T10:00:00Z' })).toBeNull();
  });
});

describe('demoWhatsAppUrl', () => {
  it('opens wa.me/<founder number> with the text encoded', () => {
    expect(demoWhatsAppUrl('Hi, I saw the demo page for A & B')).toBe(
      `https://wa.me/${DEMO_WHATSAPP_NUMBER}?text=Hi%2C%20I%20saw%20the%20demo%20page%20for%20A%20%26%20B`,
    );
  });

  it('keeps the configured number digits only', () => {
    expect(DEMO_WHATSAPP_NUMBER).toMatch(/^[1-9][0-9]{7,14}$/);
  });
});
