/**
 * WhatsApp click-to-send (no WhatsApp API): a wa.me link that opens the business's own
 * WhatsApp with a prefilled message. Pure, so the phone rules and the message text are
 * unit-tested (whatsapp.test.ts).
 */
import { formatMessageDateTime, type IanaTimeZone, type UtcIso } from '@/lib/time';

import { type AppointmentStatus } from './types';

export type WhatsappKind = 'confirmation' | 'reminder' | 'manageLink';

/** Italy keeps its leading 0 as part of the number (same rule as `config/e164.ts`). */
const KEEPS_LEADING_ZERO = new Set(['39']);

/** Shortest national number we accept after the country code (E.164 is 8-15 digits overall). */
const MIN_NATIONAL_DIGITS = 7;

/**
 * Any stored phone -> international digits only (no "+", spaces, dashes, brackets, "00"),
 * as wa.me wants it. A number without a country code gets the location's dial code and
 * loses its trunk 0: UAE "050 123 4567" -> "971501234567". Null when unusable.
 */
export function normaliseWhatsappNumber(
  raw: string | null | undefined,
  locationDialCode: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  const dial = locationDialCode?.replace(/\D/g, '') || null;

  let international: string;
  if (/^\(?\+/.test(trimmed)) {
    international = digits;
  } else if (digits.startsWith('00')) {
    international = digits.slice(2);
  } else if (digits.startsWith('0')) {
    if (!dial) return null;
    international = KEEPS_LEADING_ZERO.has(dial) ? dial + digits : dial + digits.replace(/^0+/, '');
  } else if (
    dial &&
    digits.startsWith(dial) &&
    digits.length - dial.length >= MIN_NATIONAL_DIGITS
  ) {
    // "971501234567": already has the location's country code, just no "+".
    international = digits;
  } else if (dial) {
    international = dial + digits;
  } else {
    international = digits;
  }

  return /^[1-9]\d{7,14}$/.test(international) ? international : null;
}

export function whatsappSendUrl(digits: string, text: string): string {
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** Which options an appointment offers. Finished or cancelled bookings offer none (the action hides). */
export function whatsappKindsFor(status: AppointmentStatus): WhatsappKind[] {
  if (status === 'confirmed') return ['confirmation', 'reminder', 'manageLink'];
  // "is confirmed" would be untrue while it still awaits approval.
  if (status === 'pending') return ['reminder', 'manageLink'];
  return [];
}

export type WhatsappMessageInput = {
  clientName: string;
  businessName: string;
  serviceNames: string[];
  staffName: string | null;
  startsAt: UtcIso;
  timeZone: IanaTimeZone;
  manageLink: string | null;
};

type MessageKey = `appointments.whatsapp.message.${
  | 'serviceWithStaff'
  | 'confirmation'
  | 'confirmationNoLink'
  | 'reminder'
  | 'reminderNoLink'
  | 'manageLink'}`;

/** `i18n.t` narrowed to the message keys (passed in so this file stays pure). */
export type WhatsappTranslate = (key: MessageKey, values: Record<string, string>) => string;

/** "Mia Khan" -> "Mia". */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? '';
}

/**
 * The prefilled text. Keys live under `appointments.whatsapp.message.*`; the variant without
 * a link is used when the link could not be made (the manage-link option is disabled then).
 */
export function buildWhatsappMessage(
  kind: WhatsappKind,
  input: WhatsappMessageInput,
  t: WhatsappTranslate,
): string {
  const service = input.serviceNames.filter((name) => name.trim() !== '').join(', ');
  const staff = input.staffName?.trim();
  const what = staff
    ? t('appointments.whatsapp.message.serviceWithStaff', { service, staff })
    : service;
  const values = {
    firstName: firstName(input.clientName),
    business: input.businessName,
    what,
    when: formatMessageDateTime(input.startsAt, input.timeZone),
    link: input.manageLink ?? '',
  };
  // The manage-link message has no link-less variant: the UI disables it without a link.
  const key: MessageKey =
    kind === 'manageLink' || input.manageLink
      ? `appointments.whatsapp.message.${kind}`
      : `appointments.whatsapp.message.${kind}NoLink`;
  return t(key, values);
}
