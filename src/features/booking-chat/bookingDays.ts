/**
 * Which days the chat offers. PURE. Every date is the BRANCH's calendar date; the device's
 * time zone never enters. Availability itself comes from `get_slots` only.
 */
import { type PublicSlot } from '@/features/booking-public/types';
import { addDaysToLocalDate, dateInZone, type IanaTimeZone, type LocalDate } from '@/lib/time';

export type WeekWindow = { from: LocalDate; to: LocalDate; hasMore: boolean };

/** The `week`th 7 days from `today`, cut at the booking window. null = past the window. */
export function weekWindow(today: LocalDate, week: number, windowDays: number): WeekWindow | null {
  const last = addDaysToLocalDate(today, windowDays);
  const from = addDaysToLocalDate(today, week * 7);
  if (from > last) return null;
  const end = addDaysToLocalDate(from, 6);
  const to = end < last ? end : last;
  return { from, to, hasMore: to < last };
}

export function slotsOnDay(
  slots: readonly PublicSlot[],
  date: LocalDate,
  zone: IanaTimeZone,
): PublicSlot[] {
  return slots.filter((slot) => dateInZone(new Date(slot.startsAt), zone) === date);
}

/** Days with at least one bookable time, oldest first. */
export function daysWithTimes(slots: readonly PublicSlot[], zone: IanaTimeZone): LocalDate[] {
  const days = slots
    .filter((slot) => slot.available)
    .map((slot) => dateInZone(new Date(slot.startsAt), zone));
  return [...new Set(days)].sort();
}

export function relativeDay(date: LocalDate, today: LocalDate): 'today' | 'tomorrow' | null {
  if (date === today) return 'today';
  return date === addDaysToLocalDate(today, 1) ? 'tomorrow' : null;
}

/** "Mon 4 Jan". Formatted in UTC: `date` is a calendar date, not an instant. */
export function formatDayLabel(date: LocalDate, locale: string): string {
  const parts = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).formatToParts(new Date(`${date}T00:00:00.000Z`));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')}`;
}
