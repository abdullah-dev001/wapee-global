import { describe, expect, it } from 'vitest';

import { FALLBACK, guardAnswer, type GuardContext, maskPersonal, NEUTRAL_REPLY } from './guard';

const ctx: GuardContext = {
  services: new Map([
    ['s1', 'svc-fade'],
    ['s2', 'svc-colour'],
  ]),
  staff: new Map([
    ['t1', 'ann'],
    ['t2', 'bo'],
  ]),
  serviceStaff: [
    { service_id: 'svc-fade', staff_id: 'ann' },
    { service_id: 'svc-colour', staff_id: 'bo' },
  ],
  today: '2026-12-24',
  bookingWindowDays: 30,
  currency: 'AED',
  prices: [60, 1200],
  faqs: [{ q: 'Parking?', a: 'AED 10 per hour.' }],
};

const raw = (over: Record<string, unknown> = {}) => ({
  reply: 'Sure.',
  card: 'book',
  service: null,
  staff: null,
  date: null,
  part: null,
  time: null,
  ...over,
});

describe('guardAnswer', () => {
  it('turns codes into ids', () => {
    expect(
      guardAnswer(
        raw({ service: 's1', staff: 't1', date: '2026-12-25', part: 'evening', time: '18:00' }),
        ctx,
      ),
    ).toEqual({
      reply: 'Sure.',
      card: 'book',
      service_id: 'svc-fade',
      staff_id: 'ann',
      date: '2026-12-25',
      part: 'evening',
      time: '18:00',
    });
  });

  it('drops unknown codes, card, part and time', () => {
    const a = guardAnswer(
      raw({ service: 's9', staff: 'ann', card: 'pay', part: 'night', time: '25:00' }),
      ctx,
    );
    expect(a).toMatchObject({
      service_id: null,
      staff_id: null,
      card: 'none',
      part: null,
      time: null,
    });
  });

  it('drops staff who do not do the service, keeps staff without a service', () => {
    expect(guardAnswer(raw({ service: 's1', staff: 't2' }), ctx).staff_id).toBeNull();
    expect(guardAnswer(raw({ staff: 't2' }), ctx).staff_id).toBe('bo');
  });

  it('keeps dates only inside today..window', () => {
    const date = (d: string) => guardAnswer(raw({ date: d }), ctx).date;
    expect(date('2026-12-23')).toBeNull();
    expect(date('2026-12-24')).toBe('2026-12-24');
    expect(date('2027-01-23')).toBe('2027-01-23');
    expect(date('2027-01-24')).toBeNull();
    expect(date('2026-02-30')).toBeNull();
    expect(date('tomorrow')).toBeNull();
  });

  it('cuts the reply at 600 characters', () => {
    expect(guardAnswer(raw({ reply: 'a'.repeat(900) }), ctx).reply).toHaveLength(600);
  });

  it('falls back on unusable output', () => {
    for (const bad of [null, 'text', {}, raw({ reply: '  ' })]) {
      expect(guardAnswer(bad, ctx)).toEqual(FALLBACK);
    }
  });

  it.each([
    'A fade is AED 60.',
    'Colour costs 1,200 AED.',
    'Parking is AED 10 per hour.',
    'It takes 30 minutes, at 10:00.',
    'Your booking is not confirmed until you pick a time.',
    'Once your booking is confirmed you get a message.',
    'Pick a time below to book.',
  ])('keeps %s', (reply) => {
    expect(guardAnswer(raw({ reply }), ctx).reply).toBe(reply);
  });

  it.each([
    'A fade is AED 45.',
    'Only $20 today!',
    'It is 75 dirhams.',
    'Your appointment is confirmed.',
    'Your booking for Friday at 3 has been made.',
    "I've booked you in.",
    'You are all booked.',
    'Su cita está confirmada.',
    'Aap ki booking confirm ho gayi hai.',
  ])('replaces %s', (reply) => {
    const a = guardAnswer(raw({ reply, service: 's1' }), ctx);
    expect(a).toEqual({ ...FALLBACK, reply: NEUTRAL_REPLY });
  });
});

describe('claims about free times', () => {
  const EN = 'You can see the free times below.';
  const ES = 'Puede ver los horarios disponibles abajo.';
  const UR = 'Neeche aap khali times dekh sakte hain.';

  it.each([
    ['Yes, we have openings tomorrow!', EN],
    ['We have an opening on Friday.', EN],
    ["We don't have any free slots today.", EN],
    ['Yes, 3 pm is available.', EN],
    ['3:00 PM is not available.', EN],
    ["That time's already taken.", EN],
    ['Tomorrow evening is free.', EN],
    ['Sam is available on Tuesday.', EN],
    ["Sorry, we're fully booked.", EN],
    ['Sí, tenemos disponibilidad.', ES],
    ['No tenemos huecos mañana.', ES],
    ['A las 3 está libre.', ES],
    ['Jee, slot khali hai.', UR],
    ['Kal 3 baje khali hai.', UR],
    ['3 pm available nahi hai.', UR],
    ['Kal slots available hain.', UR],
  ])('replaces %s', (reply, line) => {
    const a = guardAnswer(
      raw({ reply, card: 'none', service: 's1', date: '2026-12-25', time: '15:00' }),
      ctx,
    );
    expect(a).toMatchObject({
      reply: line,
      card: 'book',
      service_id: 'svc-fade',
      date: '2026-12-25',
      time: '15:00',
    });
  });

  it.each([
    'We are open until 6 PM.',
    'We are closed on Sunday.',
    'On Sunday we are open 10:00 AM - 6:00 PM.',
    'You can pick a free time below.',
    "I don't have parking details here, but the team can tell you.",
    'Tenemos abierto hasta las 6:00 PM.',
    'Puede ver los horarios disponibles abajo.',
    'Hum 6:00 PM tak khule hain.',
    'Neeche aap khali times dekh sakte hain.',
  ])('keeps %s', (reply) => {
    expect(guardAnswer(raw({ reply }), ctx).reply).toBe(reply);
  });
});

describe('maskPersonal', () => {
  it('masks phones and emails', () => {
    expect(maskPersonal('Call +971 50 123-4567 or (050) 123 4567')).toBe('Call [phone] or [phone]');
    expect(maskPersonal('mail me: sam.x+1@mail.co')).toBe('mail me: [email]');
    expect(maskPersonal('٠٥٠١٢٣٤٥٦٧')).toBe('[phone]');
  });
  it('leaves dates, times and small numbers', () => {
    const text = 'On 2026-12-25 or 25.12.2026 at 15:30 for 2 people, room 1204';
    expect(maskPersonal(text)).toBe(text);
  });
});
