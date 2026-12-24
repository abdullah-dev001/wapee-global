import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { type ResolvedWebsiteTheme } from '@/features/website/websiteTheme';
import { theme } from '@/lib/theme';

/** Bot bubbles are white with a border; customer bubbles take the brand colour. */
export function ChatBubble({
  text,
  site,
}: {
  text: string;
  site?: Pick<ResolvedWebsiteTheme, 'accent' | 'onAccent'>;
}) {
  return (
    <View
      style={[
        styles.bubble,
        site ? [styles.customer, { backgroundColor: site.accent }] : styles.bot,
      ]}
    >
      <Text variant="body" style={site ? { color: site.onAccent } : null}>
        {text}
      </Text>
    </View>
  );
}

/** A bot answer that holds more than text (hours, address, form). */
export function ChatPanelCard({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  bubble: {
    maxWidth: '85%',
    paddingHorizontal: theme.spacing[14],
    paddingVertical: theme.spacing[10],
    borderRadius: theme.radius.lg,
  },
  bot: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surface,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.colors.border,
  },
  customer: { alignSelf: 'flex-end' },
  card: {
    gap: theme.spacing[10],
    padding: theme.spacing[14],
    backgroundColor: theme.colors.surface,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
  },
});
