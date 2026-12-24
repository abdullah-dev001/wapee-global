import { useTranslation } from 'react-i18next';

import type { useSlots } from '@/features/booking-public/api/useSlots';
import { type PublicSlot } from '@/features/booking-public/types';
import { formatClockTime } from '@/lib/time';

import { timesView, type Wanted } from '../../aiPrefill';
import { BackChip } from '../BackChip';
import { ChatBubble } from '../ChatBubble';
import { ChatOption } from '../ChatOption';
import { TimeCards } from './DayCards';

/** The day's times, narrowed to what was typed ("evening", "at 3") until asked for all. */
export function TimeStep({
  slots,
  daySlots,
  slotDisplay,
  wanted,
  accent,
  onPick,
  onShowAll,
}: {
  slots: ReturnType<typeof useSlots>;
  daySlots: PublicSlot[];
  slotDisplay: 'only_available' | 'all_greyed';
  wanted: Wanted;
  accent: string;
  onPick: (slot: PublicSlot) => void;
  onShowAll: () => void;
}) {
  const { t, i18n } = useTranslation();
  const clock = (minute: number) => formatClockTime(minute, i18n.language);
  const view = timesView(daySlots, wanted);

  if (view.kind === 'timeFree') {
    const time = clock(view.slot.localMinute);
    return (
      <>
        <ChatBubble text={t('bookingChat.booking.timeFree', { time })} />
        <ChatOption
          label={t('bookingChat.booking.continueWith', { time })}
          accent={accent}
          onPress={() => onPick(view.slot)}
        />
        <BackChip label={t('bookingChat.booking.otherTimes')} onPress={onShowAll} />
      </>
    );
  }

  const question =
    view.kind === 'part'
      ? t(`bookingChat.booking.part_${view.part}`)
      : view.kind === 'partEmpty'
        ? t(`bookingChat.booking.partEmpty_${view.part}`)
        : view.kind === 'timeTaken'
          ? t('bookingChat.booking.timeTaken', { time: clock(view.minute) })
          : t('bookingChat.booking.qTime');
  const narrowed = view.kind === 'part' || view.kind === 'timeTaken';

  return (
    <>
      <ChatBubble text={question} />
      <TimeCards
        slots={slots}
        daySlots={narrowed ? view.slots : daySlots}
        slotDisplay={slotDisplay}
        onPick={onPick}
      />
      {narrowed ? <BackChip label={t('bookingChat.booking.showAll')} onPress={onShowAll} /> : null}
    </>
  );
}
