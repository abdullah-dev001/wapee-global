import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  MAX_DEMO_SLUG,
  defaultAbout,
  demoOwnerEmail,
  instagramUrl,
  parseTime,
  slugify,
  toE164,
  validateDemoFile,
} from './demoFile.mjs';

const read = (name) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../demos/${name}`, import.meta.url)), 'utf8'));

const ALL_OPEN = Object.fromEntries(
  ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
    d,
    { open: '10:00', close: '22:00' },
  ]),
);
const minimal = (over = {}) => ({
  name: 'Glow Ladies Salon',
  category: 'ladies_salon',
  city: 'Dubai',
  hours: ALL_OPEN,
  services: [{ name: 'Blow dry', duration_min: 45, price: 80 }],
  ...over,
});

describe('slugify', () => {
  it('lower-cases, drops accents and punctuation', () => {
    expect(slugify('Test Fade Barbers Demo!')).toBe('test-fade-barbers-demo');
    expect(slugify('  Café Ñail & Lash  ')).toBe('cafe-nail-and-lash');
    expect(slugify('Al-Noor --- Spa')).toBe('al-noor-spa');
  });
  it('caps the length so the demo owner email stays valid', () => {
    const slug = slugify('a'.repeat(30) + ' ' + 'b'.repeat(40));
    expect(slug.length).toBeLessThanOrEqual(MAX_DEMO_SLUG);
    expect(slug.endsWith('-')).toBe(false);
    expect(demoOwnerEmail(slug).split('@')[0].length).toBeLessThanOrEqual(64);
  });
  it('gives an empty slug for a name with no latin letters', () => {
    expect(slugify('صالون')).toBe('');
  });
});

describe('small parsers', () => {
  it('parseTime', () => {
    expect(parseTime('10:00')).toBe(600);
    expect(parseTime('9:30')).toBe(570);
    expect(parseTime('24:00')).toBe(1440);
    expect(parseTime('24:30')).toBeNull();
    expect(parseTime('10am')).toBeNull();
  });
  it('toE164', () => {
    expect(toE164('+971 50 123 4567')).toBe('+971501234567');
    expect(toE164('00971-4-123-4567')).toBe('+97141234567');
    expect(toE164('050 123 4567')).toBeNull();
  });
  it('instagramUrl', () => {
    expect(instagramUrl('@fade.barbers')).toBe('https://www.instagram.com/fade.barbers');
    expect(instagramUrl('https://instagram.com/fade_barbers/')).toBe(
      'https://www.instagram.com/fade_barbers',
    );
    expect(instagramUrl('not a handle!')).toBeNull();
  });
});

describe('validateDemoFile — defaults', () => {
  it('fills slug, AE / Asia/Dubai / AED / 5% VAT, staff and about', () => {
    const r = validateDemoFile(minimal());
    expect(r.ok).toBe(true);
    expect(r.demo).toMatchObject({
      slug: 'glow-ladies-salon',
      country: 'AE',
      timezone: 'Asia/Dubai',
      currency: 'AED',
      taxRateBp: 500,
      industry: 'salon',
      staff: [{ name: 'Stylist 1' }, { name: 'Stylist 2' }],
    });
    expect(r.demo.about).toBe(defaultAbout('Glow Ladies Salon', 'ladies_salon', 'Dubai'));
    expect(r.demo.hours).toHaveLength(7);
    expect(r.demo.services[0]).toEqual({
      name: 'Blow dry',
      category: null,
      duration_min: 45,
      price_minor: 8000,
    });
  });

  it('keeps given staff and a "closed" day', () => {
    const r = validateDemoFile(
      minimal({ staff: [{ name: 'Ali' }], hours: { ...ALL_OPEN, fri: 'closed' } }),
    );
    expect(r.ok).toBe(true);
    expect(r.demo.staff).toEqual([{ name: 'Ali' }]);
    expect(r.demo.hours.map((h) => h.day_of_week).sort()).toEqual([0, 1, 2, 3, 4, 6]);
  });

  it('accepts full day names and uses dow 0 = Sunday', () => {
    const r = validateDemoFile(
      minimal({
        hours: {
          monday: 'closed',
          tuesday: 'closed',
          wednesday: 'closed',
          thursday: 'closed',
          friday: 'closed',
          saturday: 'closed',
          sunday: { open: '09:00', close: '12:30' },
        },
      }),
    );
    expect(r.ok).toBe(true);
    expect(r.demo.hours).toEqual([{ day_of_week: 0, start_minute: 540, end_minute: 750 }]);
  });
});

describe('validateDemoFile — errors are clear and complete', () => {
  it('missing services', () => {
    const r = validateDemoFile(minimal({ services: [] }));
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('services: at least one service is required');
  });

  it('bad hours', () => {
    const r = validateDemoFile(
      minimal({
        hours: {
          ...ALL_OPEN,
          mon: { open: '22:00', close: '10:00' },
          tue: { open: '9am', close: '17:00' },
          funday: 'closed',
        },
      }),
    );
    expect(r.ok).toBe(false);
    expect(r.errors).toEqual(
      expect.arrayContaining([
        'hours.mon: close must be after open (overnight hours are not supported)',
        'hours.tue.open: time like "10:00"',
        'hours.funday: unknown day (use mon, tue, wed, thu, fri, sat, sun)',
      ]),
    );
  });

  it('a missing day and an all-closed week', () => {
    const { sun, ...noSunday } = ALL_OPEN;
    expect(sun).toBeDefined();
    expect(validateDemoFile(minimal({ hours: noSunday })).errors).toContain(
      'hours.sun: missing (give hours or "closed")',
    );
    const closed = Object.fromEntries(Object.keys(ALL_OPEN).map((d) => [d, 'closed']));
    expect(validateDemoFile(minimal({ hours: closed })).errors).toContain(
      'hours: at least one day must be open',
    );
  });

  it('bad price', () => {
    const r = validateDemoFile(
      minimal({
        services: [
          { name: 'A', duration_min: 30, price: -1 },
          { name: 'B', duration_min: 30, price: '50' },
          { name: 'C', duration_min: 30, price: 10.555 },
        ],
      }),
    );
    expect(r.errors).toEqual([
      'services[0].price: a number ≥ 0, e.g. 45 or 45.5',
      'services[1].price: a number ≥ 0, e.g. 45 or 45.5',
      'services[2].price: AED allows at most 2 decimals',
    ]);
  });

  it('bad duration, duplicate service, unknown field, bad category and colour', () => {
    const r = validateDemoFile(
      minimal({
        category: 'gym',
        brand_color: 'red',
        servces: [],
        services: [
          { name: 'Cut', duration_min: 2, price: 10 },
          { name: 'cut', duration_min: 30, price: 10 },
        ],
      }),
    );
    expect(r.errors).toEqual(
      expect.arrayContaining([
        'servces: unknown field (typo?)',
        'category: must be one of ladies_salon | barbershop | spa | nail_lash | clinic',
        'brand_color: hex like #1A2B3C',
        'services[0].duration_min: whole minutes, 5–600',
        'services[1].name: "cut" is listed twice',
      ]),
    );
  });

  it('required fields and a bad slug', () => {
    const r = validateDemoFile({ slug: 'Bad Slug', hours: ALL_OPEN, services: [] });
    expect(r.errors).toEqual(
      expect.arrayContaining([
        'name: required',
        'category: required (ladies_salon | barbershop | spa | nail_lash | clinic)',
        'city: required',
        `slug: use 3–${MAX_DEMO_SLUG} lower-case letters, digits and dashes (not at the ends)`,
      ]),
    );
  });

  it('JPY has no decimals; bad phone / timezone / currency', () => {
    const r = validateDemoFile(
      minimal({
        currency: 'JPY',
        timezone: 'Mars/Base',
        phone: '050 123',
        services: [{ name: 'Cut', duration_min: 30, price: 10.5 }],
      }),
    );
    expect(r.errors).toEqual(
      expect.arrayContaining([
        'timezone: unknown time zone "Mars/Base"',
        'phone: international format, e.g. +971 4 123 4567',
        'services[0].price: JPY allows at most 0 decimals',
      ]),
    );
    expect(validateDemoFile(minimal({ currency: 'XYZ1' })).errors).toContain(
      'currency: unknown currency "XYZ1"',
    );
  });
});

describe('hero fields', () => {
  it('passes tagline, hero_image and highlights through', () => {
    const r = validateDemoFile(
      minimal({
        tagline: 'Sharp fades since 2010',
        hero_image: 'https://example.com/a.jpg',
        highlights: ['Walk-ins welcome', ' Free parking '],
      }),
    );
    expect(r.errors).toEqual([]);
    expect(r.demo.tagline).toBe('Sharp fades since 2010');
    expect(r.demo.heroImage).toBe('https://example.com/a.jpg');
    expect(r.demo.highlights).toEqual(['Walk-ins welcome', 'Free parking']);
  });
  it('defaults: no tagline, no hero image, no highlights', () => {
    const r = validateDemoFile(minimal({}));
    expect(r.demo.tagline).toBeNull();
    expect(r.demo.heroImage).toBeNull();
    expect(r.demo.highlights).toEqual([]);
  });
  it('rejects too many or bad highlights', () => {
    expect(validateDemoFile(minimal({ highlights: ['a', 'b', 'c', 'd', 'e'] })).errors).toContain(
      'highlights: at most 4',
    );
    expect(validateDemoFile(minimal({ highlights: 'nope' })).errors[0]).toMatch(/^highlights:/);
    expect(validateDemoFile(minimal({ highlights: [''] })).errors).toContain(
      'highlights[0]: a short text',
    );
  });
});

describe('booking chat fields', () => {
  it('defaults: a greeting with the name and 4 FAQs the database accepts', () => {
    const { demo } = validateDemoFile(minimal({}));
    expect(demo.chatGreeting).toContain(demo.name);
    expect(demo.chatFaqs).toHaveLength(4);
    expect(demo.chatFaqs.every((f) => f.q.length <= 200 && f.a.length <= 1000)).toBe(true);
  });
  it('uses the file values and rejects bad ones', () => {
    const ok = validateDemoFile(
      minimal({ chat_greeting: 'Hello', chat_faqs: [{ q: 'Parking?', a: 'Yes.' }] }),
    );
    expect(ok.demo.chatGreeting).toBe('Hello');
    expect(ok.demo.chatFaqs).toEqual([{ q: 'Parking?', a: 'Yes.' }]);
    expect(validateDemoFile(minimal({ chat_faqs: [{ q: 'x' }] })).errors[0]).toMatch(/chat_faqs/);
    expect(validateDemoFile(minimal({ chat_greeting: 'a'.repeat(301) })).errors[0]).toMatch(
      /^chat_greeting:/,
    );
  });
});

describe('repo files', () => {
  it('the template is valid', () => {
    expect(validateDemoFile(read('_template.json')).errors).toEqual([]);
  });
  it('the Dubai barber example is valid: 6 AED services, open 10:00–23:00 every day', () => {
    const r = validateDemoFile(read('example-dubai-barber.json'));
    expect(r.errors).toEqual([]);
    expect(r.demo.currency).toBe('AED');
    expect(r.demo.services).toHaveLength(6);
    expect(r.demo.hours).toHaveLength(7);
    expect(r.demo.hours.every((h) => h.start_minute === 600 && h.end_minute === 1380)).toBe(true);
  });
});
