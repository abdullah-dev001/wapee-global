/**
 * Nothing the model returns is trusted: codes become real ids or are dropped, dates are checked,
 * and a reply that names an unknown price, claims a booking or says a time is free or taken is
 * replaced. Pure.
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

/**
 * The model never sees free slots, so any claim about them is made up. Each language has its
 * own replacement line. Opening hours ("we are open until 6 PM") are not claims.
 */
const CLOCK = String.raw`(?:\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)`;
const DAY_EN = String.raw`(?:today|tonight|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?:\s+(?:morning|afternoon|evening))?`;
const IS_EN = String.raw`(?:\s+(?:is|are)|'s)\s+(?:(?:still|not|now|also|currently|already)\s+)*`;
const SOME_EN = String.raw`(?:(?:got|any|some|a few|a couple of|several|an?|plenty of|many|lots of|one|two|no|more)\s+)*`;
const SLOTS_EN = String.raw`(?:openings?|availability|(?:open|free|available)\s+(?:times?|slots?|spots?|appointments?)|(?:times?|slots?|spots?|appointments?)\s+(?:available|free|open))`;

const AVAILABILITY: Array<{ line: string; patterns: RegExp[] }> = [
  {
    line: 'Neeche aap khali times dekh sakte hain.',
    patterns: [
      /\b(?:slots?|times?|waqt|appointments?|baje)\s+(?:(?:bhi|abhi)\s+)?(?:khali|khaali|free|available|dastyab|booked)\s+(?:hai|hain|hy|he|nahi|nahin)\b/i,
      /(?:\d\s*[ap]m)\s+(?:(?:bhi|abhi)\s+)?(?:khali|khaali|free|available)\s+(?:hai|hain|hy|nahi|nahin)\b/i,
      /\b(?:khali|khaali|free|available)\s+(?:slots?|times?)\s+(?:(?:bhi|abhi)\s+)?(?:hai|hain|hy|nahi|nahin)\b/i,
    ],
  },
  {
    line: 'Puede ver los horarios disponibles abajo.',
    patterns: [
      /(?<!\p{L})(?:tenemos|tengo|hay|quedan?)\s+(?:\p{L}+\s+){0,2}?(?:disponibilidad|huecos?|(?:citas?|horas?|horarios?|turnos?)\s+(?:disponibles?|libres?))/iu,
      /(?<!\p{L})(?:las\s+\d{1,2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?|esa hora|ese horario|mañana)\s+(?:sí\s+|no\s+)?(?:está|esta|están)\s+(?:disponible|libre|ocupad)/iu,
      /(?<!\p{L})(?:está|esta)\s+(?:disponible|libre|ocupad[oa])\s+(?:a las|mañana|hoy)/iu,
      /(?<!\p{L})estamos\s+(?:completos|llenos)(?!\p{L})/iu,
    ],
  },
  {
    line: 'You can see the free times below.',
    patterns: [
      new RegExp(
        String.raw`\b(?:we(?:'ve| have| do have| still have| don't have| do not have)|there(?:'s| is| are| isn't| aren't))\s+${SOME_EN}${SLOTS_EN}\b`,
        'i',
      ),
      new RegExp(
        String.raw`(?:\b${CLOCK}|\b(?:that|this|the)\s+(?:time|slot))${IS_EN}(?:available|unavailable|free|open|taken|(?:fully\s+)?booked)\b`,
        'i',
      ),
      new RegExp(
        String.raw`\b${DAY_EN}${IS_EN}(?:available|unavailable|free|(?:fully\s+)?booked)\b`,
        'i',
      ),
      new RegExp(
        String.raw`\b(?:is|are)\s+(?:not\s+)?(?:available|unavailable)\s+(?:at\s+\d|(?:on\s+)?${DAY_EN})`,
        'i',
      ),
      /\b(?:we(?:'re| are)|it(?:'s| is))\s+fully\s+booked\b/i,
    ],
  },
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

  // Only the words are replaced: the details still fill the booking.
  const claim = AVAILABILITY.find((a) => a.patterns.some((re) => re.test(text)));

  return {
    reply: claim ? claim.line : Array.from(text).slice(0, MAX_REPLY).join(''),
    card: claim ? 'book' : card,
    service_id: serviceId,
    staff_id: staffId,
    date: validDate(r.date, ctx),
    part: PARTS.find((p) => p === r.part) ?? null,
    time: typeof r.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : null,
  };
}
