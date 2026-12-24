/**
 * Nothing the model returns is trusted: codes become real ids or are dropped, dates are checked,
 * and a reply that names an unknown price or claims a booking is replaced. Pure.
 */

import { addDays, CARDS, PARTS } from './prompt.ts';

export type Card = (typeof CARDS)[number];

export type Answer = {
  reply: string | null;
  card: Card;
  service_id: string | null;
  staff_id: string | null;
  date: string | null;
  part: (typeof PARTS)[number] | null;
  time: string | null;
};

export type GuardContext = {
  services: Map<string, string>;
  staff: Map<string, string>;
  serviceStaff: Array<{ service_id: string; staff_id: string }>;
  today: string;
  bookingWindowDays: number;
  currency: string;
  /** Prices shown to the model, in major units. */
  prices: number[];
  faqs: Array<{ q: string; a: string }>;
};

export const MAX_REPLY = 600;
export const NEUTRAL_REPLY = "I'm not sure about that. Please contact us to confirm.";

/** What the chat gets when the model gave nothing usable. */
export const FALLBACK: Answer = {
  reply: null,
  card: 'contact',
  service_id: null,
  staff_id: null,
  date: null,
  part: null,
  time: null,
};

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu;
// A run of digits with the usual phone separators.
const PHONE = /\+?\(?\p{Nd}[\p{Nd}\s().\-]{5,}\p{Nd}/gu;
const DATE_LIKE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[.\-]\d{1,2}[.\-]\d{4})$/;

/** Hides emails and phone numbers before text reaches the model or the database. */
export function maskPersonal(text: string): string {
  return text.replace(EMAIL, '[email]').replace(PHONE, (match) => {
    const digits = match.match(/\p{Nd}/gu)?.length ?? 0;
    return digits >= 7 && !DATE_LIKE.test(match.trim()) ? '[phone]' : match;
  });
}

const CURRENCY_WORDS =
  'AED|USD|EUR|GBP|PKR|INR|SAR|QAR|Rs\\.?|dhs?|dirhams?|dollars?|euros?|pounds?|rupees?|rupay|riyals?|درهم|[$€£₹¥₨]';
const NUMBER = '\\d(?:[\\d.,]*\\d)?';

function amountsIn(text: string, currency: string): number[] {
  const words = `(?:${CURRENCY_WORDS}|${currency.replace(/[^A-Za-z]/g, '')})`;
  const pattern = new RegExp(
    `(?<![\\p{L}])${words}\\s?(${NUMBER})|(${NUMBER})\\s?${words}(?![\\p{L}])`,
    'giu',
  );
  return [...text.matchAll(pattern)].map((m) => toNumber(m[1] ?? m[2] ?? ''));
}

/** "1,200" and "1.200" are thousands; "60,50" and "60.50" are decimals. */
function toNumber(raw: string): number {
  return Number(raw.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'));
}

function unknownAmount(reply: string, ctx: GuardContext): boolean {
  const found = amountsIn(reply, ctx.currency);
  if (found.length === 0) return false;
  const known = new Set(ctx.prices);
  // Any number the owner wrote in a FAQ may be repeated.
  for (const f of ctx.faqs) {
    for (const m of `${f.q} ${f.a}`.matchAll(new RegExp(NUMBER, 'g'))) known.add(toNumber(m[0]));
  }
  return found.some((n) => !known.has(n));
}

const CLAIMS_BOOKING = [
  // "your appointment is confirmed", "booking has been made" (not "is not confirmed")
  /(?<!\b(?:once|after|when|until|if) (?:your |the )?)\b(?:booking|appointment|reservation)(?:\s+(?!not\b)[\p{L}\p{N}:]+){0,6}?\s+(?:is|has been|was)\s+(?:now\s+)?(?:confirmed|booked|reserved|scheduled|made|cancell?ed|rescheduled)\b/iu,
  /\bI(?:'ve| have)?\s+(?:just\s+)?(?:booked|reserved|scheduled|confirmed|cancell?ed|rescheduled)\b/i,
  /\byou(?:'re| are)\s+(?:all\s+)?(?:booked|confirmed)\b/i,
  // Spanish
  /\b(?:cita|reserva)\s+(?:está|ha sido|queda|quedó)\s+(?:confirmada|reservada|cancelada)\b|\bhe\s+(?:reservado|confirmado|cancelado)\b/i,
  // Roman Urdu
  /\b(?:booking|appointment)\s+(?:confirm|book|cancel)\s+(?:ho\s+(?:gayi|gai|gaya|chuki|chuka)|kar\s+d(?:i|ee)\s+(?:gayi|gai|hai))/i,
];

function validDate(value: unknown, ctx: GuardContext): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return null;
  return value >= ctx.today && value <= addDays(ctx.today, ctx.bookingWindowDays) ? value : null;
}

export function guardAnswer(raw: unknown, ctx: GuardContext): Answer {
  if (!raw || typeof raw !== 'object') return { ...FALLBACK };
  const r = raw as Record<string, unknown>;
  const text = typeof r.reply === 'string' ? r.reply.trim() : '';
  if (!text) return { ...FALLBACK };

  const card = CARDS.find((c) => c === r.card) ?? 'none';

  if (unknownAmount(text, ctx) || CLAIMS_BOOKING.some((re) => re.test(text))) {
    return { ...FALLBACK, reply: NEUTRAL_REPLY };
  }

  const serviceId = typeof r.service === 'string' ? (ctx.services.get(r.service) ?? null) : null;
  let staffId = typeof r.staff === 'string' ? (ctx.staff.get(r.staff) ?? null) : null;
  if (
    staffId &&
    serviceId &&
    !ctx.serviceStaff.some((p) => p.service_id === serviceId && p.staff_id === staffId)
  ) {
    staffId = null;
  }

  return {
    reply: Array.from(text).slice(0, MAX_REPLY).join(''),
    card,
    service_id: serviceId,
    staff_id: staffId,
    date: validDate(r.date, ctx),
    part: PARTS.find((p) => p === r.part) ?? null,
    time: typeof r.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : null,
  };
}
