import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { theme } from '@/lib/theme';

import { ChatPanelCard } from '../ChatBubble';

export function SummaryCard({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <ChatPanelCard>
      {rows.map((row) => (
        <View key={row.label} style={styles.row}>
          <Text variant="label" color="textSecondary">
            {row.label}
          </Text>
          <Text variant="bodyStrong" align="right" style={styles.value}>
            {row.value}
          </Text>
        </View>
      ))}
    </ChatPanelCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing[12] },
  value: { flexShrink: 1 },
});
