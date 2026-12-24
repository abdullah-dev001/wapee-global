import { describe, expect, it } from 'vitest';

import { addDays, buildPrompt, localDate, OUTPUT_SCHEMA, type PromptInput } from './prompt';

const input: PromptInput = {
  businessName: 'Glow\nSalon',
  now: new Date('2026-12-24T21:30:00Z'),
  timezone: 'Asia/Dubai',
  bookingWindowDays: 30,
  currency: 'KWD',
  showPrices: true,
  services: [
    { id: 'id-a', name: 'Fade', duration_minutes: 30, price_minor: 6500, category_name: 'Hair' },
  ],
  staff: [{ id: 'id-ann', display_name: 'Ann' }],
  serviceStaff: [{ service_id: 'id-a', staff_id: 'id-ann' }],
  locations: [
    {
      name: 'Main',
      address: '1 High St',
      hours: [{ day_of_week: 0, start_minute: 600, end_minute: 1380 }],
    },
  ],
  faqs: [{ q: 'Parking?', a: 'Yes.' }],
};

describe('buildPrompt', () => {
  it('uses codes, never ids, and the branch day', () => {
    const p = buildPrompt(input);
    expect(p.today).toBe('2026-12-25');
    expect(p.system).toContain('Today is Friday 2026-12-25');
    expect(p.system).toContain('"Glow Salon"');
    expect(p.system).toContain('s1: Fade | 30 min | category Hair | KWD 6.5 | done by t1');
    expect(p.system).toContain('t1: Ann');
    expect(p.system).toContain('Sunday: 10:00 AM - 11:00 PM; Monday: closed');
    expect(p.system).toContain('Q: Parking?');
    expect(p.system).not.toContain('id-a');
    expect(p.services.get('s1')).toBe('id-a');
    expect(p.staff.get('t1')).toBe('id-ann');
    expect(p.prices).toEqual([6.5]);
  });

  it('says what is being chosen, only while a booking is open', () => {
    expect(buildPrompt(input).system).not.toContain('choosing a booking now');
    const booking = { service_id: 'id-a', staff_id: 'nobody', date: '2026-12-26', time: '15:00' };
    expect(buildPrompt({ ...input, booking }).system).toContain(
      'NOT booked yet: service s1, date 2026-12-26, time 3:00 PM.',
    );
  });

  it('leaves out prices and staff when hidden', () => {
    const p = buildPrompt({ ...input, showPrices: false, staff: [], serviceStaff: [] });
    expect(p.system).not.toContain('KWD');
    expect(p.system).not.toContain('Staff:');
    expect(p.system).not.toContain('done by');
    expect(p.prices).toEqual([]);
  });

  it('says services are unknown without a location', () => {
    const p = buildPrompt({ ...input, services: [], staff: [], serviceStaff: [] });
    expect(p.system).toContain('not listed until the customer picks a location');
    expect(p.services.size).toBe(0);
  });

  it('date helpers cross month and year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(localDate(new Date('2026-12-31T23:00:00Z'), 'America/New_York')).toBe('2026-12-31');
  });

  it('schema requires every property and allows no other', () => {
    const s = OUTPUT_SCHEMA as { properties: object; required: string[] };
    expect(s.required.sort()).toEqual(Object.keys(s.properties).sort());
    expect(OUTPUT_SCHEMA.additionalProperties).toBe(false);
  });
});
