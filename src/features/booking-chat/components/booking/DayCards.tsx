import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, ErrorState, Skeleton } from '@/components/ui';
import type { useSlots } from '@/features/booking-public/api/useSlots';
import { SlotGrid } from '@/features/booking-public/components/SlotGrid';
import { type PublicSlot } from '@/features/booking-public/types';
import { theme } from '@/lib/theme';
import { type IanaTimeZone, type LocalDate } from '@/lib/time';

import { daysWithTimes, formatDayLabel, relativeDay, type WeekWindow } from '../../bookingDays';
import { ChatBubble } from '../ChatBubble';

export function useDayLabel(today: LocalDate) {
  const { t, i18n } = useTranslation();
  return (date: LocalDate) => {
    const near = relativeDay(date, today);
    return near ? t(`bookingChat.booking.${near}`) : formatDayLabel(date, i18n.language);
  };
}

function SlotsLoading({ slots }: { slots: ReturnType<typeof useSlots> }) {
  const { t } = useTranslation();
  if (slots.isError) {
    return (
      <ErrorState
        title={t('bookingPublic.slotsErrorTitle')}
        description={t('bookingPublic.slotsErrorBody')}
        onRetry={() => void slots.refetch()}
        retryLabel={t('actions.retry')}
        compact
      />
    );
  }
  return (
    <View style={styles.row}>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} width={88} height={theme.layout.minTouchTarget} radius="md" />
      ))}
    </View>
  );
}

/** The chosen day's free times, from the same response as the day chips. */
export function TimeCards({
  slots,
  daySlots,
  slotDisplay,
  onPick,
}: {
  slots: ReturnType<typeof useSlots>;
  daySlots: PublicSlot[];
  slotDisplay: 'only_available' | 'all_greyed';
  onPick: (slot: PublicSlot) => void;
}) {
  if (!slots.data) return <SlotsLoading slots={slots} />;
  return (
    <SlotGrid
      slots={daySlots}
      selectedStartsAt={null}
      slotDisplay={slotDisplay}
      onSelect={(startsAt) => {
        const slot = daySlots.find((s) => s.startsAt === startsAt);
        if (slot) onPick(slot);
      }}
    />
  );
}

export function DayCards({
  slots,
  range,
  week,
  zone,
  today,
  onPick,
  onWeek,
  onContact,
}: {
  slots: ReturnType<typeof useSlots>;
  range: WeekWindow;
  week: number;
  zone: IanaTimeZone;
  today: LocalDate;
  onPick: (date: LocalDate, label: string) => void;
  onWeek: (week: number) => void;
  onContact: () => void;
}) {
  const { t } = useTranslation();
  const label = useDayLabel(today);

  if (!slots.data) return <SlotsLoading slots={slots} />;

  const days = daysWithTimes(slots.data.slots, zone);
  // The only page there is and it is empty: nothing in the whole booking window.
  const nothingAtAll = days.length === 0 && week === 0 && !range.hasMore;

  return (
    <>
      {days.length === 0 ? (
        <ChatBubble
          text={t(
            nothingAtAll ? 'bookingChat.booking.noDaysAtAll' : 'bookingChat.booking.noDaysWeek',
          )}
        />
      ) : null}
      <View style={styles.row}>
        {days.map((date) => (
          <Button key={date} variant="ghost" onPress={() => onPick(date, label(date))}>
            {label(date)}
          </Button>
        ))}
        {range.hasMore ? (
          <Button variant="ghost" onPress={() => onWeek(week + 1)}>
            {t('bookingChat.booking.moreDays')}
          </Button>
        ) : null}
        {week > 0 ? (
          <Button variant="ghost" onPress={() => onWeek(0)}>
            {t('bookingChat.booking.firstDays')}
          </Button>
        ) : null}
        {/* Past the last page with nothing on it, too: offer a person. */}
        {days.length === 0 && !range.hasMore ? (
          <Button variant="ghost" onPress={onContact}>
            {t('bookingChat.contact')}
          </Button>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing[8] },
});
