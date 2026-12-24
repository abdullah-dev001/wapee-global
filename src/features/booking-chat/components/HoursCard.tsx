import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui';
import { orderedWeekdays, weekdayNames } from '@/features/schedule/weekdays';
import { theme } from '@/lib/theme';
import { formatClockTime, todayInZone, weekdayOfLocalDate } from '@/lib/time';

import { type ChatLocation } from '../types';
import { ChatPanelCard } from './ChatBubble';

/** The week's hours, today (in the BRANCH time zone) highlighted. */
export function HoursCard({ location, tint }: { location: ChatLocation; tint: string }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const names = weekdayNames(locale, 'long');
  const today = weekdayOfLocalDate(todayInZone(location.timezone));

  return (
    <ChatPanelCard>
      <Text variant="label">{location.name}</Text>
      {location.hours.length === 0 ? (
        <Text variant="body" color="textSecondary">
          {t('bookingChat.noHours')}
        </Text>
      ) : (
        orderedWeekdays(locale).map((day) => {
          const ranges = location.hours
            .filter((h) => h.dayOfWeek === day)
            .sort((a, b) => a.startMinute - b.startMinute)
            .map(
              (h) =>
                `${formatClockTime(h.startMinute, locale)} – ${formatClockTime(h.endMinute, locale)}`,
            );
          const isToday = day === today;
          return (
            <View
              key={day}
              style={[styles.row, isToday ? { backgroundColor: tint } : null]}
              accessibilityLabel={isToday ? t('bookingChat.today') : undefined}
            >
              <Text variant={isToday ? 'label' : 'body'}>{names[day]}</Text>
              <Text
                variant={isToday ? 'label' : 'body'}
                color={ranges.length > 0 ? 'textPrimary' : 'textMuted'}
                align="right"
                style={styles.times}
              >
                {ranges.length > 0 ? ranges.join('\n') : t('bookingChat.closed')}
              </Text>
            </View>
          );
        })
      )}
    </ChatPanelCard>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: theme.spacing[8],
    paddingHorizontal: theme.spacing[8],
    paddingVertical: theme.spacing[4],
    borderRadius: theme.radius.sm,
  },
  times: { flexShrink: 1 },
});
