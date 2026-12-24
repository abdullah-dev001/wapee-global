import { useEffect, useRef, type Dispatch } from 'react';
import { useTranslation } from 'react-i18next';

import type { useSlots } from '@/features/booking-public/api/useSlots';
import { type BookingPageReady } from '@/features/booking-public/types';
import { type IanaTimeZone, type LocalDate } from '@/lib/time';

import { nextAutoAnswer, weekOf } from '../../aiPrefill';
import { daysWithTimes } from '../../bookingDays';
import { type ChatAction, type ChatBooking } from '../../chatState';
import { useDayLabel } from './DayCards';

/**
 * Answers the steps the customer already named in a typed message, one at a time, each leaving
 * their bubble so "Back" works. True while it is doing so (the question is not shown).
 */
export function useAutoAnswer({
  data,
  booking,
  slots,
  today,
  dispatch,
}: {
  data: BookingPageReady | null;
  booking: ChatBooking;
  slots: ReturnType<typeof useSlots>;
  today: LocalDate;
  dispatch: Dispatch<ChatAction>;
}): boolean {
  const { t } = useTranslation();
  const dayLabel = useDayLabel(today);
  const next = data
    ? nextAutoAnswer(data, booking.flow, booking.date, booking.wanted, today)
    : null;
  // The state already acted on: effects can run twice before it changes.
  const acted = useRef<ChatBooking | null>(null);

  useEffect(() => {
    if (!data || !next || acted.current === booking) return;
    const { flow } = booking;
    const answer = (text: string, patch: Extract<ChatAction, { type: 'bookingAnswer' }>['patch']) =>
      dispatch({ type: 'bookingAnswer', answer: text, patch });

    if (next.step === 'service') {
      const name = data.services.find((s) => s.id === next.serviceId)?.name ?? '';
      answer(name, { flow: { ...flow, serviceId: next.serviceId } });
    } else if (next.step === 'staff') {
      const name = data.staff.find((s) => s.id === next.staffId)?.displayName;
      answer(name ?? t('bookingPublic.anyStaff'), {
        flow: { ...flow, staffId: next.staffId, staffChosen: true },
      });
    } else {
      // The day's own week first, so "no free times" is judged on the right slots.
      const week = weekOf(next.date, today);
      if (booking.week !== week) dispatch({ type: 'bookingWeek', week });
      else if (!slots.data) return;
      else if (daysWithTimes(slots.data.slots, zoneOf(data)).includes(next.date)) {
        answer(dayLabel(next.date), { date: next.date });
      } else {
        dispatch({
          type: 'bookingNoDay',
          notice: t('bookingChat.booking.noTimesOn', { day: dayLabel(next.date) }),
        });
      }
    }
    acted.current = booking;
  });

  return next !== null && !(next.step === 'day' && slots.isError);
}

const zoneOf = (data: BookingPageReady): IanaTimeZone => data.branch.timezone;
