/**
 * What an AI "book" answer fills in, and which times it shows. PURE.
 *
 * The model's ids are never trusted: anything the booking page does not offer is dropped.
 * Every date and minute is the BRANCH's; the device's time zone never enters.
 */
import { staffIdsForService, type BookingFlowState } from '@/features/booking-public/flowState';
import { type BookingPageReady, type PublicSlot } from '@/features/booking-public/types';
import { uniqueSlotsByStart } from '@/features/booking-public/slotList';
import { addDaysToLocalDate, type LocalDate } from '@/lib/time';

export type DayPart = 'morning' | 'afternoon' | 'evening';

/** What is still waiting to be used by a later step. */
export type Wanted = {
  serviceId: string | null;
  staffId: string | null;
  date: LocalDate | null;
  part: DayPart | null;
  /** Minutes from midnight at the branch. */
  minute: number | null;
};

export const NOTHING_WANTED: Wanted = {
  serviceId: null,
  staffId: null,
  date: null,
  part: null,
  minute: null,
};

export function wantedFromAnswer(answer: {
  service_id: string | null;
  staff_id: string | null;
  date: string | null;
  part: DayPart | null;
  time: string | null;
}): Wanted {
  const [hours, minutes] = (answer.time ?? '').split(':').map(Number);
  return {
    serviceId: answer.service_id,
    staffId: answer.staff_id,
    date: answer.date,
    part: answer.part,
    minute: answer.time ? (hours as number) * 60 + (minutes as number) : null,
  };
}

/** What `booking_chat_ai` is told while a booking is open. */
export type BookingContext = {
  service_id: string | null;
  staff_id: string | null;
  date: LocalDate | null;
  /** "HH:MM" at the branch. */
  time: string | null;
};

/** The choices so far; a detail named but not used yet counts too. */
export function bookingContext({
  flow,
  date,
  localMinute,
  wanted,
}: Answered & { wanted: Wanted }): BookingContext {
  const minute = localMinute ?? wanted.minute;
  const two = (value: number) => String(value).padStart(2, '0');
  return {
    service_id: flow.serviceId ?? wanted.serviceId,
    staff_id: flow.staffId ?? wanted.staffId,
    date: date ?? wanted.date,
    time: minute === null ? null : `${two(Math.floor(minute / 60))}:${two(minute % 60)}`,
  };
}

/** Newly named details win; what was not mentioned stays. A new time or part replaces both. */
export function mergeWanted(old: Wanted, next: Wanted): Wanted {
  const newTime = next.minute !== null || next.part !== null;
  return {
    serviceId: next.serviceId ?? old.serviceId,
    staffId: next.staffId ?? old.staffId,
    date: next.date ?? old.date,
    part: newTime ? next.part : old.part,
    minute: newTime ? next.minute : old.minute,
  };
}

/** The next question the chat can answer by itself, or null = the customer's turn. */
export type AutoAnswer =
  | { step: 'service'; serviceId: string }
  | { step: 'staff'; staffId: string | null }
  | { step: 'day'; date: LocalDate };

export function nextAutoAnswer(
  data: BookingPageReady,
  flow: BookingFlowState,
  date: LocalDate | null,
  wanted: Wanted,
  today: LocalDate,
): AutoAnswer | null {
  const { staffChoice, bookingWindowDays } = data.settings;

  if (!flow.serviceId) {
    const service = data.services.find((s) => s.id === wanted.serviceId);
    return service ? { step: 'service', serviceId: service.id } : null;
  }

  if (staffChoice !== 'hidden' && !flow.staffChosen) {
    // A named person only counts if they do this service.
    const eligible = staffIdsForService(flow.serviceId, data.serviceStaff);
    const person = data.staff.find((s) => s.id === wanted.staffId && eligible.includes(s.id));
    if (person) return { step: 'staff', staffId: person.id };
    const anyIsFine = staffChoice === 'optional' && !wanted.staffId && wanted.date !== null;
    return anyIsFine && inWindow(wanted.date, today, bookingWindowDays)
      ? { step: 'staff', staffId: null }
      : null;
  }

  if (!date && inWindow(wanted.date, today, bookingWindowDays)) {
    return { step: 'day', date: wanted.date as LocalDate };
  }
  return null;
}

export function inWindow(date: LocalDate | null, today: LocalDate, windowDays: number): boolean {
  return date !== null && date >= today && date <= addDaysToLocalDate(today, windowDays);
}

/** Which 7-day page of the day step holds this date. */
export function weekOf(date: LocalDate, today: LocalDate): number {
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  return Math.max(0, Math.floor(days / 7));
}

const PART_MINUTES: Record<DayPart, [number, number]> = {
  morning: [0, 12 * 60],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60, 24 * 60],
};

export const CLOSEST_COUNT = 6;

export type TimesView =
  | { kind: 'all' }
  | { kind: 'part'; part: DayPart; slots: PublicSlot[] }
  | { kind: 'partEmpty'; part: DayPart }
  | { kind: 'timeFree'; slot: PublicSlot }
  | { kind: 'timeTaken'; minute: number; slots: PublicSlot[] };

/** Which of the day's times to show first. An exact time beats a part of the day. */
export function timesView(daySlots: readonly PublicSlot[], wanted: Wanted): TimesView {
  const free = uniqueSlotsByStart(daySlots.filter((s) => s.available));
  if (free.length === 0) return { kind: 'all' };

  const { minute, part } = wanted;
  if (minute !== null) {
    const slot = free.find((s) => s.localMinute === minute);
    if (slot) return { kind: 'timeFree', slot };
    const closest = [...free]
      .sort((a, b) => Math.abs(a.localMinute - minute) - Math.abs(b.localMinute - minute))
      .slice(0, CLOSEST_COUNT)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return { kind: 'timeTaken', minute, slots: closest };
  }
  if (part) {
    const [from, to] = PART_MINUTES[part];
    const slots = free.filter((s) => s.localMinute >= from && s.localMinute < to);
    return slots.length ? { kind: 'part', part, slots } : { kind: 'partEmpty', part };
  }
  return { kind: 'all' };
}

type Answered = {
  flow: BookingFlowState;
  date: LocalDate | null;
  localMinute: number | null;
};

/** What is already chosen, so a change of one thing keeps the rest. */
export function wantedFromChoices({ flow, date, localMinute }: Answered): Wanted {
  return {
    serviceId: flow.serviceId,
    staffId: flow.staffId,
    date,
    part: null,
    minute: localMinute,
  };
}

/**
 * New details for a booking under way: the answer to go back to (an index into the history,
 * whose entries hold the choices BEFORE each answer), or null when no answer is overturned.
 */
export function rewindIndex(
  current: Answered,
  before: readonly Answered[],
  next: Wanted,
): number | null {
  const open: ((c: Answered) => boolean)[] = [];
  const { flow, date, localMinute } = current;
  if (next.serviceId && flow.serviceId && next.serviceId !== flow.serviceId) {
    open.push((c) => !c.flow.serviceId);
  }
  if (next.staffId && flow.staffChosen && next.staffId !== flow.staffId) {
    open.push((c) => !c.flow.staffChosen);
  }
  if (next.date && date && next.date !== date) open.push((c) => !c.date);
  // An exact time beats a part of the day, so naming the chosen one changes nothing.
  const otherTime = next.minute !== null ? next.minute !== localMinute : next.part !== null;
  if (otherTime && flow.startsAt) open.push((c) => !c.flow.startsAt);

  const found = open
    .map((isOpen) => before.map(isOpen).lastIndexOf(true))
    .filter((index) => index >= 0);
  return found.length ? Math.min(...found) : null;
}
