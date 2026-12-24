import { describe, expect, it } from 'vitest';

import {
  applyStatus,
  duplicateQuestions,
  firstInvalidField,
  mapMessage,
  mapSession,
  monthlyChatLimit,
  olderThan,
  parseFaqs,
  parseTab,
  saveErrorCode,
  toPage,
  utcMonthStart,
  whatsappUrl,
  websiteLines,
} from './logic';
import { chatSettingsSchema, emptyChatSettings } from './settingsForm.schema';

const issues = (faqs: { q: string; a: string }[]) => {
  const result = chatSettingsSchema.safeParse({ ...emptyChatSettings, faqs });
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}:${i.message}`);
};

describe('FAQ validation', () => {
  it('accepts a normal list and trims it', () => {
    const result = chatSettingsSchema.parse({
      ...emptyChatSettings,
      faqs: [{ q: ' Parking? ', a: ' Yes ' }],
    });
    expect(result.faqs).toEqual([{ q: 'Parking?', a: 'Yes' }]);
  });

  it('refuses empty, too long, too many and repeated questions', () => {
    expect(issues([{ q: 'Parking?', a: '  ' }])).toEqual([
      'faqs.0.a:bookingChatAdmin.errors.answer',
    ]);
    expect(issues([{ q: 'q'.repeat(201), a: 'a'.repeat(1001) }])).toHaveLength(2);
    expect(issues(Array.from({ length: 31 }, (_, i) => ({ q: `q${i}`, a: 'a' })))).toEqual([
      'faqs:bookingChatAdmin.errors.tooMany',
    ]);
    expect(
      issues([
        { q: 'Is there parking?', a: 'a' },
        { q: ' is  there PARKING? ', a: 'b' },
      ]),
    ).toEqual(['faqs.1.q:bookingChatAdmin.errors.duplicate']);
    expect(
      duplicateQuestions([
        { q: '', a: '' },
        { q: '', a: '' },
      ]),
    ).toEqual([]);
  });

  it('refuses a half typed phone and allows none', () => {
    expect(chatSettingsSchema.safeParse({ ...emptyChatSettings, phone: '+92' }).success).toBe(
      false,
    );
    expect(chatSettingsSchema.safeParse(emptyChatSettings).success).toBe(true);
  });

  it('finds the first invalid field in screen order', () => {
    expect(firstInvalidField({ phone: {}, faqs: [{ q: {} }] })).toBe('phone');
    expect(firstInvalidField({ faqs: [undefined, { a: {} }] })).toBe('faqs.1.a');
    expect(firstInvalidField({})).toBeNull();
  });
});

describe('usage limit', () => {
  it('is 50 on trial and 300 after', () => {
    expect(monthlyChatLimit('trialing')).toBe(50);
    expect(monthlyChatLimit(null)).toBe(50);
    expect(monthlyChatLimit('active')).toBe(300);
  });

  it('counts from the start of the UTC month', () => {
    expect(utcMonthStart(new Date('2026-12-31T23:59:59-05:00'))).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('list mapping', () => {
  const row = (id: string) => ({
    id,
    name: 'Ann',
    phone: '+923001234567',
    message: 'Hi',
    status: 'new',
    created_at: '2026-12-24T10:00:00+00:00',
  });

  it('gives a cursor only after a full page', () => {
    const full = Array.from({ length: 20 }, (_, i) => row(`id${i}`));
    expect(toPage(full, mapMessage, (r) => r.created_at).nextCursor).toEqual({
      at: '2026-12-24T10:00:00+00:00',
      id: 'id19',
    });
    expect(toPage([row('a')], mapMessage, (r) => r.created_at).nextCursor).toBeNull();
    expect(olderThan('created_at', { at: 'T', id: 'i' })).toBe(
      'created_at.lt."T",and(created_at.eq."T",id.lt.i)',
    );
  });

  it('keeps the first message on one line and counts turns', () => {
    const base = { id: 's', started_at: 'T' };
    expect(mapSession({ ...base, first: [{ body: 'two\nlines' }], turns: [{ count: 4 }] })).toEqual(
      { id: 's', startedAt: 'T', firstMessage: 'two lines', messageCount: 4 },
    );
    expect(mapSession({ ...base, first: [], turns: null })).toMatchObject({
      firstMessage: null,
      messageCount: 0,
    });
  });

  it('moves a row out of a filtered list', () => {
    const pages = [{ items: [mapMessage(row('a'))], nextCursor: null }];
    expect(applyStatus(pages, 'a', 'done', 'new')[0]?.items).toEqual([]);
    expect(applyStatus(pages, 'a', 'done', 'all')[0]?.items[0]?.status).toBe('done');
  });

  it('reads stored FAQs, codes, tabs and numbers', () => {
    expect(parseFaqs([{ q: 'a', a: 'b' }, { q: 1 }])).toEqual([{ q: 'a', a: 'b' }]);
    expect(saveErrorCode('invalid_phone')).toBe('invalid_phone');
    expect(saveErrorCode('boom')).toBe('unknown');
    expect(parseTab('messages')).toBe('messages');
    expect(parseTab(['x'])).toBe('settings');
    expect(whatsappUrl('+92 300 1234567')).toBe('https://wa.me/923001234567');
  });
});

describe('websiteLines', () => {
  it('builds the script line and the booking link', () => {
    expect(websiteLines('https://wapee.online', 'glow')).toEqual({
      snippet: '<script src="https://wapee.online/chat.js" data-business="glow" async></script>',
      link: 'https://wapee.online/glow/book',
    });
  });
});
