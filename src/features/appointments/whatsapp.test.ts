import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '@/lib/i18n/locales/en/common.json';
import { type UtcIso } from '@/lib/time';

import {
  buildWhatsappMessage,
  normaliseWhatsappNumber,
  whatsappKindsFor,
  whatsappSendUrl,
  type WhatsappMessageInput,
  type WhatsappTranslate,
} from './whatsapp';

describe('normaliseWhatsappNumber', () => {
  it('UAE local 05x gets 971 and loses the 0', () => {
    expect(normaliseWhatsappNumber('050 123 4567', '971')).toBe('971501234567');
    expect(normaliseWhatsappNumber('0501234567', '971')).toBe('971501234567');
  });
  it('UAE with +971, 00971 and bare 971', () => {
    expect(normaliseWhatsappNumber('+971 50 123 4567', '971')).toBe('971501234567');
    expect(normaliseWhatsappNumber('00971501234567', '971')).toBe('971501234567');
    expect(normaliseWhatsappNumber('971501234567', '971')).toBe('971501234567');
  });
  it('Pakistan 03xx with a PK location', () => {
    expect(normaliseWhatsappNumber('0300 1234567', '92')).toBe('923001234567');
    expect(normaliseWhatsappNumber('03001234567', '92')).toBe('923001234567');
  });
  it('a full number from another country keeps its own code', () => {
    expect(normaliseWhatsappNumber('+44 7700 900123', '971')).toBe('447700900123');
    expect(normaliseWhatsappNumber('0044 7700 900123', '92')).toBe('447700900123');
  });
  it('strips spaces, dashes, dots and brackets', () => {
    expect(normaliseWhatsappNumber('(050) 123-4567', '971')).toBe('971501234567');
    expect(normaliseWhatsappNumber('+1 (202) 555-0123', '44')).toBe('12025550123');
    expect(normaliseWhatsappNumber('(+971) 50.123.4567', null)).toBe('971501234567');
  });
  it('national number without trunk 0 gets the location code', () => {
    expect(normaliseWhatsappNumber('501234567', '971')).toBe('971501234567');
  });
  it('empty or invalid gives null', () => {
    expect(normaliseWhatsappNumber(null, '971')).toBeNull();
    expect(normaliseWhatsappNumber(undefined, '971')).toBeNull();
    expect(normaliseWhatsappNumber('', '971')).toBeNull();
    expect(normaliseWhatsappNumber('   ', '971')).toBeNull();
    expect(normaliseWhatsappNumber('abc', '971')).toBeNull();
    expect(normaliseWhatsappNumber('12', '971')).toBeNull();
    expect(normaliseWhatsappNumber('+12', '971')).toBeNull();
    expect(normaliseWhatsappNumber('+1234567890123456', '971')).toBeNull();
    // A local number with no known location country cannot be completed.
    expect(normaliseWhatsappNumber('0501234567', null)).toBeNull();
  });
});

describe('whatsappSendUrl', () => {
  it('url-encodes the text, including the # in the manage link', () => {
    expect(whatsappSendUrl('971501234567', 'Hi Mia, a&b: https://x.y/s/manage#token=t')).toBe(
      'https://wa.me/971501234567?text=Hi%20Mia%2C%20a%26b%3A%20https%3A%2F%2Fx.y%2Fs%2Fmanage%23token%3Dt',
    );
  });
});

describe('whatsappKindsFor', () => {
  it('confirmed offers all three, pending no confirmation, finished none', () => {
    expect(whatsappKindsFor('confirmed')).toEqual(['confirmation', 'reminder', 'manageLink']);
    expect(whatsappKindsFor('pending')).toEqual(['reminder', 'manageLink']);
    expect(whatsappKindsFor('cancelled')).toEqual([]);
    expect(whatsappKindsFor('completed')).toEqual([]);
    expect(whatsappKindsFor('no_show')).toEqual([]);
  });
});

describe('buildWhatsappMessage', () => {
  const i18n = createInstance();
  beforeAll(async () => {
    await i18n.init({
      lng: 'en',
      resources: { en: { common: en } },
      defaultNS: 'common',
      interpolation: { escapeValue: false },
    });
  });
  const t: WhatsappTranslate = (key, values) =>
    (i18n.t as unknown as (k: string, v: Record<string, string>) => string)(key, values);

  // 13:00 UTC = 5:00 PM in Dubai (UTC+4, no DST).
  const base: WhatsappMessageInput = {
    clientName: 'Mia  Khan',
    businessName: 'Glow Salon',
    serviceNames: ['Haircut'],
    staffName: 'Sara',
    startsAt: '2026-12-03T13:00:00.000Z' as UtcIso,
    timeZone: 'Asia/Dubai',
    manageLink: 'https://wapee.online/glow/manage#token=abc',
  };

  it('confirmation in the location timezone', () => {
    expect(buildWhatsappMessage('confirmation', base, t)).toBe(
      'Hi Mia, your booking at Glow Salon is confirmed: Haircut with Sara on Thu 3 Dec, 5:00 PM. To change or cancel: https://wapee.online/glow/manage#token=abc. See you soon!',
    );
  });
  it('same instant in London shows 1:00 PM', () => {
    expect(buildWhatsappMessage('reminder', { ...base, timeZone: 'Europe/London' }, t)).toBe(
      'Hi Mia, reminder of your booking at Glow Salon: Haircut with Sara on Thu 3 Dec, 1:00 PM. To change or cancel: https://wapee.online/glow/manage#token=abc',
    );
  });
  it('unassigned staff drops "with ..."', () => {
    expect(buildWhatsappMessage('reminder', { ...base, staffName: null }, t)).toBe(
      'Hi Mia, reminder of your booking at Glow Salon: Haircut on Thu 3 Dec, 5:00 PM. To change or cancel: https://wapee.online/glow/manage#token=abc',
    );
    expect(buildWhatsappMessage('reminder', { ...base, staffName: '  ' }, t)).toContain(
      'Haircut on Thu',
    );
  });
  it('multiple services join with ", "', () => {
    expect(
      buildWhatsappMessage('confirmation', { ...base, serviceNames: ['Haircut', 'Beard trim'] }, t),
    ).toContain('confirmed: Haircut, Beard trim with Sara on');
  });
  it('manage link message', () => {
    expect(buildWhatsappMessage('manageLink', base, t)).toBe(
      'Hi Mia, here is your link to view, change or cancel your booking at Glow Salon: https://wapee.online/glow/manage#token=abc',
    );
  });
  it('without a link the change/cancel sentence is dropped', () => {
    expect(buildWhatsappMessage('confirmation', { ...base, manageLink: null }, t)).toBe(
      'Hi Mia, your booking at Glow Salon is confirmed: Haircut with Sara on Thu 3 Dec, 5:00 PM. See you soon!',
    );
    expect(buildWhatsappMessage('reminder', { ...base, manageLink: null }, t)).toBe(
      'Hi Mia, reminder of your booking at Glow Salon: Haircut with Sara on Thu 3 Dec, 5:00 PM.',
    );
  });
});
